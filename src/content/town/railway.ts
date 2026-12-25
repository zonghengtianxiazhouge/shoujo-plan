import { DAY_MS } from "../../core/clock.ts";
import { MINUTE, type CrossingSignal } from "../../life/types.ts";
import { crossings } from "./footways.ts";

// Origin is the instant the local comes to a stand at Aoniwa station.
// School hours have the closer service. The last train leaves before
// midnight. These are in-world times, independent of the rendering rate.
export const calls:number[]=[];
for(let minute=5*60+32;minute<23*60+30;){
  calls.push(minute*MINUTE);
  const rush=minute>=420&&minute<540||minute>=960&&minute<1140;
  minute+=rush?10:minute<390||minute>=1210?30:20;
}
const platform=-5,cruise=11,ramp=8,dwell=9;
const approach=(d:number)=>d<cruise*ramp/2?Math.sqrt(d*2*ramp/cruise):d/cruise+ramp/2;
const travel=(t:number)=>t<ramp?cruise*t*t/(2*ramp):cruise*(t-ramp/2);
const through=(x:number)=>x<platform?-approach(platform-x):dwell+approach(x-platform);

const phases=new Map<number,readonly [number,number]>();
function limits(x:number){
  if(!phases.has(x)){
    // Both ends of the 38.3 m consist must clear the whole crossing.
    // Allow a walker already between the posts to finish, even in rain.
    const first=Math.floor((through(x-26.75)-12.8)*1000);
    const clear=Math.ceil((through(x+26.75)+2.1)*1000);
    phases.set(x,[first,clear]);
  }
  return phases.get(x)!;
}
export function crossingSignals(list:typeof crossings){
  const signals:Record<string,CrossingSignal>={};
  const gates=new Map<number,CrossingSignal["windows"]>();
  for(const [a,b,x,forward,reverse] of list){
    const [first,clear]=limits(x);
    if(!gates.has(x))gates.set(x,calls.map(t=>[t+first,t+clear]));
    const windows=gates.get(x)!;
    signals[a+">"+b]={progress:forward,windows};
    signals[b+">"+a]={progress:reverse,windows};
  }
  return signals;
}
export const signals=crossingSignals(crossings);

export function atStation(now:number){
  const local=now%DAY_MS;
  // Outside this interval the entire train is beyond the scene edge.
  const time=calls.find(c=>local>=c-86000&&local<c+99000);
  if(time===undefined)return {x:1512,speed:0,stopped:0,served:true,clock:Infinity};
  const clock=local-time,seconds=clock/1000;
  const t=seconds<0?-seconds:Math.max(0,seconds-dwell);
  return {clock,x:platform+(seconds<0?-1:1)*travel(t),
    speed:cruise*Math.min(1,t/ramp),served:seconds>=0,
    stopped:seconds<0?0:Math.max(0,dwell-seconds)};
}

export function barrier(clock:number,x:number){
  const [first,clear]=limits(x);
  const ringing=clock>=first&&clock<clear;
  return {ringing,arm:ringing?Math.max(0,Math.min(1,(clock-first-9700)/1990,(clear-clock)/1990)):0};
}
