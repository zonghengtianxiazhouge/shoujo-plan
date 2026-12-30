import {FrameQueue} from "../frame-queue.ts";
import {selectedQuality,type Quality,pixelRatio} from "../quality.ts";
import * as T from "three";
import {LightRig} from "../lighting.ts";
import {Mio} from "../mio.ts";
import {release,retained,loadCatalog,loadMio} from "../assets.ts";
import {type Plan,type Point} from "./path.ts";
import {rainGear} from './umbrella.ts';
import {bell} from './classmates.ts';
import {StairPose} from './stair-pose.ts';
import {PivotFeet} from '../pivot-feet.ts';
import {Gait} from './gait.ts';
import {flightAt} from './stairs.ts';
import {walkerLayer} from './mirrors.ts';
import {Walker,heading} from "./walker.ts";
import {Waymarks} from './waymarks.ts';
import {trail} from './trail.ts';
import {Rest,seats} from './bench.ts';

import {buildDistrict,townPass,type TownAssets} from './district.ts';
import {idleBuild} from "../idle-build.ts";
import {townBuffers} from './contact.ts';
import {startScene,type OpeningSurface} from '../opening-surface.ts';
const clamp=T.MathUtils.clamp;
// Build the placements, not a second running world. No draws, shader
// compiles, controller, live weather or time advance until actual entry.
export function prepareVisit(render:T.WebGLRenderer,town:TownAssets&{plan:Plan}){
 const {city,nav,plan}=town;
 const walker=new Walker(plan,nav);
 const pending=idleBuild(async next=>{
  const pass=townPass(render,plan,town.resources);
  try{
   return await buildDistrict(render,plan,nav,walker.traffic,undefined,{city,pass,next},town);
  }catch(error){
   // Even a partial build owns a webglcontextlost listener.
   pass.dispose(retained(city.scene));
   throw error;
  }
 });
 return {...pending,walker};
}

export interface WalkAssets extends TownAssets {
 visit?:ReturnType<typeof prepareVisit>;
 plan:Plan;
 renderer:T.WebGLRenderer;
 actor:Pick<Awaited<ReturnType<typeof loadMio>>,"scene"|"animations">;
 clips:Awaited<ReturnType<typeof loadCatalog>>["clips"];
}
// A direct visit uses the same idle program links and parallel asset reads
// as observation, but never starts the simulation or constructs a LifeStage.
export async function enterWalk(canvas:HTMLCanvasElement,signal:AbortSignal,opening?:OpeningSurface){
 const {surface:{renderer},actor,warm}=startScene(canvas,opening);
 let player:Awaited<typeof actor>|undefined;
 let town:Awaited<ReturnType<typeof warm.take>>|undefined;
 // A second visit can start as soon as the modal closes. Don't let the
 // abandoned title's plan start linking, or parse two sets of models.
 signal.addEventListener("abort",warm.dispose,{once:true});
 try{
  player=await actor;
  signal.throwIfAborted();
  town=await warm.take();
  signal.throwIfAborted();
 }catch(error){
  if(player)release(player[1].scene);
  if(town){
   town.clear?.();town.pass?.dispose();release(town.city.scene);
  }else warm.dispose();
  renderer.dispose();renderer.forceContextLoss();
  throw error;
 }finally{signal.removeEventListener("abort",warm.dispose);}
 const [{clips},model]=player;
 return assemble(renderer,town.plan,model,clips,signal,undefined,town).finally(town.clear);
}

// Retain the explicit plan route for inspection tools and borrowed visits.
export async function loadWorld(canvas:HTMLCanvasElement,plan:Plan,signal?:AbortSignal,shared?:WalkAssets){
 const [actor,{clips}]=shared?[shared.actor,shared] as const:await Promise.all([loadMio(),loadCatalog()]);
 signal?.throwIfAborted();
 const render=shared?.renderer??new T.WebGLRenderer(townBuffers(canvas));
 return assemble(render,plan,actor,clips,signal,shared);
}

