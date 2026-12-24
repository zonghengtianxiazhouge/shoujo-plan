import type {Bedding} from './bedcloth.ts';
import type {PerspectiveCamera,WebGLRenderer,Object3D} from 'three';
import type {PortraitLight} from './lamps.ts';
import type {Locations} from '../catalog.ts';
import {fetchGameAsset} from '../../adapters/game-assets.ts';
import {TownPath,type Plan,type Point} from './path.ts';
import {Traffic} from './traffic.ts';
import {loadPlace,release} from '../assets.ts';
import {buildDistrict} from './district.ts';
import {bell} from './classmates.ts';
import {weekDay} from '../../life/places.ts';
import {survey,homePoint,inApartment} from './survey.ts';

// Start reading the town while the actor loads. No second renderer, visible
// scene or simulation: ownership passes to the observer only on take().
export function warmTown(){
 const started=performance.now();
 const ready=Promise.allSettled([
  fetchGameAsset('life3d/plan.json').then(r=>r.json() as Promise<Plan>),
  loadPlace('town.glb'),
 ]);
 let owned=true;
 return {
  started,
  async take(){
   if(!owned)throw Error("Town preload already consumed");
   owned=false;
   const [plan,city]=await ready;
   if(city.status==='rejected')throw city.reason;
   if(plan.status==='rejected'){release(city.value.scene);throw plan.reason;}
   return {plan:plan.value,city:city.value};
  },
  dispose(){
   if(!owned)return;
   owned=false;
   void ready.then(([,city])=>{if(city.status==='fulfilled')release(city.value.scene);});
  },
 };
}

// This is a render projection, not an additional player. Playback still owns
// the pose, elapsed time, arrival phase and privacy guards. It gets the same
// room-local translations back for its next finite walk, even across presets.
export async function observeTown(render:WebGLRenderer,locations:Locations,actor:Object3D,portrait:PortraitLight,company:Object3D,warm=warmTown()){
 const {plan,city}=await warm.take();
 const casts=survey(plan,locations);
 const traffic=new Traffic(plan),nav=new TownPath(plan);
 const district=await buildDistrict(render,plan,nav,traffic,undefined,{city,actor});
 const step=district.footContact(actor);
 function draw(camera:PerspectiveCamera,dt:number,cut:boolean,place:string,bedding:Bedding,time:number,rain:boolean,focus:number,studying:boolean,scheduled:boolean,priority?:readonly Point[]){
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
  plan,nav,doorways:district.doorways,surface:district.surface,obstructed:district.obstructed,shade:district.lighting.shade.value,
  scene:district.scene,source:district.source,locations:casts,canTravel:district.canTravel,
  fromRoom:(p:Point)=>homePoint(plan,p),toRoom:(p:Point)=>inApartment(plan,p),
  draw,dispose:district.dispose,
 };
}
