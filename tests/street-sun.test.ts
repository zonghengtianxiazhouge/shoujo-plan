import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {WebGLShadowMap} from "three/src/renderers/webgl/WebGLShadowMap.js";
import {StreetSun} from "../src/life3d/walk/street-sun.ts";

// Exercise Three's actual traversal, including layer selection, the shadow
// camera, clearing and sorting. Represent the depth buffer by a few integer
// samples so a stale dynamic shadow, wrong binding or old epoch is observable.
function setup(){
 const scene=new T.Scene(),eye=new T.PerspectiveCamera(),light=new T.DirectionalLight();
 const canvas=new EventTarget(),frame={frame:0},draws:string[]=[],copies:string[]=[];
 const buffers=new Map<T.Texture,number[]>();
 let target:T.WebGLRenderTarget|null=null,released=0,revision=0;
 const current=()=>buffers.get(target!.depthTexture!)!;
 const renderer={
  info:{render:frame},domElement:canvas,shadowMap:{type:T.PCFShadowMap},
  getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
  setRenderTarget(t:T.WebGLRenderTarget|null){target=t;},getRenderTarget:()=>target,
  initRenderTarget(t:T.WebGLRenderTarget){
   assert.equal(t.width,light.shadow.mapSize.x);assert.equal(t.height,light.shadow.mapSize.y);
   t.addEventListener("dispose",()=>{released++;});
  },
  clear(){buffers.set(target!.depthTexture!,[100,100,100,100]);},
  state:{setBlending(){},setScissorTest(){},viewport(){},
   buffers:{depth:{getReversed:()=>false,setTest(){}},color:{setClear(){}}}},
  copyTextureToTexture(from:T.Texture,to:T.Texture){
   copies.push(from===light.shadow.map!.depthTexture?"save":"load");
   buffers.set(to,[...buffers.get(from)!]);target=null;
  },
  renderBufferDirect(_cam:T.Camera,_scene:unknown,_g:T.BufferGeometry,_m:T.Material,mesh:T.Mesh){
   assert.equal(target,light.shadow.map);
   draws.push(mesh.name);
   const d=current(),i=mesh.userData.cell as number;
   d[i]=Math.min(d[i]!,mesh.userData.depth);
  },
 } as unknown as T.WebGLRenderer;
 type Args=ConstructorParameters<typeof WebGLShadowMap>;
 const shadow=new WebGLShadowMap(renderer,{update:(object:T.Mesh)=>object.geometry} as Args[1],{maxTextureSize:4096} as Args[2]);
 shadow.enabled=true;
 const prefix=new StreetSun(renderer,light);
 const mat=new T.MeshLambertMaterial({side:T.DoubleSide});
 function batch(name:string,cell:number,depth:number){
  const b=new T.BatchedMesh(1,24,36,mat);
  b.addInstance(b.addGeometry(new T.BoxGeometry()));
  b.name=name;b.castShadow=true;b.userData={cell,depth};
  b.customDepthMaterial=new T.MeshDepthMaterial();
  return b;
 }
 const a=batch("a",0,30),b=batch("b",1,40),c=batch("c",2,50);
 b.layers.enable(1);c.layers.enable(1);c.layers.enable(2);
 prefix.install(a,b,c,()=>revision);
 const actor=batch("actor",3,5);actor.frustumCulled=false;
 scene.add(prefix,light,light.target,actor);
 light.position.set(12,30,-15);
 function run(x=0){
  draws.length=copies.length=0;
  prefix.focusAt(x,0,0);
  scene.updateMatrixWorld();frame.frame++;
  shadow.render([light],scene,eye);
  assert.equal(target,null);
  return {pixels:buffers.get(light.shadow.map!.depthTexture!),draws:draws.join(""),copies:copies.join("")};
 }
 return {run,actor,a,b,c,eye,light,prefix,canvas,scene,change:()=>revision++,released:()=>released};
}

test("人物仍在同一灯光格内行走时，不白复制整张日光深度",()=>{
 const {run,prefix}=setup();
 try{
  for(const x of [0,.008,.016,.024])assert.equal(run(x).copies,"");
  assert.equal(run(.024).copies,"save");
  assert.equal(run(.024).copies,"load");
 }finally{prefix.dispose();}
});

test("日光只复用相同三批的深度，演员仍逐次覆盖或离开，反射和眼睛不借光源裁剪",()=>{
 const {run,actor,a,eye,prefix}=setup();
 try{
  assert.deepEqual(run(),{pixels:[30,40,50,5],draws:"abcactor",copies:""});
  actor.userData.cell=1;
  assert.deepEqual(run(),{pixels:[30,5,50,100],draws:"abcactor",copies:"save"});
  actor.userData.cell=3;
  assert.deepEqual(run(),{pixels:[30,40,50,5],draws:"actor",copies:"load"});
  assert.ok(a.intersectsFrustum(new T.Frustum()));
  actor.visible=false;eye.layers.enable(3);
  assert.deepEqual(run(),{pixels:[30,40,50,100],draws:"",copies:"load"});
  eye.layers.set(1);
  assert.deepEqual(run(),{pixels:[100,40,50,100],draws:"bc",copies:""});
 }finally{prefix.dispose();}
});

test("实际日光矩阵、投影、质量、换模、上下文和投影顺序改变时不得借旧图",()=>{
 const {run,a,b,c,light,prefix,canvas,change,released,scene}=setup();
 try{
  const stable=()=>{
   assert.equal(run().copies,"save");assert.equal(run().copies,"load");
  };
  run();stable();
  light.position.x+=.001;assert.equal(run().copies,"");stable();
  light.shadow.camera.left-=1;light.shadow.camera.updateProjectionMatrix();
  assert.equal(run().copies,"");stable();
  change();c.userData.depth=77;assert.equal(run().pixels![2],77);stable();
  light.shadow.mapSize.set(2048,2048);
  assert.equal(run().copies,"");assert.equal(released(),1);stable();
  canvas.dispatchEvent(new Event("webglcontextlost"));
  assert.equal(released(),2);assert.equal(run().copies,"");stable();
  b.visible=false;
  assert.deepEqual(run(),{pixels:[30,100,77,5],draws:"acactor",copies:""});
  b.visible=true;
  a.customDepthMaterial!.onBeforeCompile=()=>{};
  assert.equal(run().draws,"abcactor");
  a.customDepthMaterial!.onBeforeCompile=T.Material.prototype.onBeforeCompile;
  scene.remove(prefix);scene.add(prefix);
  assert.equal(run().draws,"actorabc");
 }finally{prefix.dispose();}
 assert.equal(released(),3);
});
