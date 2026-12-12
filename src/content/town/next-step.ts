import { DAY_MS } from "../../core/clock.ts";
import type { SimulationContext } from "../../core/registry.ts";
import { weekDay } from "../../life/places.ts";
import { MINUTE } from "../../life/types.ts";
import type { LifeConfig } from "../../life/types.ts";
import { applyStoryInput } from "../../story/runtime.ts";
import type { NarrativeFact, Query, Score, StoryState } from "../../story/types.ts";
import { factById, nodeFor } from "./event-flow.ts";
import { activityName, labelFor, repeatable } from "./event-language.ts";
import type { Experience } from "./experiences.ts";

export const suggestions={
  follow:"这件事有了新变化再告诉我。没办成也可以说，不必专门去做。",
  again:"另找时间再试刚才没做成的事。如果是两个人的事，得重新问过对方。",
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
export function actionFor(s:StoryState,key:Next,r:Experience){
  if(key==="follow")return r.action;
  if(key==="again")return original(s,r)?.a.action;
  return schedule[key][0];
}
export function advice(key:Next,r:Experience){
  return key==="again"&&r.action?suggestions.again+"上次想"+labelFor(r.action)+"。":suggestions[key];
}
export function possibilities(s:StoryState,r:Experience,at:number,inventory:Record<string,number>){
  const keys:Next[]=[];
  if(r.goal?.finished)return keys;
  const tried=(key:Next)=>s.facts.some(f=>f.chain===null&&f.tag==="episode-"+key&&f.causes[0]?.id===r.fact.id);
  if(!tried("follow"))keys.push("follow");
  if(Object.keys(s.active).length>=s.limits.active)return keys;
  const available=(key:Next)=>{
    const action=actionFor(s,key,r);
    if(tried(key)||!action||Object.values(s.active).some(c=>c.slot?.action===action&&c.slot.actors.includes("lead")))return;
    if(s.facts.some(f=>f.chain===null&&f.tag==="episode-"+key&&at-f.at<DAY_MS&&
      (f.data as {action?:string}|null)?.action===action))return;
    keys.push(key);
  };
  if(at-r.fact.at<7*DAY_MS&&original(s,r)&&(!r.missing||(inventory[r.missing]??0)>0))available("again");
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
function terms(life:LifeConfig,s:StoryState,r:Experience,key:Exclude<Next,"follow">,at:number):Terms{
  let day=Math.floor(at/DAY_MS);
  const offset=()=>Math.ceil((day*DAY_MS-at)/MINUTE);
  if(key==="again"){
    const {node,a,score}=original(s,r)!;
    const action=life.actions[a.action]!;
    const opens=life.places[a.places[0]!]!.opens;
    const start=Math.max(opens?.[0]??0,a.action==="tutoring"?971:a.places.includes("room")?1090:960);
    const end=Math.min(opens?.[1]??1300,a.action==="tutoring"?1050:1290);
    day++;
    if(a.places.includes("library")||a.places.includes("classroom"))
      while(weekDay(day)===6||weekDay(day)===0)day++;
    const earliest=offset()+start,latest=offset()+end;
    if(action.purchase||action.transfer||latest-earliest<action.minutes)throw Error("这件事不能作为普通约定重排");
    return {action:a.action,actors:a.actors,places:a.places,earliest,latest,score,
      consents:node.consents??[],conditions:node.conditions};
  }
  const [action,place,open,end,trait]=schedule[key];
  const duration=life.actions[action]!.minutes;
  if(offset()+end<duration+20)day++;
  if(key==="tutor")while(weekDay(day)===6||weekDay(day)===0)day++;
  const earliest=Math.max(15,offset()+open), latest=offset()+end;
  return {action,places:[place],actors:["lead"],earliest,latest,consents:[],
    score:{actor:"lead",trait,weight:.65,base:2,threshold:22},
    conditions:key==="meal"?[{type:"resource",actor:"lead",key:"raw-basic",op:"gte",value:1}]:[]};
}

// This is a request to schedule work, not permission to settle it. The same
// scores, other participants' consent, travel, stock and competing duties
// still run. No graph effects are copied from a previous attempt.
export function propose(ctx:SimulationContext,life:LifeConfig,s:StoryState,key:Next,r:Experience,plan:NarrativeFact){
  if(key==="follow")return;
  const {score,conditions,consents,...offer}=terms(life,s,r,key,ctx.nowMs);
  if(!activityName(offer.action))throw Error("要商量的事没有登记过");
  const id="episode-"+plan.id;
  const branch=(on:string,next:string)=>({on,next,tag:"arrangement-"+on});
  applyStoryInput(life,ctx,{op:"register",id,request:id+"-ask",causes:[plan.id],
    definition:{id,version:1,entry:"ask",deadline:offer.latest+30,size:"small",nodes:{
      ask:{kind:"choice",start:0,end:12,importance:2,score,conditions,consents,offer,
        branches:[branch("accept","meet"),branch("decline","failed"),branch("timeout","expired")]},
      meet:{kind:"objective",start:1,end:offer.latest+30,importance:2,perform:true,
        branches:[branch("done","completed"),branch("blocked","failed"),branch("timeout","expired")]},
    }}});
}
