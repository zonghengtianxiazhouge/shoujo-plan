import {passage} from "../observation/town.ts";
import {rainGear} from './walk/umbrella.ts';
import {movements,OnCourse} from './walk/activity.ts';
import {AlongStreet} from './walk/follow.ts';
import {inLine} from './walk/school-route.ts';
import {StreetClock} from './walk/itinerary.ts';
import {StairPose} from './walk/stair-pose.ts';
import {travelCamera} from './walk/commute.ts';
import {observeTown,warmTown} from './walk/observe.ts';
import { compose } from "./atelier-camera.ts";
import {FarStreetFacade} from "./far-street-facade.ts";
import { RoadWorld } from "./road-world.ts";
import { artFiles } from "./atelier-list.ts";
import { Atelier } from "./atelier.ts";
import { ShopRain } from "./shop-rain.ts";
import { RelightHost } from "./relight-host.ts";
import { relightModules } from "./relight-registry.ts";
import { CafeReal } from "./cafe-real.ts";
import { prepareStreetMaps, relightStreetReal } from "./relight-street.ts";
import { type AnimationClip, Mesh, PCFShadowMap, PlaneGeometry, Scene, ShaderMaterial, Vector3, WebGLRenderer, type Object3D } from "three";
import { mioOutfits,trackUniform } from "./wardrobe.ts";
import { inventory, loadCatalog, loadMio, loadPlace, PlaceCache, release } from "./assets.ts";
import { replyReactionKey } from "./reply-reaction.ts";
import type { VisualReply } from "../interaction/voice-book.ts";
import { Lens } from "./camera.ts";
import { CameraBarriers } from "./camera-barriers.ts";
import { ObservationCamera } from "./observation-camera.ts";
import { fixture, familyOf, type Anchor, type Clips, type Locations } from "./catalog.ts";
import { frameCast } from "./cast-shot.ts";
import { Company } from "./company.ts";
import { LightRig } from "./lighting.ts";
import { Finish } from "./finish.ts";
import { Mio, smooth } from "./mio.ts";
import { openingDesk, readingPair, schoolPrint, workTable } from "./school-print.ts";
import { refineSeat } from "./pressure.ts";
import { River } from "./river.ts";
import { Reflector } from "three/addons/objects/Reflector.js";
import { along, Playback, type Frame } from "./playback.ts";
import { PivotFeet } from "./pivot-feet.ts";
import { doorOutside, indoorAnchor, indoorFrame } from "./indoor-route.ts";

function shadow() {
  const contact=new Mesh(new PlaneGeometry(.84,.68),new ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
    vertexShader:`varying vec2 v;
      void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;
      void main(){gl_FragColor=vec4(.18,.115,.24,.31*(1.-smoothstep(.07,.5,length(v))));}`,
  }));
  contact.rotation.x=-Math.PI/2;
  return contact;
}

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

// Hold the first reveal for the complete receiver set, not just the GLB.
// Decode in parallel. The watchdog starts on the first attempted draw, so a
// cold model load cannot consume the texture budget or stall the simulator.
function warmStreet(withDetail:boolean){
  const maps=prepareStreetMaps();
  const cafe=withDetail?new CafeReal():undefined;
  let cutoff=0,closed=false;
  return {
    maps,cafe,
    ready:()=>maps.ready()&&(!cafe||!!cafe.uniforms.crAtlas.value&&!!cafe.uniforms.crTransfer.value),
    failed(){
      if(!cutoff)cutoff=performance.now()+3500;
      return maps.failed()||!!cafe?.latest.issue||performance.now()>=cutoff;
    },
    dispose(){if(!closed){closed=true;maps.dispose();cafe?.release();}},
  };
}

