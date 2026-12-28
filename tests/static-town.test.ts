import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {backdrop,cloudBounds} from "../src/life3d/walk/backdrop.ts";
import {facadeDepth,nearCover} from "../src/life3d/walk/occlusion.ts";
import {staticLots} from "../src/life3d/walk/static-lots.ts";
import {addRibbon} from "../src/life3d/walk/static-ribbons.ts";

// Drive the actual Three render-list and shadow callbacks without a GL context.
const renderer={} as T.WebGLRenderer,scene=new T.Scene(),group=new T.Group();
function view(x:number){
 const camera=new T.OrthographicCamera(-2,2,2,-2,.1,20);
 camera.position.x=x;camera.updateMatrixWorld();
 const clip=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
 return {camera,frustum:new T.Frustum().setFromProjectionMatrix(clip)};
}
const left=view(-14),right=view(14),middle=view(0);
test("facade depth shares the selected buffer and vertex motion; no second pass for a mirror",()=>{
 const wall=new T.MeshLambertMaterial({side:T.DoubleSide});
 wall.onBeforeCompile=s=>{s.vertexShader+="// motion";s.fragmentShader+="// lighting";};
 const d=facadeDepth(wall),calls:T.Object3D[]=[];
 const building=new T.BatchedMesh(1,3,3,wall);
 const commands:Pick<T.WebGLRenderer,"renderBufferDirect">={renderBufferDirect(cam,s,g,m,obj){
  assert.equal(cam,middle.camera);assert.equal(s,scene);assert.equal(g,building.geometry);
  assert.equal(m,d);assert.equal(d.colorWrite,false);assert.equal(d.depthWrite,true);
  calls.push(obj);
 }};
 const testRenderer=commands as T.WebGLRenderer;
 const shader={vertexShader:"",fragmentShader:""} as T.WebGLProgramParametersWithUniforms;
 d.onBeforeCompile(shader,testRenderer);assert.match(shader.vertexShader,/motion/);assert.doesNotMatch(shader.fragmentShader,/lighting/);
 const mirror=middle.camera.clone();mirror.layers.enable(3);
 const issue=(camera:T.Camera)=>wall.onBeforeRender(testRenderer,scene,camera,building.geometry,building,group);
 const geometry=building.geometry;
 for(const [name,camera,count] of [["",middle.camera,0],["fixtures",mirror,0],["fixtures",middle.camera,1],["fixtures",mirror,1]] as const){
  building.name=name;issue(camera);
  assert.equal(calls.length,count);
  assert.equal(building.geometry,geometry);
 }
 assert.equal(calls[0],building);
 let disposed=0;d.addEventListener("dispose",()=>disposed++);wall.dispose();assert.equal(disposed,1);
 building.dispose();
});
function draw(mesh:T.Mesh,camera:T.Camera,shadow=false){
 const g=mesh.geometry,m=mesh.material;
 assert.ok(!Array.isArray(m));
 if(shadow)mesh.onBeforeShadow(renderer,scene,left.camera,camera,g,m,group);
 else mesh.onBeforeRender(renderer,scene,camera,g,m,group);
 const range={...g.drawRange};
 if(shadow)mesh.onAfterShadow(renderer,scene,left.camera,camera,g,m,group);
 else mesh.onAfterRender(renderer,scene,camera,g,m,group);
 return range;
}

for(const yaw of [-Math.PI/2,Math.PI/2])test("风摆包围盒与原包围球共同限制云层："+yaw,()=>{
 const cloud=new T.Mesh(new T.BoxGeometry(1,18,1));
 cloud.position.z=-22;cloud.rotation.y=yaw;cloud.updateMatrixWorld();
 const side=view(5);
 assert.ok(cloud.intersectsFrustum(side.frustum));
 cloudBounds(cloud);
 assert.ok(cloud.intersectsFrustum(middle.frustum));
 assert.ok(!cloud.intersectsFrustum(side.frustum));
 const small=new T.Mesh(new T.BoxGeometry(.5,.5,.5));
 small.position.set(3,0,-5);small.updateMatrixWorld();
 assert.ok(!small.intersectsFrustum(middle.frustum));
 cloudBounds(small);
 assert.ok(!small.intersectsFrustum(middle.frustum));
});

test("a nested reflection appends trees without overwriting the eye or retaining the old union",()=>{
 const mesh=backdrop("hillTree0",new T.BoxGeometry(),new T.MeshBasicMaterial(),[
  [["hillTree0",14,0,-6,.7],["hillTree0",-14,0,-6,-.3]],
  [["hillTree0",34,0,-6,.4],["hillTree0",39,0,-6,.8]],
 ]);
 const all=mesh.instanceMatrix.array.slice();
 assert.equal(mesh.intersectsFrustum(middle.frustum),false);
 for(const flip of [false,true]){
  const primary=flip?right:left,secondary=flip?left:right,offset=flip?0:16;
  const first=all.slice(offset,offset+16);
  const second=all.slice(16-offset,32-offset);
  assert.ok(mesh.intersectsFrustum(primary.frustum));
  assert.equal(mesh.count,1);
  assert.deepEqual(mesh.instanceMatrix.array.slice(0,16),first);
  assert.ok(mesh.intersectsFrustum(secondary.frustum));
  assert.equal(mesh.count,2);
  assert.deepEqual(mesh.instanceMatrix.array.slice(16,32),second);
  draw(mesh,secondary.camera);
  assert.deepEqual(mesh.instanceMatrix.array.slice(0,16),first);
  draw(mesh,primary.camera);
  let uploaded;
  for(let i=0;i<2;i++){
   assert.ok(mesh.intersectsFrustum(secondary.frustum));
   assert.equal(mesh.count,1);
   assert.deepEqual(mesh.instanceMatrix.array.slice(0,16),second);
   if(i)assert.equal(mesh.instanceMatrix.version,uploaded);
   uploaded=mesh.instanceMatrix.version;
   draw(mesh,secondary.camera);
  }
 }
});

