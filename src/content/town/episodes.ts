import { live as thinking } from "../../interaction/mind/types.ts";
import type { SimulationContext } from "../../core/registry.ts";
import type { Json } from "../../core/json.ts";
import { DAY_MS } from "../../core/clock.ts";
import { lifeActor } from "../../life/runtime.ts";
import { location } from "../../life/places.ts";
import type { LifeConfig } from "../../life/types.ts";
import { STORY,applyStoryInput } from "../../story/runtime.ts";
import type { StoryOptions, WorldFact } from "../../story/runtime.ts";
import type { NarrativeFact, StoryState } from "../../story/types.ts";
import type { TownLife } from "./simulation.ts";
import { moments } from "./moments.ts";
import type { Moment, MomentTag } from "./moments.ts";
import { bookPrice, weekEnvelope } from "./stock.ts";
import { windowFor } from "./retry-time.ts";

export const storyEnabled=(read:(id:string)=>Json)=>!!(read("town.life") as TownLife).storyEdition;
export const linkedStories=(read:(id:string)=>Json)=>(read("town.life") as TownLife).storyEdition===2;
export function latest(s:StoryState,match:(f:NarrativeFact)=>boolean) {
  for(let i=s.facts.length-1;i>=0;i--)if(match(s.facts[i]!))return s.facts[i]!;
}
export const lastOf=(s:StoryState,...tags:string[])=>latest(s,f=>
  f.chain===null && f.kind==="objective" && tags.includes(f.tag));
const detail=(f?:NarrativeFact)=>f?.data as Record<string,Json>|undefined;

function witnessed(tag:MomentTag,place:string|null,causes:NarrativeFact[],data:Json=null):WorldFact {
  const {peer}:Moment=moments[tag];
  return {tag,place,data,importance:2,causeIds:causes.map(f=>f.id),actors:peer?["lead",peer.actor]:["lead"],
    observations:[{actor:"lead",channel:"experienced",tag},
      ...(peer?[{actor:peer.actor,channel:"experienced" as const,tag:tag+"-peer"}]:[])]};
}

// The meeting's own preceding execution is evidence. An appointment which
// never started, a departure and a failure for another reason aren't synonyms.
function meetingResult(ctx:SimulationContext,s:StoryState,f:NarrativeFact,lunch:boolean):WorldFact|undefined {
  const prefix=lunch?"seat":"work-table";
  const returned=f.chain==="episode-return-form"||f.chain==="episode-return-seat";
  if(returned&&f.tag===prefix+"-yes")return witnessed(lunch?"lunch-return":"sheet-return",null,[f]);
  if(f.tag===prefix+"-yes")return witnessed(lunch?"lunch-agreed":"sheet-agreed",null,[f]);
  if(f.tag===prefix+"-declined"||f.tag===prefix+"-past")return witnessed(lunch?"lunch-passed":"sheet-passed",null,[f]);
  if(f.tag===prefix+"-done"&&lunch)return witnessed(returned?"lunch-twice":"lunch-sat",f.place,[f]);
  if(f.tag!==prefix+"-blocked" && f.tag!==prefix+"-late")return;
  const start=latest(s,p=>p.chain===f.chain&&p.tag==="appointment-started"&&p.order<f.order&&
    detail(p)?.action===(lunch?"lunch-seat":"compare-roles"));
  if(!start)return witnessed(lunch?"lunch-missed":"sheet-missed",null,[f]);
  const stopped=latest(s,p=>p.chain===f.chain && p.order>start.order && p.order<f.order && p.tag==="activity-result");
  const left=detail(stopped)?.actor==="rina" && detail(stopped)?.phase==="interrupt" &&
    lifeActor(ctx,"rina").active.some(a=>a.id==="walk"&&a.start===ctx.nowMs);
  return witnessed(lunch?"lunch-short":left?"sheet-left":"sheet-stopped",start.place,[start,f]);
}

export const afterEpisodeStep:NonNullable<StoryOptions["afterStep"]>=(ctx,_life,state,first,publish)=>{
  if(!storyEnabled(ctx.getAttribute))return;
  for(const f of state.facts.slice(first)){
    if(f.chain==="episode-teacher"){
      if(f.tag==="visit-yes")publish(witnessed("teacher-agreed",null,[f]));
      if(["visit-past","visit-declined","visit-late","visit-blocked"].includes(f.tag))publish(witnessed("teacher-missed",null,[f]));
      continue;
    }
    if(!f.chain||!["campus-crisis","episode-seat","episode-recheck","episode-return-seat","episode-return-form"].includes(f.chain))continue;
    const result=meetingResult(ctx,state,f,f.chain==="episode-seat"||f.chain==="episode-return-seat");
    if(result)publish(result);
  }
};

