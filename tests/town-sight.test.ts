import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {hiddenFrom,margin,type Point3,type SightMap} from '../src/life3d/walk/sight-cones.ts';
import {makeSightMap,sightCache,solidPanels,watchFixed} from '../src/life3d/walk/sight.ts';
import {nearCover} from '../src/life3d/walk/occlusion.ts';
import {focusWindow,windowRegion} from '../src/life3d/walk/window-region.ts';
import type {Plan} from '../src/life3d/walk/path.ts';

function wall(){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute([-2,-1,0,2,-1,0,2,1,0,-2,1,0],3));
 g.setAttribute('_surface',new T.Float32BufferAttribute([0,0,0,0],1));
 return g.setIndex([0,1,2,0,2,3]);
}
const plan={items:[['houseA',0,0,0,0],['Glass1',0,0,-6,0]]} as Plan;

test('遮挡只采用双三角覆盖的真实不透明矩形，保留窗洞、布料与未知材质',()=>{
 const source=wall(),panels=solidPanels(source);
 assert.equal(panels.length,1);
 assert.deepEqual(panels[0]!.center,[0,0,0]);
 assert.equal(solidPanels(wall().setIndex([0,1,2])).length,0);
 const gap=wall();
 gap.getAttribute('position').setX(2,.5);
 assert.equal(solidPanels(gap).length,0);
 for(const value of [4,23,25,37,51,112]){
  const flex=wall();flex.getAttribute('_surface').setX(3,value);
  assert.equal(solidPanels(flex).length,0);
 }
 source.morphAttributes.position=[source.getAttribute('position')];
 assert.equal(solidPanels(source).length,0);
 const frame=wall().scale(.1,.1,1);
 const shapes=new Map([['houseA',wall()],['near',frame],['mid_near',wall().translate(10,0,0)],
  ['Glass1',frame],['missing',new T.BoxGeometry()]]);
 const map=makeSightMap(plan,shapes,[[{record:['near',0,0,-5,0],near:20},
  {record:['missing',0,0,-2,0],near:0},{record:['Glass1',0,0,-6,0],near:0}]]);
 assert.deepEqual([...hiddenFrom(map,[0,0,4])],[0,0,1]);
 assert.deepEqual([...hiddenFrom(map,[0,0,.4])],[0,0,0]);
 assert.deepEqual([...hiddenFrom(map,[0,0,-4])],[0,0,0]);
});

test('只有无位移的整块玻璃能收紧到变换余量，活动、混合或未知表面不收紧',()=>{
 const glass=wall(),frames=new Map([['houseA',wall()],['Glass1',glass]]);
 const extent=()=>makeSightMap(plan,frames,[[{record:plan.items[1]!,near:0}]]).boxes[5]!;
 assert.equal(extent(),Math.fround(.01));
 glass.getAttribute('_surface').setX(3,4);
 assert.equal(extent(),Math.fround(.06));
 glass.getAttribute('_surface').setX(3,500);
 assert.equal(extent(),0);
 glass.getAttribute('_surface').setX(3,0);
 glass.morphAttributes.position=[glass.getAttribute('position')];
 assert.equal(extent(),0);
});

