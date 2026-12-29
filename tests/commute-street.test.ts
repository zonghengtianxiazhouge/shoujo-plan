import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {BatchedMesh,BoxGeometry,Group,InstancedMesh,Mesh,MeshStandardMaterial,PerspectiveCamera,
 PlaneGeometry,Scene,Texture,Vector3,type WebGLRenderer} from "three";
import {commuteDetail} from "../src/life3d/walk/commute-detail.ts";
import {commuteFiles,commuteSlot,homes,roadside,trees} from "../src/life3d/walk/commute-layout.ts";
import type {Daylight} from "../src/life3d/walk/daylight.ts";
import {streetscape} from "../src/life3d/walk/grove.ts";
import {roadMirrors} from "../src/life3d/walk/mirrors.ts";
import type {Plan} from "../src/life3d/walk/path.ts";

const full=homes|roadside|trees;
const day={uniforms:{}} as Daylight;
const axis={value:new Vector3(0,1,0)};
const atHome:[number,number]=[-220,-153];
const settle=()=>new Promise<void>(resolve=>setImmediate(resolve));

test("通学路只替换原规划中的六栋住宅、七棵树及指定花坛和街具",()=>{
 const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
 const count:Record<string,number>={};
 for(const [key,x,,z] of plan.items){
  const slot=commuteSlot(key,x,z);
  if(!slot)continue;
  count[key]=(count[key]??0)+1;
  if(key.startsWith("house"))assert.equal(commuteSlot(key.replace("house","distantHome"),x,z),homes);
  if(key.startsWith("tree"))assert.equal(commuteSlot(key.replace("tree","distantTree"),x,z),trees);
 }
 assert.deepEqual(count,{
  house1:1,house3:1,house5:1,house7:1,house10:1,house11:1,
  airCabinet:6,rainTank:3,towels:2,terraceHerbs:18,wallAc:2,
  tree0:5,tree3:2,leafCrown0:5,leafCrown3:2,hedge0:6,hedge1:4,hydrangea0:22,hydrangea1:40,hydrangea3:4,
  flagstones:3,herbBed:2,meadow0:4,meadow1:4,fernFence:1,drive:1,lamp:2,wirepole:3,
 });
 assert.equal(commuteSlot("house1",-187.53607,-146.88312),0);
 assert.equal(commuteSlot("herbBed",-237.2,-159.4),0);
});

function model(file:string){
 const root=new Group();
 const slot=commuteFiles.find(v=>v.file===file)!.slot;
 const required=slot===homes?["Home1","Home3","Home5","Home7","Home10","Home11"]
  :slot===trees?["Soil","StreetTrunks","StreetLeaves0","StreetTrunksTransition","Hydrangea","HydrangeaHedge"]
  :["LaneAsphalt","GardenGravel","GardenMasonry","LampOpal"];
 for(const name of required){
  const mesh=new Mesh(new PlaneGeometry(),new MeshStandardMaterial());
  mesh.name=name;
  if(slot===homes)mesh.material.name="HomeGlass";
  root.add(mesh);
 }
 return {scene:root,file,preparation:undefined};
}

test("极致档按距离预载，等三份都可用再在同一帧切换，往返边界不反复换模",async()=>{
 const scene=new Scene(),requests:string[]=[];
 let finish=()=>{};
 const street=commuteDetail(scene,day,{value:0},axis,undefined,async file=>{
  requests.push(file);
  if(file==="commute.glb")await new Promise<void>(done=>{finish=done;});
  return model(file);
 });
 assert.equal(street.update("high",...atHome),0);
 assert.equal(street.update("low",...atHome),0);
 assert.equal(street.update("ultra",-87,-153),0);
 assert.equal(requests.length,0);
 street.update("ultra",-100,-153);
 assert.equal(requests.length,3);
 await settle();
 assert.equal(street.update("ultra",...atHome),0);
 assert.equal(street.windows(),undefined);
 assert.equal(scene.children.filter(o=>o.visible).length,0);
 finish();
 await settle();
 assert.equal(scene.children.filter(o=>o.visible).length,0);
 assert.equal(street.update("ultra",...atHome),full);
 assert.equal(scene.children.filter(o=>o.visible).length,3);
 assert.equal(street.windows()?.length,1);
 assert.equal(street.update("ultra",-119,-153),full);
 assert.equal(street.update("ultra",-111,-153),0);
 assert.equal(street.update("ultra",-119,-153),0);
 assert.equal(street.update("ultra",-126,-153),full);
 assert.equal(street.update("low",-126,-153),0);
 assert.equal(street.windows(),undefined);
 assert.equal(street.update("ultra",-126,-153),full);
 assert.equal(requests.length,3);
 street.dispose();
 assert.equal(scene.children.length,0);
});

test("已经载入的观察街景借给探索时复用几何和纹理，单独维护灯光材质",async()=>{
 const scene=new Scene(),walk=new Scene();
 const host=commuteDetail(scene,day,{value:0},axis,undefined,async file=>model(file));
 const away=commuteDetail(walk,day,{value:5},axis,host.models,async()=>{throw Error("不应重读已加载的场景");});
 host.update("ultra",...atHome);
 await settle();
 assert.equal(host.update("ultra",...atHome),full);
 const original=scene.getObjectByName("Home1") as Mesh<PlaneGeometry,MeshStandardMaterial>;
 let released=0;
 original.geometry.addEventListener("dispose",()=>released++);
 const texture=new Texture();
 original.material.map=texture;
 texture.addEventListener("dispose",()=>released++);
 assert.equal(away.update("ultra",...atHome),full);
 const pane=walk.getObjectByName("Home1") as Mesh<PlaneGeometry,MeshStandardMaterial>;
 assert.notEqual(original,pane);
 assert.notEqual(original.material,pane.material);
 assert.equal(original.material.map,pane.material.map);
 assert.equal(original.geometry,pane.geometry);
 assert.equal(away.update("high",...atHome),0);
 assert.ok(scene.children.every(o=>o.visible));
 away.dispose();
 assert.equal(released,0);
 assert.equal(host.models.size,3);
 assert.equal(walk.children.length,0);
 // The Node fixture has no ImageBitmap backing its dummy texture.
 original.material.map=null;
 host.dispose();
 assert.equal(released,1);
 assert.equal(host.models.size,0);
});

