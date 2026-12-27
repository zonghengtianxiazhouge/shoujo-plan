import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {cone,hiddenFrom,margin,sceneSight,type Panel,type Point3,type SightMap} from '../src/life3d/walk/sight-cones.ts';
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
 const map=makeSightMap(plan,shapes,[[
  {record:['small',0,0,-46.448,0],near:0,max:10},
  {record:['small',0,0,-47,0],near:0,max:10},
  {record:['small',0,0,-47.01,0],near:0,max:10},
  {record:['small',0,0,-500,0],near:0},
  {record:['offset',0,0,-5,0],near:0,max:10},
  {record:['opposite',0,0,-105,0],near:0,max:10},
 ]]);
 const eye:Point3=[0,0,4];
 assert.deepEqual([...hiddenFrom({blocks:map.blocks,boxes:map.boxes},eye)],[1,1,1,1,1,1]);
 assert.deepEqual([...hiddenFrom(map,eye)],[1,1,0,1,1,0]);
});

test('镜头离焦点最远时，遮挡证书也只使用尚未切换远景的原墙面',()=>{
 const shapes=new Map([['houseA',quad(6)],['target',quad(1)]]);
 for(const d of [79.9,80,80.01,81,121]){
  const map=makeSightMap({items:[['houseA',0,0,-d,0]]} as Plan,shapes,[
   [{record:['target',0,0,-130,0],near:0}],
  ]);
  assert.equal(hiddenFrom(map,[0,0,0])[0],Number(d<=80));
 }
});

test('机位球切线收紧窗边判定；正对、斜看和墙的两侧都保留能露出一角的物体',()=>{
 for(const [x,w,inside,outside] of [[0,2,3.7,3.8],[3,1,-1.32,-1.23]] as const){
  const panel:Panel={center:[0,0,0],u:[1,0,0],v:[0,1,0],normal:[0,0,1],w,h:2};
  const blocks=[{x:0,y:0,z:0,yaw:0,panels:[panel]}];
  // Directly intersect rays from the camera circle with z=0. The
  // enclosing square used to miss both fully hidden boxes.
  function exposed(center:number){
   for(let i=0;i<360;i++){
    const t=i*Math.PI/180,u=x+margin*Math.cos(t),d=4+margin*Math.sin(t);
    for(const a of [center-.01,center+.01])for(const b of [3.99,4.01]){
     if(Math.abs(u+(a-u)*d/(d+b))>=w)return true;
    }
   }
   return false;
  }
  assert.equal(exposed(inside),false);
  assert.equal(exposed(outside),true);
  for(const z of [-4,4]){
   const boxes=new Float32Array([inside,0,-z,.01,.01,.01,outside,0,-z,.01,.01,.01]);
   assert.deepEqual([...hiddenFrom({blocks,boxes},[x,0,z])],[1,0]);
  }
 }
});

test('窗面投影可复用五平面容器，切换墙面、观察侧和半径均按当前机位重算',()=>{
 const a:Panel={center:[0,0,0],u:[1,0,0],v:[0,1,0],normal:[0,0,1],w:2,h:1};
 const b:Panel={center:[3,1,-4],u:[0,0,-1],v:[0,1,0],normal:[1,0,0],w:1,h:3};
 const eye:Point3=[1,2,4],saved=cone(a,eye)!,scratch=cone(a,eye)!;
 const slots=scratch.slice();
 assert.equal(cone(b,[3.5,1,-4],0,scratch),undefined);
 for(const panel of [b,a])for(const x of [1,6])for(const r of [0,margin]){
  const at:Point3=[x,2,x-3];
  assert.equal(cone(panel,at,r,scratch),scratch);
  assert.deepEqual(scratch,cone(panel,at,r));
  assert.ok(slots.every((p,i)=>p===scratch[i]));
 }
 assert.deepEqual(saved,cone(a,eye));
});

test('方向分组在八个卦限、扇区和高度分界、主轴并列及墙面两侧都与逐盒五平面测试一致',()=>{
 const eye:Point3=[6,-2,9],coords=[-100,-32,-12,-11.9,-10,-4,0,4,10,11.9,12,32,100];
 const boxes=new Float32Array(6*coords.length**3);
 let n=0;
 for(const x of coords)for(const y of coords)for(const z of coords){
  boxes.set([x+eye[0],y+eye[1],z+eye[2],.13,.1,.22],n);n+=6;
 }
 for(const normal of [[1,0,0],[0,1,0],[0,0,1],[.6,0,.8]] as Point3[]){
  const u:Point3=normal[1]?[1,0,0]:[normal[2],0,-normal[0]];
  const v:Point3=normal[1]?[0,0,1]:[0,1,0];
  for(const d of [-6,-1,1,6]){
   const center=new T.Vector3(...eye).addScaledVector(new T.Vector3(...normal),d).addScaledVector(new T.Vector3(...u),.9);
   const panel:Panel={center:center.toArray(),u,v,normal,w:3,h:2};
   const planes=cone(panel,eye)!;
   const expected=new Uint8Array(boxes.length/6);
   for(let i=0;i<boxes.length;i+=6){
    if(planes.every(a=>a.x*boxes[i]!+a.y*boxes[i+1]!+a.z*boxes[i+2]!+
     a.ax*boxes[i+3]!+a.ay*boxes[i+4]!+a.az*boxes[i+5]!<a.d))expected[i/6]=1;
   }
   assert.ok(expected.includes(1));
   assert.deepEqual(hiddenFrom({blocks:[{x:0,y:0,z:0,yaw:0,panels:[panel]}],boxes},eye),expected);
  }
 }
});

