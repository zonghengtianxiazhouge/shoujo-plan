import type { Observation } from "../observation/types.ts";
import type { PlaybackMemory } from "../storage/schemas.ts";
import type { Anchor, Clips, Locations, Posture, Shot, Vec3 } from "./catalog.ts";
import type { TownMoment } from "../observation/town.ts";
import { compose, period, sample, setting, transfer, type Beat } from "./routine.ts";
import { IndoorArrival, type ArrivalPose } from "./indoor-arrival.ts";

export type Frame = Pick<Observation, "time" | "rate" | "paused" | "weather"> &
  { town: TownMoment; shot: Shot; memory?:PlaybackMemory; presentationHeld?:boolean; showingSheetTo?:string };

export interface Cue {
  clip: string;
  seconds: number;
  shot: Shot;
  ink?: readonly string[];
  arrival?:ArrivalPose;
}
function paper(shot:Shot){
  if(shot.place==="room"&&shot.anchor==="desk"){
    if(shot.sequence[0]==="write")return "notes";
    if(shot.sequence[0]==="draw")return "sketch";
  }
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
  private seed="";
  private round=-1;
  private pause?:{key:string;beats:Beat[]};
  // A look through glass or a stop by the water can last much longer
  // than the step on either side. Use the ordinary gesture deck in place.
  duringStop(clip:"gaze"|"bench",seconds:number){
    const round=Math.floor(seconds/period),key=this.seed+":"+clip+":"+round;
    if(this.pause?.key!==key){
      const beats=compose(this.clips,[clip],this.seed+":"+clip,round);
      this.pause={key,beats};
    }
    return sample(this.clips,this.pause.beats,seconds%period);
  }
  private beats:Beat[]=[];
  private ink:readonly string[]=[];
  private interrupted:{seed:string;elapsed:number}|undefined;
  aisleApproach=false;
  private arrival:IndoorArrival;
  private entranceFrame:Frame|undefined;
  constructor(clips:Clips,places:Locations){
    this.clips=clips;this.places=places;
    this.arrival=new IndoorArrival(places,clips);
  }

  reset(){this.key="";this.bridges=[];this.ink=[];this.time=0;this.interrupted=undefined;
    this.entranceFrame=undefined;this.arrival.reset();}
  rendered(shot:Shot,position:Vec3,yaw:number,clip:string){this.arrival.rendered(shot,position,yaw,clip);}
  update(v:Frame) {
    this.entranceFrame=v;
    if(this.arrival.update(v))return false;
    return this.updateShot(v);
  }
  private updateShot(v:Frame,arrived=false) {
    const {town,shot}=v, action=town.action, prev=this.moment;
    const old=this.shot;
    const run=shot.sequence[0]==="drink_sit"?town.concurrent.find(a=>a.id==="drink")??action:action;
    const seed=[town.id,run?.id,run?.serial,run?.started,shot.place,shot.anchor,shot.leg,shot.sequence.join()].join(":");
    const key=seed+":"+run?.segmentStart;
    // Drop a receipt when its action is no longer active. A layered drink
    // changes the visible shot, not the identity of the interrupted action.
    const saved=v.memory?.transfer;
    if(v.memory && saved && ![action,...town.concurrent].some(a=>a &&
      saved.key.startsWith([town.id,a.id,a.serial,a.started,""].join(":"))))delete v.memory.transfer;
    const jump=!arrived&&(!this.key || !prev || v.time<prev.time || v.time-prev.time>Math.max(prev.rate,v.rate)*2000);
    this.moment=v;
    if(v.rate>=60 && this.bridges.length){this.bridges=[];this.time=0;}
    if(this.key===key && !jump)return false;
    if(!this.places[shot.place]?.anchors[shot.anchor])throw new Error(`缺少场景锚点：${shot.place} / ${shot.anchor}`);
    for(const clip of shot.sequence)if(!this.clips[clip])throw new Error("动作库中缺少 "+clip);
    const change=jump || !old || old.place!==shot.place || old.anchor!==shot.anchor ||
      posture(old,this.clips)!==posture(shot,this.clips);
    const resume=this.interrupted;
    const played=this.key===key && prev && v.time>=prev.time ? this.time+this.initial : 0;
    this.interrupted=jump||!old||this.bridges.length?undefined:{seed:this.seed,elapsed:this.time+this.initial};
    const sheet=this.ink;
    this.ink=[];
    this.seed=seed;this.round=-1;
    this.bridges=[];
    this.time=0;this.initial=0;
    if (change && !jump && old && !shot.private && !v.paused && v.rate<60 && action) {
      const from=posture(old,this.clips), to=posture(shot,this.clips);
      // Never carry an old shot across a map boundary or into privacy.
      let budget=(action.due-v.time)/(1000*Math.max(1,v.rate));
      const cue=(clip:string,s:Shot,ink?:readonly string[])=>{
        const seconds=this.clips[clip]!.seconds;
        if(budget<seconds+1)return;
        this.bridges.push({clip,shot:s,seconds,...(ink?{ink}:{})});budget-=seconds;
      };
      if(!arrived && old.place===shot.place && !old.private) {
        if(from==="lie")cue("get_up",old);
        else if(from==="sit"&&!(this.aisleApproach&&(prev?.town.action?.id==="park-bench"||prev?.town.action?.id==="lunch-seat"))){
          // An interruption still leaves immediately. For a completed page,
          // make time to set down the pen, without crowding out the next seat.
          const pad=paper(old);
          const leave=pad&&"leave_"+pad;
          const reserve=to==="lie"?this.clips.lie_down!.seconds:to==="sit"?this.clips.sit_down!.seconds:0;
          if(leave && prev?.town.action && prev.town.action.due<=v.time &&
              budget>=this.clips[leave]!.seconds+reserve+1)cue(leave,old,sheet);
          else cue("rise",old);
        }
      }
      if(to==="lie")cue("lie_down",shot);
      // These sessions already contain the actual walk from the till
      // and its sit-down. A second generic bridge would restart the seat.
      else if(to==="sit"&&!(this.aisleApproach&&(action.id==="park-bench"||action.id==="lunch-seat"||
         action.seat&&["eat-lunch","sit-cafe","eat-bread"].includes(action.id)))){
        const pad=paper(shot);
        const enter=pad&&"arrive_"+pad;
        cue(enter&&budget>=this.clips[enter]!.seconds+1?enter:"sit_down",shot);
      }
    }
    if (!jump && resume?.seed===seed)this.initial=resume.elapsed;
    else if (jump || run && run.started!==run.segmentStart) {
      const m=this.clips[shot.sequence[0]!];
      const cycle=m?.loop||transfer(shot.sequence[0]??"")?period:m?.seconds??0;
      if(run && transfer(shot.sequence[0]??"")){
        const start=shot.checkoutStart??0, local=(run.progress-start)/(1-start);
        const mark=v.memory?.transfer;
        if(mark?.key===seed && mark.at<=v.time){
          // Watched time belongs to this occurrence, never to the newly selected speed.
          // Only the unobserved part is projected onto the first two-minute deck.
          const stageMs=(1-start)*(run.due-run.started);
          this.initial=Math.max(played,mark.elapsed+(v.time-mark.at)*period/stageMs);
        }else{
          // On first observation there is no viewing history. Use the same unscaled
          // stage boundary at every speed, including single-stage purchases.
          this.plan(shot,0);
          const seconds=(run.progress-start)*(run.due-run.started)/1000;
          this.initial=Math.max(local*cycle,Math.min(seconds,this.beats[0]!.end),played);
        }
      }else this.initial=town.journey ? town.journey.legProgress*town.journey.legMs/1000/Math.max(1,v.rate)
        : (run?.progress??0)*cycle;
    }
    this.key=key;this.shot=shot;
    return jump;
  }
  get current(){return this.arrival.shot??this.shot!;}
  seek(seconds:number) {this.initial=0;this.time=seconds;this.bridges=[];}
  private plan(shot:Shot,round:number) {
    const town=this.moment!.town;
    this.beats=compose(this.clips,shot.sequence,this.seed,round,town.action!.serial%2,
      setting(shot.place,shot.anchor,shot.sequence),town.expression==="Tired");
    this.round=round;
  }
  advance(dt:number,finishEntrance=false):Cue & {elapsed:number;glance?:number;ink?:readonly string[]} {
    const frame=this.entranceFrame;
    // A gesture can be requested during the walk to a chair or the sit-down.
    // Finish only that visual transition: never advance the paused life action.
    const next=frame?this.arrival.frame(finishEntrance?{...frame,paused:false}:frame,dt):undefined;
    if(next)return {shot:next.shot,clip:next.clip,seconds:next.seconds,elapsed:next.seconds,arrival:next.pose};
    if(next===null&&frame){this.updateShot(frame,true);dt=0;}
    if(!this.moment!.paused||finishEntrance&&this.bridges.length)this.time+=dt;
    while(this.bridges[0] && this.time>=this.bridges[0].seconds)
      this.time-=this.bridges.shift()!.seconds;
    const cue=this.bridges[0], shot=cue?.shot ?? this.shot!;
    const elapsed=this.time+this.initial;
    const clip=shot.sequence[0];
    if(cue||!clip)return {shot,clip:cue?.clip??"",seconds:this.time,elapsed,...(cue?.ink?{ink:cue.ink}:{})};
    const m=this.clips[clip]!;
    if(!this.moment!.town.action)return {shot,clip,seconds:elapsed%m.seconds,elapsed};
    const memory=this.moment!.memory;
    if(memory && transfer(clip))memory.transfer={key:this.seed,at:this.moment!.time,elapsed};
    if(!m.loop&&!transfer(clip))return {shot,clip,seconds:Math.min(elapsed,m.seconds),elapsed};
    const round=Math.floor(elapsed/period);
    if(round!==this.round)this.plan(shot,round);
    const pose=sample(this.clips,this.beats,elapsed%period);
    this.ink=pose.ink;
    return {shot,elapsed,...pose};
  }
}

/** Legacy routes and local activities (e.g. the running track). A tracking shot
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
