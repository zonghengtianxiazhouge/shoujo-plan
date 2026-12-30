import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {BatchedMesh,BoxGeometry,Group,InstancedMesh,Mesh,MeshStandardMaterial,PerspectiveCamera,
 PlaneGeometry,Scene,Texture,Vector3,type WebGLRenderer} from "three";
import {commuteDetail} from "../src/life3d/walk/commute-detail.ts";
import {Contact} from "../src/life3d/walk/contact.ts";
import {readStreetRays,StreetRadiance} from "../src/life3d/walk/street-radiance.ts";
import {buildingSlot,campus,campusFiles,commuteFiles,commuteSlot,courtBase,detailFiles,homes,interiors,millFiles,millSurface,network,paving,roadside,trees,validSurvey,woodland} from "../src/life3d/walk/commute-layout.ts";
import type {Daylight} from "../src/life3d/walk/daylight.ts";
import {streetscape} from "../src/life3d/walk/grove.ts";
import {roadMirrors} from "../src/life3d/walk/mirrors.ts";
import {TownPath,type Plan} from "../src/life3d/walk/path.ts";

const full=homes|roadside|trees|interiors|paving;
const day={uniforms:{}} as Daylight;
const axis={value:new Vector3(0,1,0)};
const atHome:[number,number]=[-220,-153];
const settle=()=>new Promise<void>(resolve=>setImmediate(resolve));
const plan:Plan=JSON.parse(readFileSync(new URL("../assets/life3d/plan.json",import.meta.url),"utf8"));
const basic={placeCourts(){}};
const all=commuteFiles.length+2;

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