test('每个被遮挡体的八个角从相机有效球内各方向投影都落在原墙面内',()=>{
 let state=32468,checked=0;
 const random=()=>((state=Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
 const panels=solidPanels(wall());
 for(let trial=0;trial<60;trial++){
  const yaw=(random()-.5)*6.28,sign=trial%2?1:-1;
  const pos=new T.Vector3(7,-3,3),Y=new T.Vector3(0,1,0);
  const world=(p:T.Vector3)=>p.applyAxisAngle(Y,yaw).add(pos);
  const local=(p:T.Vector3)=>p.sub(pos).applyAxisAngle(Y,-yaw);
  const eye=world(new T.Vector3(8*random()-4,random()*3-1.5,sign*(1+random()*6)));
  const boxes=new Float32Array(100*6);
  for(let i=0;i<boxes.length;i+=6){
   const center=world(new T.Vector3(16*random()-8,random()*5-2.5,sign*(1-random()*16)));
   boxes.set([...center.toArray(),random()+.01,random(),random()],i);
  }
  const mask=hiddenFrom({blocks:[{x:pos.x,y:pos.y,z:pos.z,yaw,panels}],boxes},eye.toArray());
  for(const [i,hidden] of mask.entries())if(hidden){
   checked++;
   for(let j=0;j<8;j++){
    const c=new T.Vector3().fromArray(boxes,6*i);
    c.x+=boxes[6*i+3]!*(j&1?1:-1);c.y+=boxes[6*i+4]!*(j&2?1:-1);c.z+=boxes[6*i+5]!*(j&4?1:-1);
    local(c);
    for(let k=0;k<8;k++){
     const v=new T.Vector3(k&1?1:-1,k&2?1:-1,k&4?1:-1).setLength(margin);
     const p=local(v.add(eye)),t=p.z/(p.z-c.z);
     assert.ok(t>0&&t<1);
     p.lerp(c,t);
     assert.ok(Math.abs(p.x)<2&&Math.abs(p.y)<1);
    }
   }
  }
 }
 assert.ok(checked>150);
});

test('异步遮挡只供有效主镜头；新视角、迟到结果、镜面和 Worker 失效均回到完整绘制',t=>{
 let map:SightMap,worker:Fake,closed=0;
 const tasks:Point3[]=[];
 class Fake{
  onmessage?:(e:{data:unknown})=>void;
  onmessageerror?:()=>void;
  constructor(){worker=this;}
  postMessage(data:SightMap|{eye:Point3}){if('eye' in data)tasks.push(data.eye);else map=data;}
  answer(){const eye=tasks.shift()!;this.onmessage!({data:{eye,hidden:hiddenFrom(map,eye)}});}
  terminate(){closed++;}
 }
 for(const [name,value] of [['location',{protocol:'shoujo:'}],['Worker',Fake]] as const){
  const prior=Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{configurable:true,value});
  t.after(()=>{if(prior)Object.defineProperty(globalThis,name,prior);else Reflect.deleteProperty(globalThis,name);});
 }
 const shapes=new Map([['houseA',wall()],['Glass1',wall().scale(.1,.1,1)]]);
 const sight=sightCache(plan,shapes,[[{record:['Glass1',0,0,-5,0],near:0}]])!;
 const cam=new T.PerspectiveCamera(58,1.7,.018,740);
 cam.position.z=4;
 const view=()=>{sight.view(cam,0,0);return sight.read(cam);};
 assert.equal(view(),undefined);assert.equal(view(),undefined);assert.equal(tasks.length,1);
 worker!.answer();assert.deepEqual([...(view()!)],[1,1]);
 assert.deepEqual([...sight.windows(cam)!],[1]);assert.equal(sight.read(cam.clone()),undefined);
 cam.position.x=.2;assert.ok(view());assert.equal(tasks.length,1);
 cam.position.x=5;assert.equal(view(),undefined);worker!.answer();assert.equal(view(),undefined);
 worker!.answer();assert.deepEqual([...view()!],[0,0]);
 // A short walk must not evict the suspended view. Returning to it while
 // another refresh is in flight neither drops that request nor uses its mask.
 for(const x of [5.2,5.4,5.6]){
  cam.position.x=x;assert.deepEqual([...view()!],[0,0]);assert.equal(tasks.length,1);
  worker!.answer();
 }
 cam.position.x=.2;assert.deepEqual([...view()!],[1,1]);assert.equal(tasks.length,0);
 cam.position.x=5.8;assert.deepEqual([...view()!],[0,0]);assert.equal(tasks.length,1);
 cam.position.x=.2;assert.deepEqual([...view()!],[1,1]);assert.equal(tasks.length,1);
 worker!.answer();assert.deepEqual([...view()!],[1,1]);assert.equal(tasks.length,0);
 // Revisit the oldest of two shots, then cut again. Keep the two most
 // recently interrupted shots; the older x=10 position needs a new answer.
 for(const x of [10,15]){
  cam.position.x=x;assert.equal(view(),undefined);assert.equal(tasks.length,1);
  worker!.answer();assert.ok(view());
 }
 cam.position.x=.2;assert.deepEqual([...view()!],[1,1]);assert.equal(tasks.length,0);
 cam.position.x=20;assert.equal(view(),undefined);worker!.answer();assert.ok(view());
 cam.position.x=15;assert.ok(view());assert.equal(tasks.length,0);
 cam.position.x=10;assert.equal(view(),undefined);assert.equal(tasks.length,1);
 worker!.answer();assert.ok(view());
 cam.near=1;assert.equal(view(),undefined);
 cam.near=.018;sight.view(cam,100,0);assert.equal(sight.read(cam),undefined);
 worker!.onmessageerror!();assert.equal(view(),undefined);
 sight.dispose();assert.equal(closed,1);
});

test('固定物及深度子件只在整个组都被挡住时跳过；换镜、换模型和未知表面沿用原测试',t=>{
 let map:SightMap;
 class Fake{
  onmessage?:(e:{data:unknown})=>void;
  postMessage(data:SightMap|{eye:Point3}){
   if('eye' in data)this.onmessage!({data:{eye:data.eye,hidden:hiddenFrom(map,data.eye)}});
   else map=data;
  }
  terminate(){}
 }
 for(const [name,value] of [['location',{protocol:'shoujo:'}],['Worker',Fake]] as const){
  const prior=Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{configurable:true,value});
  t.after(()=>{if(prior)Object.defineProperty(globalThis,name,prior);else Reflect.deleteProperty(globalThis,name);});
 }
 const rows:Plan["items"]=[['display',-.5,0,-5,0],['display',.5,0,-5,0],
  ['display',5,0,-5,0],['cloth',0,0,-6,0]];
 const lamp=wall().scale(.2,.22,1),cloth=lamp.clone();
 cloth.getAttribute('_surface').setX(0,51);
 const shapes=new Map([['houseA',wall()],['display',lamp],['cloth',cloth],['Glass1',lamp]]);
 const town={items:[...plan.items,...rows]} as Plan;
 const sight=sightCache(town,shapes,[],town.items)!;
 const cam=new T.PerspectiveCamera(58,1.7,.018,740);
 cam.position.z=4;cam.updateMatrixWorld();
 const main=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
 const group=(items:Plan["items"])=>{
  const mesh=new T.InstancedMesh(lamp,new T.MeshLambertMaterial({side:T.DoubleSide}),items.length);
  items.forEach(([,x,y,z],i)=>mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(x,y,z)));
  mesh.castShadow=true;mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
  nearCover().add(mesh);watchFixed(mesh,items,sight);
  return mesh;
 };
 const both=group(rows.slice(0,2)),mask=both.children[0]!,edge=group(rows.slice(1,3));
 const single=(i:number,moving=false)=>{
  const [name,x,y,z]=rows[i]!;
  const item=new T.Mesh(shapes.get(name));
  item.position.set(x,y,z);item.updateMatrixWorld();
  if(!moving)item.matrixAutoUpdate=item.matrixWorldAutoUpdate=false;
  watchFixed(item,[rows[i]!],sight);
  return item;
 };
 const one=single(0),moving=single(0,true),wind=single(3);
 const draws=(v:T.Frustum)=>[both,mask,edge,one,moving,wind].map(m=>m.intersectsFrustum(v));
 const visible=[true,true,true,true,true,true];
 sight.view(cam,0,0);assert.deepEqual(draws(main),visible);
 sight.view(cam,0,0);
 assert.deepEqual([...sight.windows(cam)!],[1]);
 assert.equal(sight.slots.has(town.items[0]!),false);
 assert.deepEqual(draws(main),[false,false,true,false,true,true]);
 const mirror=main.clone();mirror.planes[2]!.constant+=1e-10;
 assert.deepEqual(draws(mirror),visible);
 one.geometry=lamp.clone();both.instanceMatrix.needsUpdate=true;
 assert.deepEqual(draws(main),visible);
 one.geometry=lamp;one.matrixWorld.elements[12]+=1;
 assert.ok(one.intersectsFrustum(main));
 one.matrixWorld.elements[12]-=1;
 assert.equal(one.intersectsFrustum(main),false);
 sight.dispose();assert.deepEqual(draws(main),visible);
});

