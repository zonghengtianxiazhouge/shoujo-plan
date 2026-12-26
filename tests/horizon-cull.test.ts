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
 const trees=backdrop("hillTree1",g,m,[rows],{slots,readFrustum});
 const finish=()=>trees.onAfterRender({} as T.WebGLRenderer,new T.Scene(),camera,g,m,new T.Group());
 const positions=()=>Array.from({length:trees.count},(_,i)=>trees.instanceMatrix.array[i*16+12]);
 assert.ok(trees.intersectsFrustum(eye));
 assert.deepEqual(positions(),[-2,2]);
 assert.ok(trees.intersectsFrustum(mirror));
 assert.deepEqual(positions(),[-2,2,0]);
 finish();finish();
 mask.fill(1);
 assert.ok(trees.intersectsFrustum(eye));
 assert.deepEqual(positions(),[2]);
 finish();
 mask=undefined;
 assert.ok(trees.intersectsFrustum(eye));
 assert.deepEqual(positions(),[-2,0,2]);
 finish();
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
  const wanted=rows.filter(([,u],i)=>!mask[i]&&Math.abs(u-x)<2.6).map(([,u])=>Math.fround(u));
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
 const original=cloud(1);
 assert.ok(!original.intersectsFrustum(eye));
 assert.ok(original.intersectsFrustum(mirror));
 assert.ok(cloud(-1).intersectsFrustum(eye));
 // The centre is beyond the far plane. The full wind stroke can still
 // bring vertices into the frame after rotating local X onto world Z.
 hidden[0]=0;
 assert.ok(original.intersectsFrustum(eye));
});
