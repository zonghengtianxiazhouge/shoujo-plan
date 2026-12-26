import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {drawStream} from '../src/life3d/walk/draw-stream.ts';

const webgl={isWebGLRenderer:true} as unknown as T.WebGLRenderer;
const original={} as T.WebGLRenderer;
const scene=new T.Scene(),group=new T.Group(),material=new T.MeshBasicMaterial();
const eye=new T.PerspectiveCamera(),glass=eye.clone(),sun=new T.OrthographicCamera();
glass.layers.enable(3);

function read(batch:T.BatchedMesh){
 const b=batch as unknown as {
  _indirectTexture:T.DataTexture;_multiDrawCount:number;_multiDrawCounts:Int32Array;_multiDrawStarts:Int32Array;
 };
 const n=b._multiDrawCount,t=b._indirectTexture;
 const data=t.image.data;
 assert.ok(data instanceof Uint32Array&&data.length>=n);
 return {texture:t,packet:[data.slice(0,n),b._multiDrawStarts.slice(0,n),b._multiDrawCounts.slice(0,n)]};
}

for(const width of [128,65536])test(`稀疏街景：原字节偏移、实例顺序、视角切换与细节档（顶点容量 ${width}）`,()=>{
 const count=737;
 const build=()=>{
  const batch=new T.BatchedMesh(count,width,144,material);
  batch.perObjectFrustumCulled=batch.sortObjects=false;
  const a=batch.addGeometry(new T.BoxGeometry()),b=batch.addGeometry(new T.PlaneGeometry(2,2,2,2));
  for(let id=0;id<count;id++){
   batch.addInstance(id%2?a:b);
   batch.setVisibleAt(id,false);
  }
  return batch;
 };
 const stock=build(),fast=build();
 let keep=new Set([0,1,31,32,63,64,255,256,736]);
 drawStream(fast,(_,set)=>{
  for(let i=0;i<count;i++)if(keep.has(i)!==fast.getVisibleAt(i))set(i,keep.has(i));
 });
 function pass(cam:T.Camera,renderer=webgl){
  for(let i=0;i<count;i++)stock.setVisibleAt(i,keep.has(i));
  for(const batch of [stock,fast]){
   if(cam===sun)batch.onBeforeShadow(renderer,scene,eye,cam,batch.geometry,material,group);
   else batch.onBeforeRender(renderer,scene,cam,batch.geometry,material,group);
  }
  const result=read(fast);
  assert.deepEqual(result.packet,read(stock).packet);
  return result.texture;
 }
 const small=pass(eye),version=small.version,first=keep;
 assert.ok(small.image.width*small.image.height<count);
 keep=new Set([3,36,141]);const reflected=pass(glass);
 keep=new Set([0,17,31,732]);const projected=pass(sun);
 assert.notEqual(reflected,small);
 assert.notEqual(projected,small);
 keep=first;assert.equal(pass(eye),small);assert.equal(small.version,version);
 for(const batch of [stock,fast])batch.setGeometryIdAt(31,1);
 assert.equal(pass(eye).version,version); // Ranges change, IDs do not.
 keep=new Set();pass(eye);
 let released=0;
 const dispose=()=>{released++;};
 for(const t of [small,reflected,projected])t.addEventListener('dispose',dispose);
 keep=new Set(Array.from({length:count},(_,i)=>i));
 const grown=pass(eye);assert.notEqual(grown,small);assert.equal(released,1);
 assert.equal(grown.image.width,read(stock).texture.image.width);
 grown.addEventListener('dispose',dispose);
 pass(eye,original); // Non-WebGL clients get the full native stream.
 keep=first;pass(eye);
 fast.dispose();stock.dispose();
 assert.equal(released,4);
});
