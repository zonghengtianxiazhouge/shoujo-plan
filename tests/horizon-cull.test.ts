import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {backdrop,cloudBounds} from "../src/life3d/walk/backdrop.ts";
import type {Plan} from "../src/life3d/walk/path.ts";

const camera=new T.OrthographicCamera(-4,4,4,-4,.1,20);
const eye=new T.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
const mirror=new T.Frustum().setFromProjectionMatrix(new T.OrthographicCamera(-5,5,5,-5,.1,24).projectionMatrix);

test("a tree certificate follows its placement through compaction and never clips the nested mirror",()=>{
 const rows:Plan["items"]=[["hillTree1",-2,0,-6,0],["hillTree1",0,0,-6,0],["hillTree1",2,0,-6,0]];
 // The worker orders placements independently; missing entries remain drawn.
 const slots=new Map([[rows[1]!,0],[rows[0]!,3]]);
 let mask:Uint8Array|undefined=new Uint8Array([1,0,0,0]);
 const readFrustum=(f:T.Frustum|T.FrustumArray)=>f===eye?mask:undefined;
 const g=new T.BoxGeometry(),m=new T.MeshBasicMaterial();
 const trees=backdrop("hillTree1",g,m,[rows.slice(0,1),rows.slice(1)],{slots,readFrustum});
 const finish=()=>trees.onAfterRender({} as T.WebGLRenderer,new T.Scene(),camera,g,m,new T.Group());
 const positions=()=>Array.from({length:trees.count},(_,i)=>trees.instanceMatrix.array[i*16+12]);
 const passes=[eye,mirror].map(view=>[trees.intersectsFrustum(view),positions()]);
 assert.deepEqual(passes,[[true,[-2,2]],[true,[-2,2,0]]]);
 finish();finish();
 for(const [next,visible] of [
   [new Uint8Array([1,0,0,1]),[2]],
   [undefined,[-2,0,2]],
   [new Uint8Array([0,0,0,1]),[0,2]],
   [new Uint8Array([1,0,0,0]),[-2,2]],
 ] as const){
   mask=next;
   assert.ok(trees.intersectsFrustum(eye));
   assert.deepEqual(positions(),visible);
   finish();
 }
 assert.equal(trees.layers.mask,1);
 assert.ok(!trees.castShadow&&!trees.receiveShadow);
});

test("a reused view checks the fringe on either edge and measures cumulative camera motion",()=>{
 const rows:Plan["items"]=[2.65,-2.55,3.2,0].map(x=>["hillTree",x,0,-6,0]);
 const g=new T.BoxGeometry(),m=new T.MeshBasicMaterial(),mask=new Uint8Array(rows.length);
 const slots=new Map(rows.map((row,i)=>[row,i]));
 const trees=backdrop("hillTree",g,m,[rows],{slots,readFrustum:()=>mask});
 const pan=new T.OrthographicCamera(-2,2,2,-2,.1,20),view=new T.Frustum();
 const scene=new T.Scene(),group=new T.Group(),renderer={} as T.WebGLRenderer;
 const clip=new T.Matrix4();
 // The same Frustum and same mask objects can change between draws.
 for(const x of [0,0,.1,-.1,.2,.35,.55,.72,.9,1.1,-8,-8,0,0]){
  pan.position.x=x;pan.updateMatrixWorld();
  view.setFromProjectionMatrix(clip.multiplyMatrices(pan.projectionMatrix,pan.matrixWorldInverse));
  mask[3]=Number(x===.2);
  const wanted=rows.filter(([,u,y,z],i)=>{
    const extent=new T.Vector3(1.2,1.2,1.2);
    return !mask[i]&&view.intersectsBox(new T.Box3().setFromCenterAndSize(new T.Vector3(u,y,z),extent));
  }).map(([,u])=>Math.fround(u));
  assert.equal(trees.intersectsFrustum(view),!!wanted.length);
  if(!wanted.length)continue;
  assert.deepEqual(Array.from({length:trees.count},(_,i)=>trees.instanceMatrix.array[i*16+12]),wanted);
  trees.onAfterRender(renderer,scene,pan,g,m,group);
 }
});

test("cloud masks apply only to the certified eye and never to an unmodelled reflection scale",()=>{
 const record:Plan["items"][number]=["cloud2",0,0,-22,Math.PI/2];
 const slots=new Map([[record,0]]),hidden=new Uint8Array([1]);
 const readFrustum=(f:T.Frustum|T.FrustumArray)=>f===eye?hidden:undefined;
 const cloud=(scale:number)=>{
  const mesh=new T.Mesh(new T.BoxGeometry(1,18,1));
  mesh.position.z=record[3];mesh.rotation.y=record[4];mesh.scale.x=scale;
  mesh.updateMatrixWorld();
  cloudBounds(mesh,record,{slots,readFrustum});
  return mesh;
 };
 const clouds=[1,-1,1.1,2].map(cloud);
 for(const [view,mask,regular] of [[eye,1,false],[mirror,1,true],[eye,0,true],[eye,1,false]] as const){
  hidden[0]=mask;
  // The centre lies behind the far plane. The cloud's rotated X wind
  // stroke reaches the lens, but only the unscaled eye has a certificate.
  assert.deepEqual(clouds.map(m=>m.intersectsFrustum(view)),[regular,true,true,true]);
 }
});
