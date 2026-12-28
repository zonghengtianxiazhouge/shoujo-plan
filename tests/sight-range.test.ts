import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {cone,hiddenFrom,sceneSight,type Panel,type Point3,type SightMap} from '../src/life3d/walk/sight-cones.ts';
import {watchVehicle} from '../src/life3d/walk/motoring.ts';
import {makeSightMap,sightCache} from '../src/life3d/walk/sight.ts';
import type {Plan} from '../src/life3d/walk/path.ts';

function quad(size:number,tag=0){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute([-size,-size,0,size,-size,0,size,size,0,-size,size,0],3));
 g.setAttribute('_surface',new T.Float32BufferAttribute([tag,tag,tag,tag],1));
 return g.setIndex([0,1,2,0,2,3]);
}

test('遮挡工作集按原始落点留足跟拍、证书半径与刷新余量；无距离上限的批次不跳过',()=>{
 const plan={items:[['houseA',0,0,0,0]]} as Plan;
 const shapes=new Map([['houseA',quad(3)],['small',quad(.1)],
  ['offset',quad(.1).translate(0,0,-150)],['opposite',quad(.1).translate(0,0,100)]]);
 const objects=[
  ["small",-46.448,10,1],["small",-47,10,1],["small",-47.01,10,0],
  ["small",-500,null,1],["offset",-5,10,1],["opposite",-105,10,0],
 ] as const;
 const eye:Point3=[0,0,4];
 for(const order of [objects,objects.slice().reverse()]){
  const map=makeSightMap(plan,shapes,[order.map(([id,z,max])=>({
   record:[id,0,0,z,0] as Plan["items"][number],near:0,...(max===null?{}:{max}),
  }))]);
  const unbounded=hiddenFrom({blocks:map.blocks,boxes:map.boxes},eye);
  assert.deepEqual([...unbounded],order.map(()=>1));
  assert.deepEqual([...hiddenFrom(map,eye)],order.map(row=>row[3]));
 }
});

test('镜头离焦点最远时，遮挡证书也只使用尚未切换远景的原墙面',()=>{
 const shapes=new Map([['houseA',quad(6)],['target',quad(1)]]);
 for(const d of [79.9,79.999,80,80.001,80.01,81,121]){
  const map=makeSightMap({items:[['houseA',0,0,-d,0]]} as Plan,shapes,[
   [{record:['target',0,0,-130,0],near:0}],
  ]);
  assert.equal(hiddenFrom(map,[0,0,0])[0],Number(d<=80));
 }
});

test('方向分组在八个卦限、扇区和高度分界、主轴并列及墙面两侧都与逐盒五平面测试一致',()=>{
 const eye:Point3=[6,-2,9],coords=[-100,-32,-12,-11.9,-10,-4,0,4,10,11.9,12,32,100];
 const boxes=new Float32Array(6*coords.length**3);
 let n=0;
 for(const x of coords)for(const y of coords)for(const z of coords){
  boxes.set([x+eye[0],y+eye[1],z+eye[2],.13,.1,.22],n);n+=6;
 }
 for(const normal of [[1,0,0],[0,1,0],[0,0,1],[.6,0,.8],[-.6,0,.8],[.8,0,-.6]] as Point3[]){
  const u:Point3=normal[1]?[1,0,0]:[normal[2],0,-normal[0]];
  const v:Point3=normal[1]?[0,0,1]:[0,1,0];
  for(const d of [-6,-1,1,6]){
   const center=new T.Vector3(...eye).addScaledVector(new T.Vector3(...normal),d).addScaledVector(new T.Vector3(...u),.9);
   const panel:Panel={center:center.toArray(),u,v,normal,w:3,h:2};
   const planes=cone(panel,eye)!;
   // Independent brute-force oracle: every one of eight corners must lie
   // on the hidden side of all five planes, irrespective of the octant.
   const expected=Uint8Array.from({length:boxes.length/6},(_,index)=>{
    const i=index*6;
    for(let k=0;k<8;k++){
     const x=boxes[i]!+(k&1?1:-1)*boxes[i+3]!,y=boxes[i+1]!+(k&2?1:-1)*boxes[i+4]!,z=boxes[i+2]!+(k&4?1:-1)*boxes[i+5]!;
     if(!planes.every(a=>a.x*x+a.y*y+a.z*z<a.d))return 0;
    }
    return 1;
   });
   assert.ok(expected.includes(0)&&expected.includes(1));
   const observed=hiddenFrom({blocks:[{x:0,y:0,z:0,yaw:0,panels:[panel]}],boxes},eye);
   assert.deepEqual(observed,expected);
  }
 }
});

