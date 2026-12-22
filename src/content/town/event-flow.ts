import type { Json } from "../../core/json.ts";
import { DAY_MS } from "../../core/clock.ts";
import type { StoryOptions, WorldFact } from "../../story/runtime.ts";
import { STORY } from "../../story/runtime.ts";
import type { NarrativeFact, StoryState } from "../../story/types.ts";
import { activityWords, consumesProduct, narratable, plannerActivities, usesResult, voiceKey } from "./event-language.ts";
import type { Phase } from "./event-language.ts";
import { latest, linkedStories } from "./episodes.ts";

const detail=(f:NarrativeFact)=>f.data as Record<string,Json>|null;
export function factById(s:StoryState,id:string){
  const f=s.facts[Number(id.slice(2))];
  return f?.id===id?f:undefined;
}
export function nodeFor(s:StoryState,f:NarrativeFact){
  const c=f.chain&&(s.active[f.chain]??s.archive[f.chain]);
  const name=detail(f)?.node;
  if(c&&typeof name==="string")return s.definitions[c.definition+"@"+c.version]?.nodes[name];
}

function happening(action:string,phase:Phase,actors:string[],place:string|null,causes:string[],data:Json):WorldFact {
  const peer=actors.find(a=>a!=="lead"&&["chinatsu","shiori","rina"].includes(a));
  const tag=voiceKey(action,phase,peer);
  const observations:NonNullable<WorldFact["observations"]>=[{actor:"lead",channel:"experienced",tag}];
  if(peer)observations.push({actor:peer,channel:"experienced",tag:voiceKey(action,phase,"lead")});
  return {tag,place,actors,observations,causeIds:causes,data,importance:phase==="tried"?1:2};
}

// A perform node can follow several invitations, even in the same graph.
// Use the actual accepted slot, never the first offer in the definition.
export function decisionFor(s:StoryState,f:NarrativeFact) {
  if(!f.chain)return;
  if(f.kind==="accept"||f.kind==="decline")return f;
  if(f.kind==="revised"){
    const ref=s.active[f.chain]?.slot?.commitment;
    return ref?factById(s,ref):undefined;
  }
  if(!nodeFor(s,f)?.perform)return;
  for(const cause of f.causes){
    const d=factById(s,cause.id);
    if(d?.chain===f.chain&&d.kind==="accept"&&nodeFor(s,d)?.offer)return d;
  }
}
export function meeting(s:StoryState,f:NarrativeFact) {
  const decision=decisionFor(s,f);
  if(!decision)return;
  const node=nodeFor(s,decision),offer=node?.offer;
  const shown=s.facts[decision.order-1];
  if(!node||!offer||!offer.actors.includes("lead")||!narratable(offer.action)||
    shown?.kind!=="invitation"||shown.chain!==f.chain||detail(shown)?.node!==detail(decision)?.node)return;
  let phase:Phase;
  if(f.kind==="accept")phase="agreed";
  else if(f.kind==="decline")phase="passed";
  else if(f.kind==="revised")phase="changed";
  else if(f.kind==="done")phase="done";
  else if(f.kind==="blocked"||f.kind==="timeout")phase=s.facts.slice(decision.order+1,f.order)
    .some(a=>a.chain===f.chain&&a.kind==="activity"&&a.tag==="appointment-started"&&
      detail(a)?.action===offer.action&&a.actors.includes("lead"))?"stopped":"missed";
  else return;
  return {phase,node,offer,decision};
}

export const observeMeetings:NonNullable<StoryOptions["afterStep"]>=(ctx,_life,s,first,publish)=>{
  if(!linkedStories(ctx.getAttribute))return;
  for(const f of s.facts.slice(first)){
    const m=meeting(s,f);
    if(!m)continue;
    const {phase,decision,offer:{action,actors}}=m;
    if(f.chain==="episode-return-notes"&&phase==="passed"&&
      (detail(decision)?.reasons as string[]|undefined)?.includes("willingness:shiori"))continue;
    // Specific performances already wrote the scene (or a more precise
    // object) and the two observations. Do not narrate the same act twice.
    if(phase!=="changed"&&(
      (f.chain==="campus-crisis"||f.chain==="episode-recheck")&&action==="compare-roles"||
      f.chain==="episode-teacher"||f.chain==="episode-seat"||f.chain==="episode-return-form"||f.chain==="episode-return-seat"))continue;
    if(s.observations.some(o=>o.fact===f.id&&o.observer==="lead"&&plannerActivities.get(o.tag)===action))continue;
    if(phase==="done"&&s.facts.slice(decision.order+1,f.order).some(a=>a.chain===null&&a.at===f.at&&
      a.actors.includes("lead")&&completedBy[action]?.includes(a.tag)))continue;
    publish(happening(action,phase,actors,phase==="done"?f.place:null,[f.id],{action,decision:decision.id}));
  }
};
const completedBy:Record<string,string[]>={
  "talk-old-friend":["friend-heard"],"shared-reading":["shared-notes"],"teacher-talk":["teacher-listened"],
  tutoring:["study-help"],"make-budget":["budget-plan"],"family-call":["family-help"],"school-exam":["exam-finished"],
  "buy-novel":["book-bought"],read:["book-opened","book-marked","book-hint","book-answer"],
};

