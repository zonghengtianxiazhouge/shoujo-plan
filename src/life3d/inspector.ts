import {
  BackSide, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, PCFShadowMap, PlaneGeometry,
  Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer, type Object3D,
} from "three";
import { loadCast, loadPlace, loadCatalog } from "./assets.ts";
import { actorFile, cast, castIds, CastActor, type CastId } from "./cast-actor.ts";
import { LightRig } from "./lighting.ts";
import {fetchGameAsset} from "../adapters/game-assets.ts";
import type {Plan} from "./walk/path.ts";
import type { Locations } from "./catalog.ts";

const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const canvas=el<HTMLCanvasElement>("scene");
const locationSelect=el<HTMLSelectElement>("location"),motion=el<HTMLSelectElement>("motion"),seek=el<HTMLInputElement>("seek");
const play=el<HTMLButtonElement>("play"),zoomButton=el<HTMLButtonElement>("zoom");
const dynamic=el<HTMLInputElement>("dynamics"),outfit=el<HTMLInputElement>("outfit"),loadMsg=el("load");
const actorMap=new Map<CastId,CastActor>(),scene=new Scene(),roomGroup=new Group(),studioGroup=new Group();
const camera=new OrthographicCamera(-2,2,1,-1,.025,140);

let renderer:WebGLRenderer, lights:LightRig,locations:Locations;
let started=false,time=0,paused=false,near=false,selected:CastId="mio",azimuth=0,tilt=.035,zoom=1,cut=true;
let last=0,lastTimer=-1,drawCalls=0,triangles=0,rendered=0,frameSeconds=0,error="";
let dragging=false,lastX=0,lastY=0,width=0,height=0;
const classroomX=3.04,rowY=.0101;
const goTo=new Vector3(),focus=new Vector3();
const offsets=[-1.32,-.44,.44,1.32];