test("缺件保留整条旧街，重新靠近只重试损坏的那一份，退出后不接回晚到的模型",async t=>{
 const warnings=t.mock.method(console,"warn",()=>{});
 const scene=new Scene(),requests:string[]=[];
 let damaged=true,discarded=0;
 const street=commuteDetail(scene,day,{value:0},axis,undefined,async file=>{
  requests.push(file);
  const result=model(file);
  if(damaged&&file==="commute-roads.glb"){
   result.scene.getObjectByName("LampOpal")!.removeFromParent();
   (result.scene.children[0] as Mesh).geometry.addEventListener("dispose",()=>{discarded++;});
  }
  return result;
 });
 street.update("ultra",...atHome);
 await settle();
 for(let i=0;i<8;i++)assert.equal(street.update("ultra",...atHome),0);
 assert.equal(requests.length,3);
 assert.equal(warnings.mock.callCount(),1);
 assert.equal(discarded,1);
 assert.ok(scene.children.every(o=>!o.visible));
 damaged=false;
 street.update("ultra",0,0);
 street.update("ultra",...atHome);
 await settle();
 assert.equal(street.update("ultra",...atHome),full);
 assert.deepEqual(requests.slice(3),["commute-roads.glb"]);
 street.dispose();
 const late=commuteDetail(scene,day,{value:0},axis,undefined,async(file,signal)=>{
  await settle();
  assert.ok(signal?.aborted);
  const result=model(file);
  (result.scene.children[0] as Mesh).geometry.addEventListener("dispose",()=>{discarded++;});
  return result;
 });
 late.update("ultra",...atHome);
 late.dispose();
 await settle();
 assert.equal(discarded,4);
 assert.equal(scene.children.length,0);
 assert.equal(late.update("ultra",...atHome),0);
 assert.equal(warnings.mock.callCount(),1);
});

test("站定切档和借还镜头时同步还原远近树、街具和住宅，同型号邻居不变",()=>{
 const x=-234.75862,z=-152.00049,tx=-239.19853,tz=-161.02086;
 const plan={items:[
  ["house1",x,0,z,0],["house1",x+1,0,z,0],["herbBed",-232.28228,0,-153.59625,0],
  ["tree0",tx,0,tz,0],["leafCrown0",tx,0,tz,0],["tree0",tx+1,0,tz,0],
 ]} as Plan;
 const ids=["house1","distantHome1","herbBed","tree0","mid_tree0","distantTree0","leafCrown0","mid_leafCrown0"];
 const shapes=new Map(ids.map(k=>[k,new BoxGeometry()]));
 const scene=new Scene(),mat=new MeshStandardMaterial();
 const street=streetscape(scene,plan,shapes,mat,mat);
 const camera=new PerspectiveCamera(68,1,.1,200);
 camera.position.set(x,0,z+15);camera.updateMatrixWorld();
 function visible(name:string,owner=scene){
  const batch=owner.getObjectByName(name);
  assert.ok(batch instanceof BatchedMesh);
  batch.onBeforeRender({} as WebGLRenderer,owner,camera,batch.geometry,batch.material,new Group());
  return Array.from({length:batch.instanceCount},(_,i)=>batch.getVisibleAt(i));
 }
 street.update(x,z);
 assert.deepEqual(visible("fixtures"),[true,true,true]);
 street.update(x,z,full);
 assert.deepEqual(visible("fixtures"),[false,true,false]);
 assert.deepEqual(visible("avenue"),[false,true]);
 assert.deepEqual(visible("blossoms"),[false]);
 const away=new Scene(),visit=street.visit(away,mat,new MeshStandardMaterial());
 visit.update(x,z);
 assert.deepEqual(visible("fixtures",away),[true,true,true]);
 assert.deepEqual(visible("blossoms",away),[true]);
 visit.dispose();
 assert.deepEqual(visible("fixtures"),[false,true,false]);
 street.update(x,z+145);
 assert.deepEqual(visible("treeLine"),[true,true,true,true]);
 street.update(x,z+145,full);
 assert.deepEqual(visible("treeLine"),[false,true,false,true]);
 street.update(x,z+145);
 assert.deepEqual(visible("treeLine"),[true,true,true,true]);
});

test("路口反光镜随外壳整体切换，保留旧路镜",()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();
 const mirrors=roadMirrors(scene,{items:[["junctionLens",0,1,0,0]]} as Plan,new PlaneGeometry(),day);
 const glass=scene.getObjectByName("junctionLens");
 assert.ok(glass instanceof InstancedMesh);
 assert.equal(glass.count,1);
 mirrors.view({} as WebGLRenderer,camera,false,true);
 assert.equal(glass.count,2);
 mirrors.view({} as WebGLRenderer,camera,false);
 assert.equal(glass.count,1);
 mirrors.dispose();
});