test('小角度远墙可补充静态遮挡，但不能挤入或补齐动态物体的 24 面墙',()=>{
 const eye:Point3=[0,0,0];
 const boxes=new Float32Array([0,0,-100,.1,.1,.1,3.5,0,-100,.1,.1,.1]);
 const far:Panel={center:[0,0,-50],u:[1,0,0],v:[0,1,0],normal:[0,0,1],w:1,h:1};
 const sides=Array.from({length:160},(_,i):Panel=>({...far,center:[10+i*.02,0,-5],w:3,h:3}));
 const read=(panels:Panel[])=>sceneSight({blocks:[{x:0,y:0,z:0,yaw:0,panels}],boxes},eye);
 for(const n of [0,3,23,24,25,160]){
  const walls=sides.slice(0,n),prior=read(walls);
  assert.deepEqual([...prior.hidden],[0,0]);
  for(const panels of [[far,...walls],[...walls,far]]){
   const next=read(panels);
   assert.deepEqual([...next.hidden],[1,0]);
   assert.equal(next.walls.length,Math.min(n,24)*5*4);
   assert.deepEqual(next.walls,prior.walls);
   assert.equal(next.hidden.buffer,next.walls.buffer);
  }
 }
});

test('固定批用所有 LOD 顶点约束水平半径，保留完整高度；无证书仍按原盒测试',()=>{
 const eye:Point3=[0,0,4],plan={items:[['houseA',0,0,0,0]]} as Plan;
 const crown=quad(1,37).setAttribute('position',new T.Float32BufferAttribute([
  0,.1,-2,2,-.1,0,0,.1,2,-2,-.1,0,
 ],3));
 const shapes=new Map([['houseA',quad(1.4)],['crown',crown],['mid_crown',crown.clone().translate(4,0,0)],
  ['tall',crown.clone().scale(1,30,1)],['incomplete',crown.clone().setAttribute('_surface',new T.Float32BufferAttribute([0,0,0],1))]]);
 const cases=[
  ["crown",0,2.06,1],["crown",20,4.06,0],["tall",0,2.06,0],["incomplete",0,0,0],
 ] as const;
 for(const angle of [Math.PI/4,-Math.PI/4]){
  const map=makeSightMap(plan,shapes,[cases.map(([name,near])=>({record:[name,0,0,-4,angle],near}))]);
  const boxes=sceneSight({boxes:map.boxes,blocks:map.blocks,ranges:map.ranges},eye);
  const certified=sceneSight(map,eye);
  assert.deepEqual([...map.radii],cases.map(c=>Math.fround(c[2])));
  assert.deepEqual([...certified.hidden],cases.map(c=>c[3]));
  assert.deepEqual([...boxes.hidden],cases.map(()=>0));
  assert.deepEqual(certified.walls,boxes.walls);
 }
});

function motor(geometry:T.BufferGeometry,z:number){
 const material=new T.MeshLambertMaterial();
 material.customProgramCacheKey=()=>"motor";
 const car=new T.Mesh(geometry,material);
 car.position.z=z;car.updateMatrixWorld();
 return car;
}
test("轮胎在前后轴都按全周取界，车身未知涂层、变形和资源替换一律照画",()=>{
 const plan={items:[["houseA",0,0,0,0]]} as Plan;
 const map=makeSightMap(plan,new Map([["houseA",quad(1)]]),[]);
 const {walls}=sceneSight(map,[0,0,4]);
 const sight={moving:()=>walls};
 const camera=new T.PerspectiveCamera(70,1.8,.02,80);
 camera.position.z=4;camera.updateMatrixWorld();
 const f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 for(const sign of [-1,1]){
  // At rest this tip is behind the wall. A quarter turn about the
  // corresponding axle puts it at y=1.689, z=-2, above the wall's edge.
  const tip=(finish:number)=>motor(quad(.01,finish).translate(0,.289,sign*2.512),-2-sign*1.112);
  for(const [tag,visible] of [[0,false],[18.3,true]] as const){
   const car=tip(tag);
   watchVehicle(car,sight);
   assert.equal(car.intersectsFrustum(f),visible);
   if(visible){
    car.position.z-=12;car.updateMatrixWorld();
    assert.equal(car.intersectsFrustum(f),false);
    car.geometry.getAttribute("_surface").needsUpdate=true;
   }else{
    car.material.displacementMap=new T.Texture();
    assert.ok(car.intersectsFrustum(f));
    car.material.displacementMap=null;
    car.material=new T.MeshLambertMaterial();
   }
   assert.ok(car.intersectsFrustum(f));
  }
 }
 for(const finish of [4,18.211,18.4,34,73,121]){
  const car=motor(quad(.1,finish),-3);
  watchVehicle(car,sight);
  assert.ok(car.intersectsFrustum(f));
 }
 const changed=motor(quad(.1),-3);
 changed.geometry.morphAttributes.position=[changed.geometry.getAttribute("position")];
 watchVehicle(changed,sight);
 assert.ok(changed.intersectsFrustum(f));
});

