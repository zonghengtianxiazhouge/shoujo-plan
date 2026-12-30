import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {frontWindows} from '../src/life3d/walk/shopglass.ts';
import {homeWindows} from '../src/life3d/walk/commute-light.ts';
import type {Daylight} from '../src/life3d/walk/daylight.ts';
import type {Plan} from '../src/life3d/walk/path.ts';

test('窗面裁剪仅作用于镜像；副镜头、列车和失去遮挡证书会使局部缓存失效',()=>{
 const plan={items:[['GlassA',0,0,-5,0],['GlassB',3,0,-5,0]],
  doors:[['GlassB',-.5,0,-5,0,-1.2]]} as Plan;
 const g=new T.PlaneGeometry(1.2,1.4),small=new T.PlaneGeometry(.25,.72);
 const uniforms={frontPlane:{value:new T.Vector4()},frontView:{value:null},frontProject:{value:new T.Matrix4()}};
 const front=frontWindows(plan,new Map([['GlassA',g],['GlassB',small]]),{uniforms} as unknown as Daylight);
 const cam=new T.PerspectiveCamera(58,16/9,.018,740);
 const scene=new T.Scene(),train=new T.Group();
 const carriage=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial());
 carriage.position.z=-5;train.add(carriage);train.visible=false;
 let hooks=0;
 const prior=scene.onBeforeRender=()=>{hooks++;};
 let target:T.WebGLRenderTarget|null=null,viewport:T.Vector4|undefined;
 const passes:(T.Vector4|undefined)[]=[];
 const renderer={
  xr:{},shadowMap:{},autoClear:true,
  state:{buffers:{depth:{setMask(){}}},viewport:(v:T.Vector4)=>{viewport=v;}},
  getRenderTarget:()=>target,
  setRenderTarget:(t:T.WebGLRenderTarget|null)=>{target=t;viewport=undefined;},
  render:(s:T.Scene,eye:T.Camera)=>{
   assert.notEqual(eye,cam);
   s.onBeforeRender(renderer,s,eye,g,carriage.material,train);
   passes.push(viewport);
  },
 } as unknown as T.WebGLRenderer;
 function view(refresh:boolean,mask?:Uint8Array){
  front.view(renderer,scene,cam,refresh,mask,train);
  assert.equal(scene.onBeforeRender,prior);assert.equal(target,null);
  assert.ok(uniforms.frontPlane.value.w>0);assert.equal(hooks,passes.length);
 }
 const hidden=new Uint8Array([0,1]),both=new Uint8Array(2);
 view(true,hidden);
 const matrix=uniforms.frontProject.value.clone(),cropped=passes[0];
 assert.ok(cropped&&cropped.z<512);
 for(const [refresh,mask,visible,x,expect] of [
  [false,hidden,false,0,"reuse"],
  [false,undefined,false,0,"full"], // secondary camera
  [true,both,false,0,"wide"],
  [false,both,true,0,"full"], // train crosses a pane
  [false,both,true,0,"reuse"],
  [true,hidden,true,35,"crop"],
  [false,new Uint8Array(0),true,35,"full"], // truncated worker response
  [true,hidden,false,0,"crop"],
 ] as const){
  const before=passes.length;
  train.visible=visible;carriage.position.x=x;
  view(refresh,mask);
  assert.equal(passes.length,before+Number(expect!=="reuse"));
  const port=passes.at(-1);
  if(expect==="full")assert.equal(port,undefined);
  if(expect==="wide")assert.ok(port&&port.z>cropped.z);
  if(expect==="crop")assert.deepEqual(port,cropped);
  assert.ok(matrix.equals(uniforms.frontProject.value));
 }
 front.dispose();g.dispose();small.dispose();carriage.geometry.dispose();carriage.material.dispose();
});

test('教学楼长立面按最近窗扇取景，实例局部朝向和楼体位置都计入倒影',()=>{
 const root=new T.Group(),geometry=new T.PlaneGeometry(1.36,1.62),glass=new T.MeshStandardMaterial();
 glass.name='CampusGlass';
 const strip=new T.InstancedMesh(geometry,glass,24);
 root.position.set(-5.371,1.54,-77);
 for(let i=0;i<strip.count;i++)strip.setMatrixAt(i,new T.Matrix4().makeRotationY(Math.PI/2).setPosition(0,0,-4*i));
 root.add(strip);root.updateMatrixWorld(true);
 const list=homeWindows(root);
 assert.equal(list.length,1);
 const pane=list[0]!;
 assert.ok(pane.large&&pane.normal.x>.999&&Math.abs(pane.center.x+5.371)<.001);
 const cam=new T.PerspectiveCamera(50,16/9,.018,740);
 cam.position.set(-1.05,1.6,-165);
 cam.lookAt(-5.371,1.6,-165);
 assert.ok(pane.center.distanceTo(cam.position)>17);
 const uniforms={frontPlane:{value:new T.Vector4()},frontView:{value:null},frontProject:{value:new T.Matrix4()}};
 const mirrors=frontWindows({items:[],doors:[]} as unknown as Plan,new Map(),{uniforms} as unknown as Daylight);
 const scene=new T.Scene();
 const renderer={
  xr:{},shadowMap:{},autoClear:true,state:{buffers:{depth:{setMask(){}}}},
  getRenderTarget:()=>null,setRenderTarget(){},render(){}
 } as unknown as T.WebGLRenderer;
 mirrors.view(renderer,scene,cam,true,undefined,undefined,list);
 assert.ok(uniforms.frontPlane.value.w>.9&&uniforms.frontPlane.value.x>.999);
 assert.ok(uniforms.frontView.value);
 mirrors.dispose();strip.dispose();geometry.dispose();glass.dispose();
});