async function assemble(render:T.WebGLRenderer,plan:Plan,actor:WalkAssets["actor"],clips:WalkAssets["clips"],
 signal?:AbortSignal,shared?:WalkAssets,town?:Parameters<typeof buildDistrict>[5]){
 const owner=shared&&retained(actor.scene);
 const reducedMotion=window.matchMedia("(prefers-reduced-motion: reduce)");
 let mio:Mio;
 try{
  mio=new Mio(actor,clips);
 }catch(error){
  release(actor.scene,owner);
  shared?.visit?.dispose();
  if(town){town.pass?.dispose();release(town.city.scene);}
  releaseRenderer();
  throw error;
 }
 const walker=shared?.visit?.walker??new Walker(plan,shared?.nav),{nav,traffic}=walker;
 render.shadowMap.enabled=true;render.shadowMap.type=T.PCFShadowMap;

 function releaseActor(){mio.dispose();release(mio.root,owner);mio.root.removeFromParent();}
 function releaseRenderer(){if(!shared){render.dispose();render.forceContextLoss();}}
 const district=await (shared?.visit?.take()??buildDistrict(render,plan,nav,traffic,signal,town,shared)).catch(error=>{
  releaseActor();releaseRenderer();
  throw error;
 });
 if(signal?.aborted){
  releaseActor();district.dispose();releaseRenderer();
  throw signal.reason;
 }
 const {scene,surface}=district;
 const frames=new FrameQueue(render.getContext() as WebGL2RenderingContext);
 const signs=new Waymarks(nav),drawTrail=trail(scene,surface),seatAt=seats(nav);
 let rest:Rest|undefined,seat:ReturnType<typeof seatAt>,showTrail=true;
 let idle=0,gesture=0;
 const standing=['stand__tuck','stand__collar','stand__fold'];
 const seated=['bench__breeze','bench__drift','bench__ease'];
 const cam=new T.PerspectiveCamera(48,1,.045,740);
 const rig=new LightRig(new T.Scene());
 rig.paint(mio.root,true,false);scene.add(mio.root);

 const step=district.footContact(mio.root);
 const gait=new Gait(mio.root),restFeet=new PivotFeet(mio.root);
 let level=0;
 const feet=new StairPose(mio.root,district.surface);
 const umbrella=rainGear(mio,district.source,plan,district.lighting.shade.value,actor.animations.find(a=>a.name==='drink')!);
 mio.root.traverse(o=>{o.layers.enable(walkerLayer);o.layers.disable(0)});
 cam.layers.enable(walkerLayer);
 let seconds=0,hour=15.21,rain=false,weekday=1;
 let tilt=.049,zoom=3.261,first=false,elapsed=0,last='';
 let distance=NaN,focus=NaN,lift=0;
 const glance={yaw:0,pitch:0};
 const target=new T.Vector3(),arm=new T.Vector3(),sideEye=new T.Vector3();

 // Look ahead along the physical path to begin pulling in before a
 // doorway, column or stair landing enters the view. Test in world metres.
 function clearance(x:number,y:number,z:number,h:number,a:number,d:number,soon:boolean){
  const pitch=tilt+lift;
  const px=-Math.sin(a)*Math.cos(pitch),py=Math.sin(pitch),pz=Math.cos(a)*Math.cos(pitch);
  const stride=soon?.099:.072;
  for(let r=.172;r<d+.068;r+=stride){
   const H=h+py*r;
   // The low seated target starts within this bench's own solid.
   if(rest&&r<.54&&H>y+.77)continue;
   if(H<y+.23||district.obstructed(x+px*r,H,z+pz*r,soon?.181:.118,soon)){
    return Math.max(0,r-(soon?.194:.135));
   }
  }
  return d;
 }
 function reset(p:Point,a:number,pitch:number,d:number){
  walker.person=p;walker.yaw=a;walker.face=Math.PI-a;tilt=pitch;zoom=d;
  walker.cancel();signs.clear();rest=seat=undefined;idle=0;last='';distance=focus=NaN;lift=0;
 }
 function depart(id:string){
  const goal=nav.goals[id];
  if(!goal)return false;
  const [x,y,z,a]=goal;
  reset([x,y,z],a,.089,3.29);
  return true;
 }
 function go(k:string|Point,mark=false){
  signs.clear();walker.cancel();
  if(mark)return signs.mark(walker.person,k);
  if(!walker.guide(k))return false;
  if(rest)rest.rising=true;
  return true;
 }
 function sit(){
  if(rest){rest.rising=true;return}
  if(!seat||walker.route.length)return;
  walker.cancel();rest=new Rest(seat,walker.face);
  if(first)walker.look(Math.PI-seat.face-walker.yaw);
 }
 function frame(dt:number,fwd=0,side=0,run=false){
  dt=Math.min(.115,dt);seconds+=dt;
  if(rest&&(fwd||side))rest.rising=true;
  const pose=rest?.pose(dt,walker.person);
  if(!pose)rest=undefined;
  walker.frame(dt,fwd,side,run,!!pose);
  const {person,walking,yaw}=walker;
  const x=pose?.x??person[0],z=pose?.z??person[2],y=person[1];
  const h=pose?T.MathUtils.lerp(surface(person[0],person[2],y),surface(x,z,pose.y,true),pose.lower):surface(x,z,y);
  const face=pose?.face??walker.face,lower=pose?.lower??0;
  seat=rest||walking||walker.route.length?undefined:seatAt(person);
  signs.update(person);

  hour+=dt/3600;
  if(hour>=24){hour-=24;weekday=(weekday+1)%7;}
  const nearby=district.update(person,dt,!last,hour,rain,undefined,bell(weekday,hour,rain),weekday);
  const stairs=flightAt(plan,x,y,z);
  const base=pose?.clip??(walking?run&&!stairs?'jog':'walk':'stand');
  const still=(base==='bench'||base==='stand')&&!rain&&!stairs;
  const sequence=base==='bench'?seated:standing;
  idle=still?idle+dt:0;
  let clip=base;
  if(still&&last.startsWith(base+'__')&&elapsed+dt<clips[last]!.seconds)clip=last;
  else if(idle>7){
   clip=sequence[gesture++%sequence.length]!;idle=-clips[clip]!.seconds;
  }
  const note=clips[clip]!,cut=clip!==last;
  if(cut)elapsed=!walking||!clips[last]?.stride?0:elapsed*note.seconds/clips[last]!.seconds;
  elapsed=pose&&note.posture==='transition'?pose.phase*note.seconds:
   (elapsed+dt*(walking?walker.speed*note.seconds/(note.stride||1):1))%note.seconds;
  if(stairs&&walking){
   // Ease the arm swing into the cadence of the stairs. The feet are
   // solved from position below, so they need not wait for this blend.
   const phase=elapsed/note.seconds;
   const delta=feet.phase(stairs,face)-phase;
   const adjust=delta-Math.round(delta);
   elapsed=(1+phase+(!last?adjust:clamp(adjust,-.58*dt,.58*dt)))%1*note.seconds;
  }
  // Take a step onto the next curb; don't pop 10 cm in one frame.
  // Damp the body only, never the travelling capsule or the floor solver.
  const root=mio.root;
  level=last?T.MathUtils.damp(level,h,h>level?48:33,dt):h;
  root.position.set(x,level,z);root.rotation.y=face;
  umbrella.restore();mio.restore();feet.restore();
  restFeet.restore();
  // Sit and rise contain a 24 cm local offset. Never blend that offset
  // into an ordinary stand at a different world origin.
  gait.prepare(cut,!last||cut&&(clip==='sit_down'||last==='rise'&&!pose));
  mio.pose(clip,elapsed,dt,cut);
  gait.apply(dt,walking);
  if(pose?.feet)restFeet.plant(pose.feet,face);
  // Only the player's walking view: when stopping face-to-face with a
  // bench cat, move her gaze a little below her usual standing horizon.
  let across=0,down=0;
  if(nearby&&!walking&&(!rest||clip==='bench')){
   const u=nearby.x-x,v=nearby.z-z,r=Math.hypot(u,v);
   const q=Math.atan2(u,v)-face;
   const angle=Math.atan2(Math.sin(q),Math.cos(q));
   const interest=rest&&r<1.3
    ? T.MathUtils.smoothstep(elapsed,.24,1.46)*(1-T.MathUtils.smoothstep(elapsed,3.15,4.52))
    : (1-T.MathUtils.smoothstep(Math.abs(angle),.593,1.151))*(1-T.MathUtils.smoothstep(r,1.84,2.818));
   across=clamp(.701*angle,-.79,.79)*interest;
   down=Math.min(.398,.669*Math.atan2(y+1.391-.37*lower-nearby.y-.267,r))*interest;
  }
  glance.yaw=last?T.MathUtils.damp(glance.yaw,across,6.1,dt):across;
  glance.pitch=last?T.MathUtils.damp(glance.pitch,down,5.27,dt):down;
  mio.express(seconds,'Calm',0,0,elapsed,0,false,glance.pitch>.001?glance:undefined);
  if(!stairs||!last)feet.clear();
  if(stairs)feet.fit(stairs,walking,dt);
  umbrella.apply(rain,dt,!last,seconds);
  const reduced=reducedMotion.matches||document.documentElement.dataset.motion==="reduced";
  mio.drape.apply(dt,seconds,note.posture,reduced?0:.09,clip,!last);
  mio.wardrobe.apply(clip,elapsed,dt,note.posture,cut,!reduced);
  last=clip;

  const follow=stairs?root.position.y:h;
  focus=Number.isFinite(focus)?T.MathUtils.damp(focus,follow,stairs?12:19,dt):follow;
  target.set(pose?.point[0]??x,focus+1.125-.22*lower,pose?.point[2]??z);
  // A low rail can hide the entire lower body without ever touching the
  // centre ray. Pivot up on the same spring arm instead of clipping off the
  // bridge or hiding the rail. Leave deliberate low-angle views alone.
  const need=first||tilt<-.23||tilt>.358?0:
   Math.max(0,nav.railPitch(x,focus,z,yaw,zoom)-tilt)*T.MathUtils.smoothstep(tilt,-.23,-.084);
  lift=first?0:!Number.isFinite(distance)?need:T.MathUtils.damp(lift,need,need>lift?9:5.7,dt);
  const pitch=tilt+lift;
  arm.set(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
  let dist=first?0:clearance(x,y,z,target.y,yaw,zoom,false);
  if(dist>.24&&last&&!pose){
   walker.preview(run,fwd,side,(X,Y,Z,a,t)=>{
    const reserve=5.06*t;
    if(reserve<dist){
     const top=district.surface(X,Z,Y)+1.125;
     dist=Math.min(dist,clearance(X,Y,Z,top,a,dist-reserve,true)+reserve);
    }
   });
  }
  const init=!Number.isFinite(distance);
  distance=init||first?dist:Math.min(dist,distance+4.44*dt,T.MathUtils.damp(distance,dist,4.26,dt));
  dist=distance;
  // A wider over-shoulder frame in narrow aisles avoids a full screen of
  // hair. Keep the camera inside the tested corridor even when squeezing by.
  const thirdPerson=dist>(cam.layers.isEnabled(walkerLayer) ? .451:.64);
  if(thirdPerson)cam.layers.enable(walkerLayer);else cam.layers.disable(walkerLayer);
  const close=1-T.MathUtils.smoothstep(dist,.591,2.317);
  const fov=48+(first?12:16*close);
  cam.fov=init?fov:T.MathUtils.damp(cam.fov,fov,12,dt);
  cam.updateProjectionMatrix();
  if(thirdPerson){
   cam.position.copy(target).addScaledVector(arm,dist);
   if(close>0){
    const shoulder=1-T.MathUtils.smoothstep(Math.cos(face+yaw),-.6,.255);
    sideEye.set(Math.cos(yaw)*shoulder,.581,Math.sin(yaw)*shoulder).multiplyScalar(close*.281);
    target.add(sideEye);
    sideEye.add(cam.position);
    if(district.canTravel(cam.position,sideEye))cam.position.copy(sideEye);
   }
   cam.lookAt(target);
  }else{
   cam.position.set(target.x,focus+1.41-.37*lower,target.z);
   cam.lookAt(target.copy(cam.position).addScaledVector(arm,-1));
  }
  drawTrail(signs,cam,seconds,showTrail&&!rest);
  rig.portrait.follow(district.lighting);
  step();
  district.draw(cam,person);frames.submitted();
 }
 let grade=selectedQuality();
 function resize(){
  render.setDrawingBufferSize(innerWidth,innerHeight,pixelRatio(grade,devicePixelRatio,innerHeight,innerWidth));
  cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();
 }
 district.quality(grade);resize();
 return {
  quality(next:Quality){grade=next;district.quality(next);resize()},
  weather(h:number,wet:boolean,day=1){hour=h;rain=wet;weekday=day;},
  plan,frame,resize,go,depart,reset,traffic,sit,available:()=>frames.available(),
  hud(visible:boolean){showTrail=visible},
  rotate(dx:number,dy:number){walker.look(dx*.0043);tilt=clamp(tilt+dy*.0032,-.69,1.127)},
  scale(n:number){zoom=clamp(zoom+n,.841,5.81)},
  pov(){
   first=!first;tilt=.083;
   if(first&&rest)walker.look(Math.PI-rest.face-walker.yaw);
  },
  reverse(){
   first=false;
   const face=rest?.face??walker.face;
   const front=Math.cos(walker.yaw+face)>.3;
   walker.look((front?Math.PI:0)-face-walker.yaw);
   tilt=.061;
  },
  cancel(){walker.cancel();signs.clear()},
  dispose(){
   frames.clear();umbrella.dispose();rig.release();releaseActor();district.dispose();
   releaseRenderer();
  },
  get state(){
   const {person,yaw,held,walking,travelled,remaining}=walker;
   const marked=!!signs.route.length,route=marked?signs.route:walker.route;
   const bearing=route.length?heading(person[0],person[2],route)-yaw:0;
   return {quality:grade,street:district.street,person,yaw,first,hour,rain,route,held,walking,travelled,remaining,bearing,marked,clip:last,
    bench:rest?rest.rising?'':'起身':seat?'坐下':'',faces:render.info.render.triangles,calls:render.info.render.calls};
  }
 };
}