export const observeEpisodes:NonNullable<StoryOptions["activity"]>=(ctx,life,change,publish)=>{
  // Only something the other person actually experienced can prompt a
  // return invitation. A blank sheet in Mio's drawer is not a message.
  if((change.id==="rina"||change.id==="chinatsu")&&linkedStories(ctx.getAttribute)&&
    change.facts.some(f=>f.phase==="complete"&&["morning-class","afternoon-class"].includes(f.action))){
    const s=ctx.getAttribute(STORY) as StoryState;
    const form=change.id==="rina",key=form?"return-form":"return-seat";
    const prior=lastOf(s,form?"sheet-shown":"lunch-sat");
    if(prior&&!thinking(ctx)&&ctx.nowMs>prior.at&&ctx.nowMs-prior.at<=3*DAY_MS&&canInvite(s,key)&&
      (!form||!lastOf(s,"work-split-signed")&&!s.active["episode-recheck"])&&
      s.observations.some(o=>o.fact===prior.id&&o.observer===change.id&&o.channel==="experienced"))
      inviteAgain(ctx,life,key,prior.id);
  }
  // Check overlap when the second student actually sits down. At lesson end,
  // one of their same-millisecond departures may already have been processed.
  if((change.id==="lead"||change.id==="rina")&&change.facts.some(f=>f.phase==="start"&&
    f.place==="classroom"&&["morning-class","afternoon-class"].includes(f.action))&&storyEnabled(ctx.getAttribute)){
    const other=lifeActor(ctx,change.id==="lead"?"rina":"lead");
    if(location(other)==="classroom"&&other.active.some(a=>a.id==="morning-class"||a.id==="afternoon-class")){
      const state=ctx.getAttribute(STORY) as StoryState;
      const own=lastOf(state,"sheet-own","work-split-signed","sheet-shown");
      if(own?.tag==="sheet-own"&&ctx.nowMs>own.at&&ctx.nowMs-own.at<=5*DAY_MS)
        publish(witnessed("sheet-shown","classroom",[own]));
    }
  }
  if((change.id==="lead"||change.id==="chinatsu")&&change.facts.some(f=>f.action==="talk-old-friend"&&f.phase==="complete")&&storyEnabled(ctx.getAttribute)){
    const state=ctx.getAttribute(STORY) as StoryState;
    const conversation=lastOf(state,"friend-heard");
    // After a real conversation, either of them can go back to their old lunch routine.
    // It still needs two willing people, a free table and a successful visit.
    if(conversation?.at===ctx.nowMs&&!thinking(ctx)&&lastOf(state,"lunch-apart")&&canInvite(state,"seat"))
      inviteAgain(ctx,life,"seat",conversation.id);
  }
  if(change.id!=="lead"||!storyEnabled(ctx.getAttribute))return;
  for(const f of change.facts){
    if(f.action===life.travelAction&&f.phase==="start"&&linkedStories(ctx.getAttribute)){
      const s=ctx.getAttribute(STORY) as StoryState;
      if(f.destination==="bookstore"&&!lastOf(s,"book-window","book-bought","book-gift")&&
        !change.after.resources.novel&&change.after.decision?.candidates.some(c=>c.reason==="chosen"&&c.source.endsWith("→buy-novel")))
        publish(witnessed("book-window",f.place,[],{serial:f.serial}));
      const window=lastOf(s,"book-window"),promise=lastOf(s,"episode-reserve");
      if(f.place==="bookstore"&&window&&promise&&!lastOf(s,"book-bought","book-wait","book-gift")&&
        change.after.statuses["meals-first"]&&(change.after.resources.cny??0)-bookPrice<weekEnvelope)
        publish(witnessed("book-wait",f.place,[window,promise],{serial:f.serial}));
    }
    if(f.phase!=="complete"||!["buy-novel","read","homework","morning-class","afternoon-class"].includes(f.action))continue;
    const s=ctx.getAttribute(STORY) as StoryState;
    const finish=(tag:MomentTag,...causes:NarrativeFact[])=>publish(witnessed(tag,f.place,causes,{action:f.action,serial:f.serial}));
    if(f.action==="buy-novel"){
      if(f.place==="bookstore"&&(change.after.resources.novel??0)>0&&!lastOf(s,"book-bought")){
        const prior=lastOf(s,"book-wait","book-window");
        finish("book-bought",...(prior?[prior]:[]));
      }
      continue;
    }
    if(f.action==="read"){
      const origin=lastOf(s,"book-bought","book-gift");
      if(!origin||(change.after.resources.novel??0)<1)continue;
      const note=lastOf(s,"episode-bookmark");
      const mark=lastOf(s,"book-marked");
      if(note&&!mark)finish("book-marked",origin,note);
      else if(!mark&&!lastOf(s,"book-opened"))finish("book-opened",origin);
      else if(mark&&linkedStories(ctx.getAttribute)&&mark.causes[0]?.id===origin.id&&!lastOf(s,"book-answer")){
        // One further completed reading per side of this slip. A library
        // visit, starting a book or putting it down early turns no page.
        const hint=lastOf(s,"book-hint"),prior=hint??mark;
        if(ctx.nowMs<=prior.at||hint&&!hint.causes.some(c=>c.id===mark.id))continue;
        const stop=lastOf(s,"happening-stopped-read");
        const paused=stop&&stop.order>prior.order?[stop]:[];
        if(hint)finish("book-answer",hint,mark,...paused);
        else finish("book-hint",mark,...paused);
      }
      continue;
    }
    const halt=lastOf(s,"sheet-left","sheet-stopped","sheet-missed","sheet-passed","work-split-signed");
    if(!halt||halt.tag==="work-split-signed"||ctx.nowMs-halt.at>5*DAY_MS)continue;
    const own=lastOf(s,"sheet-own"),plan=lastOf(s,"episode-own");
    if(plan&&!own){
      finish("sheet-own",halt,plan);
    }else if(!own&&!plan&&f.action==="homework"&&!lastOf(s,"sheet-draft")){
      finish("sheet-draft",halt);
    }
  }
};

