import type {Point} from './path.ts';
import {lanes} from './lanes.ts';

type Mark=[number,number,number,number];
const clamp=(n:number,max:number)=>Math.min(max,Math.max(0,n));

// One centreline in each direction. Time along a slope is not proportional
// to the distance on the plan. Sample the *time* column; compute distance
// separately for the animation of a planted foot.
export function trail(path:readonly Mark[],reverse=false){
 const last=path.at(-1)!,duration=last[3];
 const lengths=[0];
 for(let i=1;i<path.length;i++){
  const a=path[i-1]!,b=path[i]!;
  lengths.push(lengths[i-1]!+Math.hypot(b[0]-a[0],b[2]-a[2]));
 }
 const length=lengths.at(-1)!;
 function segment(t:number){
  let lo=0,hi=path.length-1;
  while(hi-lo>1){
   const mid=(lo+hi)>>1;
   if(t<path[mid]![3])hi=mid;else lo=mid;
  }
  return lo;
 }
 function place(time:number):Point{
  const t=clamp(reverse?duration-time:time,duration);
  if(!t)return path[0]!.slice(0,3) as Point;
  if(t===duration)return last.slice(0,3) as Point;
  const k=segment(t),a=path[k]!,b=path[k+1]!,r=(t-a[3])/(b[3]-a[3]);
  return [a[0]+(b[0]-a[0])*r,a[1]+(b[1]-a[1])*r,a[2]+(b[2]-a[2])*r];
 }
 function distance(time:number){
  const t=clamp(reverse?duration-time:time,duration);
  const k=segment(t),a=path[k]!;
  const n=lengths[k]!+(t-a[3])/(path[k+1]![3]-a[3])*(lengths[k+1]!-lengths[k]!);
  return reverse?length-n:n;
 }
 const heading=(time:number,back=.427,ahead=.493)=>{
  const a=place(time-back),b=place(time+ahead);
  return Math.atan2(b[0]-a[0],b[2]-a[2]);
 };
 return {place,distance,heading,duration,length};
}

export type Trail=ReturnType<typeof trail>;
const lines=new Map<string,Trail>();
export function itinerary(from:string,to:string){
 const key=from+'>'+to;
 let line=lines.get(key);
 if(!line){
  const path=lanes[key]??lanes[to+'>'+from];
  if(!path)throw Error('缺少实景路段：'+key);
  line=trail(path,!lanes[key]);
  lines.set(key,line);
 }
 return line;
}

// The public observer samples life twice per second. Interpolate on this
// leg for at most one such pulse, never start another action in the view.
// Pausing, scrubbing or re-opening uses the observed point exactly.
export class StreetClock{
 private stamp=-1;
 private since=0;
 private extra=0;
 private rate=-1;
 between(stamp:number,rate:number,dt:number,freeze:boolean){
  if(freeze||!rate||rate!==this.rate||stamp<this.stamp||stamp-this.stamp>640*rate){
   this.since=0;this.extra=0;
  }else{
   if(stamp!==this.stamp){
    this.since=0;
    this.extra-=stamp-this.stamp;
   }
   this.since+=dt;
   const advance=dt*1000*rate;
   this.extra=Math.max(0,Math.min(540*rate,this.extra+advance));
   // Reconcile only small scheduling errors. A stale update may freeze
   // the picture, it cannot move the walker indefinitely.
   const ideal=this.since*1000*rate;
   this.extra+=Math.max(-advance*.15,Math.min(advance*.15,(ideal-this.extra)*.09));
   this.extra=Math.min(this.extra,540*rate);
  }
  this.stamp=stamp;this.rate=rate;
  return this.extra;
 }
}
