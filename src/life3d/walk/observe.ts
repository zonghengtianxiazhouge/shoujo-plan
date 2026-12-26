import type {Bedding} from './bedcloth.ts';
import type {PerspectiveCamera,WebGLRenderer,Object3D} from 'three';
import type {PortraitLight} from './lamps.ts';
import type {Locations} from '../catalog.ts';
import {fetchGameAsset} from '../../adapters/game-assets.ts';
import {TownPath,type Plan,type Point} from './path.ts';
import {Traffic} from './traffic.ts';
import {loadPlace,release} from '../assets.ts';
import {buildDistrict,townPass,linkTownCoats} from './district.ts';
import {bell} from './classmates.ts';
import {weekDay} from '../../life/places.ts';
import {survey,homePoint,inApartment} from './survey.ts';

// The title can start linking shaders with the lighting plan alone.
// Both large GLBs are reserved for a confirmed entry or an explicit walk.
export function townLayout(render?:WebGLRenderer){
 let discarded=false;
 const ready=fetchGameAsset('life3d/plan.json').then(async r=>{
   const plan:Plan=await r.json();
   if(!render||discarded)return {plan,pass:undefined,clear:undefined};
   const pass=townPass(render,plan);
   let clear:(()=>void)|undefined;
   try{
    clear=linkTownCoats(render,pass);
    if(pass.contact){
     pass.contact.link(render);
     // Only the parallel hardware path supplies a renderer here.
     pass.contact.splitSubmission=true;
    }
    return {plan,pass,clear};
   }catch(error){clear?.();pass.dispose();throw error;}
 });
 return {ready,dispose(){
  if(discarded)return;
  discarded=true;
  void ready.then(result=>{result.clear?.();result.pass?.dispose();},()=>{});
 }};
}

// Start reading the town while the actor loads. No second renderer, visible
// scene or simulation: ownership passes to the observer only on take().
export function warmTown(render?:WebGLRenderer,opening?:ReturnType<typeof townLayout>,reads=new AbortController()){
 const started=performance.now();
 let layout=opening??townLayout(render),claimed=false,closed=false;
 // Entry may have claimed a speculative layout while its request was
 // still in flight. Retry just that plan, never the whole scene.
 const prepared=opening?opening.ready.catch(error=>{
   if(closed)throw error;
   layout=townLayout(render);
   return layout.ready;
 }):layout.ready;
 const ready=Promise.allSettled([prepared,loadPlace('town.glb',reads.signal)]);
 return {
  started,
  async take(){
   if(claimed||closed)throw Error("Town preload already consumed");
   claimed=true;
   const [plan,city]=await ready;
   // Escape can beat either of these two responses. Until both are
   // settled the preload, not the caller, still owns all late data.
   reads.signal.throwIfAborted();
   closed=true;
   if(city.status==='rejected'){layout.dispose();throw city.reason;}
   if(plan.status==='rejected'){release(city.value.scene);throw plan.reason;}
   return {...plan.value,city:city.value};
  },
  dispose(){
   if(closed)return;
   closed=true;reads.abort();
   layout.dispose();
   void ready.then(([,city])=>{if(city.status==='fulfilled')release(city.value.scene);});
  },
 };
}

// This is a render projection, not an additional player. Playback still owns
// the pose, elapsed time, arrival phase and privacy guards. It gets the same
// room-local translations back for its next finite walk, even across presets.
export async function observeTown(render:WebGLRenderer,locations:Locations,actor:Object3D,portrait:PortraitLight,company:Object3D,warm=warmTown()){
 const {plan,city,pass,clear}=await warm.take();
 const casts=survey(plan,locations);
 const traffic=new Traffic(plan),nav=new TownPath(plan);
 const district=await buildDistrict(render,plan,nav,traffic,undefined,{city,actor,pass}).finally(clear);
 const step=district.footContact(actor);
 let unlit=false;
 function draw(camera:PerspectiveCamera,dt:number,cut:boolean,place:string,bedding:Bedding,time:number,rain:boolean,focus:number,studying:boolean,scheduled:boolean,priority?:readonly Point[],firstDesk=false){
  // Switch only the electric fixtures inside this flat. Keep the window and the street at dusk.
  if(firstDesk!==unlit){
   unlit=firstDesk;
   const records=firstDesk?plan.lamps.filter(([x,y,z,,,tone])=>{
    if(tone!==0)return true;
    const [u,,v]=inApartment(plan,[x,y,z]);
    return Math.abs(u)>2.76||Math.abs(v)>3.07;
   }):plan.lamps;
   district.useLights(firstDesk?records:undefined);
  }
  const p:Point=actor.position.toArray();
  if(scheduled)traffic.observe(time,p[0],p[2],priority);
  else traffic.update(dt,p[0],p[2]);
  district.bed(place,bedding);
  const hour=time%86400000/36e5;
  const day=weekDay(Math.floor(time/86400000));
  const period=bell(day,hour,rain,place==='classroom'?studying:undefined);
  district.update(p,dt,cut,hour,rain,company.children,period,day,scheduled);
  portrait.follow(district.lighting);
  step();
  district.draw(camera,p,focus);
 }
 return {
  model:city.file.replace(/\.glb$/, ''),files:new Set(Object.values(casts).map(place=>place.file)).size,
  plan,city,nav,scenery:district.scenery,quality:district.quality,doorways:district.doorways,surface:district.surface,obstructed:district.obstructed,shade:district.lighting.shade.value,
  scene:district.scene,source:district.source,resources:district.resources,locations:casts,canTravel:district.canTravel,
  fromRoom:(p:Point)=>homePoint(plan,p),toRoom:(p:Point)=>inApartment(plan,p),
  draw,dispose:district.dispose,
 };
}
