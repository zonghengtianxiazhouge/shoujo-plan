import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {solidPanels} from '../src/life3d/walk/sight.ts';
import {installShadowCover} from '../src/life3d/walk/shadow-cover.ts';
import {openWindow,windowCover} from '../src/life3d/walk/window-cover.ts';
import {focusWindow,windowRegion} from '../src/life3d/walk/window-region.ts';
import {frontWindows} from '../src/life3d/walk/shopglass.ts';
import type {Plan} from '../src/life3d/walk/path.ts';
import type {Daylight} from '../src/life3d/walk/daylight.ts';

const box=(x:number,y:number,z:number,size=.1)=>new T.Box3().setFromCenterAndSize(
 new T.Vector3(x,y,z),new T.Vector3(size,size,size));
const frustum=(cam:T.Camera)=>new T.Frustum().setFromProjectionMatrix(
 new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));

test('窗面全部在墙后时不交镜像；遮挡失效后的同一机位不能复用未画的倒影',()=>{
 const plan={items:[['GlassA',0,0,-3,0]],doors:[]} as unknown as Plan;
 const shape=new T.PlaneGeometry(2,2);
 shape.setAttribute('_surface',new T.Float32BufferAttribute([0,0,0,0],1));
 const uniforms={frontPlane:{value:new T.Vector4()},frontProject:{value:new T.Matrix4()},frontView:{value:null}};
 const windows=frontWindows(plan,new Map([['GlassA',shape]]),{uniforms} as unknown as Daylight);
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(50,1,.01,100);
 let draws=0;
 const render={
  xr:{enabled:false},shadowMap:{autoUpdate:true},state:{buffers:{depth:{setMask(){}}}},
  getRenderTarget(){return null;},setRenderTarget(){},autoClear:true,render(){draws++;},
 } as unknown as T.WebGLRenderer;
 try{
  windows.view(render,scene,cam,true,new Uint8Array([1]));
  assert.equal(draws,0);assert.equal(uniforms.frontPlane.value.w,0);
  windows.view(render,scene,cam,false,new Uint8Array([0]));
  assert.equal(draws,1);assert.ok(uniforms.frontPlane.value.w>0);
  windows.view(render,scene,cam,true,undefined);
  assert.equal(draws,2);
 }finally{windows.dispose();shape.dispose();}
});

function setup(){
 const scene=new T.Scene(),light=new T.DirectionalLight();
 const g=new T.BufferGeometry().setIndex([0,1,2,0,2,3]);
 g.setAttribute('position',new T.Float32BufferAttribute([-4,-2,-6,4,-2,-6,4,2,-6,-4,2,-6],3));
 g.setAttribute('_surface',new T.Float32BufferAttribute([0,0,0,0],1));
 const wing=new T.Mesh(g,new T.MeshLambertMaterial({side:T.DoubleSide}));
 wing.name='schoolWing';wing.layers.mask=7;wing.castShadow=true;wing.matrixWorldAutoUpdate=false;
 scene.add(wing);installShadowCover(scene,light,solidPanels);
 const main=new T.PerspectiveCamera(77,16/9,.025,200),eye=main.clone();
 main.position.z=-.5;main.updateMatrixWorld();
 function open(panes:T.Box3[],width=1024,height=576){
  eye.updateProjectionMatrix();eye.updateMatrixWorld();
  const original=eye.projectionMatrix.clone();
  const rect=windowRegion(panes,new T.Matrix4().multiplyMatrices(original,eye.matrixWorldInverse),width,height);
  if(rect)focusWindow(eye,width,height,rect);
  return openWindow(scene,main,frustum(main),eye,original,panes,width,height);
 }
 return {scene,main,eye,wing,open};
}

test('倒影只剔除窗内所有可采样射线都被实墙遮住的物体，并限定在实际镜头和裁剪视锥',()=>{
 const {main,eye,open}=setup();
 const close=open([box(0,0,-2,.4)]);
 try{
  const filter=windowCover(eye)!;
  assert.ok(filter);
  assert.equal(filter.hides(box(0,0,-7)),true);
  assert.equal(filter.hides(box(0,0,-5)),false);
  assert.equal(filter.hides(box(0,0,-7,2)),false);
  assert.equal(filter.covers(new T.Sphere(new T.Vector3(0,0,-8),1)),true);
  assert.equal(filter.covers(new T.Sphere(new T.Vector3(0,0,-7),.8)),false);
  assert.equal(windowCover(main),undefined);
  assert.equal(windowCover(eye.clone()),undefined);
  const view=frustum(eye);
  assert.equal(windowCover(view),filter);
  view.planes[4]!.constant+=.00001;
  assert.equal(windowCover(view),undefined);
 }finally{close();}
 assert.equal(windowCover(eye),undefined);
 assert.equal(windowCover(frustum(eye)),undefined);
});

test('多块玻璃、贴边采样和双线性邻点越过墙顶时，保留仍可能露出的树冠',()=>{
 const {eye,open}=setup();
 // Wall top is at slope 1.96/6. Only the second pane sees past it.
 for(const panes of [[box(0,0,-2),box(0,.9,-2)],[box(0,.63,-2,.01)]]){
  const close=open(panes);
  try{
   const filter=windowCover(eye)!;
   assert.ok(filter);
   assert.equal(filter.hides(box(0,4,-10)),false);
   assert.equal(filter.hides(box(0,3.2,-10,.4)),false);
   assert.equal(filter.hides(box(0,1,-10)),true);
   assert.equal(filter.covers(new T.Sphere(new T.Vector3(0,3,-10),.15)),false);
  }finally{close();}
 }
});

test('眼平面、近裁剪、材质替换、透明或未投递的墙均不能充当窗内遮挡物',()=>{
 const {scene,eye,wing,open}=setup();
 const check=(pane=box(0,0,-2))=>{
  const close=open([pane]);
  try{assert.equal(windowCover(eye),undefined);}finally{close();}
 };
 check(box(0,0,0));
 eye.near=6;check();eye.near=.025;
 scene.overrideMaterial=new T.MeshBasicMaterial();check();scene.overrideMaterial=null;
 wing.material.transparent=true;check();wing.material.transparent=false;
 wing.visible=false;check();wing.visible=true;
 wing.material.depthWrite=false;check();wing.material.depthWrite=true;
 wing.intersectsFrustum=()=>false;check();
});
