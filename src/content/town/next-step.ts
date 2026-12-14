import { DAY_MS } from "../../core/clock.ts";
import type { SimulationContext } from "../../core/registry.ts";
import { MINUTE, type LifeConfig } from "../../life/types.ts";
import { applyStoryInput, STORY, type StoryOptions } from "../../story/runtime.ts";
import type { NarrativeFact, Query, Score, StoryState } from "../../story/types.ts";
import { factById, nodeFor } from "./event-flow.ts";
import { activityName, classmateName, labelFor, leisure, repeatable } from "./event-language.ts";
import { namesOtherActivity } from "./event-occasion.ts";
import { townStoryPlanner } from "./story-planner.ts";
import { linkedStories, lastOf } from "./episodes.ts";
import type { Experience } from "./experiences.ts";
import { retryWindow, windowFor } from "./retry-time.ts";

export const suggestions={
  follow:"这件事有了新变化再告诉我。没办成也可以说，不必专门去做。",
  again:"另找时间再试刚才没做成的事。如果是两个人的事，得重新问过对方。",
  time:"给自己留一段时间，做自己喜欢的事。",
  exchange:"问问诗织，愿不愿意找个时间一起交换读书笔记。要分别问两个人，不替她答应。",
  review:"自己留一段时间补笔记，先从停下来的地方看起。",
  tutor:"找个老师在图书馆的时间，带着题去问一问。",
  count:"单独留点时间，把下周吃饭的钱算清楚。",
  meal:"用手边的食材在家做顿饭。",
  rest:"先给自己留一会儿时间，在家歇一歇。",
};
export type Next=keyof typeof suggestions;
export const isNext=(key:string):key is Next=>Object.hasOwn(suggestions,key);
const schedule={
  review:["homework","room",1110,1305,"responsible"],
  tutor:["tutoring","library",971,1048,"responsible"],
  count:["make-budget","room",1150,1290,"budget"],
  meal:["cook","room",1070,1200,"responsible"],
  rest:["rest","room",975,1265,"resolve"],
} as const;

function original(s:StoryState,r:Experience){
  if(!r.decision||!(r.phase==="missed"||r.phase==="stopped"))return;
  const decision=factById(s,r.decision);
  if(!decision||decision.kind!=="accept")return;
  const node=nodeFor(s,decision),a=node?.offer;
  // No authority to move school exams, re-spend money, re-issue a reward
  // or convert a special story outcome into an ordinary repeatable task.
  if(!node?.score||!a||!a.actors.includes("lead")||a.action!==r.action||!repeatable(a.action)||
    ["school-exam","compare-roles","lunch-seat","buy-novel","family-call","talk-old-friend"].includes(a.action))return;
  return {node,a,score:node.score};
}
export function retryFor(s:StoryState,r:Experience,input:string,sent:number,now:number){
  const prev=original(s,r);
  if(!prev)return;
  const {action,actors}=prev.a;
  const names=actors.map(classmateName);
  if((input.match(/莉奈|诗织|千夏/g)??[]).some(name=>!names.includes(name))||
    /班主任|老师/.test(input)&&action!=="teacher-talk"&&action!=="tutoring"||
    /补课|答疑/.test(input)&&action!=="tutoring"||namesOtherActivity(action,input))
    return {issue:"咦，你说的是另一件事吧？我那次是想"+labelFor(action)+"。",different:true};
  return retryWindow(prev.a,input,sent,now);
}
function hobby(r:Experience){
  if(r.goal?.key==="sketch-pages")return "sketch";
  if(r.goal?.key==="book-notes")return "read";
  if(!r.action||r.decision&&r.phase!=="done"||!leisure(r.action))return;
  return r.action;
}
export function actionFor(s:StoryState,key:Next,r:Experience){
  if(key==="follow")return r.action;
  if(key==="time")return hobby(r);
  if(key==="exchange")return "shared-reading";
  if(key==="again")return original(s,r)?.a.action;
  return schedule[key][0];
}
export function advice(key:Next,r:Experience){
  if(key==="time")return "给自己留点时间，"+labelFor(hobby(r)!)+"。先看看能不能排开。";
  return key==="again"&&r.action?suggestions.again+"上次想"+labelFor(r.action)+"。":suggestions[key];
}
export function possibilities(s:StoryState,r:Experience,at:number,inventory:Record<string,number>){
  const keys:Next[]=[];
  if(r.goal?.finished)return keys;
  const tried=(key:Next)=>s.facts.some(f=>f.chain===null&&f.tag==="episode-"+key&&f.causes[0]?.id===r.fact.id);
  if(!r.waiting&&!tried("follow"))keys.push("follow");
  if(Object.keys(s.active).length>=s.limits.active)return keys;
  const available=(key:Next)=>{
    const action=actionFor(s,key,r);
    if(tried(key)||!action||Object.values(s.active).some(c=>c.slot?.action===action&&c.slot.actors.includes("lead")))return;
    if(s.facts.some(f=>f.chain===null&&f.tag==="episode-"+key&&at-f.at<DAY_MS&&
      (f.data as {action?:string}|null)?.action===action))return;
    keys.push(key);
  };
  if(at-r.fact.at<7*DAY_MS&&original(s,r)&&(!r.missing||(inventory[r.missing]??0)>0))available("again");
  const id=hobby(r),slot=id&&leisure(id);
  if(slot&&Object.entries(slot.requires).every(([key,n])=>(inventory[key]??0)>=n))available("time");
  if(r.action&&["read","library-read","shared-reading"].includes(r.action)&&
    (!r.phase||["done","tried","back","later"].includes(r.phase)))available("exchange");
  if(r.goal?.key==="home-meals"&&(inventory["raw-basic"]??0)>0)available("meal");
  if(["study","exam","school"].includes(r.thread)){available("review");available("tutor");}
  if(["money","book"].includes(r.thread)){
    if(!keys.includes("again")||r.action!=="make-budget")available("count");
    if((inventory["raw-basic"]??0)>0)available("meal");
  }
  if(at%DAY_MS<1200*MINUTE)available("rest");
  return keys;
}

