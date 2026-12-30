import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {WebGLAttributes} from 'three/src/renderers/webgl/WebGLAttributes.js';
import {WebGLObjects} from 'three/src/renderers/webgl/WebGLObjects.js';
import {streetInstances} from '../src/life3d/walk/street-instances.ts';

// Exercise r187's real per-frame attribute cache. The buffer is in memory:
// no context, canvas or native GPU is needed.
function uploads(){
 let rows=new Float32Array();
 const gl={
  createBuffer(){return {};},bindBuffer(){},deleteBuffer(){},
  bufferData(_type:number,data:Float32Array){rows=data.slice();},
  bufferSubData(_type:number,offset:number,data:Float32Array,start=0,n=data.length){
   rows.set(data.subarray(start,start+n),offset/4);
  }
 } as unknown as WebGLRenderingContext;
 type Args=ConstructorParameters<typeof WebGLObjects>;
 const geometries={get:(o:T.Mesh)=>o.geometry,update(){}} as unknown as Args[1];
 const info={render:{frame:0}} as Args[4];
 const release={releaseStatesOfObject(){}} as unknown as Args[3];
 const objects=new WebGLObjects(gl,geometries,new WebGLAttributes(gl),release,info);
 return {project(mesh:T.InstancedMesh){info.render.frame++;objects.update(mesh);},
  values:(count:number)=>Array.from({length:count},(_,i)=>rows[i*16+12])};
}

function fixture(name='InletSteel'){
 const scene=new T.Scene(),root=new T.Group(),geometry=new T.BoxGeometry(1,.1,1);
 const material=new T.MeshStandardMaterial({name});
 const mesh=new T.InstancedMesh(geometry,material,5);
 mesh.name=name;
 [-8,-3,0,3,8].forEach((x,i)=>mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,-5)));
 root.add(mesh);scene.add(root);scene.updateMatrixWorld(true);
 const renderer={shadowMap:{type:T.PCFShadowMap}} as T.WebGLRenderer;
 const cam=new T.OrthographicCamera(-2.5,2.5,2,-2,.01,20),view=new T.Frustum();
 const begin=(x:number)=>{
  cam.position.x=x;cam.updateMatrixWorld();
  view.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  scene.onBeforeRender(renderer,scene,cam,geometry,material,root);
  return mesh.intersectsFrustum(view);
 };
 const end=()=>scene.onAfterRender(renderer,scene,cam,geometry,material,root);
 return {root,mesh,scene,begin,end,view,renderer,
  dispose(){mesh.dispose();geometry.dispose();material.dispose();}};
}

test('井盖逐镜头重选，保留边界、原序和完整借用模型，嵌套镜不覆盖外层已提交的实例',t=>{
 const f=fixture(),{root,scene,mesh,begin,end}=f,cache=uploads();
 const raw=mesh.instanceMatrix.array,original=raw.slice();
 const before=scene.onBeforeRender,after=scene.onAfterRender,full=mesh.intersectsFrustum;
 const {include,dispose:close}=streetInstances(scene);
 include('ultra-paving.glb',root);
 t.after(()=>{close();f.dispose();});
 const draw=(x:number,expected:number[],inner?:number)=>{
  assert.equal(begin(x),!!expected.length);
  if(expected.length){
   cache.project(mesh);
   assert.deepEqual(cache.values(mesh.count),expected);
   if(inner!==undefined){
    const nested=begin(inner);
    if(nested)cache.project(mesh);
    end();
    assert.deepEqual(cache.values(mesh.count),nested?[-8,-3,0,3,8]:expected);
   }
  }
  end();
  assert.equal(mesh.count,5);
  assert.equal(mesh.instanceMatrix.array,raw);
  assert.deepEqual(raw,original);
 };
 draw(0,[-3,0,3]);draw(8,[8]);draw(-8,[-8]);draw(90,[]);
 draw(-8,[-8],90);draw(8,[8],-8);draw(0,[-3,0,3]);
 const copy=mesh.clone();
 assert.equal(copy.count,5);
 assert.deepEqual(copy.instanceMatrix.array,original);
 copy.dispose();
 close();
 assert.equal(scene.onBeforeRender,before);assert.equal(scene.onAfterRender,after);
 assert.equal(mesh.intersectsFrustum,full);
});

test('仅优化七种原位井盖，投影、材质替换、实例更新和楼层遮挡照绘原批次',t=>{
 for(const name of ['InletIron','InletPacking','InletSteel','RainIron','RainPacking','RainSteel','RainMedallion','SideIron']){
  const f=fixture(name),{mesh,scene,root,begin,end,renderer}=f;
  const {include,dispose:close}=streetInstances(scene);
  include('ultra-paving.glb',root);
  t.after(()=>{close?.();f.dispose();});
  const check=(count:number)=>{assert.ok(begin(8));assert.equal(mesh.count,count);end();};
  check(name==='SideIron'?5:1);
  mesh.castShadow=true;check(5);mesh.castShadow=false;
  scene.overrideMaterial=mesh.material;check(5);scene.overrideMaterial=null;
  renderer.shadowMap.type=T.VSMShadowMap;check(5);renderer.shadowMap.type=T.PCFShadowMap;
  mesh.matrixWorld.makeTranslation(1,0,0);check(5);mesh.matrixWorld.identity();
  mesh.setMatrixAt(1,new T.Matrix4().makeTranslation(8,0,-5));
  mesh.instanceMatrix.needsUpdate=true;check(5);
 }
});
