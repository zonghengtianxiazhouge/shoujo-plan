import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {WebGLObjects} from 'three/src/renderers/webgl/WebGLObjects.js';
import {WebGLShadowMap} from 'three/src/renderers/webgl/WebGLShadowMap.js';
import {streetInstances} from '../src/life3d/walk/street-instances.ts';
import {finishStreet} from '../src/life3d/walk/commute-light.ts';
import {interiors} from '../src/life3d/walk/commute-layout.ts';
import type {Daylight} from '../src/life3d/walk/daylight.ts';

// One renderer's frame number for the eye AND the shadow. Record actual
// instance rows seen by Three's upload cache, before either list is drawn.
function setup(){
 const scene=new T.Scene(),root=new T.Group(),light=new T.DirectionalLight();
 const eye=new T.OrthographicCamera(-1,1,1,-1,.01,36),view=new T.Frustum();
 light.castShadow=true;
 Object.assign(light.shadow.camera,{left:-1,right:1,top:1,bottom:-1,near:.01,far:36});
 light.shadow.camera.updateProjectionMatrix();
 const material=new T.MeshStandardMaterial({name:'CampusLeaf',side:T.DoubleSide,alphaTest:.32,map:new T.Texture()});
 const geometry=new T.BoxGeometry(.7,.4,.9),mesh=new T.InstancedMesh(geometry,material,4);
 mesh.name='YardZelkovaLeaves1';
 for(const [i,x] of [-8,-4,0,5].entries()){
  const matrix=new T.Matrix4().makeRotationY(.52).scale(new T.Vector3(1,1.22,1.07));
  mesh.setMatrixAt(i,matrix.setPosition(x,0,-6));
 }
 root.add(mesh);root.position.x=1;
 scene.add(root,light,light.target);
 const day={uniforms:{wet:{value:0}}} as unknown as Daylight;
 finishStreet(root,interiors,day,{value:0},{value:new T.Vector3(0,1,0)});
 const instances=streetInstances(scene);
 instances.include('ultra-yards.glb',root);
 const frame={frame:0},buffers=new Map<T.BufferAttribute,number[]>(),draws:number[][]=[];
 type Args=ConstructorParameters<typeof WebGLObjects>;
 const objects=new WebGLObjects({} as WebGLRenderingContext,
  {get:(o:T.Mesh)=>o.geometry,update(){}} as unknown as Args[1],
  {update:(a:T.BufferAttribute)=>buffers.set(a,Array.from(a.array)),
   remove:(a:T.BufferAttribute)=>buffers.delete(a)} as unknown as Args[2],
  {releaseStatesOfObject(){}} as unknown as Args[3],{render:frame} as Args[4]);
 function positions(o:T.InstancedMesh){
  const rows=buffers.get(o.instanceMatrix)!;
  return Array.from({length:o.count},(_,i)=>rows[i*16+12]!);
 }
 const render={
  shadowMap:{type:T.PCFShadowMap},info:{render:frame},
  getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,setRenderTarget(){},getRenderTarget:()=>null,clear(){},
  state:{setBlending(){},setScissorTest(){},viewport(){},
   buffers:{depth:{getReversed:()=>false,setTest(){}},color:{setClear(){}}}},
  renderBufferDirect(_cam:T.Camera,_scene:unknown,g:T.BufferGeometry,m:T.MeshDepthMaterial,o:T.InstancedMesh){
   assert.equal(g,geometry);assert.equal(o.material,material);
   assert.ok(o.matrixWorld.equals(mesh.matrixWorld));
   assert.equal(m.map,material.map);assert.equal(m.side,T.DoubleSide);
   assert.equal(m.alphaTest,material.alphaToCoverage?.5:material.alphaTest);
   draws.push(positions(o));
  }
 } as unknown as T.WebGLRenderer;
 type ShadowArgs=ConstructorParameters<typeof WebGLShadowMap>;
 const sun=new WebGLShadowMap(render,objects,{maxTextureSize:1024} as ShadowArgs[2]);
 sun.enabled=true;sun.type=T.PCFShadowMap;
 const raw=mesh.instanceMatrix.array;
 function draw(x:number,s:number){
  eye.position.x=x;
  light.position.set(s,0,12);light.target.position.set(s,0,-6);
  scene.updateMatrixWorld();eye.updateMatrixWorld();draws.length=0;
  view.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse));
  scene.onBeforeRender(render,scene,eye,geometry,material,root);
  frame.frame++;
  const submitted:T.InstancedMesh[]=[];
  scene.traverseVisible(o=>{
   if(o instanceof T.InstancedMesh&&o.intersectsFrustum(view)){objects.update(o);submitted.push(o);}
  });
  sun.render([light],scene,eye);
  const colour=submitted.map(positions);
  scene.onAfterRender(render,scene,eye,geometry,material,root);
  assert.equal(mesh.count,4);assert.equal(mesh.instanceMatrix.array,raw);
  return {colour,shadows:draws.slice()};
 }
 return {mesh,material,root,day,draw,dispose(){
  instances.dispose();objects.dispose();light.dispose();geometry.dispose();mesh.dispose();
  assert.equal(buffers.size,0);
  material.map!.dispose();material.dispose();
 }};
}

test('树冠在同一帧给眼睛和太阳上传不同实例，镜头外的树仍投原来的叶形阴影',t=>{
 const f=setup();t.after(f.dispose);
 assert.ok(f.material.alphaToCoverage);
 assert.deepEqual(f.draw(-7,6),{colour:[[-8]],shadows:[[5]]});
 f.day.uniforms.wet.value=1;
 assert.deepEqual(f.draw(6,-3),{colour:[[5]],shadows:[[-4]]});
 assert.deepEqual(f.draw(12,-7),{colour:[],shadows:[[-8]]});
 assert.deepEqual(f.draw(1,15),{colour:[[0]],shadows:[]});
 assert.equal(f.root.clone().children.length,1);
 f.root.visible=false;
 assert.deepEqual(f.draw(1,6),{colour:[],shadows:[]});
 f.root.visible=true;
 assert.deepEqual(f.draw(-3,1),{colour:[[-4]],shadows:[[0]]});
});

test('树叶变透明、变形或改用动态矩阵时，视图和日影均回到完整原件',t=>{
 const f=setup();t.after(f.dispose);
 const rows=[[-8,-4,0,5]],full={colour:rows,shadows:rows};
 f.material.transparent=true;assert.deepEqual(f.draw(-7,6),full);
 f.material.transparent=false;
 f.material.defines!.STREET_GRAIN=1;assert.deepEqual(f.draw(-7,6),full);
 delete f.material.defines!.STREET_GRAIN;
 f.mesh.instanceMatrix.needsUpdate=true;assert.deepEqual(f.draw(-7,6),full);
});
