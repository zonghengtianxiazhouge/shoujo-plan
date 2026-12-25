import {seatLead,seatTrack} from './seat-track.ts';
import type {Point,TownPath} from './path.ts';

type Seat={x:number;y:number;z:number;face:number};
const soften=(t:number)=>t<=0?0:t>=1?1:t*t*(3-2*t);

// Only the long wooden bench prototype. Platform passengers, shop stools
// and private furniture do not use this rig. Preserve a cat's half even
// while it sleeps out of sight: changing the sky must not cause overlap.
export function seats(nav:TownPath){
 const benches=nav.plan.items.filter(([kind])=>kind==='bench').map(([,x,y,z,face])=>{
  const c=Math.cos(face),s=Math.sin(face);
  const cat=nav.plan.cats.find(([,u,h,v])=>Math.abs(h-y-.44)<.08&&Math.hypot(u-x,v-z)<1);
  const side=cat?Math.sign((cat[1]-x)*c-(cat[3]-z)*s):0;
  return {x,y,z,face,c,s,side};
 });
 return ([u,h,v]:Point):Seat|undefined=>{
  for(const {x,y,z,face,c,s,side} of benches){
   if(Math.abs(x-u)>1.7||Math.abs(z-v)>1.7||Math.abs(h-y)>.17)continue;
   const across=(u-x)*c-(v-z)*s,front=(u-x)*s+(v-z)*c;
   if(front<.5||front>1.26||Math.abs(across)>1.02)continue;
   const target=side?-.38*side:Math.max(-.55,Math.min(.55,across));
   if(Math.abs(across-target)>.79)continue;
   const X=x+c*target,Z=z-s*target;
   // Check the approach, not just the slat: never reach through the
   // backrest, a hedge or a planter on the half next to a cat.
   const dx=X+s*.65-u,dz=Z+c*.65-v;
   if([.33,.67,1].every(t=>Math.abs(nav.elevation(u+dx*t,v+dz*t,h)-h)<.12))
    return {x:X,y,z:Z,face};
  }
 };
}

// The collision capsule stays on the safe patch in front of the bench.
// Only the rendered body moves into the solid chair. Reverse from the
// current fraction if the player changes their mind halfway down.
export class Rest {
 private seat:Seat;
 private facing:number;
 private progress=0;
 rising=false;
 get face(){return this.seat.face}
 constructor(seat:Seat,facing:number){
  this.seat=seat;
  this.facing=facing;
 }
 pose(dt:number,[x,y,z]:Point){
  const {seat}=this;
  const target:Point=[seat.x,seat.y,seat.z];
  const reach=Math.hypot(x-seat.x-seatLead*Math.sin(seat.face),z-seat.z-seatLead*Math.cos(seat.face));
  const angle=Math.acos(Math.cos(seat.face-this.facing));
  const steps=Math.max(.55,.31+reach*.74+angle*.13);
  const duration=steps+1.121;
  // Don't sprint through a full turn just because the player stood up.
  const back=1.43-Math.max(0,Math.min(.27,steps-1));
  this.progress=Math.min(duration,this.progress+dt*(this.rising?-back:1));
  if(this.progress<=0&&this.rising)return;
  const t=Math.max(0,1-(duration-this.progress)/1.191);
  const {point,mount,yaw,feet}=seatTrack([x,y,z],target,this.facing,seat.face,this.progress/steps,t);
  return {
   x:mount[0],z:mount[2],y:seat.y,face:yaw,point,feet,lower:soften((t-.06)/.74),
   clip:this.rising?'rise':t===1?'bench':'sit_down',
   phase:this.rising?1-t:t
  };
 }
}