test("光追按实体网格和实例校验跳转、顶点与材质，禁用时不取数据",()=>{
 // A single local triangle, followed by one placement of its root.
 const file=new ArrayBuffer(32+4096*16+2);
 const header=new Uint32Array(file,0,8);
 header.set([0x32525451,269,264,1,1,1,1,2]);
 new Uint8Array(file,32+4096*16).set([91,93]);
 const record=new Uint32Array(file,32,4096*4);
 record[259*4+3]=264;record[259*4+7]=1;
 for(let i=0;i<3;i++)record[(261+i)*4+3]=256+i;
 record[264*4+3]=269;record[264*4+7]=259;
 for(let i=0;i<3;i++)record[266*4+5*i]=0x3f800000;
 const data=readStreetRays(file);
 assert.equal(data.size,269);
 assert.equal(data.placed,1);
 assert.equal(data.tree.image.width,4096);
 assert.equal(data.tree.internalFormat,'RGBA32UI');
 assert.equal(data.words.buffer,file);
 data.tree.dispose();
 assert.throws(()=>readStreetRays(file.slice(0,-1)));
 for(const [at,value] of [[259*4+3,259],[264*4+7,264],[261*4+3,259],[256*4+3,1],[266*4,0x7fc00000]] as const){
  const prior=record[at]!;
  record[at]=value;
  assert.throws(()=>readStreetRays(file));
  record[at]=prior;
 }
 header[4]=2;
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
 const row=detailFiles.find(v=>v.file===file);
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

test("住宅和校园仅覆盖原定室内陈设与建筑，不接管门、指针、风扇和睡眠互动",()=>{
 const count=new Map<number,number>();
 for(const [name,x,y,z] of plan.items){
  const slot=buildingSlot(name,x,z,y);
  if(!slot)continue;
  assert.doesNotMatch(name,/^(homeSlider|verandaSlider|classFan|linen|asleep|shortHand|longHand|sweepHand)/);
  count.set(slot,(count.get(slot)??0)+1);
 }
 assert.equal(count.get(interiors),579);
 assert.equal(count.get(campus),2517);
 assert.equal(count.get(paving),829);
 assert.equal(count.get(homes),188);
 assert.equal(buildingSlot('house1',-223.08287,-196.77462,0),homes);
 assert.equal(buildingSlot('distantHome10',-313.63093,-103.7652,0),homes);
 assert.equal(buildingSlot('airCabinet',-219.66706,-197.71347,.612),homes);
 assert.equal(buildingSlot('airCabinet',-219.66706,-197.71347,0),0);
 assert.equal(count.get(woodland),711);
 assert.equal(buildingSlot("roadSheet_lane",0,0,0),paving);
 assert.equal(buildingSlot("roadSheet_lane",5,0,0),0);
 assert.equal(buildingSlot("roadSheet_lake",0,0,0),0);
 assert.equal(buildingSlot('schoolWing',56,-84,0),campus);
 assert.equal(buildingSlot('Glass3762x1780',18,-84,1.836),campus);
 assert.equal(buildingSlot('Glass3762x1780',54,-84,1.836),0);
 assert.equal(buildingSlot('classChair',90,-83,0),0);
 assert.equal(buildingSlot('annexWest',-12,-84.73,0),campus);
 assert.equal(buildingSlot('annexWest',-12,-84.73,3.6),0);
 assert.equal(buildingSlot('tennisCourt',16.42,-142.42,0),campus);
 assert.equal(buildingSlot('bench',24.732,-140.379,.016),campus);
 assert.equal(buildingSlot('bench',24.732,-140.379,0),0);
 assert.equal(buildingSlot('yardNet',8.42,-162.42,0),campus);
 assert.equal(buildingSlot('yardNet',6.42,-140.42,0),0);
 assert.equal(buildingSlot('vending',38.102,-44.014,.011),campus);
 assert.equal(buildingSlot('vending',49,-116.334,0),campus);
 assert.equal(buildingSlot('vending',-359.82291,-7.18383,.004),0);
 assert.equal(buildingSlot('vending',39.392,-44.014,0),0);
 assert.equal(buildingSlot('waterStation',50.652,-116.338,0),campus);
 assert.equal(buildingSlot('waterStation',50.652,-116.339,0),0);
 assert.equal(buildingSlot('car2',-615.96082,134.43892,.024),woodland);
 assert.equal(buildingSlot('car6',-644.3708,63.74933,.024),woodland);
 assert.equal(buildingSlot('car6',-671.25984,-221.50366,.024),0);
 assert.equal(buildingSlot('car1',-308.29664,-185.32851,.024),interiors);
 assert.equal(buildingSlot('car1',-308.29664,-185.32851,0),0);
 assert.equal(buildingSlot('railwalk',-660.54219,40.43731,0),woodland);
 assert.equal(buildingSlot('rail',-665.18344,42.47023,0),woodland);
 assert.equal(buildingSlot('blinker',-660.54219,40.43731,0),0);
 assert.equal(buildingSlot('barrier',-660.54219,40.43731,0),0);
 for(const prefix of ['tree','leafCrown','distantTree']){
  assert.equal(buildingSlot(prefix+'3',27.651,-116.017,0),campus);
  assert.equal(buildingSlot(prefix+'3',27.651,-116.019,0),0);
  assert.equal(buildingSlot(prefix+'1',-232.14719,-177.2533,0),interiors);
 }
});

test("校内外同时就绪才替换原楼，西侧街区缺件不影响校园",async()=>{
 const scene=new Scene(),requests:string[]=[];
 let finish!:()=>void;
 const school=commuteDetail(scene,day,{value:0},axis,undefined,async file=>{
  requests.push(file);
  if(file==='ultra-classroom.glb')await new Promise<void>(done=>{finish=done;});
  const layer=model(file);
  if(file==='ultra-classroom.glb'){
   const glass=layer.scene.getObjectByName('AnnexWestSash_glass') as Mesh<PlaneGeometry,MeshStandardMaterial>;
   glass.material.name='CampusGlass';
  }
  return layer;
 });
 const enter=()=>school.update("ultra",56,-85);
 assert.equal(school.update("high",56,-85),0);
 assert.equal(requests.length,0);
 assert.equal(enter(),0);
 await settle();
 assert.deepEqual(requests,[network.file,...campusFiles.map(f=>f.file)]);
 assert.equal(enter(),paving);
 assert.deepEqual(scene.children.filter(o=>o.visible),[school.models.get(network.file)]);
 assert.equal(school.windows(),undefined);
 finish();await settle();
 assert.equal(enter(),campus|paving);
 assert.equal(school.windows()?.length,1);
 assert.ok(scene.children.every(o=>o.visible));
 assert.equal(school.update("high",56,-85),0);
 assert.equal(school.windows(),undefined);
 assert.ok(scene.children.every(o=>!o.visible));
 assert.equal(enter(),campus|paving);
 assert.equal(school.windows()?.length,1);
 school.dispose();
 assert.equal(scene.children.length,0);
});

test("河湾住宅和树木一起切换，回家沿用同一份房型且不留下旧门面",async()=>{
 const scene=new Scene(),requests:string[]=[];
 let finish!:()=>void;
 const street=commuteDetail(scene,day,{value:0},axis,undefined,async file=>{
  requests.push(file);
  if(file==='ultra-woodland.glb')await new Promise<void>(done=>{finish=done;});
  return model(file);
 });
 await street.placeCourts(basic);
 assert.equal(street.update("high",-657,55),0);
 const approach=()=>street.update("ultra",-657,55);
 assert.equal(approach(),0);
 await settle();
 assert.deepEqual(requests,[courtBase,network.file,...millFiles.map(f=>f.file)]);
 assert.equal(approach(),paving);
 finish();await settle();
 assert.equal(approach(),paving|homes|woodland);
 const shared=street.models.get(millFiles[0].file);
 assert.ok(shared?.visible);
 assert.ok(street.models.get(courtBase)?.visible);
 assert.equal(street.update("ultra",...atHome),paving);
 assert.ok(!shared.visible);
 await settle();
 assert.equal(street.update("ultra",...atHome),full);
 assert.ok(shared.visible);
 assert.ok(!street.models.get(courtBase)?.visible);
 assert.equal(requests.filter(f=>f===millFiles[0].file).length,1);
 assert.equal(requests.length,new Set(requests).size);
 assert.equal(approach(),paving|homes|woodland);
 assert.ok(street.models.get(courtBase)?.visible);
 street.dispose();
 assert.equal(scene.children.length,0);
});

test("澡堂两张长椅与院面齐平，保留外沿倒角、门槛和街面高度",()=>{
 const x=-641.04094,z=102.01587,c=Math.cos(2.10859),s=Math.sin(2.10859);
 const elevation=(u:number,v:number,y=.022)=>millSurface(x+c*u+s*v,z-s*u+c*v,y);
 const benches=plan.items.filter(([key,X,Y,Z])=>key==="bench"&&buildingSlot(key,X,Z,Y)===homes);
 assert.equal(benches.length,2);
 for(const [,X,Y,Z] of benches)assert.equal(millSurface(X,Z,Y),.118);
 assert.equal(elevation(0,.5),.118);
 assert.equal(elevation(0,4.53),.065);
 assert.equal(elevation(0,4.72),.022);
 assert.equal(elevation(5.34,2),.022);
 assert.equal(elevation(-5.34,2),.022);
 assert.equal(elevation(0,.03),.022);
 assert.equal(elevation(0,.5,.166),.166);
 assert.equal(elevation(0,.5,-.3),-.3);
 assert.equal(millSurface(-657,54,.023),.023);
});

test("南岸两辆停放车辆的轮底随铺面抬高，坡脚接回原路且不抬起高层物件",()=>{
 for(const [key,x,z,yaw,height,end,toe] of [
  ["car2",-616.74477,135.04558,2.25259,.114,3.237,3.863],
  ["car6",-643.45957,63.35913,-1.143,.011,3.037,3.33],
 ] as const){
  assert.equal(buildingSlot("drive",x,z,0),woodland);
  assert.equal(buildingSlot("drive",x,z+1,0),0);
  const [,X,,Z,turn]=plan.items.find(([name,u,y,v])=>name===key&&buildingSlot(name,u,v,y)===woodland)!;
  for(const u of [-.651,.651])for(const v of [-1.112,1.112]){
   assert.equal(millSurface(X+Math.cos(turn)*u+Math.sin(turn)*v,Z-Math.sin(turn)*u+Math.cos(turn)*v,0),height);
  }
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const ramp=(u:number,v:number,h=0)=>millSurface(x+c*u+s*v,z-s*u+c*v,h);
  assert.equal(ramp(1.38,.21),height);
  assert.equal(ramp(1.4,.21),0);
  assert.ok(Math.abs(ramp(0,(end+toe)/2)-(height-.005)*.5)<1e-6);
  if(key==='car6')assert.ok(Math.abs(ramp(0,(end+toe)/2,.011)-.003)<1e-6);
  assert.equal(ramp(0,toe+.01),0);
  assert.equal(ramp(0,0,.42),.42);
 }
});

test("新门口、车棚和自行车棚均从空地可达，原通学路线保持畅通",()=>{
 const rows=["homes/infill","roads/courts","courtyard/cycle","nature/gardens","roads/outbuildings"].flatMap(key=>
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
  if(Math.min(x,endX)>-175||Math.max(x,endX)<-329||Math.min(z,endZ)>-130||Math.max(z,endZ)<-189)continue;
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
   if(file===network.file)return model(file);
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
 assert.deepEqual(requests,[courtBase,network.file]);
 street.update("ultra",-100,-153);
 assert.equal(requests.length,all);
 await settle();
 assert.equal(street.update("ultra",...atHome),paving);
 assert.equal(street.windows(),undefined);
 assert.equal(scene.children.filter(o=>o.visible).length,2);
 finish();
 await settle();
 assert.equal(scene.children.filter(o=>o.visible).length,2);
 assert.equal(street.update("ultra",...atHome),full);
 assert.equal(scene.children.filter(o=>o.visible).length,commuteFiles.length+1);
 assert.equal(street.windows()?.length,2);
 assert.equal(street.update("ultra",-119,-153),full);
 assert.equal(street.update("ultra",-111,-153),paving);
 assert.equal(street.update("ultra",-119,-153),paving);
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
  assert.equal(street.update("ultra",...atHome),paving);
  assert.equal(street.models.size,all-1);
  assert.deepEqual(scene.children.filter(o=>o.visible),[street.models.get(courtBase),street.models.get(network.file)]);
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
 for(let i=0;i<8;i++)assert.equal(street.update("ultra",...atHome),paving);
 assert.equal(requests.length,all);
 assert.equal(warnings.mock.callCount(),1);
 assert.equal(discarded,1);
 assert.ok(scene.children.every(o=>o.visible===(o===street.models.get(courtBase)||o===street.models.get(network.file))));
 damaged=false;
 street.update("ultra",0,0);
 street.update("ultra",...atHome);
 await settle();
 assert.equal(street.update("ultra",...atHome),full);
 assert.deepEqual(requests.slice(all),[...campusFiles.map(f=>f.file),"commute-roads.glb"]);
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
