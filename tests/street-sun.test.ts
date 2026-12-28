import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {WebGLShadowMap} from "three/src/renderers/webgl/WebGLShadowMap.js";
import {StreetSun} from "../src/life3d/walk/street-sun.ts";
import {staticLots} from "../src/life3d/walk/static-lots.ts";
import {installShadowCover} from "../src/life3d/walk/shadow-cover.ts";
import {nearCover} from "../src/life3d/walk/occlusion.ts";
import {solidPanels} from "../src/life3d/walk/sight.ts";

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
  const route=[0,.008,.016,.024,.024,.024,.016,.008,0,0,0];
  const events=route.map((x,i)=>{
   if(i===6)prefix.fixedChanged();
   return run(x).copies;
  });
  assert.deepEqual(events,["","","","","save","load","","","","save","load"]);
 }finally{prefix.dispose();}
});

test("日光只复用相同三批的深度，演员仍逐次覆盖或离开，反射和眼睛不借光源裁剪",()=>{
 const {run,actor,a,eye,prefix}=setup();
 try{
  assert.deepEqual(run(),{pixels:[30,40,50,5],draws:"abcactor",copies:""});
  for(const [i,cell] of [1,3,0,2,1,3].entries()){
   actor.userData.cell=cell;
   const pixels=[30,40,50,100];pixels[cell]=5;
   assert.deepEqual(run(),{pixels,draws:i?"actor":"abcactor",copies:i?"load":"save"});
  }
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
  const edits:[string,()=>void,number,number][]=[
   ["initial",()=>{},50,0],
   ["view",()=>{light.position.x+=.001;},50,0],
   ["projection",()=>{light.shadow.camera.left-=1;light.shadow.camera.updateProjectionMatrix();},50,0],
   ["geometry",()=>{change();c.userData.depth=77;},77,0],
   ["quality",()=>{light.shadow.mapSize.set(2048,2048);},77,1],
   ["context",()=>{canvas.dispatchEvent(new Event("webglcontextlost"));},77,2],
  ];
  for(const [name,edit,depth,freed] of edits){
   edit();
   const frames=[run(),run(),run()];
   assert.deepEqual(frames.map(f=>f.copies),["","save","load"],name);
   for(const f of frames)assert.equal(f.pixels![2],depth,name);
   assert.equal(released(),freed,name);
  }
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

function placement(name:string,cell=0,depth=19){
 const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial({side:T.DoubleSide}));
 mesh.name=name;mesh.userData={cell,depth};mesh.layers.mask=7;
 mesh.castShadow=mesh.receiveShadow=true;
 mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
 return mesh;
}

test("日光复用固定件和成批课桌，跨过距离门槛、借还街景时重新取样，近灯仍逐件选择",()=>{
 const {run,prefix,scene,a,b,c,eye}=setup();
 try{
  const lots=staticLots(),bench=placement("bench");
  const source=new T.InstancedMesh(bench.geometry,bench.material,2);
  source.name="classDesk";source.layers.mask=7;source.castShadow=source.receiveShadow=true;
  source.matrixAutoUpdate=source.matrixWorldAutoUpdate=false;
  const gate=lots.collect(source)!;
  const first=scene.children.length;
  scene.add(bench);lots.install(scene);
  const desks=scene.getObjectByName("townFittings")!;
  desks.userData={cell:1,depth:12};
  prefix.includeFixed(scene.children.slice(first));
  const warm=[run(),run(),run()];
  for(const frame of warm)assert.deepEqual(frame.pixels,[19,12,50,5]);
  assert.deepEqual(warm.map(f=>f.copies),["","save","load"]);
  assert.equal(warm.at(-1)!.draws,"actor");
  assert.equal(bench.parent?.visible,true);
  eye.layers.set(2);
  assert.deepEqual(run(),{pixels:[19,12,50,100],draws:"benchtownFittingsc",copies:""});
  eye.layers.set(0);
  gate.visible=false;prefix.fixedChanged();
  const changed=[run(.008),run(.008),run(.008)];
  assert.deepEqual(changed[0],{pixels:[19,40,50,5],draws:"abbenchcactor",copies:""});
  assert.deepEqual(changed.map(f=>f.copies),["","save","load"]);
  assert.deepEqual(changed[2]!.pixels,changed[0]!.pixels);
  new T.Group().add(a,b,c); // The visit borrows only the three batches.
  assert.equal(run(.008).draws,"benchactor");
  prefix.install(a,b,c,()=>0);
  assert.equal(run(.008).copies,"");
  gate.visible=true;bench.visible=false;prefix.fixedChanged();
  assert.equal(run(.008).copies,"save");
  assert.deepEqual(run(.008),{pixels:[30,12,50,5],draws:"actor",copies:"load"});
  bench.material.alphaTest=.1;
  assert.equal(run(.008).copies,"");
 }finally{prefix.dispose();}
});

test("校舍不能证明遮挡时重画桌椅，动态投影、替换牌、形变件和子树不写入副本",()=>{
 const {run,prefix,scene,light}=setup();
 try{
  const bench=placement("bench"),wing=placement("schoolWing",0,11),near=nearCover();
  const roof=[-8,0,-7,8,0,-7,8,0,7,-8,0,7];
  wing.geometry.setIndex([0,1,2,0,2,3]).setAttribute("position",new T.Float32BufferAttribute(roof,3));
  for(const mesh of [bench,wing]){
   const g=mesh.geometry;
   g.setAttribute("_surface",new T.Float32BufferAttribute(new Float32Array(g.attributes.position!.count),1));
  }
  wing.matrixWorld.makeTranslation(0,3,0);
  near.add(bench);
  const sign=placement("railNoteApproach"),fan=placement("classFan"),linen=placement("linen"),
   parent=placement("frame"),child=placement("clock");
  fan.matrixAutoUpdate=fan.matrixWorldAutoUpdate=true;
  linen.geometry.morphAttributes.position=[linen.geometry.attributes.position!];
  parent.add(child);
  const pieces=[wing,bench,sign,fan,linen,parent];
  for(const m of [sign,fan,linen,parent,child])m.userData={cell:3,depth:17};
  scene.add(...pieces);prefix.includeFixed(pieces);
  installShadowCover(scene,light,solidPanels);
  for(const covered of [true,false,true]){
   wing.castShadow=covered;
   const cold=run(),saved=run(),cached=run();
   assert.equal(cold.draws.includes("bench"),!covered);
   assert.deepEqual([saved.copies,cached.copies],["save","load"]);
   assert.deepEqual(cached.pixels,[covered?11:19,40,50,5]);
   assert.deepEqual(cached.pixels,cold.pixels);
   if(covered)assert.equal(cached.draws,"actorschoolWingrailNoteApproachclassFanlinenframeclock");
  }
 }finally{prefix.dispose();}
});