export async function createStage(canvas:HTMLCanvasElement,town=false){
  const renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});
  renderer.shadowMap.type=PCFShadowMap;
  renderer.shadowMap.enabled=true;
  renderer.info.autoReset=false;
  const gl=renderer.getContext() as WebGL2RenderingContext;
  const info=gl.getExtension("WEBGL_debug_renderer_info");
  const software=info&&/SwiftShader|llvmpipe|Microsoft Basic Render Driver|WARP/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const actor=Promise.all([loadCatalog(),loadMio()]);
  const warm=town?warmTown(!software&&renderer.extensions.has("KHR_parallel_shader_compile")?renderer:undefined):undefined;
  try{
    const [{locations,clips}, gltf]=await actor;
    return new LifeStage(renderer,software?gl:undefined,new Mio(gltf,clips),locations,clips,gltf.animations.find(a=>a.name==='drink'),warm);
  }catch(error){
    warm?.dispose();renderer.dispose();
    throw error;
  }
}

// All inputs are detached public projections. No runtime, command, clock or save port.
export class LifeStage {
  readonly lens=new Lens();
  readonly observerCamera=new ObservationCamera();
  private barriers=new CameraBarriers();
  readonly playback:Playback;
  private scene=new Scene();
  private lights=new LightRig(this.scene);
  private relight:RelightHost|undefined;
  private readonly roadWorld=new RoadWorld();
  private farStreet:FarStreetFacade|undefined;
  private atelier:Atelier|undefined;
  private shopRain:ShopRain|undefined;
  private streetStart:ReturnType<typeof warmStreet>|undefined;
  private waitingStreet:ReturnType<typeof warmStreet>|undefined;
  private finish:Finish|undefined;
  private river:River|undefined;
  private mirror:Reflector|undefined;
  private bedding:Object3D[]=[];
  private clocks:Object3D[]=[];
  private doors:Object3D[]=[];
  private contact=shadow();
  private steam=plume();
  private company=new Company(root=>this.lights.paint(root,true,false));
  get sideBySide(){return this.company.sideBySide;}
  private cache=new PlaceCache();
  private renderer:WebGLRenderer;
  private earlyTown:ReturnType<typeof warmTown>|undefined;
  private softwareGL:WebGL2RenderingContext|undefined;
  private townFence:WebGLSync|null=null;
  private townStart=0;
  private yieldUntil=0;
  readonly locations:Locations;
  readonly clips:Clips;
  private mio:Mio;
  private homeWear:ReturnType<typeof mioOutfits>;
  private speechAnchor=new Vector3();
  private model:Object3D|undefined;
  private activeFile="";
  private wanted="";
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
  get walkOrigin(){
    if(this.atPassage&&this.unified&&this.district&&this.mio.root.visible&&!this.cut){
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
  private high=true;
  private enhanced=false;
  private unified=false;
  private readonly drinkPose:AnimationClip|undefined;
  private umbrella:ReturnType<typeof rainGear>|undefined;
  private district:Awaited<ReturnType<typeof observeTown>>|undefined;
  private shape="";
  private loading:Promise<void>|undefined;
  private next=0;
  private reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  private meter=new URLSearchParams(location.search).has("meter");

  constructor(renderer:WebGLRenderer,softwareGL:WebGL2RenderingContext|undefined,mio:Mio,locations:Locations,clips:Clips,drinkPose?:AnimationClip,warm?:ReturnType<typeof warmTown>){
    this.earlyTown=warm;
    this.drinkPose=drinkPose;
    this.mio=mio;this.clips=clips;this.locations=locations;
    if(locations.room)locations.room.anchors[indoorAnchor]=indoorFrame;
    this.renderer=renderer;
    this.softwareGL=softwareGL;
    this.playback=new Playback(clips,locations);
    this.homeWear=mioOutfits(mio.root);
    this.lights.paint(mio.root,true,false);
    this.scene.add(mio.root,this.contact,this.company.group,this.steam);
    if(this.meter)renderer.domElement.dataset.actorInventory=JSON.stringify(inventory(mio.root));
  }

  private leaveDistrict(){
    this.yieldUntil=0;
    if(this.townFence){this.softwareGL!.deleteSync(this.townFence);this.townFence=null;}
    if(!this.district)return;
    this.scene.add(this.mio.root,this.company.group,this.steam);
    this.umbrella?.dispose();this.umbrella=undefined;
    this.lights.portrait.follow();
    this.step?.restore();this.step=undefined;
    this.district.dispose();this.district=undefined;
  }
  quality(high:boolean,enhanced=false,unified=false){
    if(!unified){this.earlyTown?.dispose();this.earlyTown=undefined;}
    if(this.unified!==unified){
      this.unified=unified;
      this.playback.aisleApproach=unified;
      this.cut=this.scrub=true;this.wanted=this.activeFile="";this.loading=undefined;
      this.leaveDistrict();
      this.observerCamera.reset();this.lens.camera.far=unified?740:210;
      this.model?.removeFromParent();this.model=undefined;this.barriers.bind(this.scene,false);
      this.removeMirrors();this.clocks=[];this.doors=[];this.bedding=[];
      this.waitingStreet?.dispose();this.waitingStreet=undefined;
      if(unified){
        this.dropLighting();this.finish?.release();this.finish=undefined;
        this.cache.trim(0);
      }
    }
    const active=high&&enhanced,changed=this.enhanced!==active;
    this.high=high;this.enhanced=active;this.shape="";
    if(changed)this.scrub=true;
    if(changed){
      this.waitingStreet?.dispose();this.waitingStreet=undefined;
      if(active&&this.model&&this.activeFile===this.wanted)this.mountLighting(this.activeFile,this.model);
      else this.dropLighting();
      const v=this.observation,shot=this.playback.current;
      if(v&&shot)this.lights.set(v.time,v.weather==="rain",this.locations[shot.place]!,shot.anchor,active,shot.firstDesk);
      if(!active){
        this.shopRain?.release();this.shopRain=undefined;
        this.roadWorld.dispose();
      }
    }
    if(!high){this.finish?.release();this.finish=undefined;}
    this.renderer.shadowMap.enabled=high;
    this.cache.trim(high?3:1);
  }
  reset(){
    if(this.enhanced)this.roadWorld.setClockLoaded();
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
  get ready(){return this.wanted!=="" && this.activeFile===this.wanted;}
  // Lights and private textures belong to a single loaded physical scene.
  // Unbind before cache eviction. Shared GLBs receive the actual shot every frame.
  private dropLighting(){
    this.atelier?.dispose();this.atelier=undefined;
    this.farStreet?.dispose();this.farStreet=undefined;
    this.relight?.dispose();this.relight=undefined;
    this.streetStart?.dispose();this.streetStart=undefined;
  }
  private preheat(file:string){
    return this.enhanced&&file==="places/street.glb"
      ?warmStreet(this.renderer.extensions.has("EXT_color_buffer_float")):undefined;
  }
  private mountLighting(file:string,model:Object3D,early?:ReturnType<typeof warmStreet>){
    this.dropLighting();
    if(!this.enhanced){early?.dispose();return;} // Both original presets skip the augmentation.
    let modules=relightModules;
    const opening=early??this.preheat(file);
    if(opening){
      this.streetStart=opening;
      modules=modules.map(m=>m.id==="relight-street"?relightStreetReal(opening.cafe,opening.maps):m);
    }
    if(modules.some(m=>m.scenes.includes(file.split("/").at(-1)!)))
      this.relight=new RelightHost(file,model,modules,this.roadWorld,this.lights.roadSky);
    const detail=artFiles.get(file);
    if(detail)this.atelier=new Atelier(detail,this.scene,model);
  }
  private removeMirrors(){
    this.river?.release();this.river=undefined;
    this.mirror?.removeFromParent();this.mirror?.geometry.dispose();this.mirror?.dispose();this.mirror=undefined;
  }
  // Do not consume a whole 240/320 Hz display for an always-on companion.
  due(now:number){
    if(this.townFence){
      const gl=this.softwareGL!;
      if(gl.clientWaitSync(this.townFence,0,0)===gl.TIMEOUT_EXPIRED)return false;
      gl.deleteSync(this.townFence);this.townFence=null;
      // An expensive software frame can consume the entire rAF interval.
      // Leave the compositor and input a turn *after* completion rather
      // than immediately filling the command queue from a stale timestamp.
      const done=performance.now();
      if(done-this.townStart>250)this.yieldUntil=done+Math.min(250,(done-this.townStart)*.1);
    }
    if(this.softwareGL&&performance.now()<this.yieldUntil)return false;
    // Keep the full picture. A paused automatic shot needs only occasional
    // refreshes; walking, camera controls and reactions keep their cadence.
    const v=this.observation;
    const quiet=this.unified&&v&&!this.mio.gesture&&!this.pendingGesture&&this.observerCamera.mode!=="free";
    const fps=quiet&&v.paused?5:quiet&&(!v.town.action||v.town.action.id==="idle")?30:60;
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
  private training:ReturnType<typeof trackUniform>|undefined;
  private kit:Object3D|undefined;
  private openDistrict(){
    const started=this.earlyTown?.started??performance.now();
    const pattern=this.kit?Promise.resolve(null):loadPlace("training.glb");
    const flight=pattern.then(async data=>{
      if(this.loading!==flight||!this.unified||!this.wanted){if(data)release(data.scene);return;}
      if(data){
        const {scene}=data;
        this.kit=scene;
        this.training=trackUniform(this.mio.root,scene,r=>this.lights.paint(r,true,false));
        this.company.setKit(scene);
      }
      const warm=this.earlyTown;this.earlyTown=undefined;
      const district=await observeTown(this.renderer,this.locations,this.mio.root,this.lights.portrait,this.company.group,warm);
      if(this.loading!==flight||!this.unified||!this.wanted){district.dispose();return;}
      this.district=district;
      if(this.drinkPose)this.umbrella=rainGear(this.mio,district.source,district.plan,district.shade,this.drinkPose);
      district.scene.add(this.mio.root,this.company.group,this.steam);
      const shot=this.playback.current,place=district.locations[shot.place]!,v=this.observation!;
      this.lights.set(v.time,v.weather==="rain",place,shot.anchor);
      if(!shot.private&&!v.shot.private)this.company.update(v.town,place,fixture(place,shot.anchor,v.town),this.clips,v.showingSheetTo);
      this.activeFile="town.glb";this.cut=true;
      this.reportModel(district.source,started);
    }).catch(error=>{
      if(this.loading!==flight||!this.wanted)return;
      this.earlyTown?.dispose();this.earlyTown=undefined;
      this.leaveDistrict();this.wanted="";this.loading=undefined;
      throw error;
    });
    this.loading=flight;return flight;
  }
  update(v:Frame, replied:VisualReply=false) {
    if(this.observation&&this.observation.town.id!==v.town.id)this.reset();
    this.observation=v;
    if(this.playback.update(v))this.scrub=true;
    const shot=this.playback.current, place=(this.district?.locations??this.locations)[shot.place]!;
    this.observerCamera.guard(shot.private||v.shot.private);
    const key=replyReactionKey(v.town,v.paused&&!this.mio.gesture&&!this.pendingGesture&&typeof replied!=="object",shot.private||v.shot.private);
    if(this.reactionKey!==key)this.clearReply();
    this.reactionKey=key;
    if(replied&&key){
      this.pendingGesture=typeof replied==="object"?replied:undefined;
      if(replied===true&&this.ready&&this.activeFile===place.file)this.mio.react(this.seconds);
    }
    this.lights.set(v.time,v.weather==="rain",place,shot.anchor,this.enhanced,shot.firstDesk);
    if(shot.private||v.shot.private)this.company.reset();
    else if(!this.unified||this.district)this.company.update(v.town!,place,fixture(place,shot.anchor,v.town),this.clips,v.showingSheetTo);
    if(this.unified){
      if(this.wanted==="town.glb")return this.loading;
      this.wanted="town.glb";
      return this.openDistrict();
    }
    if(place.file===this.wanted)return this.loading;
    const file=this.wanted=place.file;
    const started=performance.now();
    this.waitingStreet?.dispose();
    this.waitingStreet=this.preheat(file);
    const pending=this.cache.load(file,model=>{
      schoolPrint(model,shot.place);
      refineSeat(model,place.anchors["living-room"]);
      this.lights.paint(model,false,place.indoors);
    });
    const flight=pending.then(model=>{
      if(this.wanted!==file || this.loading!==flight)return;
      this.model?.removeFromParent();
      this.model=model;this.scene.add(model);this.barriers.bind(model,place.indoors);
      this.removeMirrors();
      if(this.enhanced)this.mountLighting(file,model,this.waitingStreet);
      this.waitingStreet=undefined;
      if(shot.place==="rina-home"){
        const mirror=this.mirror=new Reflector(new PlaneGeometry(.645,.893),
          {textureWidth:960,textureHeight:540,multisample:0,color:0xb1bbc4});
        mirror.rotation.y=Math.PI/2;mirror.position.set(.446,1.33,-1.31);this.scene.add(mirror);
      }
      const water=shot.place==="river"?model.getObjectByName("Water"):null;
      if(water instanceof Mesh){
        this.river=new River(water);
        this.scene.add(this.river.mirror);
      }
      this.bedding=[];this.clocks=[];this.doors=[];
      model.traverse(o=>{
        if(/Door(East|West)$|^BathDoor|^CampusGate/.test(o.name)){
          o.userData.closedX??=o.position.x;
          this.doors.push(o);
        }
        if(o.name.startsWith("SleepingDuvet"))this.bedding.push(o);
        if(o.name.startsWith("ClockHour")||o.name.startsWith("ClockMinute"))this.clocks.push(o);
      });
      this.activeFile=file;
      this.cut=true;
      this.cache.trim(this.high?3:1);
      this.reportModel(model,started);
    }).catch(error=>{
      // An old location's response cannot stop the currently selected scenery.
      if(this.wanted!==file || this.loading!==flight)return;
      this.waitingStreet?.dispose();this.waitingStreet=undefined;
      this.wanted="";this.loading=undefined;
      throw error;
    });
    this.loading=flight;
    return flight;
  }
  frame(dt:number,placeSpeech?:(x:number,y:number)=>void) {
    if (!this.ready)return;
    if(this.atelier&&!this.atelier.ready)return;
    const opening=this.streetStart;
    if(opening&&!opening.ready()){
      if(!opening.failed())return;
      // A failed inline decode must never leave a loading veil hanging or
      // enable a partial patch later. Retry only on a fresh mount.
      this.dropLighting();
      console.warn("街区光照贴图未就绪，已回退至原场景光照");
    }
    const v=this.observation!, canvas=this.renderer.domElement, town=v.town!;
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if(!w || !h)return;
    const size=[w,h,devicePixelRatio].join();
    if(size!==this.shape){
      this.shape=size;
      this.renderer.setDrawingBufferSize(w,h,this.high?Math.min(1.6,devicePixelRatio,1440/h):Math.min(.72,720/h));
      this.lens.camera.aspect=w/h;
    }
    const delta=v.paused||v.presentationHeld?0:dt;
    this.mio.advanceGesture(dt);
    this.seconds+=v.paused?0:dt;
    const arriving=!!this.pendingGesture&&v.paused&&!v.presentationHeld;
    const {shot,clip:film,elapsed,seconds:poseTime,ink,glance,arrival}=this.playback.advance(arriving?dt:delta,arriving);
    const between=this.clock.between(v.time,v.rate,delta,v.paused||!!v.presentationHeld||this.scrub);
    const active=this.district&&town.surveyed&&town.location===shot.place&&!shot.private?
      movements(this.district.nav,this.district.locations[shot.place]!,town,v.time+between):undefined;
    const motion=!arrival&&shot.anchor===v.shot.anchor?active?.get(town.id):undefined;
    const order=this.district&&town.action?.queue&&shot.place==="canteen"&&shot.anchor==="counter"?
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
    const district=this.district,place=(district?.locations??this.locations)[shot.place]!;
    const room=shot.place==="room"?district:undefined;
    const meta=this.clips[clip];
    const live=town.journey&&town.action&&shot.leg===town.journey.leg&&shot.anchor==="walkway"&&familyOf(film)==="walk"&&this.clips[film]?.stride
      ?town.journey:undefined;
    const tracking=district&&live&&live.metres===undefined
      ?this.trip(live,town.action!.serial,v.rate,elapsed,this.clips[film]!.stride/this.clips[film]!.seconds):undefined;
    const street=district&&live&&live.metres!==undefined
      ?this.path.step(district,live,town.action!.serial,between,delta,this.scrub,town):undefined;
    const run=motion&&active&&district?this.course.follow(motion,active,district.surface):undefined;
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
      const feet=this.step??=new StairPose(actor,district!.surface);
      // A six-cycle walk variation must not put six swings on one step.
      seconds=street.stairs?feet.phase(street.stairs,anchor.yaw)*this.clips.walk!.seconds:
        street.metres/meta.stride%1*meta.seconds;
    }
    this.caption=wait?"在道口等电车":order&&!order.atWindow?"等着取餐":motion?.caption??meta?.label??"浴室门外";
    for(const duvet of this.bedding)duvet.visible=family==="sleep";
    for(const hand of this.clocks){
      const period=hand.name.startsWith("ClockHour")?43200000:3600000;
      const angle=2*Math.PI*(v.time%period)/period;
      if(shot.place==="classroom")hand.rotation.x=angle;
      else hand.rotation.z=-angle;
    }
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
    if(district&&!arrival&&!street&&!district.plan.homes[shot.place]&&!shot.private&&meta?.posture==="stand"){
      const p=actor.position;
      p.y=district.surface(p.x,p.z,Math.round(p.y/3.6)*3.6);
    }
    this.playback.rendered(shot,room?.toRoom(actor.position.toArray())??actor.position.toArray(),actor.rotation.y-(room?.plan.frames.room![2]??0),clip);
    const indoorEdge=shot.place==="room"&&(!!arrival||this.arrivedFrame);
    const cut=this.cut || !indoorEdge&&anchor!==this.anchor || lap!==this.lap;
    this.arrivedFrame=!!arrival;
    for(const door of this.doors){
      if(door.name.startsWith("CampusGate")){
        const hour=v.time%86400000/3600000;
        const approach=shot.anchor==="walkway" && actor.position.z>100;
        const closed=!approach && (hour<7||hour>=19);
        const angle=closed?(door.name.endsWith("L")?-1:1)*Math.PI/2:0;
        door.rotation.y+=(angle-door.rotation.y)*(cut?1:Math.min(1,delta*3));
        continue;
      }
      if(door.name.startsWith("BathDoor")){
        door.position.x=door.userData.closedX+(shot.anchor==="bath"?.81:0);
        continue;
      }
      const near=Math.hypot(actor.position.x+.32,actor.position.z-6)<1.85;
      const goal=door.userData.closedX+(near?(door.name.endsWith("East")?.8:-.8):0);
      door.position.x+=(goal-door.position.x)*(cut?1:Math.min(1,delta*6));
    }
    const reduced=this.reduced.matches || document.documentElement.dataset.motion==="reduced";
    if(cut && !reduced && this.anchor)canvas.animate([{opacity:.42},{opacity:1}],{duration:310,easing:"ease-out"});
    this.cut=false;this.anchor=anchor;this.lap=lap;
    this.company.group.visible=!shot.private;
    actor.visible=!shot.private&&town.id==="lead";
    this.training?.(!!motion?.training);
    // No mid-gesture costume change at a clock tick. Use a private room
    // transition, or a fresh home activity, not the observer's wall clock.
    const startHour=(town.action?.started??v.time)%86400000/36e5;
    const sleepwear=town.surveyed&&shot.place==="room"&&!town.journey&&
      (startHour>=20||startHour<5.75||["sleep","lie_down","get_up"].includes(family));
    for(const m of this.homeWear.uniform)m.visible=!sleepwear&&!motion?.training;
    for(const m of this.homeWear.pajamas)m.visible=!!sleepwear;
    if(!shot.private)this.company.follow(actor,family,meta?.posture,street,district,active);
    this.contact.visible=!shot.private&&!town.id.startsWith("@")&&meta?.posture!=="lie";
    this.contact.position.copy(actor.position);this.contact.position.y+=.006;
    if(motion?.mount){
      this.contact.position.x=motion.point[0];
      this.contact.position.z=motion.point[2];
    }
    const snap=cut||this.scrub;
    this.mio.drape.restore();
    this.pivotFeet?.restore();
    this.step?.restore();
    if(!street?.stairs||street.cut)this.step?.clear();
    this.umbrella?.restore();
    if(!shot.private){
      this.mio.pose(clip,seconds,delta,snap||!!motion?.feet,ink,arrival?.phase==="walk",
        !!district&&town.action?.id==="eat-lunch"&&!!town.action.seat,motion?.gather);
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
    if(this.atelier&&!arrival&&!shot.private&&this.lens.framing==="life")
      walkView=compose(shot.place,shot.anchor,anchor);
    // Look over the unlit shade toward the phone, not up into the bulb.
    if(shot.firstDesk&&this.lens.framing==="life"){
      const [x,y,z]=walkView.camera;
      walkView={...walkView,camera:[x,y+.16,z]};
    }
    // The old head-on study close-ups can end up inside the student in front.
    let frame:string=this.lens.set(walkView,this.mio,district&&place.seating&&family==="lesson"?family:clip,meta,dt,snap || reduced || !!street,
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
      indoors,anchor.position[1],shot.private||v.shot.private,dt,cut||!!street,reduced,district?.canTravel??this.barriers.canTravel);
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
      const paper=meta!.props.find(p=>p==="prop_notes"||p==="prop_sketch");
      const table=this.physics && (meta!.posture==="sit"||!!paper) &&
        (shot.anchor==="desk"||shot.anchor==="table"||shot.place==="rooftop"&&family==="eat");
      this.lights.tailoring.pose(this.mio,table,paper,shot.place==="room" && shot.anchor==="desk");
    }
    if(shot.private)this.umbrella?.apply(false,0,true,this.seconds);
    this.lights.pressure.update(this.mio,this.physics&&actor.visible?shot.anchor:"",delta,snap);
    this.lights.tick(this.seconds,actor.position,this.enhanced&&!!this.relight);this.company.tick(this.seconds,delta,this.physics && !reduced,
      district&&!shot.private?{mio:this.mio,clips:this.clips,id:clip,time:seconds,step:!!street||!!order||!!motion,now:v.time+between}:undefined);
    const light=this.relight?this.lights.projection(v.time,"high"):undefined;
    const relightFrame=light?{...light,placeId:shot.place,anchorId:shot.anchor,privateView:!!(shot.private||v.shot.private)}:undefined;
    let localRain=false;
    if(district){
      const aperture=shot.private||shot.anchor==="screen-view"||this.observerCamera.mode!=="auto"?0:focusDistance;
      const press=family==="make_bed"?smooth((t-.16)/.097)-smooth((t-.79)/.107):0;
      const studying=family==="lesson"||town.action?.id==="morning-reading"||
        town.action?.id==="morning-class"||town.action?.id==="afternoon-class";
      if(this.softwareGL||this.meter)this.townStart=performance.now();
      district.draw(camera,delta,snap,shot.place,{sleep:family==="sleep",press,lift},v.time+between,v.weather==="rain",aperture,studying,!!town.surveyed,street?.priority,shot.firstDesk);
      const gl=this.softwareGL;
      if(gl){
        this.townFence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
        gl.flush();
      }
      if(this.meter&&canvas.dataset.firstDrawStartMs===undefined){
        canvas.dataset.firstDrawStartMs=String(this.townStart);
        canvas.dataset.firstDrawMs=String(performance.now()-this.townStart);
      }
    }else{
      if(relightFrame)this.relight?.update(relightFrame);
      this.atelier?.set(light?.night??0,!!(shot.private||v.shot.private),v.time%86400000/36e5,v.weather==="rain",this.seconds);
      if(this.enhanced)this.roadWorld.update(this.relight?.road,this.activeFile,v.time,v.weather==="rain");
      this.renderer.info.reset();
      const hdr=this.high&&this.renderer.extensions.has("EXT_color_buffer_float");
      this.river?.update(hdr,this.seconds,v.weather==="rain");
      if(this.mirror)this.mirror.visible=hdr && shot.anchor==="vanity";
      const shop=this.streetStart?.cafe;
      localRain=!!(this.enhanced&&hdr&&shop&&!shot.private&&cam.x>=17.2&&cam.x<=50.5&&cam.z>=-4.76&&cam.z<=20.);
      // Opt in through the existing enhanced street only; public scene dressing never enters path/camera/cast roots.
      const drawFacades=!!(this.enhanced&&hdr&&shop&&this.activeFile==="places/street.glb"&&!shot.private&&!v.shot.private);
      if(drawFacades)this.farStreet??=new FarStreetFacade(this.scene);
      this.farStreet?.set(drawFacades,light?.night??0,light?.wetness??0,light?.lights[1]?.color);
      const stockRain=this.lights.rainVisible;
      if(localRain)this.shopRain??=new ShopRain(this.scene);
      this.shopRain?.step({time:v.time,seconds:this.seconds,raining:v.weather==="rain",
        visible:localRain,night:light?.night??0});
      if(shop&&this.shopRain){
        shop.uniforms.crCanopyDamp.value=this.shopRain.uniforms.rinDamp.value;
        shop.uniforms.crCanopyRun.value=this.shopRain.uniforms.rinRun.value;
      }
      try{
        if(localRain)this.lights.rainVisible=false;
        if(hdr){
          this.finish??=new Finish();
          this.finish.draw(this.renderer,this.scene,camera,focusDistance,this.atelier?.sky,shot.place==='room'?v.time%86400000/36e5:undefined);
        }else this.renderer.render(this.scene,camera);
      }finally{this.lights.rainVisible=stockRain;}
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
        renderQuality:district?"town":this.enhanced?"enhanced":this.high?"high":"low",
        relight:this.relight?.diagnostics(),relightFrame,
        roadStudy:this.roadWorld.diagnostics(this.relight?.road),
        umbrella:!shot.private&&!!this.umbrella?.visible,
        rainShop:this.shopRain?{active:localRain,air:this.shopRain.uniforms.rinAir.value,
          flow:this.shopRain.uniforms.rinRun.value,damp:this.shopRain.uniforms.rinDamp.value}:null,
        files:this.cache.count+(district?1:0),atelier:!!this.atelier,props:shot.private?[]:this.mio.visibleProps(),
      }}));
    }
    // Report only the visual state from this completed frame, never the
    // simulation's desired private destination while still walking outside.
    return arrival?(arrival.target==="privacy"?"bath-approach":"room-approach"):
      shot.private?"private":"ordinary";
  }
  dispose(){
    this.shopRain?.release();this.shopRain=undefined;
    this.roadWorld.dispose();
    this.waitingStreet?.dispose();this.waitingStreet=undefined;
    this.wanted="";this.dropLighting();this.removeMirrors();this.model?.removeFromParent();
    this.earlyTown?.dispose();this.earlyTown=undefined;
    if(this.kit)release(this.kit);
    this.leaveDistrict();this.mio.dispose();release(this.mio.root);this.company.dispose();release(this.contact);release(this.steam);
    this.lights.release();this.finish?.release();this.renderer.dispose();this.cache.trim(0);
  }
}