test("small luminous path lamps retain their original projection even on distant streets",()=>{
 const lots=staticLots(),lamp=new T.Mesh(new T.BoxGeometry(),new T.MeshLambertMaterial());
 lamp.name="gardenPathLight";
 lamp.position.set(-475.77801,0,-13.5094);lamp.rotation.y=-2.02904;
 lamp.updateMatrixWorld();lamp.matrixAutoUpdate=lamp.matrixWorldAutoUpdate=false;
 lamp.receiveShadow=lamp.castShadow=true;
 const eligible=["gardenPathLight","reed"].map(name=>{lamp.name=name;return !!lots.collect(lamp);});
 assert.deepEqual(eligible,[false,true]);
});

test("room colour, near depth, lamp and shadow passes select their own instances under one distance gate",()=>{
 const lots=staticLots(),town=new T.Scene(),cover=nearCover();
 const g=new T.BoxGeometry(),m=new T.MeshLambertMaterial({side:T.DoubleSide});
 g.setAttribute("_surface",new T.BufferAttribute(new Float32Array(g.getAttribute("position").count),1));
 const desks=new T.InstancedMesh(g,m,2);
 desks.name="classDesk";desks.castShadow=desks.receiveShadow=true;
 desks.layers.enable(1);desks.layers.enable(2);
 desks.matrixAutoUpdate=desks.matrixWorldAutoUpdate=false;
 desks.setMatrixAt(0,new T.Matrix4().makeTranslation(-14,0,-6));
 desks.setMatrixAt(1,new T.Matrix4().makeTranslation(14,0,-6));
 cover.add(desks);
 const gate=lots.collect(desks);
 assert.ok(gate);
 lots.install(town);
 const colour=town.children.find(o=>o.renderOrder===0),mask=town.children.find(o=>o.renderOrder===-1);
 assert.ok(colour instanceof T.BatchedMesh&&mask instanceof T.BatchedMesh);
 assert.equal(colour.layers.mask,desks.layers.mask);
 assert.equal(mask.layers.mask,1);
 assert.ok(colour.castShadow&&!mask.castShadow&&!mask.receiveShadow);
 cover.update(left.camera.position);
 assert.ok(mask.intersectsFrustum(left.frustum));
 for(const [camera,expected] of [[left.camera,[true,false]],[right.camera,[false,true]],[left.camera,[true,false]]] as const){
  cover.update(camera.position);
  for(const pass of [mask,colour]){
   draw(pass,camera);
   assert.deepEqual([pass.getVisibleAt(0),pass.getVisibleAt(1)],expected);
  }
  draw(colour,right.camera,true);
  assert.deepEqual([colour.getVisibleAt(0),colour.getVisibleAt(1)],[false,true]);
 }
 for(const [enabled,y,visible] of [
  [false,0,[false,false]],[true,40,[false,true]],[true,0,[true,true]],
 ] as const){
  gate.visible=enabled;
  cover.update(new T.Vector3(-14,y,0));
  assert.deepEqual([mask,colour].map(mesh=>mesh.intersectsFrustum(left.frustum)),visible);
 }
 const pane=new T.Mesh(g,new T.MeshLambertMaterial({transparent:true}));
 pane.name="roadPaint_0";pane.receiveShadow=true;pane.matrixWorldAutoUpdate=false;
 assert.equal(lots.collect(pane),undefined);
 desks.name="railNoteApproach";
 assert.equal(lots.collect(desks),undefined);
});

test("a mirrored riverbank draws only full visible index runs and restores its borrowed geometry",()=>{
 const g=new T.BufferGeometry(),town=new T.Scene();
 const coordinates=[14,0,-14].flatMap(x=>[x-1,0,-6,x+1,0,-6,x,1,-6]);
 g.setAttribute("position",new T.Float32BufferAttribute(coordinates,3));
 const span=384*3,ids=new Uint16Array(span*12);
 for(let i=0;i<ids.length;i++){
  const section=Math.floor(i/span);
  ids[i]=(section>=6?0:section===2||section===3?1:2)*3+i%3;
 }
 g.setIndex(new T.BufferAttribute(ids,1));
 const bank=new T.Mesh(g,new T.MeshLambertMaterial());
 bank.name="roadBank0";bank.layers.enable(1);bank.scale.x=-1;bank.updateMatrixWorld();
 bank.matrixAutoUpdate=bank.matrixWorldAutoUpdate=false;
 assert.ok(addRibbon(town,bank));
 const [a,b]=town.children;
 assert.ok(a instanceof T.Mesh&&b instanceof T.Mesh);
 assert.equal(b.geometry,g);assert.equal(b.layers.mask,bank.layers.mask);
 assert.ok(a.intersectsFrustum(middle.frustum)&&!b.intersectsFrustum(middle.frustum));
 assert.ok(b.intersectsFrustum(left.frustum)&&!a.intersectsFrustum(left.frustum));
 for(const shadow of [false,true,false]){
  assert.deepEqual(draw(b,left.camera,shadow),{start:6*span,count:6*span});
  assert.deepEqual(draw(a,middle.camera,!shadow),{start:2*span,count:2*span});
  assert.deepEqual(g.drawRange,{start:0,count:Infinity});
  assert.equal(g.index?.array,ids);
 }
});