test('窗面裁剪不缩图，视口复合偏轴投影后像素坐标、深度和齐次分母保持不变',()=>{
 const cam=new T.PerspectiveCamera(53,16/9,.02,740);
 cam.projectionMatrix.elements[2]=.13;cam.projectionMatrix.elements[6]=-.3;
 const original=cam.projectionMatrix.clone(),w=1024,h=576;
 const box=new T.Box3(new T.Vector3(-5,.1,-7),new T.Vector3(-1,1,-6));
 const rect=windowRegion([box],original,w,h);
 assert.ok(rect&&rect.z*rect.w<w*h*.35);
 focusWindow(cam,w,h,rect);
 for(let i=0;i<8;i++){
  const p=new T.Vector4(i&1?-5:-1,i&2?.1:1,i&4?-7:-6,1);
  const a=p.clone().applyMatrix4(original),b=p.applyMatrix4(cam.projectionMatrix);
  assert.equal(a.z,b.z);assert.equal(a.w,b.w);
  assert.ok(Math.abs((1+a.x/a.w)*w*.5-rect.x-(1+b.x/b.w)*rect.z*.5)<1e-9);
  assert.ok(Math.abs((1+a.y/a.w)*h*.5-rect.y-(1+b.y/b.w)*rect.w*.5)<1e-9);
  assert.ok(Math.abs(b.x/b.w)<1&&Math.abs(b.y/b.w)<1);
 }
 assert.equal(windowRegion([box,new T.Box3(new T.Vector3(-1,-1,-1),new T.Vector3(1,1,1))],original,w,h),undefined);
 assert.equal(windowRegion([],original,w,h),undefined);
 assert.equal(windowRegion([box.clone().translate(new T.Vector3(-40,0,0))],original,w,h)!.x,0);
});