type Terms={action:string;places:string[];actors:string[];earliest:number;latest:number;
  score:Score;consents:Score[];conditions:Query[]};
const bookTime={action:"shared-reading",start:966,end:1050,day:"tomorrow"} as const;
export function nextWindow(s:StoryState,key:Exclude<Next,"follow">,r:Experience,input:string,sent:number,now:number,life?:LifeConfig){
  if(key==="again")return retryWindow(original(s,r)!.a,input,sent,now,life);
  if(key==="exchange")return windowFor(bookTime,input,sent,now,life);
  if(key==="time"){
    const action=hobby(r)!;
    const {start,end}=leisure(action)!;
    return windowFor({action,start,end,day:"tomorrow"},input,sent,now,life);
  }
  const [action,,start,end]=schedule[key];
  return windowFor({action,start,end,day:"today-if-free",school:key==="tutor"},input,sent,now,life);
}
function exchange(life:LifeConfig,initiator:"lead"|"shiori",earliest:number,latest:number):Terms{
  const {action,place,scores}=townStoryPlanner(life).activities["book-mates"]!;
  const score=scores.find(v=>v.actor===initiator)!,consents=scores.filter(v=>v.actor!==initiator);
  return {action,places:[place],actors:[score,...consents].map(v=>v.actor),earliest,latest,
    score,consents,conditions:[]};
}
// Her next invitation needs her own experience of both reading together
// and finding time on a later day to take new notes. Neither score is waived.
export const afterReading:NonNullable<StoryOptions["activity"]>=(ctx,life,change)=>{
  if(change.id!=="shiori"||!linkedStories(ctx.getAttribute)||
    !change.facts.some(f=>f.action==="library-read"&&f.phase==="complete"))return;
  const s=ctx.getAttribute(STORY) as StoryState,id="episode-return-notes";
  if(s.active[id]||s.archive[id]||Object.keys(s.active).length>=s.limits.active||
    Object.values(s.active).some(c=>c.slot?.action==="shared-reading"))return;
  const earlier=lastOf(s,"shared-notes");
  if(!earlier||!earlier.actors.includes("lead")||!earlier.actors.includes("shiori")||
    Math.floor(earlier.at/DAY_MS)>=Math.floor(ctx.nowMs/DAY_MS)||ctx.nowMs-earlier.at>7*DAY_MS||
    !s.observations.some(o=>o.observer==="shiori"&&o.fact===earlier.id&&o.channel==="experienced"))return;
  const slot=windowFor(bookTime,"",ctx.nowMs,ctx.nowMs,life);
  if(!("issue" in slot))arrange(ctx,life,id,earlier.id,exchange(life,"shiori",slot.earliest,slot.latest));
};
function terms(life:LifeConfig,s:StoryState,r:Experience,key:Exclude<Next,"follow">,at:number,input:string,sent:number):Terms{
  const slot=nextWindow(s,key,r,input,sent,at,life);
  if("issue" in slot)throw Error(slot.issue);
  const {earliest,latest}=slot;
  if(key==="time"){
    const action=hobby(r)!;
    const {place,trait,requires}=leisure(action)!;
    return {action,places:[place],actors:["lead"],earliest,latest,consents:[],
      score:{actor:"lead",trait,weight:.65,base:2,threshold:22},
      conditions:Object.entries(requires).map(([key,value])=>({type:"resource",actor:"lead",op:"gte",key,value}))};
  }
  if(key==="exchange")return exchange(life,"lead",earliest,latest);
  if(key==="again"){
    const {node,a,score}=original(s,r)!;
    return {action:a.action,actors:a.actors,places:a.places,earliest,latest,score,
      consents:node.consents??[],conditions:node.conditions};
  }
  const [action,place,,,trait]=schedule[key];
  return {action,places:[place],actors:["lead"],earliest,latest,consents:[],
    score:{actor:"lead",trait,weight:.65,base:2,threshold:22},
    conditions:key==="meal"?[{type:"resource",actor:"lead",key:"raw-basic",op:"gte",value:1}]:[]};
}

// This is a request to schedule work, not permission to settle it. The same
// scores, other participants' consent, travel, stock and competing duties
// still run. No graph effects are copied from a previous attempt.
export function propose(ctx:SimulationContext,life:LifeConfig,s:StoryState,key:Next,r:Experience,plan:NarrativeFact,input:string,sent:number){
  if(key==="follow")return;
  arrange(ctx,life,"episode-"+plan.id,plan.id,terms(life,s,r,key,ctx.nowMs,input,sent));
}
function arrange(ctx:SimulationContext,life:LifeConfig,id:string,cause:string,proposal:Terms){
  const {score,conditions,consents,...offer}=proposal;
  if(!activityName(offer.action))throw Error("要商量的事没有登记过");
  const branch=(on:string,next:string)=>({on,next,tag:"arrangement-"+on});
  applyStoryInput(life,ctx,{op:"register",id,request:id+"-ask",causes:[cause],
    definition:{id,version:1,entry:"ask",deadline:offer.latest+30,size:"small",nodes:{
      ask:{kind:"choice",start:0,end:12,importance:2,score,conditions,consents,offer,
        branches:[branch("accept","meet"),branch("decline","failed"),branch("timeout","expired")]},
      meet:{kind:"objective",start:1,end:offer.latest+30,importance:2,perform:true,
        branches:[branch("done","completed"),branch("blocked","failed"),branch("timeout","expired")]},
    }}});
}