test('小角度远墙可补充静态遮挡，但不能挤入或补齐动态物体的 24 面墙',()=>{
 const eye:Point3=[0,0,0];
 const boxes=new Float32Array([0,0,-100,.1,.1,.1,3.5,0,-100,.1,.1,.1]);
 const far:Panel={center:[0,0,-50],u:[1,0,0],v:[0,1,0],normal:[0,0,1],w:1,h:1};
 const sides=Array.from({length:160},(_,i):Panel=>({...far,center:[10+i*.02,0,-5],w:3,h:3}));
 const read=(panels:Panel[])=>sceneSight({blocks:[{x:0,y:0,z:0,yaw:0,panels}],boxes},eye);
 for(const n of [0,3,160]){
  const walls=sides.slice(0,n),prior=read(walls),next=read([far,...walls]);
  assert.deepEqual([...prior.hidden],[0,0]);
  assert.deepEqual([...next.hidden],[1,0]);
  assert.equal(next.walls.length,Math.min(n,24)*5*4);
  assert.deepEqual(next.walls,prior.walls);
  assert.equal(next.hidden.buffer,next.walls.buffer);
 }
});

test('固定批用所有 LOD 顶点约束水平半径，保留完整高度；无证书仍按原盒测试',()=>{
 const eye:Point3=[0,0,4],plan={items:[['houseA',0,0,0,0]]} as Plan;
 const crown=quad(1,37).setAttribute('position',new T.Float32BufferAttribute([
  0,.1,-2,2,-.1,0,0,.1,2,-2,-.1,0,
 ],3));
 const shapes=new Map([['houseA',quad(1.4)],['crown',crown],['mid_crown',crown.clone().translate(4,0,0)],
  ['tall',crown.clone().scale(1,30,1)],['incomplete',crown.clone().setAttribute('_surface',new T.Float32BufferAttribute([0,0,0],1))]]);
 const map=makeSightMap(plan,shapes,[[
  {record:['crown',0,0,-4,Math.PI/4],near:0},
  {record:['crown',0,0,-4,Math.PI/4],near:20},
  {record:['tall',0,0,-4,Math.PI/4],near:0},
  {record:['incomplete',0,0,-4,Math.PI/4],near:0},
 ]]);
 assert.deepEqual([...map.radii],[Math.fround(2.06),Math.fround(4.06),Math.fround(2.06),0]);
 assert.deepEqual([...hiddenFrom(map,eye)],[1,0,0,0]);
 const boxOnly=sceneSight({boxes:map.boxes,blocks:map.blocks,ranges:map.ranges},eye);
 assert.deepEqual([...boxOnly.hidden],[0,0,0,0]);
 assert.deepEqual(sceneSight(map,eye).walls,boxOnly.walls);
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
  const still=tip(0),wheel=tip(18.3);
  watchVehicle(still,sight);watchVehicle(wheel,sight);
  assert.equal(still.intersectsFrustum(f),false);
  assert.equal(wheel.intersectsFrustum(f),true);
  wheel.position.z-=12;wheel.updateMatrixWorld();
  assert.equal(wheel.intersectsFrustum(f),false);
  wheel.geometry.getAttribute("_surface").needsUpdate=true;
  assert.equal(wheel.intersectsFrustum(f),true);
  still.material.displacementMap=new T.Texture();
  assert.equal(still.intersectsFrustum(f),true);
  still.material.displacementMap=null;
  still.material=new T.MeshLambertMaterial();
  assert.equal(still.intersectsFrustum(f),true);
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
 project();sight.view(cam,0,0);assert.equal(sight.readFrustum(f),undefined);
 assert.ok(car.intersectsFrustum(f));
 sight.view(cam,0,0);
 assert.equal(car.intersectsFrustum(f),false);
 car.position.x=3;car.updateMatrixWorld();
 assert.ok(car.intersectsFrustum(f));
 car.position.x=0;car.updateMatrixWorld();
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
 sight.view(new T.ArrayCamera([cam]),0,0);
 assert.equal(sight.readFrustum(f),undefined);
 sight.view(cam,0,0);assert.ok(sight.readFrustum(f));
 sight.view(cam,0,-36.01);assert.equal(sight.readFrustum(f),undefined);
 sight.view(cam,0,-36);assert.ok(sight.readFrustum(f));
 sight.dispose();assert.equal(sight.readFrustum(f),undefined);
 assert.ok(car.intersectsFrustum(f));
});