export type Visit = "seat"|"recheck"|"teacher"|"return-form"|"return-seat";
export function canInvite(s:StoryState,key:Visit){
  return Object.keys(s.active).length<s.limits.active&&!s.active["episode-"+key]&&!s.archive["episode-"+key];
}
export function visitWindow(key:Visit,input:string,sent:number,now:number,life?:LifeConfig){
  const seat=key==="seat"||key==="return-seat",teacher=key==="teacher";
  // Leave time for lunch or homework first. Both travel and the remaining
  // school day still have to fit at the moment they actually leave.
  return windowFor({action:seat?"lunch-seat":teacher?"teacher-talk":"compare-roles",
    school:true,day:"tomorrow",avoidClub:!seat&&!teacher,start:seat?765:teacher?1015:959,end:seat?788:teacher?1050:1030},input,sent,now,life);
}
// Only tomorrow or a later school day. Participation never teleports either
// student or supplies a meal, a signature, or a teacher's approval.
export function inviteAgain(ctx:SimulationContext,life:LifeConfig,key:Visit,cause:string,input="",sent=ctx.nowMs){
  const seat=key==="seat"||key==="return-seat",teacher=key==="teacher",returned=key.startsWith("return-");
  const slot=visitWindow(key,input,sent,ctx.nowMs,life);
  if("issue" in slot)throw Error(slot.issue);
  const {earliest,latest}=slot;
  const id="episode-"+key,tag=seat?"seat":teacher?"visit":"work-table";
  const friend=seat?"chinatsu":"rina";
  const self={actor:"lead",trait:"sincere",weight:.7,base:-7,threshold:20,...(teacher?{}:{other:friend,relationWeight:.2})};
  const peer={actor:friend,other:"lead",trait:seat?"sincere":"responsible",
    weight:seat?.75:.8,base:seat?-12:-4,threshold:seat?20:19,relationWeight:.25};
  const branch=(on:string,next:string,suffix:string)=>({on,next,tag:tag+"-"+suffix});
  applyStoryInput(life,ctx,{op:"register",id,request:id+"-ask",causes:[cause],
    definition:{id,version:1,entry:"ask",deadline:latest+30,size:"small",nodes:{
      ask:{kind:"choice",start:0,end:15,importance:2,
        score:returned?peer:self,...(teacher?{}:{consents:[returned?self:peer]}),
        offer:{actors:teacher?["lead"]:returned?[friend,"lead"]:["lead",friend],action:seat?"lunch-seat":teacher?"teacher-talk":"compare-roles",
          places:[seat?"canteen":teacher?"library":"classroom"],earliest,latest},
        branches:[branch("accept","meet","yes"),branch("decline","failed","declined"),branch("timeout","expired","past")]},
      meet:{kind:"objective",start:1,end:latest+30,importance:2,perform:true,
        branches:[branch("done","completed","done"),branch("blocked","failed","blocked"),branch("timeout","expired","late")]},
    }}});
}
