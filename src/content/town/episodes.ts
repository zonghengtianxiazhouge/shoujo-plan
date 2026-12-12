import type { SimulationContext } from "../../core/registry.ts";
import type { Json } from "../../core/json.ts";
import { DAY_MS } from "../../core/clock.ts";
import { lifeActor } from "../../life/runtime.ts";
import { location,weekDay } from "../../life/places.ts";
import { MINUTE } from "../../life/types.ts";
import type { LifeConfig } from "../../life/types.ts";
import { STORY,applyStoryInput } from "../../story/runtime.ts";
import type { StoryOptions, WorldFact } from "../../story/runtime.ts";
import type { NarrativeFact, StoryState } from "../../story/types.ts";
import type { TownLife } from "./simulation.ts";
import { moments } from "./moments.ts";
import type { Moment, MomentTag } from "./moments.ts";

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
  if(f.tag===prefix+"-yes")return witnessed(lunch?"lunch-agreed":"sheet-agreed",null,[f]);
  if(f.tag===prefix+"-declined"||f.tag===prefix+"-past")return witnessed(lunch?"lunch-passed":"sheet-passed",null,[f]);
  if(f.tag===prefix+"-done"&&lunch)return witnessed("lunch-sat",f.place,[f]);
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
    if(f.chain!=="campus-crisis"&&f.chain!=="episode-seat"&&f.chain!=="episode-recheck")continue;
    const result=meetingResult(ctx,state,f,f.chain==="episode-seat");
    if(result)publish(result);
  }
};

export const observeEpisodes:NonNullable<StoryOptions["activity"]>=(ctx,life,change,publish)=>{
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
    if(conversation?.at===ctx.nowMs&&lastOf(state,"lunch-apart")&&canInvite(state,"seat"))
      inviteAgain(ctx,life,"seat",conversation.id);
  }
  if(change.id!=="lead"||!storyEnabled(ctx.getAttribute))return;
  for(const f of change.facts){
    if(f.phase!=="complete"||!["buy-novel","read","homework","morning-class","afternoon-class"].includes(f.action))continue;
    const s=ctx.getAttribute(STORY) as StoryState;
    const finish=(tag:MomentTag,...causes:NarrativeFact[])=>publish(witnessed(tag,f.place,causes,{action:f.action,serial:f.serial}));
    if(f.action==="buy-novel"){
      if(f.place==="bookstore"&&(change.after.resources.novel??0)>0&&!lastOf(s,"book-bought"))finish("book-bought");
      continue;
    }
    if(f.action==="read"){
      const origin=lastOf(s,"book-bought","book-gift");
      if(!origin||(change.after.resources.novel??0)<1)continue;
      const note=lastOf(s,"episode-bookmark");
      if(note&&!lastOf(s,"book-marked"))finish("book-marked",origin,note);
      else if(!lastOf(s,"book-opened","book-marked"))finish("book-opened",origin);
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

export type Visit = "seat"|"recheck"|"teacher";
export function canInvite(s:StoryState,key:Visit){
  return Object.keys(s.active).length<s.limits.active&&!s.active["episode-"+key]&&!s.archive["episode-"+key];
}
// Only tomorrow or a later school day. Participation never teleports either
// student or supplies a meal, a signature, or a teacher's approval.
export function inviteAgain(ctx:SimulationContext,life:LifeConfig,key:Visit,cause:string){
  const seat=key==="seat",teacher=key==="teacher";
  let day=Math.floor(ctx.nowMs/DAY_MS)+1;
  const club=key==="recheck"&&life.actors.rina!.weekly.find(plan=>plan.id==="club");
  while(weekDay(day)===0||weekDay(day)===6||club&&club.days.includes(weekDay(day)))day++;
  const from=Math.ceil((day*DAY_MS-ctx.nowMs)/MINUTE);
  // Leave time for lunch or homework first. Both travel and the remaining
  // school day still have to fit at the moment they actually leave.
  const earliest=from+(seat?765:teacher?1015:959), latest=from+(seat?788:teacher?1050:1030);
  const id="episode-"+key,tag=seat?"seat":teacher?"visit":"work-table";
  const friend=seat?"chinatsu":"rina";
  const branch=(on:string,next:string,suffix:string)=>({on,next,tag:tag+"-"+suffix});
  applyStoryInput(life,ctx,{op:"register",id,request:id+"-ask",causes:[cause],
    definition:{id,version:1,entry:"ask",deadline:latest+30,size:"small",nodes:{
      ask:{kind:"choice",start:0,end:15,importance:2,
        score:{actor:"lead",trait:"sincere",weight:.7,base:-7,threshold:20,
          ...(teacher?{}:{other:friend,relationWeight:.2})},
        ...(teacher?{}:{consents:[{actor:friend,other:"lead",trait:seat?"sincere":"responsible",
          weight:seat?.75:.8,base:seat?-12:-4,threshold:seat?20:19,relationWeight:.25}]}),
        offer:{actors:teacher?["lead"]:["lead",friend],action:seat?"lunch-seat":teacher?"teacher-talk":"compare-roles",
          places:[seat?"canteen":teacher?"library":"classroom"],earliest,latest},
        branches:[branch("accept","meet","yes"),branch("decline","failed","declined"),branch("timeout","expired","past")]},
      meet:{kind:"objective",start:1,end:latest+30,importance:2,perform:true,
        branches:[branch("done","completed","done"),branch("blocked","failed","blocked"),branch("timeout","expired","late")]},
    }}});
}
