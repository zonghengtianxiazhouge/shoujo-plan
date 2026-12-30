// Archival before/after viewer only. Never imported by the player or the shipped studios.
// Its camera marks, time slider and model chunks use the original workshop coordinates.
import {FarStreetFacade} from "../../src/life3d/far-street-facade.ts";
import { RoadWorld } from "../../src/life3d/road-world.ts";
import { artFiles } from "../../src/life3d/atelier-list.ts";
import { Atelier } from "../../src/life3d/atelier.ts";
import { ShopRain } from "../../src/life3d/shop-rain.ts";
import { RelightHost } from "../../src/life3d/relight-host.ts";
import { relightModules } from "../../src/life3d/relight-registry.ts";
import { CafeReal } from "../../src/life3d/cafe-real.ts";
import { prepareStreetMaps, relightStreetReal } from "../../src/life3d/relight-street.ts";
import {Mesh,PCFShadowMap,PlaneGeometry,Scene,ShaderMaterial,WebGLRenderer,type Object3D} from "three";
import {loadCatalog,loadMio,loadPlace,release} from "../../src/life3d/assets.ts";
import {Lens} from "../../src/life3d/camera.ts";
import {fixture,familyOf,type Locations,type Clips} from "../../src/life3d/catalog.ts";
import {Mio,smooth} from "../../src/life3d/mio.ts";
import {LightRig} from "../../src/life3d/lighting.ts";
import {Finish} from "../../src/life3d/finish.ts";
import {Playback,along,type Frame} from "../../src/life3d/playback.ts";
import {schoolPrint} from "../../src/life3d/school-print.ts";
import {refineSeat} from "../../src/life3d/pressure.ts";

async function workshopScene(file:string) {
  if(file!=="places/rooftop.glb")return loadPlace(file);
  const [roof,table]=await Promise.all([loadPlace(file),loadPlace("deck-table.glb")]);
  table.scene.position.set(-1.535,.034,-4.29);
  roof.scene.add(table.scene);
  return roof;
}

/** Entries are keyed by file, not map id (e.g. the gate and the track share one GLB). */
class PlaceCache {
  private files=new Map<string,Promise<Object3D>>();
  get count() { return this.files.size; }

  load(file:string, prepare:(root:Object3D)=>void) {
    let entry=this.files.get(file);
    if(entry) this.files.delete(file);
    else {
      const pending=workshopScene(file).then(({scene})=>{prepare(scene);return scene;});
      entry=pending.catch(error=>{
        if(this.files.get(file)===entry)this.files.delete(file);
        throw error;
      });
    }
    this.files.set(file,entry);
    return entry;
  }
  trim(limit:number) {
    while (this.files.size>limit) {
      const file=this.files.keys().next().value!;
      void this.files.get(file)!.then(release,()=>{});
      this.files.delete(file);
    }
  }
}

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

export async function createStage(canvas:HTMLCanvasElement){
  const [{locations,clips},data]=await Promise.all([loadCatalog(),loadMio()]);
  return new Workshop(canvas,locations,clips,new Mio(data,clips),new Playback(clips,locations));
}

class Workshop {
  readonly lens=new Lens();
  readonly locations:Locations;
  private clips:Clips;
  private renderer:WebGLRenderer;
  private mio:Mio;
  private playback:Playback;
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
  private contact=shadow();
  private enhanced=false;
  private seconds=0;
  private next=0;
  private activeFile="";
  private wanted="";
  private model:Object3D|undefined;
  private cache=new PlaceCache();
  private observation:Frame|undefined;
  private cut=true;
  private shape="";

