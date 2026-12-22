import type {Footwork} from './seat-track.ts';
import type {SessionTime,TownMoment} from '../../observation/town.ts';
import type {Anchor,Location} from '../catalog.ts';
import type {TownPath,Point} from './path.ts';
import { exercise } from './athletics.ts';
import { stroll } from './stroll.ts';
import { atGate } from './outside.ts';
import { shopping } from './shopping.ts';
import {threshold,meet,type AtTable} from './meeting.ts';
import {ordinary} from '../../content/town/map.ts';
import { dining } from './dining.ts';

export type Movement={
 point:Point;yaw:number;distance:number;training:boolean;
 clip:AtTable|'jog'|'walk'|'breathe'|'gaze'|'choose'|'buy'|'sit_down'|'rise'|'bench'|`${"tray"|"cup"|"bread"}_${"walk"|"down"}`;
 phase?:number;caption?:string;
 // An authored transition can have its local origin behind the standing pose.
 mount?:Point;feet?:Footwork;gather?:number;
 frame?:Pick<Anchor,"camera"|"target"|"fov">;
};

export function movements(nav:TownPath,place:Location,town:TownMoment,now:number){
 const out=new Map<string,Movement>(),{location,action}=town;
 if(!location||!town.surveyed)return out;
 const people:{id:string;act:string;period:SessionTime;seat:string|undefined}[]=[];
 if(action)people.push({id:town.id,act:action.id,period:action,seat:action.seat});
 for(const p of town.present)if(p.session&&p.action)people.push({id:p.id,act:p.action,period:p.session,seat:p.seat});
 // Simultaneous arrivals pass the same short entrance in single file.
 // Only their public entry time matters, never the observation order.
 people.sort((a,b)=>a.period.started-b.period.started||a.id.localeCompare(b.id));
 if(location==="canteen"){
  const waiting=town.present.filter(p=>!p.action&&!Object.hasOwn(ordinary,p.id)).map(p=>({id:p.id,at:p.atDoor}));
  if(!action)waiting.push({id:town.id,at:town.atDoor});
  waiting.sort((a,b)=>a.id.localeCompare(b.id)).slice(0,2).forEach(({id,at},i)=>
    out.set(id,threshold(i===1,at===undefined?3:(now-at)/1000,false,waiting.length===2)));
  const meeting=people.filter(p=>p.act==="lunch-seat");
  if(meeting.length===2&&meeting[0]!.period.started===meeting[1]!.period.started){
    const pair=meet(place,meeting[0]!.period,now);
    meeting.forEach((p,i)=>out.set(p.id,pair[i]!));
  }
 }
 let door=-Infinity;
 for(const {id,act,period,seat} of people){
  if(out.has(id))continue;
  door=Math.max(door+945,period.started);
  const delay=(door-period.started)/1000;
  const m=exercise(nav.plan,location,id,act,period,now)??dining(nav.plan,place,town,act,period,seat,now,delay)??
    shopping(nav,place,location,id,act,period,now,delay)??
    stroll(nav,location,id,act,period,now)??
    (location==="school"&&act==="school-board"?atGate(id,period,now):undefined);
  if(m)out.set(id,m);
 }
 return out;
}

const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const smooth=(t:number)=>clamp(t)**2*(3-2*clamp(t));

// The walking surface and the origin authored for a chair are not the
// same height. Finish the transfer before the tray touches the tabletop.
// The following seated clip uses the exact same anchor, even after a seek.
export function seatHeight(m:Movement,floor:number){
 if(!m.mount||m.phase===undefined||
    (m.clip!=="tray_down"&&m.clip!=="bread_down"&&m.clip!=="cup_down"))return floor;
 return floor+(m.mount[1]-floor)*smooth((m.phase-.06)/.43);
}

// Keep the same composition when watching continuously, scrubbing a save
// or switching runners. Blend in the other lane only while she is nearby.
export class OnCourse{
 private anchor:Anchor={position:[0,0,0],yaw:0,camera:[0,0,0],target:[0,0,0],fov:37};
 follow(m:Movement,all:ReadonlyMap<string,Movement>,surface:(x:number,z:number,y:number)=>number){
  const [x,y,z]=m.mount??m.point,h=seatHeight(m,surface(x,z,y));
  if(m.frame){
   // A change of aisle can reverse the sightline. Cut to the unobstructed
   // side; a pan between two opposite views would travel through her head.
   const old=this.anchor,[u,,v]=old.camera,[U,,V]=m.frame.camera;
   const before=Math.atan2(u-old.position[0],v-old.position[2]);
   if(Math.cos(before-Math.atan2(U-x,V-z))<.57)this.anchor={...old};
  }
  const a=this.anchor;
  a.yaw=m.yaw;a.position=[x,h,z];
  if(m.frame){
   a.camera=m.frame.camera;a.target=m.frame.target;a.fov=m.frame.fov;
   return a;
  }
  let weight=1,X=x,Z=z;
  for(const other of all.values()){
   if(other===m)continue;
   const [u,,v]=other.point,d=Math.hypot(u-x,v-z);
   const w=smooth((7.45-d)/2.26);
   X+=w*u;Z+=w*v;weight+=w;
  }
  X/=weight;Z/=weight;
  const s=Math.sin(m.yaw),c=Math.cos(m.yaw);
  const enteringPark=m.training&&m.clip==="walk"&&z>100;
  const back=enteringPark?2.74+(weight-1)*.178:3.246+(weight-1)*.803;
  const shoulder=.92-.151*(weight-1);
  a.camera=[X+s*back+c*shoulder,h+1.273+.145*(weight-1),Z+c*back-s*shoulder];
  a.target=[X,h+.957,Z];
  a.fov=37+Math.min(4,(weight-1)*2.5);
  return a;
 }
}