function contact(){
  const mesh=new Mesh(new PlaneGeometry(.58,.5),new ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
    vertexShader:"varying vec2 p;void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:"varying vec2 p;void main(){float a=(1.-smoothstep(.04,.52,length(p)));gl_FragColor=vec4(.19,.19,.23,.31*a);}",
  }));
  mesh.rotation.x=-Math.PI/2;return mesh;
}
function select(id:CastId){
  selected=id;
  for(const b of el("cast-list").querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.id===id));
  const actor=actorMap.get(id);
  outfit.disabled=!actor?.canChange;outfit.checked=actor?.alternateOn??false;
  el("outfitLabel").textContent=cast[id].outfit;
}
function chooseCamera(close:boolean){
  near=close;zoom=1;zoomButton.setAttribute("aria-pressed",String(near));
  zoomButton.textContent=near?"返回同屏":"近看角色";
}
function resetView(){azimuth=0;tilt=.035;zoom=1;}
function setMotion(name:string){
  if(![...motion.options].some(o=>o.value===name))throw Error("未知动作 "+name);
  motion.value=name;time=0;cut=true;
  el("poseLabel").textContent=motion.selectedOptions[0]!.textContent;
  render(0);
}
function setPaused(value:boolean){
  paused=value;play.textContent=paused?"继续":"暂停";play.setAttribute("aria-pressed",String(paused));
}
function changePlace(id:string){
  const indoor=id==="classroom";
  locationSelect.value=indoor?"classroom":"studio";
  roomGroup.visible=indoor;studioGroup.visible=!indoor;
  resetView();
  if(lights&&locations)lights.set(10.5*3600000,false,locations.classroom!,"default");
  render(0);
}
function duration(){return actorMap.get("mio")?.clips.get(motion.value)?.duration??1;}
function info(){
  const actors=castIds.map(id=>{
    const a=actorMap.get(id);
    if(!a)return {id,ready:false};
    const qp=(n:string)=>a.bones.get(n)?.quaternion.toArray();
    const snapshots = Object.fromEntries(["hairbackupper","hairbacklower","hairfrontlupper","hairfrontrupper",
      "skirtfrontl","skirtfrontr","skirtbackl","skirtbackr"].map(n=>[n,qp(n)]));
    const visible=(names:Object3D[])=>names.filter(o=>o.visible).map(o=>o.userData.name??o.name);
    return {id,world:cast[id].world,ready:true,skinCount:a.skinCount,boneCount:a.bones.size,clip:a.clip,
      clipCount:a.clips.size,source:actorFile(id),heightCm:cast[id].height,outfit:a.alternateOn?"alternate":"default",
      canChange:a.canChange,defaultVisible:visible(a.original),alternateVisible:visible(a.alternate),
      mioOutfit:id==="mio"?(a.alternateOn?"pajamas":"uniform"):undefined,
      hips:qp("hips"),thigh:qp("thighl"),drape:snapshots,
      dynamicAngle:a.dynamics.maxAngle,collisionLimits:a.dynamics.contacts};
  });
  return {ready:started,error,scene:locationSelect.value,clip:motion.value,time,paused,dynamics:dynamic.checked,
    selected,near,actors,drawCalls,triangles,rendered,frameSeconds,viewport:[width,height]};
}
function render(dt:number){
  if(!started)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  if(w!==width||h!==height){
    width=w;height=h;renderer.setDrawingBufferSize(w,h,Math.min(devicePixelRatio,1.55,1500/w));
  }
  const aspect=w/h,position=castIds.indexOf(selected);
  const viewHeight=near ? 1.11 : Math.max(1.98,3.58/aspect);
  camera.top=viewHeight/(2*zoom);camera.bottom=-camera.top;
  camera.right=camera.top*aspect;camera.left=-camera.right;
  const school=locationSelect.value==="classroom";
  focus.set(classroomX,rowY+(near?1.13:.805),near?offsets[position]!:0);
  const distance=4.4;
  goTo.set(-Math.cos(azimuth)*distance,tilt*distance,Math.sin(azimuth)*distance);
  camera.position.copy(focus).add(goTo);camera.lookAt(focus);camera.updateProjectionMatrix();
  for(const actor of actorMap.values())actor.pose(motion.value,time,dt,dynamic.checked,school?.021:.037,cut);
  cut=false;
  lights.tick(time,focus);
  renderer.render(scene,camera);
  drawCalls=renderer.info.render.calls;triangles=renderer.info.render.triangles;rendered++;
  const frame=Math.floor(time*12);
  if(frame!==lastTimer||dt===0){
    el("timer").textContent=time.toFixed(2)+" s";seek.value=String(Math.round((time%duration())/duration()*1000));lastTimer=frame;
  }
}
function animate(now:number){
  requestAnimationFrame(animate);
  const elapsed=last?(now-last)/1000:0;
  last=now;
  if(!started||document.hidden)return;
  frameSeconds=elapsed;
  const dt=paused?0:Math.min(.08,elapsed);
  if(!paused)time+=dt;
  if(!paused||cut)render(dt);
}
function stopWith(e:unknown){
  error=e instanceof Error?e.message:String(e);
  loadMsg.hidden=false;loadMsg.textContent="无法打开检片室。"+error;console.error(e);
}
// Keep the neutral inspection camera and four actors in their own coordinates.
// Use the actual school on the town plan for their classroom backdrop.
async function classroom(){
  const [city,plan]=await Promise.all([loadPlace("town.glb"),
    fetchGameAsset("life3d/plan.json").then(r=>r.json() as Promise<Plan>)]);
  const [x,y,z]=plan.sites.classroom!;
  const floor=plan.items.filter(([,u,h,v])=>Math.abs(u-x)<12&&Math.abs(v-z)<12&&h>=y&&h<y+3.6);
  const board=floor.filter(([key])=>key==="chalkFront").sort((a,b)=>
    Math.hypot(a[1]-x,a[3]-z)-Math.hypot(b[1]-x,b[3]-z))[0];
  if(!board)throw Error("青庭町教室缺少黑板");
  const [,front,base,mid,yaw]=board;
  // Line up in the aisle between the raised lectern and the first student row.
  // Only transform the backdrop. The cast retains its calibrated metric ruler.
  const aisle=1.99;
  roomGroup.position.set(classroomX+aisle,rowY,0);
  roomGroup.rotation.y=-Math.PI/2-yaw;
  const material=new MeshLambertMaterial({vertexColors:true,side:DoubleSide,flatShading:true});
  const parts=new Map<string,Mesh>();
  city.scene.traverse(o=>{if(o instanceof Mesh)parts.set(o.name,o)});
  const axis=new Vector3(1,0,0).applyAxisAngle(new Vector3(0,1,0),-roomGroup.rotation.y);
  for(const [name,u,h,v,angle] of [...floor,...plan.items.filter(([key])=>key==="schoolWing")]){
    // A measuring shot needs a clear foreground even when rotated.
    if(name!=="schoolWing"){
      if(Math.hypot(u-front,v-mid)>5.3||name.startsWith("Glass"))continue;
      if(name!=="homeroom"&&(u-front)*axis.x+(v-mid)*axis.z < -aisle)continue;
    }
    const source=parts.get(name);
    if(!source)continue;
    const mesh=new Mesh(source.geometry,material);
    mesh.position.set(u-front,h-base,v-mid);
    mesh.rotation.y=angle;
    roomGroup.add(mesh);
  }
}
async function init(){
  renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});
  renderer.setClearColor(new Color(0xe7eae4));
  renderer.shadowMap.enabled=false;renderer.shadowMap.type=PCFShadowMap;
  lights=new LightRig(scene);
  scene.add(roomGroup,studioGroup);
  const cove=new Mesh(new SphereGeometry(31,40,20),new MeshBasicMaterial({color:0xdde4de,side:BackSide,toneMapped:false}));
  cove.position.set(classroomX,1,0);studioGroup.add(cove);
  const floor=new Mesh(new PlaneGeometry(55,55),new MeshBasicMaterial({color:0xd6dcd0,toneMapped:false}));
  floor.rotation.x=-Math.PI/2;floor.position.y=rowY-.001;studioGroup.add(floor);
  const status=new Map<CastId,string>();
  const updateLoading=()=>{
    loadMsg.textContent="正在载入角色与教室　"+status.size+"/4";
  };
  const catalogTask=loadCatalog().then(v=>{locations=v.locations;});
  const roomTask=classroom();
  const actorTask=Promise.all(castIds.map(async(id,i)=>{
    const [data,home]=await Promise.all([loadCast(id),id==="mio"?loadPlace("mio-home.glb"):undefined]);
    const actor=new CastActor(id,data,home?.scene);
    if(!actor.canChange)throw Error(cast[id].name+" 缺少可替换服装几何");
    actor.root.position.set(classroomX,rowY,offsets[i]!);actor.root.rotation.y=-Math.PI/2;
    lights.paint(actor.root,true,false);scene.add(actor.root);actorMap.set(id,actor);
    const shadow=contact();shadow.position.set(classroomX,rowY+.003,offsets[i]!);scene.add(shadow);
    status.set(id,"ready");updateLoading();
  }));
  await Promise.all([catalogTask,roomTask,actorTask]);
  started=true;loadMsg.hidden=true;
  select(selected);changePlace(locationSelect.value);setMotion("idle");requestAnimationFrame(animate);
}
for(const id of castIds){
  const b=document.createElement("button");b.type="button";b.className="person";b.dataset.id=id;
  b.title=cast[id].name;
  const strong=document.createElement("strong"),small=document.createElement("small");
  strong.textContent=cast[id].name;
  small.textContent=cast[id].height+" cm";b.append(strong,small);el("cast-list").append(b);
  b.onclick=()=>{select(id);render(0);};
}
play.onclick=()=>setPaused(!paused);
motion.onchange=()=>setMotion(motion.value);
dynamic.onchange=()=>{cut=true;render(0);};
outfit.onchange=()=>{actorMap.get(selected)?.wear(outfit.checked);select(selected);render(0);};
seek.oninput=()=>{setPaused(true);time=duration()*Math.min(.99999,Number(seek.value)/1000);cut=true;render(0);};
zoomButton.onclick=()=>{chooseCamera(!near);resetView();render(0);};
el("reset").onclick=()=>{resetView();render(0);};
locationSelect.onchange=()=>changePlace(locationSelect.value);
canvas.onpointerdown=e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture(e.pointerId);};
canvas.onpointermove=e=>{
  if(!dragging)return;
  azimuth+=(e.clientX-lastX)*.012;tilt=Math.max(-.23,Math.min(.5,tilt+(lastY-e.clientY)*.004));
  if(locationSelect.value==="classroom")azimuth=Math.max(-.56,Math.min(.56,azimuth));
  lastX=e.clientX;lastY=e.clientY;render(0);
};
canvas.onpointerup=canvas.onpointercancel=()=>{dragging=false;};
canvas.addEventListener("wheel",e=>{
  e.preventDefault();zoom=Math.max(.64,Math.min(2.1,zoom*Math.exp(-e.deltaY*.001)));render(0);
},{passive:false});
document.addEventListener("visibilitychange",()=>{last=0;});
canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();started=false;stopWith("图形上下文已中断，重新载入可恢复。");});
Object.assign(window,{castStudio:{
  snapshot:info,
  poseAt:(clip:string,seconds:number)=>{setPaused(true);if(motion.value!==clip)setMotion(clip);time=seconds;cut=true;render(0);},
  step:(count:number,h=1/60)=>{setPaused(true);for(let i=0;i<count;i++){time+=h;render(h);}},
  setView:(place:string,yaw=0)=>{changePlace(place);azimuth=yaw;render(0);},
}});
select("mio");init().catch(stopWith);