// Each first purchase or deposit gets its first witnessed use, even when
// nobody asked ahead of time. A stop in between isn't a use. A routine
// second step (cook -> eat) only earns its own new entry if we were
// following this undertaking. These are successive acts, not a lot number.
function productUsed(s:StoryState,at:number,action:string,alreadyVisible:boolean,request:NarrativeFact|undefined){
  if(!consumesProduct(action))return;
  for(let i=s.facts.length-1;i>=0;i--){
    const source=s.facts[i]!;
    if(source.chain!==null||source.kind!=="objective"||!source.actors.includes("lead"))continue;
    const v=activityWords(source.tag);
    if(!v||!["tried","back","later","done"].includes(v.phase))continue;
    if(v.action===action)return;
    if(!usesResult(v.action,action,at-source.at))continue;
    if(alreadyVisible||!consumesProduct(v.action)||request?.causes[0]?.id===source.id)return source;
    const decision=detail(source)?.decision;
    if(typeof decision==="string"&&factById(s,decision)?.chain?.startsWith("episode-f-"))return source;
    if(source.causes.length&&s.facts.some(f=>f.chain===null&&f.order<source.order&&
      (f.tag==="episode-memo"||f.tag==="episode-follow")&&source.causes.some(c=>c.id===f.causes[0]?.id)))return source;
    return;
  }
}

// Daily life is not a second quest log. Keep a first occasion, a real
// interruption and its resumption. Routine repetitions are not headlines.
export const observeLifeEvents:NonNullable<StoryOptions["activity"]>=(ctx,_life,change,publish)=>{
  if(change.id!=="lead"||!linkedStories(ctx.getAttribute))return;
  for(const f of change.facts){
    if(f.reason==="intermission"||!["interrupt","complete"].includes(f.phase)||!narratable(f.action))continue;
    const s=ctx.getAttribute(STORY) as StoryState;
    if(f.origin&&s.active[f.origin]?.slot?.action===f.action)continue;
    const recent=latest(s,a=>a.chain===null&&a.actors.includes("lead")&&
      activityWords(a.tag)?.action===f.action);
    const earlier=recent&&activityWords(recent.tag);
    const resumed=recent&&earlier?.phase==="stopped"&&detail(recent)?.serial===f.serial;
    const returned=recent&&earlier&&!earlier.peer&&["missed","stopped"].includes(earlier.phase)&&
      f.phase==="complete"&&ctx.nowMs>recent.at&&ctx.nowMs-recent.at<=7*DAY_MS&&
      !s.facts.some(a=>a.chain===null&&a.order>recent.order&&a.causes.some(c=>c.id===recent.id)&&
        completedBy[f.action]?.includes(a.tag));
    const asked=latest(s,a=>{
      if(a.chain!==null||!["episode-follow","episode-memo"].includes(a.tag))return false;
      const from=detail(a)?.action;
      if(from===f.action)return true;
      if(typeof from!=="string"||f.phase!=="complete")return false;
      const prior=factById(s,a.causes[0]!.id);
      return !!prior&&usesResult(from,f.action,ctx.nowMs-prior.at);
    });
    if(f.phase==="complete"&&completedBy[f.action]&&s.facts.some(a=>
      a.at===ctx.nowMs&&a.chain===null&&completedBy[f.action]!.includes(a.tag)))continue;
    const alreadyVisible=!recent||!!resumed||!!returned||!!asked&&asked.order>recent.order||
      f.phase==="interrupt"&&ctx.nowMs-recent.at>=DAY_MS;
    const product=f.phase==="complete"&&productUsed(s,ctx.nowMs,f.action,alreadyVisible,asked);
    if(!alreadyVisible&&!product)continue;
    const phase=f.phase==="interrupt"?"stopped":resumed?"back":returned?"later":"tried";
    const causes=resumed||returned?[recent!.id]:[];
    if(product)causes.push(product.id);
    publish(happening(f.action,phase,["lead"],f.place,causes,{action:f.action,serial:f.serial}));
  }
};
