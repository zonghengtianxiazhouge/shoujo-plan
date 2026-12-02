import type { Observation } from "../observation/types.ts";
import type { Anchor, Clips, Locations, Posture, Shot } from "./catalog.ts";
import type { TownMoment } from "../observation/town.ts";

export type Frame = Pick<Observation, "time" | "rate" | "paused" | "weather"> &
  { town: TownMoment; shot: Shot };

export interface Cue {
  clip: string;
  seconds: number;
  shot: Shot;
}
const posture = (shot:Shot, clips:Clips):Posture =>
  shot.private ? "stand" : clips[shot.sequence[0]!]!.posture;

// A single current run, never a queue of simulation events. Entry/exit bridges
// describe posture at the old/new fixture, not continuations of the old task.
export class Playback {
  private clips:Clips;
  private places:Locations;
  private key="";
  private moment?:Frame;
  private shot?:Shot;
  private bridges:Cue[]=[];
  private time=0;
  private initial=0;
  constructor(clips:Clips,places:Locations){this.clips=clips;this.places=places;}

  reset(){this.key="";this.bridges=[];this.time=0;}
  update(v:Frame) {
    const {town,shot}=v, action=town.action, prev=this.moment;
    const old=this.shot;
    const key=[action?.serial,action?.segmentStart,shot.place,shot.anchor,shot.leg,shot.sequence.join()].join(":");
    const jump=!this.key || !prev || v.time<prev.time || v.time-prev.time>Math.max(prev.rate,v.rate)*2000;
    this.moment=v;
    if(v.rate>=60 && this.bridges.length){this.bridges=[];this.time=0;}
    if(this.key===key && !jump)return;
    if(!this.places[shot.place]?.anchors[shot.anchor])throw new Error(`缺少场景锚点：${shot.place} / ${shot.anchor}`);
    for(const clip of shot.sequence)if(!this.clips[clip])throw new Error("动作库中缺少 "+clip);
    const change=jump || !old || old.place!==shot.place || old.anchor!==shot.anchor ||
      posture(old,this.clips)!==posture(shot,this.clips);
    this.bridges=[];
    this.time=0;this.initial=0;
    if (change && !jump && old && !shot.private && !v.paused && v.rate<60 && action) {
      const from=posture(old,this.clips), to=posture(shot,this.clips);
      // Never carry an old shot across a map boundary or into privacy.
      let budget=(action.due-v.time)/(1000*Math.max(1,v.rate));
      const cue=(clip:string,s:Shot)=>{
        const seconds=this.clips[clip]!.seconds;
        if(budget<seconds+1)return;
        this.bridges.push({clip,shot:s,seconds});budget-=seconds;
      };
      if(old.place===shot.place && !old.private) {
        if(from==="lie")cue("get_up",old);
        else if(from==="sit")cue("rise",old);
      }
      if(to==="lie")cue("lie_down",shot);
      else if(to==="sit")cue("sit_down",shot);
    }
    if (jump || action && action.started!==action.segmentStart) {
      const cycle=shot.sequence.reduce((t,n)=>t+this.clips[n]!.seconds,0);
      this.initial=town.journey ? town.journey.legProgress*town.journey.legMs/1000/Math.max(1,v.rate)
        : (action?.progress??0)*cycle;
    }
    this.key=key;this.shot=shot;
  }
  get current(){return this.shot!;}
  seek(seconds:number) {this.initial=0;this.time=seconds;this.bridges=[];}
  advance(dt:number) {
    if(!this.moment!.paused)this.time+=dt;
    const bridge=this.bridges[0];
    if(bridge && this.time>=bridge.seconds){
      this.bridges.shift();this.time-=bridge.seconds;
    }
    const cue=this.bridges[0], shot=cue?.shot ?? this.shot!;
    const names=shot.sequence;
    const elapsed=this.time+this.initial;
    let cursor=elapsed;
    if(!cue && names.length>0){
      const sum=names.reduce((t,name)=>t+this.clips[name]!.seconds,0);
      if(names.length===1&&!this.clips[names[0]!]!.loop&&this.moment!.town.action)
        return {shot,clip:names[0]!,seconds:Math.min(cursor,sum),elapsed};
      cursor%=sum;
      for(const clip of names){
        const duration=this.clips[clip]!.seconds;
        if(cursor<duration)return {shot,clip,seconds:cursor,elapsed};
        cursor-=duration;
      }
    }
    return {shot,clip:cue?.clip??"",seconds:this.time,elapsed};
  }
}

/** The engine knows minutes between nodes, not street metres. A tracking shot
 * samples the corresponding local section. Foot phase uses distance / stride,
 * not the accelerated world clock. Repeated sections are cuts, not new trips. */
export function along(anchor:Anchor,distance:number,reverse:boolean) {
  const points=anchor.path!;
  const spans=points.slice(1).map((b,i)=>{
    const a=points[i]!;return Math.hypot(b[0]-a[0],b[2]-a[2]);
  });
  const total=spans.reduce((a,b)=>a+b,0);
  const loop=points[0]!.join()===points.at(-1)!.join();
  let part=distance%total;
  if(reverse)part=total-part;
  for(let i=0;i<spans.length;i++){
    const span=spans[i]!;
    if(part<=span || i===spans.length-1){
      const a=points[i]!,b=points[i+1]!,t=part/span;
      const direction=(j:number)=>Math.atan2(points[j+1]![0]-points[j]![0],points[j+1]![2]-points[j]![2]);
      let yaw=direction(i);
      const turn=(j:number,edge:number)=>{
        if(loop)j=(j+spans.length)%spans.length;
        if(j<0||j>=spans.length)return;
        const extent=Math.min(.72,span*.5,spans[j]!*.5);
        if(edge>=extent)return;
        const delta=direction(j)-yaw;
        yaw+=.5*(1-Math.sin(Math.PI*.5*edge/extent))*Math.atan2(Math.sin(delta),Math.cos(delta));
      };
      turn(i-1,part);turn(i+1,span-part);
      return {position:[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])] as const,
        yaw:yaw+(reverse?Math.PI:0),lap:loop?0:Math.floor(distance/total)};
    }
    part-=span;
  }
  throw new Error("步行锚点缺少路径");
}
