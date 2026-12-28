import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {solidPanels} from '../src/life3d/walk/sight.ts';
import {nearCover} from '../src/life3d/walk/occlusion.ts';
import {installShadowCover,shadowCover} from '../src/life3d/walk/shadow-cover.ts';
import {WorkLight} from '../src/life3d/walk/pool.ts';

function school(wall=false){
 const scene=new T.Scene(),light=new T.DirectionalLight();
 const g=new T.BufferGeometry().setIndex([0,1,2,0,2,3]);
 g.setAttribute('_surface',new T.Float32BufferAttribute([0,0,0,0],1));
 g.setAttribute('position',new T.Float32BufferAttribute(wall?
  [0,-2,-7,0,3,-7,0,3,7,0,-2,7]:[-8,0,-7,8,0,-7,8,0,7,-8,0,7],3));
 const wing=new T.Mesh(g,new T.MeshLambertMaterial({side:T.DoubleSide}));
 wing.name='schoolWing';wing.position.set(12,3,-24);wing.layers.mask=7;wing.castShadow=true;
 scene.add(wing,light,light.target);
 scene.updateMatrixWorld(true);wing.matrixAutoUpdate=wing.matrixWorldAutoUpdate=false;
 nearCover().add(wing);
 installShadowCover(scene,light,solidPanels);
 const camera=light.shadow.camera,view=light.shadow.getFrustum();
 function sun(x:number,near=.5){
  light.target.position.set(12,1,-24);
  light.position.set(12+x,16,-24);scene.updateMatrixWorld(true);
  Object.assign(camera,{left:-20,right:20,top:20,bottom:-20,near,far:70});
  camera.updateProjectionMatrix();light.shadow.updateMatrices(light);
 }
 return {scene,wing,camera,view,sun};
}
const box=(x:number,y:number)=>new T.Box3().setFromCenterAndSize(new T.Vector3(12+x,y,-24),new T.Vector3(.5,.5,.5));

test('太阳使用实时投影，整个盒子都落在原屋顶内且遮挡面未被近裁剪才剔除',()=>{
 const {camera,view,sun}=school(),centre=box(0,1),edge=box(5.6,1);
 // Mirror the sun direction as well as the test box. The falling edge
 // projects a lower corner off the roof even when its centre is covered.
 for(const sign of [1,-1,1]){
  sun(sign*15);
  assert.equal(shadowCover(camera)?.hides(centre),true);
  assert.equal(shadowCover(view)?.hides(edge),sign<0);
  assert.equal(shadowCover(view)?.hides(box(-5.6,1)),sign>0);
  assert.equal(shadowCover(view)?.hides(box(0,2.75)),false);
  assert.equal(shadowCover(view.clone()),undefined);
  assert.equal(shadowCover(camera.clone()),undefined);
 }
 sun(15,19.5);
 assert.ok(view.intersectsBox(centre));
 assert.equal(shadowCover(camera)?.hides(centre),false);
});

test('校舍停画、换层、单面、裁段、改变姿态或视锥不相交时恢复原投影',()=>{
 const {wing,camera,sun}=school();sun(15);
 const original=wing.intersectsFrustum;
 const hazards:Record<string,(bad:boolean)=>void>={
  missing:bad=>{wing.visible=!bad;}, disabled:bad=>{wing.castShadow=!bad;},
  layer:bad=>{wing.layers.mask=bad?3:7;},
  side:bad=>{wing.material.shadowSide=bad?T.FrontSide:null;},
  partial:bad=>wing.geometry.setDrawRange(0,bad?3:Infinity),
  reflected:bad=>{wing.matrixWorld.elements[0]=bad?-1:1;},
  culled:bad=>{wing.intersectsFrustum=bad?()=>false:original;},
 };
 for(const [label,change] of Object.entries(hazards)){
  assert.ok(shadowCover(camera),label+" before");
  change(true);
  assert.equal(shadowCover(camera),undefined,label);
  change(false);
  assert.ok(shadowCover(camera),label+" after");
 }
});

test('灯下隔墙只挡墙后，换灯立即更新；借用的视锥及失败路径均不会污染下一次绘制',()=>{
 const {scene}=school(true);
 const lamp=new WorkLight([[14,5,-24,4,1,1,.2],[10,5,-24,4,1,1,.2]]);
 let calls=0,fail=false;
 const original=new T.WebGLRenderTarget(1,1),view=new T.Frustum();
 let target=original;
 const render={
  shadowMap:{autoUpdate:true},getRenderTarget:()=>target,setRenderTarget:(t:T.WebGLRenderTarget)=>{target=t;},
  render(_scene:T.Scene,camera:T.PerspectiveCamera){
   calls++;
   const side=camera.position.x>12?1:-1;
   view.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   assert.equal(shadowCover(camera)?.hides(box(-side*2,2)),true);
   assert.equal(shadowCover(view)?.hides(box(side,2)),false);
   const other=view.clone();other.planes[3]!.constant+=.00001;
   assert.equal(shadowCover(other),undefined);
   if(fail)throw Error('render failed');
  },
 } as unknown as T.WebGLRenderer;
 const draw=(x:number,refresh=false)=>lamp.draw(render,scene,x,2,-24,refresh);
 for(const [x,refresh,interrupt,total] of [
  [14,false,false,1],[14.3,false,false,1],[10,false,false,2],[10,true,true,3],[14,true,false,4],
 ] as const){
  fail=interrupt;
  if(fail)assert.throws(()=>draw(x,refresh),/render failed/);
  else draw(x,refresh);
  assert.deepEqual([calls,shadowCover(view),scene.overrideMaterial,render.shadowMap.autoUpdate],[total,undefined,null,true]);
  assert.equal(target,original);
 }
 lamp.dispose();original.dispose();
});
