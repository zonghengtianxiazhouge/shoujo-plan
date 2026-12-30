import {clone as cloneRig} from "three/addons/utils/SkeletonUtils.js";
import {prepareVisit,type WalkAssets} from "./walk/world.ts";
import {FrameQueue,SoftwareStill} from "./frame-queue.ts";
import {uploadPortrait} from "./portrait-upload.ts";
import {passage} from "../observation/town.ts";
import {rainGear} from './walk/umbrella.ts';
import {movements,OnCourse} from './walk/activity.ts';
import {AlongStreet} from './walk/follow.ts';
import {inLine} from './walk/school-route.ts';
import {StreetClock} from './walk/itinerary.ts';
import {StairPose} from './walk/stair-pose.ts';
import {travelCamera} from './walk/commute.ts';
import {observeTown,warmTown} from './walk/observe.ts';
import {linkPropLayouts} from './walk/opening-programs.ts';
import {startScene,type OpeningSurface,type SceneData} from './opening-surface.ts';
import { defaultQuality, pixelRatio, selectedFrameRate, selectedTracing, type Quality } from "./quality.ts";
import { type AnimationClip, Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector3, type WebGLRenderer, type Object3D } from "three";
import { inventory, loadPlace, release, retained } from "./assets.ts";
import { replyReactionKey } from "./reply-reaction.ts";
import type { VisualReply } from "../interaction/voice-book.ts";
import { Lens } from "./camera.ts";
import { ObservationCamera } from "./observation-camera.ts";
import { fixture, familyOf, type Anchor, type Clips, type Locations } from "./catalog.ts";
import { frameCast,inFrame } from "./cast-shot.ts";
import { Company } from "./company.ts";
import { LightRig } from "./lighting.ts";
import { Mio, smooth } from "./mio.ts";
import { openingDesk, readingPair, workTable } from "./school-print.ts";
import { along, Playback, type Frame } from "./playback.ts";
import { PivotFeet } from "./pivot-feet.ts";
import { doorOutside, indoorAnchor, indoorFrame } from "./indoor-route.ts";

