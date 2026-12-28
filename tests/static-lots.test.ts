import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import type {Plan} from '../src/life3d/walk/path.ts';
import {nearCover} from '../src/life3d/walk/occlusion.ts';
import {distanceGates,staticLots} from '../src/life3d/walk/static-lots.ts';

test('距离门槛在每一步生效，包括刚好压线、反向、斜移和跳转',()=>{
 const rows=Array.from({length:127},(_,i)=>({
  mesh:{visible:i%2===1},x:(i%9-4)*19,z:Math.floor(i/9)*9,max:[36,44,109,138][i%4]!,
 }));
 for(const max of [36,44,109,138])for(const sign of [-1,1]){
  rows.push({mesh:{visible:false},x:max*sign,z:0,max});
  rows.push({mesh:{visible:true},x:0,z:max*sign,max});
 }
 const move=distanceGates(rows);
 function check(x:number,z:number){
  const expected=rows.map(item=>Math.hypot(item.x-x,item.z-z)<item.max);
  const changed=rows.filter(({mesh},i)=>mesh.visible!==expected[i]).length;
  const signals=[move(x,z),move(x,z)];
  assert.deepEqual(signals,[changed>0,false],"gate movement at "+x+","+z);
  assert.deepEqual(rows.map(({mesh})=>mesh.visible),expected);
 }
 for(const d of [0,.00001,0,-.00001,0]){check(d,0);check(0,d);}
 for(let i=0;i<600;i++)check(Math.sin(i*.004)*35,i*.131);
 check(12,-119);check(-106,38);check(0,0);
});

const render={isWebGLRenderer:true} as unknown as T.WebGLRenderer;
function camera(x:number,radius:number){
 const c=new T.OrthographicCamera(-radius,radius,3,-3,.1,20);
 c.position.x=x;c.updateMatrixWorld();
 return c;
}
const view=(c:T.Camera)=>new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));

test('固定座椅分段后与逐件选择一致：换区、反射插入、原地遮挡更新、近深度和多相机',()=>{
 const scene=new T.Scene(),group=new T.Group(),near=nearCover();
 const eye=camera(-20,3),mirror=camera(20,3),wide=camera(0,30);
 const hidden=new Uint8Array(270),slots=new Map<Plan['items'][number],number>();
 const lots=staticLots({slots,read:c=>c===eye?hidden:undefined});
 const g=new T.BoxGeometry(),m=new T.MeshLambertMaterial({side:T.DoubleSide});
 g.setAttribute('_surface',new T.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count),1));
 g.computeBoundingBox();
 const gates:{visible:boolean}[]=[];
 const parts:{slot:number;gate:{visible:boolean};child:T.Object3D;box:T.Box3}[]=[];
 for(const base of [-20,20,0]){
  const source=new T.InstancedMesh(g,m,90),items:Plan['items']=[];
  source.name='classDesk';source.castShadow=source.receiveShadow=true;
  source.layers.enable(1);source.layers.enable(2);
  source.matrixAutoUpdate=source.matrixWorldAutoUpdate=false;
  for(let i=0;i<90;i++){
   // The last group straddles a gap: the union is visible from x=0
   // while every original desk is outside that camera.
   const x=base||(i%2?8:-8),z=-4-Math.floor(i/12)*.25;
   source.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,z));
   items.push(['classDesk',x,0,z,0]);slots.set(items[i]!,269-slots.size);
  }
  near.add(source);
  const gate=lots.collect(source,items);assert.ok(gate);gates.push(gate);
  for(const item of items){
   const box=g.boundingBox!.clone().expandByScalar(.05).translate(new T.Vector3(item[1],0,item[3]));
   parts.push({slot:slots.get(item)!,gate,child:source.children[0]!,box});
  }
 }
 lots.install(scene);
 const room=scene.getObjectByName('townFittings'),depth=scene.getObjectByName('nearFittings');
 assert.ok(room instanceof T.BatchedMesh&&depth instanceof T.BatchedMesh);
 function check(batch:T.BatchedMesh,c:T.Camera,shadow=false){
  const f=view(c),mat=batch.material;
  assert.ok(!Array.isArray(mat));
  if(shadow)batch.onBeforeShadow(render,scene,eye,c,batch.geometry,mat,group);
  else batch.onBeforeRender(render,scene,c,batch.geometry,mat,group);
  const active=parts.map(p=>p.gate.visible&&(batch===room||p.child.visible)&&
   (c!==eye||!hidden[p.slot])&&(c instanceof T.ArrayCamera||f.intersectsBox(p.box)));
  assert.deepEqual(parts.map((_,i)=>batch.getVisibleAt(i)),active);
 }
 near.update(eye.position);
 assert.equal(room.intersectsFrustum(view(camera(0,1))),false);
 check(room,wide,true);check(depth,eye);
 assert.ok(room.intersectsFrustum(view(eye)));
 for(const cutoff of [200,270,0,269,270]){
  hidden.fill(0);hidden.fill(1,cutoff);
  check(room,mirror);check(room,eye);check(depth,eye);
 }
 const enabled=(...indices:number[])=>gates.forEach((gate,i)=>{gate.visible=indices.includes(i);});
 enabled(1,2);
 const untouched=room.getVisibleAt(0);
 for(const batch of [room,depth])assert.equal(batch.intersectsFrustum(view(eye)),false);
 assert.equal(room.getVisibleAt(0),untouched);assert.ok(untouched);
 check(room,mirror);
 for(const c of [eye,mirror]){
  near.update(c.position);check(depth,wide);
 }
 enabled();
 assert.equal(room.intersectsFrustum(view(wide)),false);
 for(const activation of [[0,2],[2],[1,2],[0,1,2]]){
  enabled(...activation);
  for(const c of [new T.ArrayCamera(),camera(8,1),mirror])check(room,c);
  check(room,wide,true);
 }
 room.dispose();depth.dispose();g.dispose();m.dispose();
});
