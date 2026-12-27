import { DAY_MS } from "../../core/clock.ts";
import type { SimulationContext } from "../../core/registry.ts";
import { weekdayClasses,fieldPeriod } from "../../content/town/cast.ts";
import { schoolPair } from "../../content/town/school-pair.ts";
import { dayNumber,plansNear } from "../../life/calendar.ts";
import { activityShortage } from "../../life/actions.ts";
import { location } from "../../life/places.ts";
import { chooseAttendance,lifeActor } from "../../life/runtime.ts";
import { MINUTE,type LifeConfig } from "../../life/types.ts";
import { putAside } from "../../story/personal-goals.ts";
import { STORY } from "../../story/runtime.ts";
import type { StoryState } from "../../story/types.ts";
import { appointments } from "../appointments.ts";
import { changeVisit } from "../pair-life.ts";
import { stateOf } from "../state.ts";
import type { Slot } from "../school-days.ts";
import { log,stamp,type Cue,type Entry,type PersonId,type View,type Proposal } from "./types.ts";

export type Candidate={candidateId:string;label:string;slot?:Slot;cancel?:string;offer?:Slot;
  choose?:(ctx:SimulationContext)=>boolean};
const lessons=new Set([...weekdayClasses,fieldPeriod].map(x=>x.id));
const ownActivities=[...schoolPair.activities,"read","sketch","listen-music","library-study","field-stroll","rooftop","sit-cafe","movie"];
const sharedActivities=["lunch-seat","browse-books","riverside","library-read","park-bench","street-walk","sit-cafe"];
const homeActivities=new Set(["read","sketch","listen-music","make-budget"]);

// A proposal can choose its own time, not an actor, effects, item, or outcome.
// The action catalogue supplies the destination; private homes are never shared.
export const isInvitation=(action:string|null)=>action==="send_invite"||!!action?.startsWith("send_invite_");
export function itinerary(r:View,life:LifeConfig,cue:Cue,entries?:Entry[]){
  const previous=cue.queued??cue.retry;
  const sent=previous?stateOf(r).turns[previous]?.sent:cue.sent;
  if(cue.notice||sent?.paper||cue.scene==="peer"&&(!cue.peer||(cue.depth??1)>=8))return [];
  if(cue.peer&&(entries??log(r)).some(e=>e.id===cue.key&&e.kind==="heard"&&isInvitation(e.action)))return [];
  const p=lifeActor(r,cue.actor);
  if(!location(p))return [];
  const activity=cue.peer?sharedActivities:cue.actor==="lead"?[...ownActivities,"make-budget"]:ownActivities;
  return activity.flatMap(id=>{
    const a=life.actions[id]!,place=homeActivities.has(id)?life.actors[cue.actor]!.place:a.place!;
    if(activityShortage(p,a,r.nowMs))return [];
    return [{id,activity:a.label,place,where:life.places[place]!.label,minutes:a.minutes}];
  });
}
export function proposal(r:View,life:LifeConfig,cue:Cue,p:Proposal,id:string,entries?:Entry[]):Candidate|undefined{
  if((p.with==="peer")!==!!cue.peer)return;
  const item=itinerary(r,life,cue,entries).find(a=>a.id===p.activity);
  const time=Date.parse(p.when.replace(" ","T")+":00Z");
  if(!item||!Number.isSafeInteger(time)||stamp(time)!==p.when||time<=r.nowMs+3*MINUTE||time>r.nowMs+7*DAY_MS)return;
  const slot={action:p.activity,place:item.place,time};
  if(appointments(r,life)(slot,cue.peer?[cue.actor,cue.peer]:[cue.actor]))return;
  return {candidateId:id,label:stamp(time)+" "+item.where+" · "+item.activity,...cue.peer?{offer:slot}:{slot}};
}

export function ownChoices(r:View,life:LifeConfig,actor:PersonId):Candidate[]{
  const out:Candidate[]=[],p=lifeActor(r,actor),day=dayNumber(r.nowMs),story=r.getAttribute(STORY) as StoryState;
  const today=plansNear(life.actors[actor]!,p,r.nowMs,true).filter(s=>lessons.has(s.id)&&
    dayNumber(s.start)===day&&s.start>r.nowMs&&!p.plans[s.key]).sort((a,b)=>a.start-b.start);
  const left=today.filter(s=>!p.skipping?.includes(s.key)),skipped=today.filter(s=>p.skipping?.includes(s.key));
  if(left.length){
    out.push({candidateId:"skip_day",label:"今天剩下的课都不去，仍算缺席",
      choose:ctx=>chooseAttendance(life,ctx,actor,left.map(s=>s.key),false)});
    if(left.length>1)out.push({candidateId:"skip_next",label:"不去下一节："+life.actions[left[0]!.entry.action]!.label,
      choose:ctx=>chooseAttendance(life,ctx,actor,[left[0]!.key],false)});
  }
  if(skipped.length)out.push({candidateId:"attend_again",label:"改变主意，准备去上还没开始的课",
    choose:ctx=>chooseAttendance(life,ctx,actor,skipped.map(s=>s.key),true)});
  const focus=p.development?.focus,goal=life.personal?.[actor]?.goals.find(x=>x.key===focus?.key);
  if(focus&&goal&&story.active[focus.id])out.push({candidateId:"drop_goal",label:"放弃自己的目标："+goal.label,
    choose:ctx=>putAside(life,ctx,actor)});
  for(const c of Object.values(story.active)){
    const s=c.slot;
    if(!s||s.stage!=="soft"||s.depart<=r.nowMs||!s.actors.includes(actor)||c.status!=="active")continue;
    const what=stamp(s.start)+" "+life.actions[s.action]!.label;
    if(s.actors.length===1){
      if(c.id.startsWith("pair-mind-"))out.push({candidateId:"cancel_"+c.id,label:"取消自己"+what+"的安排",cancel:c.id});
      continue;
    }
    const back=s.absent?.includes(actor)??false;
    out.push({candidateId:(back?"rejoin_":"no_show_")+c.id,label:(back?"还是打算去：":"决定不去，别人还不知道：")+what,
      choose:ctx=>changeVisit(ctx,life,c.id,actor,back)});
  }
  return out;
}

// Wake once for the new day, and once before an actual commitment. No pulse
// while waiting for the model. A refusal does not require a second request.
export function planningCue(r:View,life:LifeConfig,actor:PersonId,used:(key:string)=>boolean):Cue|undefined{
  const day=dayNumber(r.nowMs),minute=(r.nowMs%DAY_MS)/MINUTE;
  const key="plan-"+actor+"-"+day;
  if(minute>=350&&minute<630&&!used(key)&&location(lifeActor(r,actor))===life.actors[actor]!.place)return {actor,scene:"solo",key,planning:true,reason:"早上醒来，想想今天打算怎么过。"};
  const second="reconsider-"+actor+"-"+day;
  if(minute>=740&&minute<800&&!used(second)&&lifeActor(r,actor).skipping?.length)
    return {actor,scene:"solo",key:second,planning:true,reason:"到午间了，想想下午的安排。"};
  for(const c of Object.values((r.getAttribute(STORY) as StoryState).active)){
    const s=c.slot,key="leaving-"+actor+"-"+c.id;
    if(s&&c.status==="active"&&s.stage==="soft"&&s.actors.includes(actor)&&s.depart>r.nowMs&&
      s.start-r.nowMs<=60*MINUTE&&c.windowOrigin+5*MINUTE<=r.nowMs&&!used(key))
      return {actor,scene:"solo",key,planning:true,reason:"快到约好的时间了，想想接下来的安排。"};
  }
}
