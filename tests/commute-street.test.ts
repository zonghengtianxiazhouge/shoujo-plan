import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {BatchedMesh,BoxGeometry,Group,InstancedMesh,Mesh,MeshStandardMaterial,PerspectiveCamera,
 PlaneGeometry,Scene,Texture,Vector3,type WebGLRenderer} from "three";
import {commuteDetail} from "../src/life3d/walk/commute-detail.ts";
import {Contact} from "../src/life3d/walk/contact.ts";
import {readStreetRays,StreetRadiance} from "../src/life3d/walk/street-radiance.ts";
import {commuteFiles,commuteSlot,courtBase,homes,roadside,trees,validSurvey} from "../src/life3d/walk/commute-layout.ts";
import type {Daylight} from "../src/life3d/walk/daylight.ts";
import {streetscape} from "../src/life3d/walk/grove.ts";
import {roadMirrors} from "../src/life3d/walk/mirrors.ts";
import {TownPath,type Plan} from "../src/life3d/walk/path.ts";

const full=homes|roadside|trees;
const day={uniforms:{}} as Daylight;
const axis={value:new Vector3(0,1,0)};
const atHome:[number,number]=[-220,-153];
const settle=()=>new Promise<void>(resolve=>setImmediate(resolve));
const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
const basic={placeCourts(){}};
const all=commuteFiles.length+1;

test("街景只复用同一镜头的连续帧，切档、换镜、跳时和改尺寸不留旧画",()=>{
 const pass=new Contact(),scene=new Scene(),walk=new PerspectiveCamera(),other=new PerspectiveCamera();
 const valid:boolean[]=[];
 const renderer={
  domElement:{width:800,height:450},setRenderTarget(){},
  render(mesh:{material?:{uniforms?:{continuous?:{value:boolean}}}}){
   const flag=mesh.material?.uniforms?.continuous;
   if(flag)valid.push(flag.value);
  }
 } as unknown as WebGLRenderer;
 const shot=(cam=walk,enabled=true)=>pass.draw(renderer,scene,cam,0,enabled);
 try{
  pass.quality("ultra");
  shot();shot();shot(other);shot(other);
  pass.resetHistory();shot(other);
  renderer.domElement.width=960;shot(other);
  shot(other,false);shot(other);
  pass.quality("low");shot(other,false);pass.quality("ultra");shot(other);shot(other);
  assert.deepEqual(valid,[false,true,false,true,false,false,false,false,true]);
 }finally{pass.dispose();}
});

test("反射树先校验跳转、材质和地面，禁用时不取数据",()=>{
 // One branch with a one-triangle leaf on each side.
 const file=new ArrayBuffer(16+16*12+768*512*3);
 const header=new DataView(file);
 header.setUint32(0,0x51545231);
 header.setUint32(4,12,true);header.setUint32(8,768,true);header.setUint32(12,512,true);
 const record=new Float32Array(file,16,4*12);
 record[3]=12;
 record[2*4+3]=7;record[2*4+7]=1;
 record[7*4+3]=12;record[7*4+7]=1;
 const data=readStreetRays(file);
 assert.equal(data.size,12);
 assert.equal(data.tree.image.width,1024);
 assert.equal(data.land.internalFormat,'RGB8');
 data.land.dispose();data.tree.dispose();
 assert.throws(()=>readStreetRays(file.slice(0,-1)));
 record[3]=2;
 assert.throws(()=>readStreetRays(file));
 record[3]=12;
 record[2*4+3]=12;
 assert.throws(()=>readStreetRays(file));
 record[2*4+3]=7;
 record[4*4]=NaN;
 assert.throws(()=>readStreetRays(file));
 const street=new StreetRadiance();
 street.update({} as WebGLRenderer,{wet:{value:0},dusk:{value:0}},new Vector3(),false);
 assert.equal(street.uniforms.raySize.value,0);
 assert.equal(street.uniforms.streetGI.value,0);
 street.dispose();
});

test("通学路只替换原规划中的八栋住宅、十棵树及指定花坛和街具",()=>{
 const count:Record<string,number>={};
 for(const [key,x,,z] of plan.items){
  const slot=commuteSlot(key,x,z);
  if(!slot)continue;
  count[key]=(count[key]??0)+1;
  if(key.startsWith("house"))assert.equal(commuteSlot(key.replace("house","distantHome"),x,z),homes);
  if(key.startsWith("tree"))assert.equal(commuteSlot(key.replace("tree","distantTree"),x,z),trees);
 }
 assert.deepEqual(count,{
  house1:3,house3:1,house5:1,house7:1,house10:1,house11:1,
  airCabinet:8,rainTank:5,towels:3,terraceHerbs:24,wallAc:6,climber:2,
  tree0:7,tree3:3,leafCrown0:7,leafCrown3:3,hedge0:6,hedge1:4,hydrangea0:22,hydrangea1:40,hydrangea3:4,
  flagstones:3,herbBed:2,meadow0:4,meadow1:4,fernFence:1,drive:1,lamp:3,wirepole:4,car3:1,
 });
 assert.equal(commuteSlot("house1",-187.53607,-146.88312),homes);
 assert.equal(commuteSlot("house1",-223.08287,-196.77462),0);
 assert.equal(commuteSlot("herbBed",-237.2,-159.4),0);
});

