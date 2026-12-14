import type { PivotCue } from "./pivot-feet.ts";
import type { Vec3 } from "./catalog.ts";
import { blendYaw, sampleFinite, type FiniteRoute } from "./indoor-route.ts";

type Turn={kind:"turn"; start:number; duration:number; metres:number; from:number; to:number};
type Walk={kind:"walk"; start:number; duration:number; metres:number; length:number;
  rampUp:number; cruise:number; rampDown:number; speed:number; yaw:number};
type Beat=Turn|Walk;
export type IndoorPace={route:FiniteRoute; beats:readonly Beat[]; movingUntil:number; duration:number; finalYaw:number};
export const settleMs=220;
const degree=Math.PI/180, standLeadMs=160, peakTurnDegreesPerSec=310;
const clamp=(t:number)=>Math.min(1,Math.max(0,t));
const smooth=(t:number)=>{t=clamp(t);return t*t*(3-2*t);};
// Integral of cubic smoothstep. Its derivative is zero at both ends of a
// speed ramp, avoiding not just a velocity step but a sharp acceleration step.
const integral=(t:number)=>{t=clamp(t);return t*t*t*(1-.5*t);};

/** Re-time the existing obstacle-checked polyline, without changing its
 * length or corners. Large heading changes happen while stopped, not while
 * the feet are travelling sideways. Only this local route uses this score. */
export function indoorPace(route:FiniteRoute,fromYaw:number,arrivalYaw:number,walkSpeed:number):IndoorPace {
  let now=0,metres=0,yaw=fromYaw;
  const beats:Beat[]=[];
  function turn(want:number,lead=0) {
    const next=blendYaw(yaw,want,1), amount=Math.abs(next-yaw);
    if(amount<.2*degree)return;
    if(lead>0){beats.push({kind:"turn",start:now,duration:lead,metres,from:yaw,to:yaw});now+=lead;}
    // Cubic ease peaks at 1.5× average speed.
    const duration=Math.max(130,1500*amount/(peakTurnDegreesPerSec*degree));
    beats.push({kind:"turn",start:now,duration,metres,from:yaw,to:next});
    now+=duration;yaw=next;
  }
  for(const [i,length] of route.spans.entries()) {
    const a=route.points[i]!,b=route.points[i+1]!;
    turn(Math.atan2(b[0]-a[0],b[2]-a[2]),i===0?standLeadMs:0);
    // If there isn't room to reach normal speed, take a short slower step.
    const rampUp=.22, rampDown=.28, speed=Math.min(walkSpeed,2*length/(rampUp+rampDown));
    const cruise=Math.max(0,length/speed-(rampUp+rampDown)/2);
    const duration=1000*(rampUp+cruise+rampDown);
    beats.push({kind:"walk",start:now,duration,metres,length,rampUp,cruise,rampDown,speed,yaw});
    now+=duration;metres+=length;
  }
  turn(arrivalYaw);
  return {route,beats,movingUntil:now,duration:now+settleMs,finalYaw:yaw};
}
function walkDistance(b:Walk,ms:number) {
  const t=ms/1000, end=t-b.rampUp-b.cruise;
  if(t<=b.rampUp)return b.speed*b.rampUp*integral(t/b.rampUp);
  if(end<0)return b.speed*(b.rampUp/2+t-b.rampUp);
  // Use the mirrored ease-in integral for the remaining distance.
  return b.length-b.speed*b.rampDown*integral(1-end/b.rampDown);
}

export function sampleIndoorPace(plan:IndoorPace,ms:number,fallbackYaw:number):
{position:Vec3;yaw:number;metres:number;phase:"turn"|"walk"|"align";local:number;pivot?:PivotCue} {
  const b=plan.beats.find(b=>ms<b.start+b.duration);
  if(!b)return {position:plan.route.points.at(-1)!,yaw:plan.finalYaw,metres:plan.route.length,
    phase:"align",local:Math.max(0,ms-plan.movingUntil)};
  const local=Math.max(0,ms-b.start);
  const metres=b.metres+(b.kind==="walk"?walkDistance(b,local):0);
  return {position:sampleFinite(plan.route,metres,fallbackYaw).position,
    yaw:b.kind==="walk"?b.yaw:blendYaw(b.from,b.to,smooth(local/b.duration)),
    metres,phase:b.kind,local,
    ...(b.kind==="turn"&&Math.abs(b.to-b.from)>=.78?{pivot:{from:b.from,to:b.to,progress:local/b.duration}}:{})};
}

/** A v1 save's elapsed move time encoded constant speed across this same
 * route. Restore that distance, not the same milliseconds on the new profile. */
export function legacyIndoorTime(plan:IndoorPace,ms:number,speed:number) {
  const metres=ms*speed/1000;
  if(metres<=0)return 0;
  if(metres>=plan.route.length)
    return plan.movingUntil+Math.min(settleMs,ms-1000*plan.route.length/speed);
  const b=plan.beats.find((b):b is Walk=>b.kind==="walk"&&metres<=b.metres+b.length)!;
  let lo=0,hi=b.duration;
  for(let i=0;i<28;i++){
    const mid=(hi+lo)/2;
    if(b.metres+walkDistance(b,mid)<metres)lo=mid;else hi=mid;
  }
  return b.start+(hi+lo)/2;
}
