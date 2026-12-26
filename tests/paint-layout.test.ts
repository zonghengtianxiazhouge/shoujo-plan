import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {paintLayouts,townOrder} from "../src/life3d/walk/paint-layout.ts";

function district(){
 const walls=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 const render={setOpaqueSort(sort:typeof townOrder){assert.equal(sort,townOrder);}} as T.WebGLRenderer;
 walls.customProgramCacheKey=()=>"architecture";
 walls.onBeforeCompile=shader=>{shader.uniforms.tick={value:58};};
 const layouts=paintLayouts(render,walls);
 return {walls,layouts,scene:new T.Scene(),g:new T.BoxGeometry()};
}
test("普通、实例和批次分开持有程序；同布局复用并保持街景着色和原排序",()=>{
 const {walls,layouts,scene,g}=district();
 const plain=new T.Mesh(g,walls),a=new T.InstancedMesh(g,walls,2),b=new T.InstancedMesh(g,walls,1);
 const other=new T.MeshLambertMaterial(),batch=new T.BatchedMesh(3,240,420,walls);
 for(const o of [plain,a,b,batch])o.castShadow=true;
 scene.add(plain,a,b,batch);
 layouts.install(scene,[walls]);
 assert.equal(plain.material,walls);
 assert.notEqual(a.material,walls);
 assert.equal(a.material,b.material);
 assert.equal(batch.material,layouts.street);
 assert.notEqual(batch.material,a.material);
 for(const m of [a.material,batch.material]){
  assert.ok(!Array.isArray(m));
  assert.equal(m.customProgramCacheKey(),"architecture");
  assert.equal(m.onBeforeCompile,walls.onBeforeCompile);
  assert.equal(m.side,T.DoubleSide);
 }
 assert.equal(plain.customDepthMaterial,undefined);
 assert.ok(a.customDepthMaterial instanceof T.MeshDepthMaterial);
 assert.equal(a.customDepthMaterial,b.customDepthMaterial);
 assert.notEqual(a.customDepthMaterial,batch.customDepthMaterial);
 const item=(material:T.Material,z:number,materialVariant=0,groupOrder=0,renderOrder=0,id=0)=>
  ({material,groupOrder,renderOrder,materialVariant,z,id,geometry:g,object:plain,group:null});
 assert.ok(townOrder(item(a.material,10),item(other,0))<0);
 assert.ok(townOrder(item(a.material,2),item(walls,1))>0);
 assert.ok(townOrder(item(a.material,2,0),item(walls,1,1))<0);
 assert.ok(townOrder(item(a.material,2,0,1),item(other,10))>0);
 assert.ok(townOrder(item(a.material,2,0,0,1),item(other,10))>0);
 assert.ok(townOrder(item(a.material,1,0,0,0,3),item(walls,1))>0);
 let depth=0,street=0;
 a.customDepthMaterial.addEventListener("dispose",()=>depth++);
 layouts.street.addEventListener("dispose",()=>street++);
 layouts.dispose();
 assert.equal(depth,1);
 assert.equal(street,0); // Attached street is released by the scene.
});

test("不接管带贴图、裁切、位移、定制深度材质；单独释放借景的临时材质",()=>{
 const {walls,layouts,scene,g}=district();
 const tex=new T.Texture(),depth=new T.MeshDepthMaterial();
 const rows=[{map:tex},{alphaMap:tex},{displacementMap:tex},{alphaTest:.5},{alphaToCoverage:true},{clipShadows:true},{}]
  .map(options=>new T.InstancedMesh(g,new T.MeshLambertMaterial(options),1));
 const exact=new T.InstancedMesh(g,walls,1);
 exact.customDepthMaterial=depth;
 for(const o of rows)o.castShadow=true;
 rows.at(-1)!.castShadow=false;
 exact.castShadow=true;scene.add(...rows,exact);
 layouts.install(scene,[walls]);
 assert.equal(exact.customDepthMaterial,depth);
 assert.ok(rows.every(o=>o.customDepthMaterial===undefined));
 let releases=0;
 layouts.street.addEventListener("dispose",()=>releases++);
 layouts.dispose();
 assert.equal(releases,1);
});
