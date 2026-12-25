import type {Bedding} from './bedcloth.ts';
import type {PerspectiveCamera,WebGLRenderer,Object3D} from 'three';
import {lightTable,type PortraitLight} from './lamps.ts';
import type {Locations} from '../catalog.ts';
import {fetchGameAsset} from '../../adapters/game-assets.ts';
import {TownPath,type Plan,type Point} from './path.ts';
import {Traffic} from './traffic.ts';
import {buildDistrict} from './district.ts';
import {bell} from './classmates.ts';
import {weekDay} from '../../life/places.ts';
import {survey,homePoint,inApartment} from './survey.ts';

// This is a render projection, not an additional player. Playback still owns
// the pose, elapsed time, arrival phase and privacy guards. It gets the same
// room-local translations back for its next finite walk, even across presets.
export async function observeTown(render:WebGLRenderer,locations:Locations,actor:Object3D,portrait:PortraitLight,company:Object3D){
 const plan:Plan=await (await fetchGameAsset('life3d/plan.json')).json();
 const casts=survey(plan,locations);
 const traffic=new Traffic(plan),nav=new TownPath(plan);
 const district=await buildDistrict(render,plan,nav,traffic);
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
   const table=district.lighting.lightRecords;
   table.value?.dispose();table.value=lightTable(records);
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
  plan,nav,doorways:district.doorways,surface:district.surface,obstructed:district.obstructed,shade:district.lighting.shade.value,
  scene:district.scene,source:district.source,locations:casts,canTravel:district.canTravel,
  fromRoom:(p:Point)=>homePoint(plan,p),toRoom:(p:Point)=>inApartment(plan,p),
  draw,dispose:district.dispose,
 };
}