function model(file:string){
 const root=new Group();
 const row=commuteFiles.find(v=>v.file===file);
 const required=file===courtBase?["BlockSolid"]:row!.required;
 if(file===courtBase)root.userData.courts=[
  [-212.95,-169.62,6.54,7.24,0,6.2,-.058],
  [-224.1,-168.2,5.75,5.78,0,3.1,.062],
  [-207.66,-140.37,4.6,5.2,0,6.1,.033]
 ];
 for(const name of required){
  const mesh=new Mesh(new PlaneGeometry(),new MeshStandardMaterial());
  mesh.name=name;
  if(row?.slot===homes)mesh.material.name="HomeGlass";
  root.add(mesh);
 }
 return {scene:root,file,preparation:undefined};
}

test("新增院落先有实体再加入通行范围，切画质不移动墙体或原有路线",async()=>{
 const scene=new Scene(),nav=new TownPath(plan),old=plan.walls.length;
 const street=commuteDetail(scene,day,{value:0},axis,undefined,async file=>model(file));
 assert.equal(nav.blocked(-212.95,-169.62,.2,1.5,.24),false);
 await street.placeCourts(nav);
 assert.ok(scene.getObjectByName("BlockSolid"));
 for(const level of ["high","ultra","low","ultra"] as const){
  street.update(level,...atHome);await settle();street.update(level,...atHome);
  assert.equal(nav.blocked(-212.95,-169.62,.2,1.5,.24),true);
  assert.ok(Number.isFinite(nav.elevation(-215.3,-158.8,0)));
  assert.ok(Number.isFinite(nav.elevation(-217.05,-148.5,0)));
  assert.equal(street.models.get(courtBase)?.visible,level!=="ultra");
 }
 assert.equal(plan.walls.length,old);
 street.dispose();
});

test("新门口、车棚和自行车棚均从空地可达，原通学路线保持畅通",()=>{
 const rows=["homes/infill","roads/courts","courtyard/cycle","nature/gardens"].flatMap(key=>
   JSON.parse(readFileSync(new URL("../tools/town-art/commute/"+key+"-walls.json",import.meta.url),"utf8")));
 assert.ok(validSurvey(rows));
 const before=new TownPath(plan),after=new TownPath(plan);
 after.placeCourts(rows);
 for(const [x,z] of [[-211.6,-164.57],[-224.67,-164.24],[-206.58,-136.68],[-218,-166.16],
                     [-201.62,-137.67],[-207.684,-166.41],[-192,-161.67]] as const){
  assert.ok(Number.isFinite(after.elevation(x,z,0)));
  assert.deepEqual(after.route([-217.07,0,-148.85],[x,0,z])?.at(-1),[x,0,z]);
 }
 for(const line of plan.guide)for(let i=1;i<line.length;i++){
  const [x,z]=line[i-1]!,[endX,endZ]=line[i]!;
  if(Math.min(x,endX)>-175||Math.max(x,endX)<-245||Math.min(z,endZ)>-130||Math.max(z,endZ)<-186)continue;
  const n=Math.ceil(10*Math.hypot(endX-x,endZ-z));
  for(let j=0;j<n;j++){
   const X=x+(endX-x)*j/n,Z=z+(endZ-z)*j/n;
   if(!before.blocked(X,Z,.14,1.55,.247))assert.equal(after.blocked(X,Z,.14,1.55,.247),false,[X,Z].join(","));
  }
 }
});

test("缺少庭院外壳或通行范围越界时不产生隐形墙",async t=>{
 const warnings=t.mock.method(console,"warn",()=>{});
 for(const bad of ["missing","walls","shape"]){
  const scene=new Scene(),nav=new TownPath(plan);
  let reads=0;
  const street=commuteDetail(scene,day,{value:0},axis,undefined,async file=>{
   reads++;
   if(bad==="missing")throw Error("模拟缺件");
   const layer=model(file);
   if(bad==="walls")layer.scene.userData.courts[1][0]=NaN;
   if(bad==="shape")layer.scene.children[0]!.name="Broken";
   return layer;
  });
  await street.placeCourts(nav);
  assert.equal(nav.blocked(-212.95,-169.62,.2,1.5,.24),false);
  assert.equal(street.update("ultra",...atHome),0);
  assert.equal(reads,1);
  assert.equal(scene.children.length,0);
  street.dispose();
 }
 assert.equal(warnings.mock.callCount(),3);
});

