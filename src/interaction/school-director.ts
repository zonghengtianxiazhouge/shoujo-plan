import { DAY_MS } from "../core/clock.ts";
import { json,sameJson,type Json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { conditions,ordinaryPlace,weekDay,route } from "../life/places.ts";
import { plansNear } from "../life/calendar.ts";
import { lifeActor,lifeEnvironment } from "../life/runtime.ts";
import { MINUTE,type LifeConfig,type Environment } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { Daily,StoryState } from "../story/types.ts";
import { schoolProposal } from "./proposal.ts";
import { WORK } from "./state.ts";
import { dateOf,enrolled,records,stamp,type Reader,type SchoolPolicy,type Slot,type Entry } from "./school-days.ts";
import { heardBy,threadOf } from "./school-hearing.ts";
import type { StoryFrame } from "./story-planner.ts";
import type { InteractionState } from "./types.ts";

export type Track={line:string;question:string;actor:string;events:Record<string,string>;stop:string[];
  peer?:string;action?:string;place?:string;minutes?:number[]};
type Source={source:string;sources?:[string,string]};
type Option=Source & {id:string;topic:string;actor:string;peer?:string;slot?:Slot;
  evidence:string;hold?:string};
type Picked={day:number;key:string|null;reason:string;mode:string};
type Result=Source & {day:number;topic:string;outcome:string;step:string|null;actual:string|null};
type Sheet={day:number;exchangeVersion?:2;lines:{line:string;question:string;stage:string;last:string|null;changes:number}[];
  options:Option[];prior:Result[];week:null|{days:number;contacts:number;completed:number;missed:number}};
export const CUT="school.review",PICK="school.direction";
type View=Reader&Pick<SimulationContext,"getAttribute">;
const midnight=(day:number)=>(day+1)*DAY_MS;
function recordedSheet(r:Reader,day:number){
  const at=midnight(day);
  return r.historyBetween(at,at,new Set([CUT]))[0]?.payload as Sheet|undefined;
}
export function decision(r:Reader,day:number){
  return r.historyBetween(midnight(day),Math.min(r.nowMs,midnight(day+1)-1),new Set([PICK]))[0]?.payload as Picked|undefined;
}
const pairKey=(a:string,b:string)=>[a,b].sort().join("/");
const publicLine=(x:Entry)=>x.delivery?.status==="heard"&&x.thought?.say&&x.thought.scope==="near";
const voicesOf=(rows:Entry[],start:number)=>rows.filter(e=>e.delivery&&e.delivery.at>=start&&publicLine(e));
const quoted=(first:Entry,last:Entry)=>first.actor+"："+first.thought!.say+"\n"+last.actor+"："+last.thought!.say;
function otherLine(voices:Entry[],last:Entry,originalQuote?:string){
  if(!heardBy(last).includes(last.thought!.peer!))return;
  for(let i=voices.indexOf(last)-1;i>=0;i--){
    const first=voices[i]!;
    if(first.actor===last.thought!.peer&&first.thought!.peer===last.actor&&first.place===last.place&&
      first.delivery!.at<=last.at&&heardBy(first).includes(last.actor)&&
      (last.reply===first.id||threadOf(last)===threadOf(first))&&
      (originalQuote===undefined||quoted(first,last)===originalQuote))return first;
  }
}
// An old unspent offer can still go out if both quoted lines can be verified.
// Keep its original ID: an unrelated offer must never inherit that ID.
export function sheet(r:Reader,day:number):Sheet|undefined{
  const f=recordedSheet(r,day);
  if(!f||f.exchangeVersion===2)return f;
  const voices=voicesOf(records(r,midnight(day)-1),day*DAY_MS);
  const options:Option[]=[];
  for(const o of f.options){
    if(!o.source.startsWith("step-")){options.push(o);continue;}
    const last=voices.find(x=>x.id===o.source),first=last&&otherLine(voices,last,o.evidence);
    if(last&&first)options.push({...o,sources:[first.id,last.id]});
  }
  return {...f,options};
}
function outcome(r:Reader,story:StoryState,day:number,rows:Entry[],through:number):Result|undefined{
  const pick=decision(r,day);
  const option=pick&&recordedSheet(r,day)?.options.find(x=>x.id===pick.key);
  if(!option)return;
  const from=midnight(day),until=Math.min(through,from+DAY_MS-1);
  const taken=rows.find(x=>x.at>=from&&x.at<=until&&(option.slot?x.opening===option.id:
    publicLine(x)&&pairKey(x.actor,x.thought!.peer!)===pairKey(option.actor,option.peer!)));
  const id=taken?.delivery?.booking;
  const actual=id&&story.facts.filter(f=>f.at<=through&&f.chain===id&&
    ["pair-done","pair-missed","chain-canceled","pair-full","pair-timeout","appointment-started"].includes(f.tag)).at(-1);
  const status=!taken?(through<from+DAY_MS-1?"waiting":"expired"):!option.slot?"spontaneous":
    taken.error||!taken.thought?"unanswered":!sameJson(json(option.slot),json(taken.thought.plan))?"passed":
    actual?actual.tag:taken.delivery?.reason??(id?"scheduled":"unavailable");
  return {day,topic:option.topic,source:option.source,...(option.sources?{sources:option.sources}:{}),
    outcome:status,step:taken?.id??null,actual:actual?actual.id:null};
}
export function logbook(r:Reader,story:StoryState){
  const rows=records(r);
  return r.historyBetween(0,r.nowMs,new Set([CUT])).map(h=>{
    const frame=h.payload as Sheet;
    return {frame,choice:decision(r,frame.day),result:outcome(r,story,frame.day,rows,r.nowMs)};
  });
}
function permitted(life:LifeConfig,env:Environment,actor:string,slot:Slot){
  const a=life.actions[slot.action];
  if(!a)return false;
  return [slot.time,slot.time+a.minutes*MINUTE-1].every(at=>
    !conditions(life,env,slot.place,a,at,id=>ordinaryPlace(life,id,at)===slot.place,slot.action,actor));
}
// The field notes are rebuilt at restore using the same cut-off. No future
// chain state, current balance, later opinion or omniscient narrative text.
export function review(r:Reader,policy:SchoolPolicy,life:LifeConfig,story:StoryState,report:Daily,frame:StoryFrame):Sheet{
  return buildReview(r,policy,life,story,report,frame,false);
}
function buildReview(r:Reader,policy:SchoolPolicy,life:LifeConfig,story:StoryState,report:Daily,frame:StoryFrame,legacy:boolean):Sheet{
  const day=report.day,end=midnight(day),start=end-DAY_MS,rows=records(r,end-1);
  const facts=story.facts.filter(f=>f.order<=report.lastOrder&&f.at<end);
  const weekly=weekDay(day)===0;
  const selected=new Set(frame.facts.map(f=>f.id));
  const prior:Result[]=[];
  for(let d=day-3;d<day;d++){
    const last=outcome(r,story,d,rows,end-1);
    if(last)prior.push(last);
  }
  const options:Option[]=[];
  const add=(x:Omit<Option,"id">)=>{
    const existing=rows.find(e=>e.delivery?.booking&&e.thought?.plan&&e.thought.plan.time>=end&&
      (e.actor===x.actor||e.thought.peer===x.actor||x.peer&&(e.actor===x.peer||e.thought.peer===x.peer))&&
      (!x.slot||e.thought.plan.action===x.slot.action||Math.abs(e.thought.plan.time-x.slot.time)<90*MINUTE)&&
      !facts.some(f=>f.chain===e.delivery!.booking&&f.kind==="canceled"));
    const recent=prior.filter(p=>p.topic===x.topic).at(-1);
    const held=x.hold??(existing?"booked:"+existing.id:recent?.source===x.source?"no-change":
      recent&&day-recent.day<3?"cooldown":null);
    options.push({...x,id:"window-"+day+"-"+options.length,...(held?{hold:held}:{})});
  };
  const tracks=policy.director!;
  const lines=tracks.map(t=>{
    const changes=facts.filter(f=>f.chain===t.line||t.stop.includes(f.tag)||Object.hasOwn(t.events,f.tag));
    const last=changes.at(-1);
    const closed=changes.some(x=>x.chain===t.line&&["chain-completed","chain-failed","chain-canceled"].includes(x.tag));
    const event=changes.filter(x=>Object.hasOwn(t.events,x.tag)||t.stop.includes(x.tag)).at(-1);
    if(!closed&&event&&Object.hasOwn(t.events,event.tag)&&event.at>=end-3*DAY_MS&&
      selected.has(event.id)&&story.observations.some(o=>o.observer===t.actor&&o.fact===event.id&&o.at<end&&o.channel!=="told")){
      const minute=t.minutes?.find(m=>!life.actions[t.action!]!.present||
        ordinaryPlace(life,life.actions[t.action!]!.present!,end+m*MINUTE)===t.place);
      if(t.peer||minute!==undefined){
        const slot=minute===undefined?undefined:{action:t.action!,place:t.place!,time:end+minute*MINUTE};
        add({topic:t.line,source:event.id,actor:t.actor,evidence:t.events[event.tag]!,
          ...(slot?{slot}:{peer:t.peer!}),...(event.at<start?{hold:"no-change"}:{})});
      }
    }
    return {line:t.line,question:t.question,stage:closed?"closed":last?.tag??"open",last:last?.id??null,
      changes:changes.filter(x=>x.at>=end-(weekly?7:1)*DAY_MS).length};
  });
  // A reciprocal, audible exchange is evidence of a conversation, never
  // evidence that the reported event (e.g. a test) took place.
  const voices=voicesOf(rows,start);
  const threads=new Set<string>();
  for(const e of [...voices].reverse()){
    const peer=e.thought!.peer!,key=pairKey(e.actor,peer);
    if(threads.has(key))continue;
    // Reproduce pre-v2 receipts only during archive validation, never for new offers.
    const first=legacy?voices.find(x=>x.actor===peer&&x.thought?.peer===e.actor&&x.at<=e.at):otherLine(voices,e);
    if(!first)continue;
    threads.add(key);
    const shared=tracks.find(t=>t.peer&&pairKey(t.actor,t.peer)===key);
    const stop=rows.filter(x=>x.thought?.peer&&pairKey(x.actor,x.thought.peer)===key&&
      ["invite","accept","cancel","decline"].includes(x.thought.choice)).at(-1);
    const held=stop?.thought?.choice;
    add({topic:shared?.line??key,actor:e.actor,peer,source:e.id,...(legacy?{}:{sources:[first.id,e.id]}),
      evidence:quoted(first,e),
      ...(held==="decline"||held==="cancel"?{hold:"declined:"+stop!.id}:
        held==="invite"?{hold:"pending:"+stop!.id}:{})});
  }
  const recent=facts.filter(f=>f.at>=end-7*DAY_MS);
  return {day,...(legacy?{}:{exchangeVersion:2}),lines,options,prior,week:weekly?{days:story.reports.filter(x=>x.day<=day&&x.day>day-7).length,
    contacts:rows.filter(e=>e.at>=end-7*DAY_MS&&!e.reply&&publicLine(e)).length,
    completed:recent.filter(x=>x.tag==="pair-done").length,missed:recent.filter(x=>x.tag==="pair-missed").length}:null};
}
export function closeSchool(ctx:SimulationContext,policy:SchoolPolicy,life:LifeConfig,story:StoryState,report:Daily,frame:StoryFrame){
  if(policy.director&&enrolled(ctx,ctx.nowMs-1))ctx.note(CUT,json(review(ctx,policy,life,story,report,frame)));
}
// Only the narrow projection below goes to the story service. Never include
// chapter text, crisis stage, raw archive, monologues, whispers or divine inputs.
export function directorInput(f:Sheet,life:LifeConfig){
  return {day:stamp(midnight(f.day)).slice(0,10),week:f.week,
    previous:f.prior.map(x=>({source:x.source,...(x.sources?{sources:x.sources}:{}),outcome:x.outcome})),
    options:f.options.filter(x=>!x.hold).map(o=>({id:o.id,source:o.source,actor:o.actor,
      ...(o.sources?{sources:o.sources}:{}),
      ...(o.slot?{when:stamp(o.slot.time),possible:life.actions[o.slot.action]!.label}:
        {observeOnly:o.peer}),experience:o.evidence}))};
}
function resolve(f:Sheet,raw:Json,mode:string){
  const {key,reason}=schoolProposal(raw,f.options.filter(x=>!x.hold).map(x=>x.id));
  return {day:f.day,key,reason,mode};
}
export function settleSchool(ctx:SimulationContext,f:Sheet,raw:Json,mode:string){
  if(decision(ctx,f.day)||dateOf(ctx.nowMs)!==f.day+1)throw Error("日结机会已过期或已使用");
  ctx.note(PICK,json(resolve(f,raw,mode)));
}
export function pending(r:Reader,rows:Entry[]){
  const day=dateOf(r.nowMs)-1,pick=decision(r,day);
  if(!pick?.key||rows.some(x=>x.opening===pick.key))return;
  return sheet(r,day)?.options.find(x=>x.id===pick.key&&!x.hold&&x.slot);
}
export function feasible(r:View,life:LifeConfig,actor:string,slot:Slot,routeAt=r.nowMs){
  const p=lifeActor(r,actor),env=lifeEnvironment(r),story=r.getAttribute(STORY) as StoryState;
  const path=route(life,env,p.place,slot.place,routeAt,actor);
  const free=Math.max(r.nowMs,...p.active.map(a=>a.segmentStart+a.duration-a.elapsed));
  const end=slot.time+life.actions[slot.action]!.minutes*MINUTE;
  if(!path||free+(path.travelMinutes+3)*MINUTE>slot.time||!permitted(life,env,actor,slot))return false;
  const back=route(life,env,slot.place,life.actors[actor]!.place,end,actor);
  const depart=slot.time-Math.max(path.travelMinutes,30)*MINUTE;
  return !!back&&Object.keys(story.active).length<story.limits.active&&
    !plansNear(life.actors[actor]!,p,slot.time).some(x=>x.start<end+back.travelMinutes*MINUTE&&x.end>depart)&&
    !Object.values(story.active).some(c=>c.slot?.actors.includes(actor)&&!c.slot.absent?.includes(actor)&&
      (c.slot.action===slot.action||c.slot.depart<end&&c.slot.end>depart));
}
export function checkDirection(snapshot:EngineSnapshot,policy:SchoolPolicy,story:StoryState,s:InteractionState,life:LifeConfig){
  const days=new Set<number>();
  let paired=false;
  for(const [i,h] of snapshot.journal.entries()){
    if(h.id!==CUT&&h.id!==PICK)continue;
    const r:Reader={nowMs:h.atMs,historyBetween:(a,b,ids)=>snapshot.journal.slice(0,i)
      .filter(x=>x.atMs>=a&&x.atMs<=b&&ids.has(x.id))};
    const day=dateOf(h.atMs)-1,key="s-"+day;
    const report=story.reports.find(x=>x.day===day),frame=s.storyFrames?.[key];
    const fail=()=>{throw Error("学校日结的依据或选择不符");};
    if(!policy.director||!report||!frame||h.kind!=="note"||!enrolled(r,h.atMs-1))return fail();
    if(h.id===CUT){
      const legacy=(h.payload as Sheet)?.exchangeVersion===undefined;
      if(paired&&legacy||days.has(day)||h.atMs!==midnight(day)||
        !sameJson(h.payload,json(buildReview(r,policy,life,story,report,frame,legacy))))fail();
      paired=!legacy;
      days.add(day);
    }else{
      const src=snapshot.journal[i+1],job=src?.payload as {id:string;mode:string;op:string;value:Json};
      const f=recordedSheet(r,day);
      if(!f||decision(r,day)||src?.id!==WORK||src.atMs!==h.atMs||job.id!==key||job.op!=="result"||
        !sameJson(h.payload,json(resolve(f,job.value,job.mode))))fail();
    }
  }
}
