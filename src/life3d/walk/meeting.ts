import {aisleTurn,cornerTime,gatherStep,seatTrack} from './seat-track.ts';
import type {Anchor,Location} from '../catalog.ts';
import type {SessionTime} from '../../observation/town.ts';
import type {Movement} from './activity.ts';
import type {Point} from './path.ts';
import {trail} from './itinerary.ts';

const pi=Math.PI;
const smooth=(x:number)=>{const s=Math.max(0,Math.min(1,x));return s*s*(3-2*s);};
const mix=(a:Point,b:Point,t:number)=>a.map((v,i)=>v+(b[i]!-v)*t) as Point;
const turn=(a:number,b:number,t:number)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
const floor=.062;
const eye:Point=[26.425,1.46,-91.568],look:Point=[28.05,1.114,-89.02];

// No plan or promise is needed to stand beside someone in the doorway.
// One person waiting alone does not cause a companion to appear.
export function threshold(hall:boolean,seconds=3,exit=false,paired=true):Movement{
  const foyer:Point=hall?[28.413,floor,-89.223]:[27.579,floor,-89.03];
  const from:Point=paired&&hall===exit?[28.03,floor,-87.505]:[28,floor,-89];
  const length=Math.hypot(from[0]-foyer[0],from[2]-foyer[2]);
  const t=Math.min(1,Math.max(0,seconds*1.18/length));
  const facing=Math.atan2(foyer[0]-from[0],foyer[2]-from[2])+(exit?pi:0);
  // A short sidestep, not an about-face. Turn towards her classmate
  // after entering and keep the outgoing turn facing the corridor.
  const yaw=exit?turn(facing,hall?.05:-.05,smooth(seconds/1.47)):
    turn(turn(pi,facing,smooth(seconds/.87)),paired?(hall?-1.69:1.89):pi,smooth((seconds-.41)/1.27));
  return {point:mix(from,foyer,t),yaw,
    distance:(exit?1-t:t)*length,training:false,clip:t<1?"walk":"breathe",
    frame:{camera:eye,target:look,fov:40}};
}

function lane(hall:boolean){
  const [x,,z]=threshold(hall).point;
  const steps=hall?[[x,z],[28.381,-90.58],[28.766,-90.97],[35.073,-90.97],[35.536,-91.055],[35.677,-91.698]]:
    [[x,z],[27.652,-90.498],[28.057,-90.969],[35.064,-90.969],[35.486,-91.072],[35.679,-91.503],[35.686,-93.037]];
  let t=0;
  return trail(steps.map(([u,v],i)=>{
    const prev=steps[i-1];
    if(prev)t+=Math.hypot(u!-prev[0]!,v!-prev[1]!)/1.125;
    return [u!,floor,v!,t];
  }));
}
const aisle=[lane(false),lane(true)] as const;

// Two halves of a visible gesture. Quiet intervals, no inferred line,
// relationship change, meal, or reference to an off-screen actor.
const beats=[
 [10.4,"talk_sit__recall","listen_sit__incline"],
 [7,"listen_sit__agree","talk_sit__explain"],
 [12.3,"bench__ease","bench__drift"],
 [13.5,"listen_sit__empathy","talk_sit__share"],
 [13.2,"talk_sit__measure","listen_sit__curious"],
 [11.4,"bench__breeze","bench__ease"],
 [7.1,"talk_sit__explain","listen_sit__agree"],
 [13.5,"listen_sit__attend","talk_sit__point"],
 [11.9,"bench__drift","bench__settle"],
] as const;
export type AtTable=typeof beats[number][1|2];
const span=beats.reduce((a,[s])=>a+s,0);
function exchange(seat:Point,yaw:number,camera:Anchor,age:number,hall:boolean):Movement{
  let t=age%span;
  for(const [seconds,first,second] of beats){
    if(t<seconds){
      const swap=!!(Math.floor(age/span)%2);
      return {point:seat,yaw,clip:hall===swap?first:second,phase:t/seconds,distance:0,
        training:false,frame:camera,caption:"午休时坐在一起"};
    }
    t-=seconds;
  }
  return {point:seat,yaw,clip:"bench",distance:0,training:false,frame:camera};
}

// The meeting is already taking place. Walk from the foyer to the two
// end chairs, leaving clearance for the next walker. Reverse the blocking
// on exit. These seconds are part of the session, never extra clock ticks.
function together(place:Location,period:SessionTime,hall:boolean,now:number):Movement{
  const table=place.anchors.table!,seat=hall?table.peer!:table.position;
  const view=table.together!,yaw=hall?pi:0;
  const path=aisle[hall?1:0];
  const age=(now-period.started)/1000,left=(period.due-now)/1000;
  const leave=left<age;
  const transition=leave?1.5:1.75;
  const at=(leave?left-1.62:age)-(hall?.28:1.61);
  // On the way out, take the first step diagonally past the chair leg.
  const stepTime=1.262,entry=leave?yaw+(hall?1.07:-1.07):pi/2;
  const end=at-path.duration,phase=Math.max(0,(end-stepTime+.095)/transition);
  if(phase>=1)return exchange(seat,yaw,view,age,hall);
  if(at<0){
    const door=threshold(hall,leave?left:3,leave);
    if(!leave)door.yaw=turn(door.yaw,path.heading(0),smooth((at+.23)/.682));
    return door;
  }
  const p=path.place(at),heading=path.heading(at);
  const body=leave?heading+pi:turn(threshold(hall).yaw,heading,smooth((at+.23)/.682));
  const placement=end>=0?{...seatTrack(p,seat,entry,yaw,end/stepTime,phase,.09),phase:leave?1-phase:phase}
    :end>=-cornerTime?{...aisleTurn(path,end,entry,leave),phase:leave?1:0}
    :{point:p,yaw:body,...gatherStep(p,body,-end-cornerTime)};
  return {...placement,distance:leave?path.length-path.distance(at):path.distance(at),training:false,
    clip:end>=-cornerTime?leave?"rise":"sit_down":"walk",caption:leave?"一起往门口走":"一起找座位",frame:view};
}
// Keep both visible as they turn into the aisle. A cut to the reverse
// side of the table is preferable to looking into the wall behind it.
export function meet(place:Location,period:SessionTime,now:number){
  const a=together(place,period,false,now),b=together(place,period,true,now);
  const t=Math.min((now-period.started)/1000,(period.due-now)/1000-1.62);
  if(t<13.15){
    const x=(a.point[0]+b.point[0])/2,z=(a.point[2]+b.point[2])/2;
    const pan=smooth((t-.52)/2.57);
    const frame={
      camera:mix(eye,[x-1.027,1.682,-94.427],pan),
      target:mix(look,[x-.16,1.06,z],pan),fov:40+2*pan,
    };
    a.frame=b.frame=frame;
  }
  return [a,b] as const;
}