test("极致档按距离预载，细节齐备后再在同一帧切换，往返边界不反复换模",async()=>{
 const scene=new Scene(),requests:string[]=[];
 let finish=()=>{};
 const street=commuteDetail(scene,day,{value:0},axis,undefined,async file=>{
  requests.push(file);
  if(file==="commute.glb")await new Promise<void>(done=>{finish=done;});
  return model(file);
 });
 await street.placeCourts(basic);
 assert.equal(street.update("high",...atHome),0);
 assert.equal(street.update("low",...atHome),0);
 assert.equal(street.update("ultra",-87,-153),0);
 assert.deepEqual(requests,[courtBase]);
 street.update("ultra",-100,-153);
 assert.equal(requests.length,all);
 await settle();
 assert.equal(street.update("ultra",...atHome),0);
 assert.equal(street.windows(),undefined);
 assert.equal(scene.children.filter(o=>o.visible).length,1);
 finish();
 await settle();
 assert.equal(scene.children.filter(o=>o.visible).length,1);
 assert.equal(street.update("ultra",...atHome),full);
 assert.equal(scene.children.filter(o=>o.visible).length,commuteFiles.length);
 assert.equal(street.windows()?.length,2);
 assert.equal(street.update("ultra",-119,-153),full);
 assert.equal(street.update("ultra",-111,-153),0);
 assert.equal(street.update("ultra",-119,-153),0);
 assert.equal(street.update("ultra",-126,-153),full);
 assert.equal(street.update("low",-126,-153),0);
 assert.equal(street.windows(),undefined);
 assert.equal(street.update("ultra",-126,-153),full);
 assert.equal(requests.length,all);
 street.dispose();
 assert.equal(scene.children.length,0);
});

test("最后一套材质就绪前整街保留原样，等待中退出不回填",async()=>{
 for(const abort of [true,false]){
  const scene=new Scene();
  let finish!:()=>void;
  const ready=new Promise<void>(resolve=>{finish=resolve;});
  let disposed=0;
  const street=commuteDetail(scene,day,{value:0},axis,undefined,async file=>model(file),async root=>{
   const lamp=root.getObjectByName("LampOpal");
   if(lamp instanceof Mesh){lamp.geometry.addEventListener("dispose",()=>disposed++);await ready;}
  });
  await street.placeCourts(basic);
  street.update("ultra",...atHome);
  await settle();
  assert.equal(street.update("ultra",...atHome),0);
  assert.equal(street.models.size,all-1);
  assert.deepEqual(scene.children.filter(o=>o.visible),[street.models.get(courtBase)]);
  if(abort)street.dispose();
  assert.equal(disposed,Number(abort));
  finish();
  await settle();
  assert.equal(street.update("ultra",...atHome),abort?0:full);
  assert.equal(street.models.size,abort?0:all);
  if(!abort)street.dispose();
  assert.equal(disposed,1);
  assert.equal(scene.children.length,0);
 }
});

test("已经载入的观察街景借给探索时复用几何和纹理，单独维护灯光材质",async()=>{
 const scene=new Scene(),walk=new Scene();
 const host=commuteDetail(scene,day,{value:0},axis,undefined,async file=>model(file));
 const away=commuteDetail(walk,day,{value:5},axis,host.models,async()=>{throw Error("不应重读已加载的场景");});
 await host.placeCourts(basic);
 await away.placeCourts(basic);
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
 assert.ok(scene.children.every(o=>o.visible===(o!==host.models.get(courtBase))));
 away.dispose();
 assert.equal(released,0);
 assert.equal(host.models.size,all);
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
 await street.placeCourts(basic);
 street.update("ultra",...atHome);
 await settle();
 for(let i=0;i<8;i++)assert.equal(street.update("ultra",...atHome),0);
 assert.equal(requests.length,all);
 assert.equal(warnings.mock.callCount(),1);
 assert.equal(discarded,1);
 assert.ok(scene.children.every(o=>o.visible===(o===street.models.get(courtBase))));
 damaged=false;
 street.update("ultra",0,0);
 street.update("ultra",...atHome);
 await settle();
 assert.equal(street.update("ultra",...atHome),full);
 assert.deepEqual(requests.slice(all),["commute-roads.glb"]);
 street.dispose();
 const late=commuteDetail(scene,day,{value:0},axis,undefined,async(file,signal)=>{
  if(file===courtBase)return model(file);
  await settle();
  assert.ok(signal?.aborted);
  const result=model(file);
  (result.scene.children[0] as Mesh).geometry.addEventListener("dispose",()=>{discarded++;});
  return result;
 });
 await late.placeCourts(basic);
 late.update("ultra",...atHome);
 late.dispose();
 await settle();
 assert.equal(discarded,all);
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

test("只替换东段车棚下的停放车辆",()=>{
 const x=-189.93318,z=-160.57004;
 const scene=new Scene(),mat=new MeshStandardMaterial();
 const block={items:[["car3",x,.024,z,-.238],["car3",x+2,.024,z,0]]} as Plan;
 const street=streetscape(scene,block,new Map([["car3",new BoxGeometry()]]),mat,mat);
 assert.deepEqual(street.rest.map(p=>p[1]),[x+2]);
 const camera=new PerspectiveCamera(68,1,.1,200);
 camera.position.set(x,0,z+8);camera.updateMatrixWorld();
 const batch=scene.getObjectByName("fixtures");
 assert.ok(batch instanceof BatchedMesh);
 for(const grade of [0,full,0]){
  street.update(x,z,grade);
  batch.onBeforeRender({} as WebGLRenderer,scene,camera,batch.geometry,batch.material,new Group());
  assert.equal(batch.getVisibleAt(0),grade===0);
 }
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
