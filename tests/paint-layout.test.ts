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
test("只在同层无色深度预绘内先写人物、近物，再写整座建筑",()=>{
 const g=new T.BoxGeometry(),depth=new T.MeshBasicMaterial({colorWrite:false});
 const items=[new T.Mesh(g),new T.BatchedMesh(1,32,40),new T.InstancedMesh(g,depth,1),new T.SkinnedMesh(g)]
  .map((object,id)=>({material:depth,groupOrder:0,renderOrder:-1,materialVariant:0,z:0,id,geometry:g,object,group:null}));
 const ids=(a:typeof items)=>a.slice().sort(townOrder).map(i=>i.id);
 assert.deepEqual(ids(items),[3,2,1,0]);
 assert.deepEqual(ids(items.map(i=>({...i,renderOrder:0}))),[0,1,2,3]);
 const color=new T.MeshBasicMaterial();
 assert.deepEqual(ids(items.map(i=>({...i,material:color}))),[0,1,2,3]);
 items[3]!.groupOrder=1;
 assert.deepEqual(ids(items),[2,1,0,3]);
});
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

function tile(...finishes:number[]){
 const g=new T.BufferGeometry();
 const flat=finishes.flatMap(x=>[x,x,x]);
 g.setAttribute("position",new T.Float32BufferAttribute(new Float32Array(3*flat.length),3));
 g.setAttribute("_surface",new T.Float32BufferAttribute(flat,1));
 g.setIndex(flat.map((_,i)=>i));
 return g;
}

test("按实际三角面的涂层选程序；保持墙、路面、车的绘制顺序和灯光",()=>{
 const {walls,layouts,scene}=district();
 const street=tile(0,8,27),road=tile(0,7,8,11,16,30,31,48);
 const room=new T.Mesh(tile(0,1,2,6,8,24,35,36,37,50.442),walls);
 const pavement=new T.Mesh(road,walls),track=new T.Mesh(tile(7,33,52),walls);
 const lots=new T.InstancedMesh(street,walls,2);
 const car=new T.Mesh(tile(0,2,11,18.31,22,26,27,28),new T.MeshLambertMaterial());
 car.material.customProgramCacheKey=()=>"motor";
 scene.add(room,lots,pavement,track,car);
 layouts.install(scene,[walls],{shared:[street],changing:new Set([tile(0,11,12)])});
 assert.equal(room.material,walls);
 assert.deepEqual(walls.defines,{COAT_TOWN:1});
 assert.deepEqual(layouts.street.defines,walls.defines);
 assert.deepEqual(lots.material.defines,walls.defines);
 assert.deepEqual(pavement.material.defines,{COAT_LAND:1});
 assert.equal(track.material,pavement.material);
 assert.equal(track.material.userData.townCoat,walls.id);
 assert.equal(track.material.onBeforeCompile,walls.onBeforeCompile);
 assert.deepEqual(car.material.defines,{COAT_VEHICLE:1});
 layouts.dispose();
});

test("新涂层、跨标签三角面、借用街景或换床单未能证明时保留完整程序",()=>{
 const mixed=tile(0);
 mixed.getAttribute("_surface").setX(2,24);
 for(const [wall,shared,spare] of [[tile(99),tile(0),tile(0)],[mixed,tile(0),tile(0)],
  [tile(0),tile(16),tile(0)],[tile(0),tile(0),tile(7)],[tile(8,7,9),tile(0),tile(0)]] as const){
  const {walls,layouts,scene}=district();
  scene.add(new T.Mesh(wall,walls));
  const car=new T.MeshLambertMaterial();
  car.customProgramCacheKey=()=>"commuters";
  scene.add(new T.Mesh(tile(0,34),car),new T.Mesh(tile(0,8),car));
  layouts.install(scene,[walls],{shared:[shared],changing:new Set([spare])});
  assert.equal(walls.defines?.COAT_TOWN,undefined);
  assert.equal(layouts.street.defines?.COAT_TOWN,undefined);
  assert.equal(car.defines?.COAT_VEHICLE,undefined);
  layouts.dispose();
 }
});