test('远山树与云追加遮挡槽位；云沿本地 X 预留全风幅，只有当帧六个平面完全匹配才读取',t=>{
 let map:SightMap;
 class Fake{
  onmessage?:(event:{data:unknown})=>void;
  postMessage(data:SightMap|{eye:Point3}){
   if('eye' in data)this.onmessage!({data:{eye:data.eye,...sceneSight(map,data.eye)}});
   else map=data;
  }
  terminate(){}
 }
 for(const [name,value] of [['location',{protocol:'shoujo:'}],['Worker',Fake]] as const){
  const prior=Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{configurable:true,value});
  t.after(()=>{if(prior)Object.defineProperty(globalThis,name,prior);else Reflect.deleteProperty(globalThis,name);});
 }
 const plan={items:[['houseA',0,0,0,0],['hillTreeA',0,0,-2,0],['Glass1',0,0,-6,0],
  ['cloudA',0,0,-8,Math.PI/2],['hillTreeB',0,0,-2,0],['cloudB',0,0,-2,0]]} as Plan;
 const shapes=new Map([['houseA',quad(1)],['Glass1',quad(.1)],['hillTreeA',quad(.2,73)],['cloudA',quad(.1)],
  ['hillTreeB',quad(.2,25)],['cloudB',quad(.1)]]);
 const sight=sightCache(plan,shapes,[])!;
 assert.equal(map!.radii!.length,0);
 assert.equal(sight.slots.get(plan.items[1]!),1);
 assert.equal(sight.slots.get(plan.items[3]!),2);
 const [rx,ry,rz]=map!.boxes.slice(2*6+3,3*6);
 assert.ok(Math.abs(rx!-.1)<1e-6&&Math.abs(ry!-.2)<1e-6&&Math.abs(rz!-2.3)<1e-6);
 const cam=new T.PerspectiveCamera(58,1.7,.02,740);
 cam.position.z=4;
 const clip=new T.Matrix4(),f=new T.Frustum();
 function project(){
  cam.updateMatrixWorld();
  f.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
 }
 const car=motor(quad(.1),-3);
 watchVehicle(car,sight);
 project();
 const watch=(x:number)=>{
  car.position.x=x;car.updateMatrixWorld();
  return car.intersectsFrustum(f);
 };
 sight.view(cam,0,0);
 assert.equal(sight.readFrustum(f),undefined);
 assert.ok(watch(0));
 sight.view(cam,0,0);
 assert.deepEqual([0,3,0].map(watch),[false,true,false]);
 assert.deepEqual([...sight.windows(cam)!],[1]);
 assert.deepEqual([...sight.readFrustum(f)!],[1,1,1,0,0]);
 assert.equal(sight.readFrustum(new T.FrustumArray()),undefined);
 for(const plane of f.planes){
  const prev=plane.constant;
  plane.constant+=1e-11;
  assert.equal(sight.readFrustum(f),undefined);
  plane.constant=prev;
 }
 const prior=f.clone();
 cam.rotation.y=.4;
 sight.view(cam,0,0);
 assert.equal(sight.readFrustum(prior),undefined);
 assert.ok(car.intersectsFrustum(prior));
 project();assert.equal(sight.readFrustum(f),sight.read(cam));
 assert.equal(car.intersectsFrustum(f),false);
 assert.ok(sight.readFrustum(f));
 for(const [camera,z,valid] of [
  [new T.ArrayCamera([cam]),0,false],[cam,0,true],[cam,-36.01,false],[cam,-36,true],
 ] as const){
  sight.view(camera,0,z);assert.equal(!!sight.readFrustum(f),valid);
 }
 sight.dispose();assert.equal(sight.readFrustum(f),undefined);
 assert.ok(car.intersectsFrustum(f));
});
