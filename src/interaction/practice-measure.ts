import type { HistoryEntry } from "../core/world.ts";
import { MINUTE } from "../life/types.ts";
import type { Fact } from "../life/types.ts";
import type { NarrativeFact,StoryState } from "../story/types.ts";
import type { PracticeAttempt,PracticeMethod } from "./practice-candidate.ts";
import { matchingConsumption } from "./practice-sequence.ts";
import type { Preparation,ResourceReceipt,SequenceExclusion,SequenceMeasure } from "./practice-sequence.ts";

export type PracticeOutcome=
  | Readonly<{kind:"energy";minGain:number}>
  | Readonly<{kind:"meal";ingredient:string;output:string}>
  | Readonly<{kind:"joint"}>
  | SequenceMeasure;
export type MeasureLabel="complete-in-place"|"restore-energy"|"make-meal"|"both-complete"|"finish-after-own-preparation";
export type PracticeExclusion="missing-start-proof"|"not-enough-energy-headroom"|"no-meal-space"|"not-jointly-booked"|SequenceExclusion;
export type ActualMeasure=
  | Readonly<{kind:"energy";gain:number}>
  | Readonly<{kind:"meal";consumed:number;produced:number}>
  | Readonly<{kind:"joint";receipt:string;at:number;episodeRoot:string}>
  | Readonly<{kind:"sequence";preparation:Preparation;matchingConsumed?:number}>;

export function practiceMeasureLabel(method:PracticeMethod):MeasureLabel {
  switch(method.outcome?.kind){
    case "energy":return "restore-energy";
    case "meal":return "make-meal";
    case "joint":return "both-complete";
    case "sequence":return "finish-after-own-preparation";
    default:return "complete-in-place";
  }
}

export function practiceExclusion(fact:Readonly<Fact>,method:PracticeMethod):PracticeExclusion|undefined {
  const sample=fact.practice, measure=method.outcome;
  if(measure?.kind==="energy")return sample?.kind!=="energy"?"missing-start-proof":
    sample.capacity-sample.value<measure.minGain?"not-enough-energy-headroom":undefined;
  if(measure?.kind==="meal")return sample?.kind!=="stock"||sample.item!==measure.output?"missing-start-proof":
    sample.free<1?"no-meal-space":undefined;
  if(measure?.kind==="joint"&&(!fact.origin||sample?.kind!=="joint"))return "not-jointly-booked";
}

type Indexed<T>={at:number;cursor:number;value:T};
export function indexPracticeMeasures(story:StoryState,journal:readonly HistoryEntry[]) {
  const resources=new Map<string,Indexed<ResourceReceipt>[]>(), done=new Map<string,Indexed<NarrativeFact>[]>(),
    acts=new Map<string,Indexed<Fact>[]>();
  function add<T>(map:Map<string,Indexed<T>[]>,key:string,value:T,row:HistoryEntry,cursor:number){
    const list=map.get(key)??[];
    list.push({at:row.atMs,cursor,value});
    map.set(key,list);
  }
  for(const [cursor,row] of journal.entries()){
    if(row.kind!=="note")continue;
    if(row.id==="life.resource"){
      const r=row.payload as ResourceReceipt;
      if(Number.isSafeInteger(r.serial)&&r.source.startsWith(r.action+":phase-"))add(resources,r.actor+"/a-"+r.serial,r,row,cursor);
    }else if(row.id==="life.action"){
      const f=row.payload as Fact;
      if(f.origin&&(f.practice?.kind==="joint"&&f.phase==="start"||f.phase==="complete"))add(acts,f.origin,f,row,cursor);
    }else if(row.id==="story.fact"){
      const entry=row.payload as {id:string;tag:string;chain:string|null};
      if(entry.tag!=="r3-social-done"||!entry.chain)continue;
      const f=story.facts[Number(entry.id.slice(2))];
      if(f?.id===entry.id&&f.chain===entry.chain&&f.at===row.atMs&&f.tag===entry.tag)add(done,entry.chain,f,row,cursor);
    }
  }
  return {resources,done,acts,story};
}

export function observePracticeMeasure(run:PracticeAttempt,method:PracticeMethod,proof:ReturnType<typeof indexPracticeMeasures>,
  actor:string,at:number,observationCursor:number,journalCursor=Infinity):{actual:ActualMeasure;met:boolean}|undefined {
  const end=run.end, sample=run.sample, m=method.outcome;
  if(end?.phase!=="complete"||!m)return;
  if(m.kind==="sequence"&&run.preparation){
    const {preparation}=run, p=preparation.proof;
    if(p.kind==="energy")return {actual:{kind:"sequence",preparation},met:true};
    const related=(proof.resources.get(run.root)??[]).filter(({value:r,cursor,at:t})=>cursor<journalCursor&&t>=run.started&&t<=end.at&&
      r.action===method.action&&r.resource===p.item&&r.delta<0);
    if(related.length!==1)return;
    const matchingConsumed=matchingConsumption(related[0]!.value,p);
    if(matchingConsumed!==undefined)return {actual:{kind:"sequence",preparation,matchingConsumed},met:matchingConsumed===1};
  }
  if(m.kind==="energy"&&sample?.kind==="energy"&&end.sample?.kind==="energy"){
    const gain=end.sample.value-sample.value;
    return {actual:{kind:"energy",gain},met:gain>=m.minGain};
  }
  if(m.kind==="meal"&&sample?.kind==="stock"){
    const totals:Record<string,number>={}, seen=new Set<string>();
    for(const {value:r,cursor,at:time} of proof.resources.get(run.root)??[]){
      if(r.action!==method.action||time<run.started||time>end.at||cursor>=journalCursor)continue;
      const key=r.source+":"+r.resource;
      if(seen.has(key))continue;
      seen.add(key);
      totals[r.resource]=(totals[r.resource]??0)+r.delta;
    }
    const consumed=-(totals[m.ingredient]??0),produced=totals[m.output]??0;
    return {actual:{kind:"meal",consumed,produced},met:consumed>=1&&produced>=1};
  }
  if(m.kind==="joint"&&run.origin&&sample?.kind==="joint"){
    for(const {value:f,cursor} of proof.done.get(run.origin)??[]){
      if(cursor>=journalCursor||f.at>at||f.at<end.at||f.place!==run.place||!f.causes.some(c=>c.id===sample.commitment)||
        !proof.story.observations.some(o=>o.fact===f.id&&o.observer===actor&&o.tag===f.tag&&o.chain===f.chain&&
          o.channel==="notified"&&o.order<observationCursor&&o.at<=at))continue;
      const acts=proof.acts.get(run.origin)??[];
      const same=(a:Fact)=>a.actor===sample.peer&&a.action===method.action&&a.place===run.place;
      const together=acts.some(({value:a,at,cursor:c})=>c<cursor&&at===run.started&&same(a)&&a.phase==="start"&&
        a.practice?.kind==="joint"&&a.practice.peer===actor&&a.practice.commitment===sample.commitment);
      if(!together||!acts.some(({value:a,at,cursor:c})=>c<cursor&&at>=run.started&&at<=f.at&&same(a)&&a.phase==="complete"&&a.progress===1))continue;
      return {actual:{kind:"joint",receipt:f.id,at:f.at,episodeRoot:"world/"+f.id},met:f.at-run.started<=method.withinMinutes*MINUTE};
    }
  }
}