  constructor(canvas:HTMLCanvasElement,locations:Locations,clips:Clips,mio:Mio,playback:Playback){
    this.locations=locations;this.clips=clips;this.mio=mio;this.playback=playback;
    this.renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});
    this.renderer.shadowMap.type=PCFShadowMap;
    this.renderer.shadowMap.enabled=true;this.renderer.info.autoReset=false;
    this.lights.paint(mio.root,true,false);
    this.scene.add(mio.root,this.contact);
  }
  reset(){this.cut=true;this.playback.reset();this.mio.reset();this.roadWorld.setClockLoaded();}
  seek(seconds:number){this.seconds=seconds;this.playback.seek(seconds);this.cut=true}
  due(now:number){if(now<this.next)return false;this.next=now+16;return true}
  detail(on:boolean){
    if(this.enhanced===on)return;
    this.enhanced=on;this.cut=true;
    if(this.model)this.mountLighting(this.activeFile,this.model);
    if(!on){this.roadWorld.dispose();this.shopRain?.release();this.shopRain=undefined;}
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
    if(!this.enhanced){early?.dispose();return;}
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
  async update(v:Frame){
    this.observation=v;this.playback.update(v);
    const {place,anchor}=v.shot,location=this.locations[place]!;
    this.lights.set(v.time,v.weather==="rain",location,anchor,this.enhanced);
    const file=this.wanted=location.file;
    if(file===this.activeFile)return;
    this.waitingStreet?.dispose();
    const warm=this.waitingStreet=this.preheat(file);
    const model=await this.cache.load(file,root=>{
      schoolPrint(root,place);refineSeat(root,location.anchors["living-room"]);
      this.lights.paint(root,false,location.indoors);
    });
    if(this.wanted!==file)return;
    this.model?.removeFromParent();this.scene.add(model);this.model=model;
    this.mountLighting(file,model,warm);this.waitingStreet=undefined;
    this.activeFile=file;this.cut=true;this.cache.trim(3);
  }
  frame(dt:number){
    if(!this.ready||this.atelier&&!this.atelier.ready)return;
    if(this.streetStart&&!this.streetStart.ready()){
      if(!this.streetStart.failed())return;
      this.dropLighting();
    }
    const v=this.observation!,canvas=this.renderer.domElement,w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const shape=[w,h,devicePixelRatio].join();
    if(shape!==this.shape){
      this.shape=shape;this.renderer.setDrawingBufferSize(w,h,Math.min(1.6,devicePixelRatio,1440/h));
      this.lens.camera.aspect=w/h;
    }
    const delta=v.paused?0:dt;
    this.seconds+=delta;
    const {shot,clip,elapsed,seconds,ink,glance}=this.playback.advance(delta);
    const actor=this.mio.root,meta=this.clips[clip],family=familyOf(clip);
    const anchor=fixture(this.locations[shot.place]!,shot.anchor,v.town);
    actor.position.fromArray(anchor.position);actor.rotation.y=anchor.yaw;
    if(meta?.stride&&anchor.path){
      const sample=along(anchor,elapsed/meta.seconds*meta.stride,shot.reverse);
      actor.position.fromArray(sample.position);actor.rotation.y=sample.yaw;
    }
    actor.visible=!shot.private;this.contact.visible=actor.visible&&meta?.posture!=="lie";
    this.contact.position.copy(actor.position);this.contact.position.y+=.006;
    this.mio.restore();
    if(actor.visible)this.mio.pose(clip,seconds,delta,this.cut,ink);
    const t=meta?seconds/meta.seconds:0;
    const lift=family==="make_bed"?.094*(smooth((t-.26)/.14)-smooth((t-.40)/.16)):0;
    this.lights.folds.set(actor.position.x,lift,actor.position.z);
    const frame=this.lens.set(anchor,this.mio,clip,meta,dt,this.cut,"life",t);
    const camera=this.lens.camera,cam=camera.position,focusDistance=this.lens.distance;
    if(actor.visible&&meta){
      this.mio.express(this.seconds,v.town.expression,0,0,seconds,glance);
      this.mio.drape.apply(delta,this.seconds,meta.posture,.003,clip,this.cut);
      this.mio.wardrobe.apply(clip,seconds,delta,meta.posture,this.cut,true);
      const paper=meta.props.find(p=>p==="prop_notes"||p==="prop_sketch");
      this.lights.tailoring.pose(this.mio,meta.posture==="sit"&&["desk","table"].includes(shot.anchor),paper,shot.place==="room"&&shot.anchor==="desk");
    }
    this.lights.pressure.update(this.mio,actor.visible?shot.anchor:"",delta,this.cut);
    this.cut=false;
    this.lights.tick(this.seconds,actor.position,this.enhanced&&!!this.relight);
    const light=this.relight?this.lights.projection(v.time,"high"):undefined;
    const relightFrame=light?{...light,placeId:shot.place,anchorId:shot.anchor,privateView:!!(shot.private||v.shot.private)}:undefined;
    let localRain=false;
    if(relightFrame)this.relight?.update(relightFrame);
    this.atelier?.set(light?.night??0,!!(shot.private||v.shot.private),v.time%86400000/36e5,v.weather==="rain",this.seconds);
    if(this.enhanced)this.roadWorld.update(this.relight?.road,this.activeFile,v.time,v.weather==="rain");
    this.renderer.info.reset();
    const hdr=this.renderer.extensions.has("EXT_color_buffer_float");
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
    const {calls,triangles}=this.renderer.info.render;
    canvas.dispatchEvent(new CustomEvent("life-frame",{detail:{
      place:shot.place,anchor:shot.anchor,clip,frame,elapsed,at:seconds,visible:actor.visible,
      time:v.time,paused:v.paused,rain:v.weather==="rain",renderQuality:this.enhanced?"enhanced":"high",
      drawCalls:calls,triangles,atelier:!!this.atelier,relight:this.relight?.diagnostics(),relightFrame
    }}));
    return true;
  }
  dispose(){
    this.wanted="";this.dropLighting();this.waitingStreet?.dispose();
    this.shopRain?.release();this.roadWorld.dispose();
    this.mio.dispose();release(this.mio.root);release(this.contact);this.cache.trim(0);
    this.lights.release();this.finish?.release();this.renderer.dispose();
  }
}