function plume(){
  return new Mesh(new PlaneGeometry(.18,.27),new ShaderMaterial({
    uniforms:{clock:{value:0}},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 v;
      void main(){v=uv;vec4 mv=viewMatrix*modelMatrix*vec4(0.,0.,0.,1.);
        mv.xy+=vec2(position.x,position.y+.135);gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform float clock;varying vec2 v;
      void main(){
        float h=v.y, t=h*7.-clock*2.4;
        float x=abs(v.x-.5+h*(.17*sin(t)+.1*cos(t*2.3)));
        float a=(1.-smoothstep(0.,.07+.29*h,x))*(1.-h)*(.32+.12*sin(t));
        gl_FragColor=vec4(.99,.96,.94,a);
      }`,
  }));
}

export async function createStage(canvas:HTMLCanvasElement,opening?:OpeningSurface){
  return opening?.takeStage()??assembleStage(startScene(canvas,opening));
}

// During the story this owns just the detached scene. A quick last-page
// click claims the same job and no longer has to wait for idle slices.
export async function assembleStage({surface:{renderer,gl,software},actor,warm}:SceneData,next?:()=>Promise<void>){
  let stage:LifeStage|undefined,model:Object3D|undefined;
  try{
    const [{locations,clips}, gltf]=await actor;
    model=gltf.scene;
    if(next)await next();
    // Keep a pristine bind pose before the observer adds outfits, props and
    // the motion mixer. Clones share the GLB's immutable geometry and maps.
    const template=cloneRig(gltf.scene);
    stage=new LifeStage(renderer,software?gl:undefined,new Mio(gltf,clips),locations,clips,gltf.animations.find(a=>a.name==='drink'),warm);
    // Retain the actual tracks, not the parser, its caches and the original GLB.
    const animations=gltf.animations;
    stage.walkActor=()=>({animations,scene:cloneRig(template) as typeof gltf.scene});
    if(next){
      await next();
      await stage.prepareDistrict();
    }
    return stage;
  }catch(error){
    if(stage)stage.dispose();
    else{
      if(model)release(model);
      warm.dispose();renderer.dispose();
    }
    throw error;
  }
}

// All inputs are detached public projections. No runtime, command, clock or save port.
export class LifeStage {
  readonly lens=new Lens();
  readonly observerCamera=new ObservationCamera();

  readonly playback:Playback;
  private scene=new Scene();
  private lights=new LightRig(this.scene);
  private steam=plume();
  private company=new Company(root=>this.lights.paint(root,true,false),
    root=>uploadPortrait(this.renderer,root,()=>this.disposed));
  get sideBySide(){return this.company.sideBySide;}

  private renderer:WebGLRenderer;
  private earlyTown:ReturnType<typeof warmTown>|undefined;
  private frames:FrameQueue|undefined;
  private softwareGL:WebGL2RenderingContext|undefined;
  private still:SoftwareStill|undefined;
  private townFence:WebGLSync|null=null;
  private townStart=0;
  private yieldUntil=0;
  readonly locations:Locations;
  readonly clips:Clips;
  private mio:Mio;
  private speechAnchor=new Vector3();
  private disposed=false;
  private observation?:Frame;
  private anchor:Anchor|undefined;
  private course=new OnCourse();
  private window:Anchor={position:[0,.062,0],camera:[0,1.635,0],target:[0,1.17,0],yaw:Math.PI,fov:42};
  private cut=true;
  private scrub=false;
  caption="";
  physics=true;
  castView:boolean|readonly string[]=false;
  private paper:ReturnType<typeof workTable>|undefined;
  private notebooks:ReturnType<typeof readingPair>|undefined;
  private desk:ReturnType<typeof openingDesk>|undefined;
  private lap=0;
  private trip=travelCamera();
  private path=new AlongStreet();
  private clock=new StreetClock();
  private step:StairPose|undefined;
  private streetPoint:Anchor["position"]|undefined;
  private atPassage=false;
  walkActor?():WalkAssets["actor"];
  private visit:WalkAssets["visit"];
  prepareWalk(){
    if(!this.frames||!this.district||!this.walkActor||this.disposed||typeof requestIdleCallback==="undefined")return;
    this.visit??=prepareVisit(this.renderer,this.district);
    this.visit.enable(true);
  }
  walkAssets():WalkAssets|undefined{
    const district=this.district;
    if(!district||!this.walkActor||this.disposed)return;
    this.shape="";this.next=0;
    const visit=this.visit;this.visit=undefined;
    return {renderer:this.renderer,plan:district.plan,city:district.city,surface:district.surface,...(visit?{visit}:{}),
      nav:district.nav,scenery:district.scenery,resources:district.resources,actor:this.walkActor(),clips:this.clips};
  }
  get walkOrigin(){
    if(this.atPassage&&this.district&&this.mio.root.visible&&!this.cut){
      const {x,y,z}=this.mio.root.position;
      // The walker uses the architectural level rather than the finished tile.
      return {point:this.streetPoint??[x,Math.round(y/3.6)*3.6,z] as [number,number,number],yaw:Math.PI-this.mio.root.rotation.y};
    }
    return this.playback.current?.place;
  }
  private arrivedFrame=false;
  private pivotFeet:PivotFeet|undefined;
  private seconds=0;
  private reactionKey:string|null=null;
  private pendingGesture:Exclude<VisualReply,boolean>|undefined;
  private level:Quality=defaultQuality;
  private readonly drinkPose:AnimationClip|undefined;
  private umbrella:ReturnType<typeof rainGear>|undefined;
  private district:Awaited<ReturnType<typeof observeTown>>|undefined;
  private releasePropLayouts:(()=>void)|undefined;
  private shape="";
  private loading:Promise<void>|undefined;
  private next=0;
  private aiming:"start"|"moving"|undefined;
  private reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  private meter=new URLSearchParams(location.search).has("meter");

  constructor(renderer:WebGLRenderer,softwareGL:WebGL2RenderingContext|undefined,mio:Mio,locations:Locations,clips:Clips,drinkPose?:AnimationClip,warm?:ReturnType<typeof warmTown>){
    this.earlyTown=warm;
    this.drinkPose=drinkPose;
    this.mio=mio;this.clips=clips;this.locations=locations;
    if(locations.room)locations.room.anchors[indoorAnchor]=indoorFrame;
    this.renderer=renderer;
    this.softwareGL=softwareGL;
    if(softwareGL)this.still=new SoftwareStill();
    else this.frames=new FrameQueue(renderer.getContext() as WebGL2RenderingContext);
    this.playback=new Playback(clips,locations);
    this.playback.aisleApproach=true;
    this.lens.camera.far=740;
    this.lights.paint(mio.root,true,false);
    this.scene.add(mio.root,this.company.group,this.steam);
    if(this.meter)renderer.domElement.dataset.actorInventory=JSON.stringify(inventory(mio.root));
  }

  private leaveDistrict(){
    this.visit?.dispose();this.visit=undefined;
    this.releasePropLayouts?.();this.releasePropLayouts=undefined;
    this.yieldUntil=0;
    this.frames?.clear();
    if(this.townFence){this.softwareGL!.deleteSync(this.townFence);this.townFence=null;}
    if(!this.district)return;
    this.scene.add(this.mio.root,this.company.group,this.steam);
    this.umbrella?.dispose();this.umbrella=undefined;
    this.lights.portrait.follow();
    this.step?.restore();this.step=undefined;
    this.district.dispose();this.district=undefined;
  }
  // A quality change must not reset the geographic frame, pose, camera or route.
  quality(level:Quality){
    if(this.level===level)return;
    this.level=level;
    this.shape="";this.next=0;
    this.district?.quality(level);
  }
  reset(){
    this.aiming=undefined;
    this.umbrella?.restore();this.playback.reset();this.mio.reset();this.company.reset();this.castView=false;this.observerCamera.reset();
    this.pendingGesture=undefined;this.reactionKey=null;
    this.cut=true;this.seconds=0;this.arrivedFrame=false;this.trip=travelCamera();this.atPassage=false;
    this.path=new AlongStreet();this.clock=new StreetClock();this.step?.restore();this.step?.clear();
  }
  clearReply(){this.pendingGesture=undefined;this.mio.clearReaction();}
  storyFocus(active:boolean){
    const moved=this.observerCamera.setStoryFocus(active);
    const current=this.observation;
    if(moved && active && this.reactionKey && this.ready && current && !current.shot.private)
      this.mio.react(this.seconds);
  }
  seek(seconds:number){
    this.playback.seek(seconds);this.seconds=seconds;this.scrub=true;
  }
  get ready(){return !!this.district;}
  // A player action should not wait for the next 5 Hz paused refresh.
  // Keep software rendering and outstanding GPU fences in charge.
  wake(changeLens=false){
    if(!this.frames)return;
    this.next=0;
    if(changeLens&&this.observation?.paused)this.aiming="start";
  }
  // Stay economical by default. Display mode follows rAF without a game cap,
  // while a paused, motionless view still only needs occasional refreshes.
  due(now:number){
    if(this.townFence){
      const gl=this.softwareGL!;
      if(gl.clientWaitSync(this.townFence,0,0)===gl.TIMEOUT_EXPIRED)return false;
      gl.deleteSync(this.townFence);this.townFence=null;
      // An expensive software frame can consume the entire rAF interval.
      // Leave the compositor and input a turn *after* completion rather
      // than immediately filling the command queue from a stale timestamp.
      const done=performance.now();
      this.still!.completed(this.townStart,done);
      if(done-this.townStart>250)this.yieldUntil=done+Math.min(250,(done-this.townStart)*.1);
    }
    if(this.softwareGL&&performance.now()<this.yieldUntil)return false;
    // Keep the full picture. A paused automatic shot needs only occasional
    // refreshes; walking, camera controls and reactions keep their cadence.
    const v=this.observation;
    if(this.frames&&!this.frames.available())return false;
    const quiet=v&&!this.mio.gesture&&!this.pendingGesture&&this.observerCamera.mode!=="free";
    if(!(quiet&&v.paused)&&selectedFrameRate()==="display")return true;
    const fps=quiet&&v.paused?(this.aiming?60:5):quiet&&(!v.town.action||v.town.action.id==="idle")?30:60;
    const interval=1000/fps;
    if(!this.cut&&!this.scrub&&now<this.next-.8&&this.next-now<=interval)return false;
    if(this.next-now>interval||this.cut||this.scrub)this.next=now;
    this.next=(now-this.next>interval ? now : this.next)+interval;
    return true;
  }
  private reportModel(model:Object3D,started:number){
    if(this.meter)Object.assign(this.renderer.domElement.dataset,{
      inventory:JSON.stringify(inventory(model)),
      loadMs:(performance.now()-started).toFixed(1),
    });
  }
  private kit:Object3D|undefined;
  prepareDistrict(){
    return this.loading??this.openDistrict();
  }
  // The public frame may arrive either before or after the static scene.
  // Apply it only once both exist, including privacy and companion checks.
  private enterDistrict(v:Frame){
    const shot=this.playback.current,place=this.district!.locations[shot.place]!;
    this.lights.set(v.time,v.weather==="rain",place,shot.anchor);
    if(!shot.private&&!v.shot.private)this.company.update(v.town,place,fixture(place,shot.anchor,v.town),this.clips,v.showingSheetTo);
  }
  private openDistrict(){
    const started=this.earlyTown?.started??performance.now();
    const pattern=this.kit?null:loadPlace("training.glb");
    const pajamas=this.kit?null:loadPlace("mio-home.glb");
    // The lead uses the same large original maps as arriving cast members.
    // Upload in strips while loading clothes, before the first live draw.
    // A failed or discarded entry still owns the other request's result.
    const portrait=this.frames&&this.earlyTown?uploadPortrait(this.renderer,this.mio.root,()=>this.disposed):undefined;
    const flight=Promise.allSettled([pattern,pajamas,portrait]).then(async ([kit,night,image])=>{
      const pe=kit.status==="fulfilled"?kit.value?.scene:undefined;
      const home=night.status==="fulfilled"?night.value?.scene:undefined;
      const failed=[kit,night,image].find(r=>r.status==="rejected");
      if(failed||this.loading!==flight||this.disposed){
        if(pe)release(pe);
        if(home)release(home);
        if(failed)throw failed.reason;
        return;
      }
      if(pe&&home){
        try{
          this.mio.wardrobe.install({pe,home},r=>this.lights.paint(r,true,false));
        }catch(error){
          release(pe);release(home);
          throw error;
        }
        this.kit=pe;
        this.company.setKit(pe);
      }
      const warm=this.earlyTown;this.earlyTown=undefined;
      const district=await observeTown(this.renderer,this.locations,this.mio.root,this.lights.portrait,this.company.group,warm);
      if(this.loading!==flight||this.disposed){district.dispose();return;}
      this.district=district;
      district.quality(this.level);
      if(this.drinkPose)this.umbrella=rainGear(this.mio,district.source,district.plan,district.shade,this.drinkPose);
      district.scene.add(this.mio.root,this.company.group,this.steam);
      if(this.observation)this.enterDistrict(this.observation);
      else this.releasePropLayouts=district.resources.contact?.prepare(this.renderer,()=>linkPropLayouts(this.renderer,district.scene));
      this.cut=true;
      this.reportModel(district.source,started);
    }).catch(error=>{
      if(this.loading!==flight||this.disposed)return;
      this.earlyTown?.dispose();this.earlyTown=undefined;
      this.leaveDistrict();this.loading=undefined;
      throw error;
    });
    this.loading=flight;return flight;
  }
  update(v:Frame, replied:VisualReply=false) {
    if(this.observation&&this.observation.town.id!==v.town.id)this.reset();
    const entering=!this.observation&&!!this.district;
    this.observation=v;
    if(!v.paused||v.shot.private)this.visit?.enable(false);
    if(this.playback.update(v))this.scrub=true;
    const shot=this.playback.current, place=(this.district?.locations??this.locations)[shot.place]!;
    this.observerCamera.guard(shot.private||v.shot.private);
    const key=replyReactionKey(v.town,v.paused&&!this.mio.gesture&&!this.pendingGesture&&typeof replied!=="object",shot.private||v.shot.private);
    if(this.reactionKey!==key)this.clearReply();
    this.reactionKey=key;
    if(replied&&key){
      this.pendingGesture=typeof replied==="object"?replied:undefined;
      if(replied===true&&this.ready)this.mio.react(this.seconds);
    }
    this.lights.set(v.time,v.weather==="rain",place,shot.anchor,false,shot.firstDesk);
    if(shot.private||v.shot.private)this.company.reset();
    else if(this.district&&!entering)this.company.update(v.town,place,fixture(place,shot.anchor,v.town),this.clips,v.showingSheetTo);
    if(entering)this.enterDistrict(v);
    return this.prepareDistrict();
  }
  frame(dt:number,placeSpeech?:(x:number,y:number)=>void) {
    const district=this.district;
    if(!district)return;
    const v=this.observation!, canvas=this.renderer.domElement, town=v.town;
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if(!w || !h)return;
    const size=[w,h,devicePixelRatio].join();
    const resized=size!==this.shape;
    if(resized){
      this.shape=size;
      this.renderer.setDrawingBufferSize(w,h,pixelRatio(this.level,devicePixelRatio,h,w));
      this.lens.camera.aspect=w/h;
    }
    const delta=v.paused||v.presentationHeld?0:dt;
    const responding=!!this.mio.gesture;
    this.mio.advanceGesture(dt);
    this.seconds+=v.paused?0:dt;
    const arriving=!!this.pendingGesture&&v.paused&&!v.presentationHeld;
    const {shot,clip:film,elapsed,seconds:poseTime,ink,glance,arrival}=this.playback.advance(arriving?dt:delta,arriving);
    const between=this.clock.between(v.time,v.rate,delta,v.paused||!!v.presentationHeld||this.scrub);
    const active=town.surveyed&&town.location===shot.place&&!shot.private?
      movements(district.nav,district.locations[shot.place]!,town,v.time+between):undefined;
    const motion=!arrival&&shot.anchor===v.shot.anchor?active?.get(town.id):undefined;
    const order=town.action?.queue&&shot.place==="canteen"&&shot.anchor==="counter"?
      inLine(v.time+between,town.action):undefined;
    const wait=town.journey&&shot.leg===town.journey.leg&&shot.anchor==="walkway"&&
      familyOf(film)==="walk"&&passage(town.journey,between).waiting;
    const stay=town.action&&motion&&(motion.clip==="bench"||motion.clip==="gaze")&&motion.clip!==familyOf(film)?
      this.playback.duringStop(motion.clip,Math.max(0,(v.time+between-town.action.started)/1000)):undefined;
    const clip=stay?.clip??(wait?"gaze":order&&!order.atWindow?order.walk?"walk":"breathe":
      motion&&motion.clip!==familyOf(film)&&(motion.frame||motion.clip!=="breathe")?motion.clip:film);
    let seconds=wait?(v.time+between)%Math.round(this.clips.gaze!.seconds*1000)/1000:poseTime;
    if(order){
      const {x,z,walk}=order;
      this.window.position[0]=x;this.window.position[2]=z;
      this.window.camera[0]=x+2.384;this.window.camera[2]=z+1.069-2.04*smooth((z+92.8)/1.62);
      this.window.target[0]=x-.176;this.window.target[2]=z-.412;
      if(!order.atWindow){
        const pose=this.clips[clip]!;
        seconds=walk?((89+z)*-1/pose.stride%1)*pose.seconds:poseTime%pose.seconds;
      }
    }
    const family=familyOf(clip);
    // A transition can still be displaying the old seat/bed even after the public action changes.
    if(shot.private||v.shot.private)this.clearReply();
    else if(arrival||this.clips[clip]?.posture==="transition"||shot!==this.playback.current)this.mio.clearReaction();
    else if(this.pendingGesture){
      this.mio.react(this.seconds,this.pendingGesture);
      this.pendingGesture=undefined;
    }
    const place=district.locations[shot.place]!;
    const room=shot.place==="room"?district:undefined;
    const meta=this.clips[clip];
    const live=town.journey&&town.action&&shot.leg===town.journey.leg&&shot.anchor==="walkway"&&familyOf(film)==="walk"&&this.clips[film]?.stride
      ?town.journey:undefined;
    const tracking=live&&live.metres===undefined
      ?this.trip(live,town.action!.serial,v.rate,elapsed,this.clips[film]!.stride/this.clips[film]!.seconds):undefined;
    const street=live&&live.metres!==undefined
      ?this.path.step(district,live,town.action!.serial,between,delta,this.scrub,town):undefined;
    const run=motion&&active?this.course.follow(motion,active,district.surface):undefined;
    const actor=this.mio.root,anchor=run??street?.anchor??tracking?.anchor??(order?this.window:fixture(place,shot.anchor,town));
    const indoors=street?.indoors??tracking?.indoors??place.indoors;
    this.streetPoint=street?.point;
    this.atPassage=(!!tracking||!!street)&&!v.shot.private;
    if(motion&&meta?.stride)seconds=motion.distance/meta.stride%1*meta.seconds;
    // When the outing changes from walking to a long pause or seat,
    // don't restart a seven-second gesture on every one-second stride.
    if(motion&&meta?.loop&&!meta.stride&&clip!==film&&town.action)
      seconds=(v.time+between-town.action.started)*.001%meta.seconds;
    if(stay)seconds=stay.seconds;
    if(motion?.phase!==undefined&&meta)seconds=motion.phase*meta.seconds;
    if(street&&meta?.stride){
      const feet=this.step??=new StairPose(actor,district.surface);
      // A six-cycle walk variation must not put six swings on one step.
      seconds=street.stairs?feet.phase(street.stairs,anchor.yaw)*this.clips.walk!.seconds:
        street.metres/meta.stride%1*meta.seconds;
    }
    this.caption=wait?"在道口等电车":order&&!order.atWindow?"等着取餐":motion?.caption??meta?.label??"浴室门外";
    actor.position.fromArray(shot.place==="room"&&shot.private?(room?.fromRoom(doorOutside)??doorOutside):anchor.position);
    actor.rotation.y=anchor.yaw;
    let lap=0;
    if(arrival) {
      actor.position.fromArray(room?.fromRoom(arrival.position)??arrival.position);actor.rotation.y=arrival.yaw+(room?.plan.frames.room![2]??0);
    }else if(meta?.stride && anchor.path) {
      const sample=along(anchor,tracking?.distance??(elapsed/meta.seconds*meta.stride),tracking?.reverse??shot.reverse);
      actor.position.set(...sample.position);
      actor.rotation.y=sample.yaw;lap=sample.lap;
    }
    if(!arrival&&!street&&!district.plan.homes[shot.place]&&!shot.private&&meta?.posture==="stand"){
      const p=actor.position;
      p.y=district.surface(p.x,p.z,Math.round(p.y/3.6)*3.6);
    }
    this.playback.rendered(shot,room?.toRoom(actor.position.toArray())??actor.position.toArray(),actor.rotation.y-(room?.plan.frames.room![2]??0),clip);
    const indoorEdge=shot.place==="room"&&(!!arrival||this.arrivedFrame);
    const cut=this.cut || !indoorEdge&&anchor!==this.anchor || lap!==this.lap;
    this.arrivedFrame=!!arrival;
    const reduced=this.reduced.matches || document.documentElement.dataset.motion==="reduced";
    if(cut && !reduced && this.anchor)canvas.animate([{opacity:.42},{opacity:1}],{duration:310,easing:"ease-out"});
    this.cut=false;this.anchor=anchor;this.lap=lap;
    this.company.group.visible=!shot.private;
    actor.visible=!shot.private&&town.id==="lead";
    // No mid-gesture costume change at a clock tick. Use a private room
    // transition, or a fresh home activity, not the observer's wall clock.
    const startHour=(town.action?.started??v.time)%86400000/36e5;
    const sleepwear=town.surveyed&&shot.place==="room"&&!town.journey&&
      (startHour>=20||startHour<5.75||["sleep","lie_down","get_up"].includes(family));
    this.mio.wardrobe.wear(motion?.training?"pe":sleepwear?"home":"uniform");
    if(!shot.private)this.company.follow(actor,family,meta?.posture,street,district,active);
    const snap=cut||this.scrub;
    this.mio.restore();
    this.pivotFeet?.restore();
    this.step?.restore();
    if(!street?.stairs||street.cut)this.step?.clear();
    this.umbrella?.restore();
    if(!shot.private){
      this.mio.pose(clip,seconds,delta,snap||!!motion?.feet,ink,arrival?.phase==="walk",
        town.action?.id==="eat-lunch"&&!!town.action.seat,motion?.gather);
      if(actor.visible&&street?.stairs)this.step?.fit(street.stairs,true,delta);
      if(actor.visible&&motion?.feet)(this.pivotFeet??=new PivotFeet(actor)).plant(motion.feet,actor.rotation.y,clip);
      if(arrival?.pivot)(this.pivotFeet??=new PivotFeet(actor)).step(arrival.pivot,actor.rotation.y);
    }
    const atDesk=!!shot.firstDesk&&meta?.posture==="sit";
    if(atDesk)this.desk??=openingDesk(actor);
    if(this.desk)this.desk.visible=atDesk;
    // Keep the same sheet on the desk between the rig's writing/reading poses.
    const sharing=shot.place==="classroom"&&shot.anchor==="desk"&&meta?.posture==="sit"&&
      (town.action?.id==="compare-roles"||!!v.showingSheetTo);
    const comparing=sharing&&(!meta.props.includes("prop_notes")||!!v.showingSheetTo);
    if(comparing)this.paper??=workTable(actor);
    this.paper?.(comparing,!!v.showingSheetTo);
    const exchanging=shot.place==="library"&&shot.anchor==="table"&&meta?.posture==="sit"&&
      town.action?.id==="shared-reading"&&town.action.partners.includes("shiori")&&town.present.some(p=>p.id==="shiori");
    if(exchanging)this.notebooks??=readingPair(actor);
    this.notebooks?.(exchanging,!!meta?.props.includes("prop_novel"));
    this.scrub=false;
    const t=meta?seconds/meta.seconds:0;
    const lift=["make_bed","make_bed__align","make_bed__fold"].includes(clip) ? .094*(smooth((t-.26)/.14)-smooth((t-.40)/.16)) : 0;
    this.lights.folds.set(actor.position.x,lift,actor.position.z);
    const kettle=place.kettle;
    this.steam.visible=actor.visible&&(family==="dishes" && !!kettle || family==="cook");
    if(this.steam.visible){
      if(family==="cook"){
        actor.getObjectByName("prop_pan")!.getWorldPosition(this.steam.position);
        this.steam.position.y+=.065;
      }else this.steam.position.fromArray(kettle!);
      this.steam.material.uniforms.clock!.value=this.seconds;
    }
    // Fixed public-room walking view; do not drag its eye through a wall
    // with the actor's world translation. The arrival itself is physical.
    let walkView=arrival&&arrival.phase!=="release"?{...anchor,position:actor.position.toArray()}:anchor;
    // Follow the person, not the moving origin of a sit / rise clip.
    if(motion?.mount)walkView={...anchor,position:[motion.point[0],anchor.position[1],motion.point[2]]};
    // Look over the unlit shade toward the phone, not up into the bulb.
    if(shot.firstDesk&&this.lens.framing==="life"){
      const [x,y,z]=walkView.camera;
      walkView={...walkView,camera:[x,y+.16,z]};
    }
    // The old head-on study close-ups can end up inside the student in front.
    // Don't credit elapsed idle time to a just-requested camera move.
    const cameraDt=v.paused&&this.aiming==="start"?Math.min(dt,1/60):dt;
    let frame:string=this.lens.set(walkView,this.mio,place.seating&&family==="lesson"?family:clip,meta,cameraDt,snap || reduced || !!street,
      arrival || this.observerCamera.storyFocus?"life":this.lens.framing,t);
    let focusDistance=this.lens.distance;
    if(this.castView && !shot.private && this.observerCamera.mode==="auto" && !this.observerCamera.storyFocus){
      const peers=this.company.castRoots(this.castView===true?undefined:this.castView);
      // The bookcase faces this table. Stay on the aisle side of the authored shot.
      const aisle=exchanging&&peers.length===1?anchor.camera[0]-anchor.position[0]:undefined;
      const distance=frameCast(this.lens.camera,[actor,...peers],shot.place==="classroom",aisle);
      if(distance){frame="cast";focusDistance=distance;}
    }
    const camera=this.observerCamera.update(this.lens.camera,focusDistance,shot.place,
      indoors,anchor.position[1],shot.private||v.shot.private,cameraDt,cut||!!street,reduced,district.canTravel);
    if(this.aiming&&dt>0)this.aiming=v.paused&&this.observerCamera.moving?"moving":undefined;
    focusDistance=this.observerCamera.distance;
    if(!shot.private){
      if(this.observerCamera.storyFocus)frame="story";
      else if(this.observerCamera.mode!=="auto")frame=this.observerCamera.mode;
    }
    const cam=camera.position;
    if(!shot.private){
      const toward=Math.atan2(cam.x-actor.position.x,cam.z-actor.position.z)-actor.rotation.y;
      const turn=Math.max(-.49,Math.min(.49,Math.atan2(Math.sin(toward),Math.cos(toward))));
      this.mio.express(this.seconds,town.expression,this.company.gaze,turn,seconds,stay?.glance??glance,sharing);
      const outside=!indoors||shot.anchor==="balcony";
      // Only the weather layer uses this local prop. Leave hands free for
      // a scripted gesture, another object, or an action involving a desk.
      const freeHands=actor.visible&&outside&&shot.anchor!=="balcony"&&!this.mio.gesture&&
        !meta!.props.length&&(family==="walk"||clip==="stand"||clip==="gaze");
      this.umbrella?.apply(freeHands&&v.weather==="rain",delta,snap||!freeHands,this.seconds);
      const air=outside?(v.weather==="rain"?.057:.046):shot.anchor==="window"?.014:.003;
      this.mio.drape.apply(delta,this.seconds,meta!.posture,reduced?0:air,clip,snap);
      if(!this.physics)this.mio.drape.restore();
      // A reply gesture or a walk to the reply point can advance while the
      // clock is held. Only the contact solver needs that visual time step.
      const contactStep=responding||this.mio.gesture||arriving?dt:delta;
      if(actor.visible)this.mio.wardrobe.apply(clip,seconds,contactStep,meta!.posture,snap,this.physics&&!reduced);
      const paper=meta!.props.find(p=>p==="prop_notes"||p==="prop_sketch");
      const table=this.physics && (meta!.posture==="sit"||!!paper) &&
        (shot.anchor==="desk"||shot.anchor==="table"||shot.place==="rooftop"&&family==="eat");
      this.lights.tailoring.pose(this.mio,table,paper,shot.place==="room" && shot.anchor==="desk");
    }
    if(shot.private)this.umbrella?.apply(false,0,true,this.seconds);
    this.lights.pressure.update(this.mio,this.physics&&actor.visible?shot.anchor:"",delta,snap);
    this.lights.tick(this.seconds,actor.position);
    this.company.tick(this.seconds,delta,this.physics && !reduced,
      !shot.private?{mio:this.mio,clips:this.clips,id:clip,time:seconds,step:!!street||!!order||!!motion,now:v.time+between}:undefined);
    const aperture=shot.private||shot.anchor==="screen-view"||this.observerCamera.mode!=="auto"?0:focusDistance;
    const press=family==="make_bed"?smooth((t-.16)/.097)-smooth((t-.79)/.107):0;
    const studying=family==="lesson"||town.action?.id==="morning-reading"||
      town.action?.id==="morning-class"||town.action?.id==="afternoon-class";
    if(this.still){
      // Check the resulting pose and projection, not just the stopped clock:
      // a camera can still be settling and cast models can arrive asynchronously.
      const idle=v.paused&&!v.presentationHeld&&!arrival&&!arriving&&!this.mio.gesture&&!this.pendingGesture&&
        !placeSpeech&&this.observerCamera.mode!=="free"&&!selectedTracing();
      const key=idle?JSON.stringify([v.time,v.rate,v.weather,town,shot,v.showingSheetTo,clip,seconds,ink,
        actor.position.toArray(),actor.rotation.y,this.company.castAssets,frame,cam.toArray(),camera.quaternion.toArray(),
        camera.fov,focusDistance,this.level,selectedFrameRate(),this.physics,reduced]):undefined;
      if(!this.still.needsDraw(key,performance.now(),dt===0||snap||resized))return;
    }
    if(this.softwareGL||this.meter)this.townStart=performance.now();
    district.draw(camera,delta,snap,shot.place,{sleep:family==="sleep",press,lift},v.time+between,v.weather==="rain",aperture,studying,!!town.surveyed,street?.priority,shot.firstDesk);
    this.frames?.submitted();
    const gl=this.softwareGL;
    if(gl){
      this.townFence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      gl.flush();
    }
    if(this.meter&&canvas.dataset.firstDrawStartMs===undefined){
      canvas.dataset.firstDrawStartMs=String(this.townStart);
      canvas.dataset.firstDrawMs=String(performance.now()-this.townStart);
    }
    if(placeSpeech&&actor.visible){
      const p=this.mio.head.getWorldPosition(this.speechAnchor).project(camera);
      if(Math.abs(p.z)<=1&&Math.abs(p.x)<=1&&Math.abs(p.y)<=1)placeSpeech((1+p.x)/2,(1-p.y)/2);
      else placeSpeech(.42,.34);
    }
    if(this.meter){
      const {render,memory}=this.renderer.info;
      canvas.dispatchEvent(new CustomEvent("life-frame",{detail:{
        place:shot.place,anchor:shot.anchor,clip,family,elapsed,at:seconds,frame,visible:actor.visible,
        ...(this.mio.gesture?{gesture:{...this.mio.gesture}}:{}),
        camera:{mode:shot.private?"privacy":this.observerCamera.mode,eye:cam.toArray(),rotation:camera.quaternion.toArray(),
          fov:camera.fov,aspect:camera.aspect,focusDistance},
        ink:shot.private?[]:this.mio.visibleInk(),
        ...(wait?{crossing:true}:{}),action:town.action?.id,serial:town.action?.serial,progress:town.action?.progress,
        peers:this.company.group.children.length,castAssets:this.company.castAssets,partners:town.action?.partners,
        position:shot.private?null:actor.position.toArray(),yaw:shot.private?null:actor.rotation.y,time:v.time,rain:v.weather==="rain",rate:v.rate,paused:v.paused,
        ...(arrival?{arrival:{phase:arrival.phase,target:arrival.target,metres:arrival.metres,length:arrival.length}}:{}),
        ...(shot.private&&shot.place==="room"?{doorOutside}:{}),
        drawCalls:render.calls,triangles:render.triangles,textures:memory.textures,geometries:memory.geometries,
        renderQuality:this.level,frameRate:selectedFrameRate(),sceneModel:district.model,
        umbrella:!shot.private&&!!this.umbrella?.visible,
        files:district.files,props:shot.private?[]:this.mio.visibleProps(),
      }}));
    }
    // Report only the visual state from this completed frame, never the
    // simulation's desired private destination while still walking outside.
    if(arrival)return arrival.target==="privacy"?"bath-approach":"room-approach";
    if(shot.private||v.shot.private)return "private";
    if(shot!==this.playback.current||meta?.posture==="transition")return "transition";
    if(!actor.visible&&!this.company.shownActor(town.id))return "unoccupied";
    if(town.id==="lead"&&town.action?.id==="compare-roles"&&town.action.partners.includes("rina")&&
        (!inFrame(camera,actor)||!inFrame(camera,this.company.shownActor("rina"))))
      return "unoccupied";
    return "ordinary";
  }
  dispose(){
    this.disposed=true;
    this.earlyTown?.dispose();this.earlyTown=undefined;
    if(this.kit)release(this.kit,retained(this.mio.root));
    this.leaveDistrict();this.mio.dispose();release(this.mio.root);this.company.dispose();release(this.steam);
    this.lights.release();this.renderer.dispose();
  }
}
