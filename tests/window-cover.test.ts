import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {solidPanels} from '../src/life3d/walk/sight.ts';
import {installShadowCover} from '../src/life3d/walk/shadow-cover.ts';
import {openWindow,windowCover} from '../src/life3d/walk/window-cover.ts';
import {windowProfiles} from '../src/life3d/walk/window-profile.ts';
import {focusWindow,windowRegion} from '../src/life3d/walk/window-region.ts';
import {frontWindows} from '../src/life3d/walk/shopglass.ts';
import {addRibbon} from '../src/life3d/walk/static-ribbons.ts';
import {streetscape} from '../src/life3d/walk/grove.ts';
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

function setup(ceilingFront?:number){
 const scene=new T.Scene(),light=new T.DirectionalLight();
 const vertices=[-4,-2,-6,4,-2,-6,4,2,-6,-4,2,-6],indices=[0,1,2,0,2,3];
 if(ceilingFront!==undefined){
  vertices.push(-4,2,-10,4,2,-10,4,2,ceilingFront,-4,2,ceilingFront);
  indices.push(4,5,6,4,6,7);
 }
 const g=new T.BufferGeometry().setIndex(indices);
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 g.setAttribute('_surface',new T.Float32BufferAttribute(new Float32Array(vertices.length/3),1));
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

test('只有整条越墙缝隙都被实际顶板挡住时才收紧倒影视野；裁掉顶板即恢复',()=>{
 const panes=[box(0,0,-2),box(0,.9,-2)];
 for(const [front,near,height,closed] of [[-3,.025,576,true],[-5,.025,576,false],[-3,5,576,false],[-3,.025,24,false]] as const){
  const {eye,open}=setup(front);
  eye.near=near;
  const close=open(panes,1024,height);
  try{
   const filter=windowCover(eye)!;
   assert.equal(filter.hides(box(0,4,-10)),closed);
   assert.equal(filter.covers(new T.Sphere(new T.Vector3(0,4,-10),.25)),closed);
   assert.equal(filter.hides(box(0,1.8,-4)),false);
   assert.equal(filter.hides(box(0,1,-10)),true);
  }finally{close();}
 }
});

test('窗面裁掉整段和道路两端，不影响同一视锥的后续绘制或共用索引',()=>{
 const {scene,eye,open}=setup(-3),g=new T.BufferGeometry();
 const span=384*3,indices=new Uint16Array(12*span);
 for(let i=0;i<indices.length;i++)indices[i]=(Math.floor(i/span)===2?3:0)+i%3;
 g.setIndex(new T.BufferAttribute(indices,1));
 g.setAttribute('position',new T.Float32BufferAttribute([
  -.1,4,-10,.1,4,-10,0,4.1,-10, -.1,1,-4,.1,1,-4,0,1.1,-4,
 ],3));
 const bank=new T.Mesh(g,new T.MeshLambertMaterial());
 bank.name='roadBank0';bank.matrixAutoUpdate=bank.matrixWorldAutoUpdate=false;
 const town=new T.Scene(),render={} as T.WebGLRenderer,group=new T.Group();
 assert.ok(addRibbon(town,bank));
 const other=town.children[1]!;
 assert.ok(other instanceof T.Mesh);
 function draw(){
  bank.onBeforeRender(render,scene,eye,g,bank.material,group);
  const range={...g.drawRange};
  bank.onAfterRender(render,scene,eye,g,bank.material,group);
  return range;
 }
 const close=open([box(0,0,-2),box(0,.9,-2)]);
 const view=frustum(eye);
 try{
  assert.ok(bank.intersectsFrustum(view)&&!other.intersectsFrustum(view));
  assert.deepEqual(draw(),{start:2*span,count:span});
 }finally{close();}
 assert.ok(other.intersectsFrustum(view));
 assert.deepEqual(draw(),{start:0,count:6*span});
 assert.deepEqual(g.drawRange,{start:0,count:Infinity});
});

test('旋转实例按实测轮廓剔除；未扫完、斜面移动、风摆和切换精细度都保留可能露出的顶点',()=>{
 const n=8190;
 function shape(tip:number,tag=4){
  const g=new T.BufferGeometry(),p=new Float32Array(n*3),finish=new Float32Array(n);
  for(let i=0;i<n;i++){
   p[i*3]=i%2?2:-2;p[i*3+1]=1;p[i*3+2]=i%3?-4:-.15;
  }
  p[p.length-1]=tip;finish[n-1]=tag;
  g.setIndex(Array.from({length:n},(_,i)=>i));
  g.setAttribute('position',new T.BufferAttribute(p,3));
  g.setAttribute('_surface',new T.BufferAttribute(finish,1));
  return g;
 }
 const yaw=.73,closed=shape(-.15),wind=shape(-.15,29);
 const plan={items:[['crown',10,3,-5,yaw],['wind',10,3,-5,yaw]]} as Plan;
 const shapes=new Map([['crown',closed],['mid_crown',shape(.2)],['wind',wind],['mid_wind',wind]]);
 const scene=new T.Scene(),mat=new T.MeshLambertMaterial(),town=streetscape(scene,plan,shapes,mat,mat);
 town.update(10,-5);
 const mesh=scene.getObjectByName('blossoms') as T.BatchedMesh;
 const main=new T.PerspectiveCamera(60,1,.1,50),eye=main.clone();
 function draw(){
  mesh.onBeforeRender({} as T.WebGLRenderer,scene,eye,mesh.geometry,mat,new T.Group());
  return [mesh.getVisibleAt(0),mesh.getVisibleAt(1)];
 }
 function mirror(angle=yaw,shift=0){
  eye.rotation.y=Math.PI+angle;
  eye.position.set(10,3,-5).addScaledVector(new T.Vector3(Math.sin(angle),0,Math.cos(angle)),-eye.near-shift);
  eye.updateMatrixWorld();
  // No shell in this scene. Only the mirror's own clip plane is used.
  const close=openWindow(scene,main,frustum(main),eye,eye.projectionMatrix,[],1024,576);
  try{return draw();}finally{close();}
 }
 assert.deepEqual(mirror(),[true,true]);
 for(let i=0;i<16;i++)mirror();
 assert.deepEqual(mirror(),[false,true]);
 assert.deepEqual(draw(),[true,true]);
 scene.overrideMaterial=new T.MeshBasicMaterial();
 assert.deepEqual(mirror(),[true,true]);
 scene.overrideMaterial=null;mat.displacementMap=new T.Texture();
 assert.deepEqual(mirror(),[true,true]);
 mat.displacementMap=null;
 assert.deepEqual(mirror(yaw,.25),[true,true]);
 assert.deepEqual(mirror(yaw+.09),[true,true]);
 assert.deepEqual(mirror(),[false,true]);
 town.update(40,-5);
 for(let i=0;i<9;i++)assert.deepEqual(mirror(),[true,true]);
});

test("倒影轮廓在空闲片继续测量；忙时照绘、换裁切面重算、销毁时撤销",t=>{
 const callbacks=new Map<number,IdleRequestCallback>();
 const before=Object.getOwnPropertyDescriptors(globalThis);
 let id=0;
 Object.assign(globalThis,{
  requestIdleCallback:(callback:IdleRequestCallback)=>{callbacks.set(++id,callback);return id;},
  cancelIdleCallback:(n:number)=>callbacks.delete(n),
 });
 t.after(()=>{
  for(const name of ["requestIdleCallback","cancelIdleCallback"]){
   if(before[name])Object.defineProperty(globalThis,name,before[name]);
   else Reflect.deleteProperty(globalThis,name);
  }
 });
 t.mock.method(performance,"now",()=>0);
 const n=8190;
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute(new Float32Array(n*3),3));
 g.setAttribute("_surface",new T.Float32BufferAttribute(new Float32Array(n),1));
 const mesh=new T.BatchedMesh(1,n,0),level=mesh.addGeometry(g);
 const p={id:mesh.addInstance(level),level,bounds:new T.Sphere(new T.Vector3(),1)};
 const near=new T.Plane(new T.Vector3(0,0,1),-.6);
 const profile=windowProfiles(mesh)!;
 function draw(){profile.begin();return profile.outside(p,near);}
 function pump(ms:number){
  assert.equal(callbacks.size,1);
  const task=callbacks.get(id)!;
  callbacks.delete(id);
  task({timeRemaining:()=>ms,didTimeout:false});
 }
 assert.equal(draw(),false);pump(0);
 assert.equal(draw(),false);pump(4);
 assert.equal(draw(),true);
 near.constant=.01;assert.equal(draw(),false);
 near.normal.set(1,0,0);near.constant=-.6;
 assert.equal(draw(),false);assert.equal(callbacks.size,1);
 mesh.dispose();assert.equal(callbacks.size,0);
 g.dispose();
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
