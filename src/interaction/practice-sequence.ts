import type { HistoryEntry } from "../core/world.ts";
import { MINUTE } from "../life/types.ts";
import type { Fact,LifeConfig,Lot,Maker } from "../life/types.ts";
import type { PracticeMethod } from "./practice-candidate.ts";

export const practiceSequencesEdition="r5-practice-sequences.v1";
export const sequenceSources:ReadonlySet<string>=new Set(["life.action","life.resource"]);
export type SequenceMeasure=Readonly<{kind:"sequence";first:string;firstMinutes:number;gapMinutes:number;
  proof:{kind:"energy";minGain:number}|{kind:"batch";item:string}}>;
export type Preparation=Readonly<{root:string;completed:number;proof:{kind:"energy";gain:number}|{kind:"batch";item:string;until:number;maker:Maker}}>;
export type SequenceExclusion="no-recent-preparation"|"not-own-batch"|"preparation-already-tried"|"missing-start-proof";
type Start={preparation:Preparation;excludedBy?:never}|{preparation?:never;excludedBy:SequenceExclusion};
export type ResourceReceipt={resource:string;actor:string;action:string;serial:number;delta:number;source:string;lots?:Lot[]};

export const sequenceKey=(first:string,next:string)=>`seq:${first}:${next}` as const;
export const energyPreparation=(life:LifeConfig,id:string)=>{
  const action=life.actions[id];
  return !!action&&action.minutes<=40&&(action.rates?.energy??0)>0;
};
export const consumedTrackedItem=(life:LifeConfig,action:string)=>Object.keys(life.supplyProvenance??{}).find(item=>
  life.actions[action]?.phases?.some(p=>p.at===1&&p.resources?.[item]===-1));

/** The author allows small primitives, not named combinations. A key can be
 * measured, but it cannot become a rule without repeated observed sequences. */
export function sequenceMethod(life:LifeConfig,key:string):PracticeMethod|undefined {
  if(!life.supplyProvenance)return;
  const match=/^seq:([a-z][\w-]*):([a-z][\w-]*)$/u.exec(key);
  if(!match)return;
  const first=match[1]!, action=match[2]!, a=life.actions[first], b=life.actions[action];
  if(first===action||!a||!b||b.minutes>60)return;
  const item=consumedTrackedItem(life,action);
  const proof:SequenceMeasure["proof"]|undefined=item&&life.supplyProvenance[item]?.includes(first)?{kind:"batch",item}:
    energyPreparation(life,first)&&b.auto&&b.phases?.some(p=>p.at===1&&(p.attributes?.study_credit??0)>0)?{kind:"energy",minGain:2}:undefined;
  if(proof)return {id:key,action,place:null,minWorkedMinutes:b.minutes,withinMinutes:b.minutes+15,
    outcome:{kind:"sequence",first,firstMinutes:a.minutes,gapMinutes:90,proof}};
}

export const sequenceRoot=(actor:string,serial:number)=>`${actor}/a-${serial}`;
const matchingLeft=(a:Maker|undefined|null,b:Maker)=>a?.actor===b.actor&&a.serial===b.serial;
export const sequenceLookback=(m:SequenceMeasure,at:number)=>Math.max(0,at-(m.firstMinutes+m.gapMinutes)*MINUTE);

/** Called only on the prefix before the second start, including the actual
 * first completion when both actions meet at the same virtual instant. */
export function inspectSequenceStart(rows:readonly HistoryEntry[],fact:Pick<Fact,"actor"|"action"|"place"|"practice">,at:number,m:SequenceMeasure):Start {
  const period=at-m.gapMinutes*MINUTE, wanted=fact.practice;
  if(m.proof.kind==="batch"){
    if(wanted?.kind!=="batch"||wanted.item!==m.proof.item)return {excludedBy:"missing-start-proof"};
    if(!wanted.maker||wanted.maker.actor!==fact.actor||wanted.until===null||wanted.until<=at)return {excludedBy:"not-own-batch"};
  }
  const starts=new Map<number,{fact:Fact;at:number}>(), made=new Map<number,Lot>();
  let choice:Preparation|undefined, excluded:SequenceExclusion="no-recent-preparation";
  for(const row of rows){
    if(row.atMs<sequenceLookback(m,at)||row.kind!=="note")continue;
    if(row.atMs>at)break;
    if(row.id==="life.resource"&&m.proof.kind==="batch"&&wanted?.kind==="batch"&&wanted.maker){
      const r=row.payload as ResourceReceipt, start=starts.get(r.serial);
      if(r.actor===fact.actor&&r.action===m.first&&r.serial===wanted.maker.serial&&start&&r.resource===m.proof.item&&r.delta>0&&
        r.source.startsWith(m.first+":phase-")&&r.lots?.length===1&&r.lots[0]!.units===r.delta&&
        matchingLeft(r.lots[0]!.maker,wanted.maker)&&r.lots[0]!.until===wanted.until)made.set(r.serial,r.lots[0]!);
      continue;
    }
    if(row.id!=="life.action")continue;
    const f=row.payload as Fact;
    if(f.actor!==fact.actor||f.route)continue;
    if(f.action===m.first){
      if(f.phase==="start"){starts.set(f.serial,{fact:f,at:row.atMs});continue;}
      if(f.phase!=="complete"||f.progress!==1||row.atMs<period)continue;
      if(m.proof.kind==="energy"&&f.place!==fact.place||m.proof.kind==="batch"&&
        (wanted?.kind!=="batch"||wanted.maker?.serial!==f.serial))continue;
      const first=starts.get(f.serial), root=sequenceRoot(f.actor,f.serial);
      choice=undefined;
      excluded="missing-start-proof";
      if(!first||row.atMs-first.at!==m.firstMinutes*MINUTE||first.fact.place!==f.place)continue;
      if(m.proof.kind==="energy"){
        if(first.fact.practice?.kind!=="energy"||f.practice?.kind!=="energy")continue;
        const gain=f.practice.value-first.fact.practice.value;
        if(gain<m.proof.minGain){excluded="no-recent-preparation";continue;}
        choice={root,completed:row.atMs,proof:{kind:"energy",gain}};
      }else if(wanted?.kind==="batch"&&wanted.maker&&wanted.until!==null&&made.has(f.serial)){
        choice={root,completed:row.atMs,proof:{kind:"batch",item:m.proof.item,until:wanted.until,maker:wanted.maker}};
      }
    }else if(choice&&f.action===fact.action&&f.phase==="start"&&
      (choice.proof.kind==="energy"?f.place===fact.place:f.practice?.kind==="batch"&&f.practice.item===choice.proof.item&&
        f.practice.until===choice.proof.until&&matchingLeft(f.practice.maker,choice.proof.maker))){
      // A later success cannot replace the outcome of the first opportunity.
      choice=undefined;
      excluded="preparation-already-tried";
    }
  }
  return choice?{preparation:choice}:{excludedBy:excluded};
}

/** Count what the second run actually consumed, not what its start sample
 * expected. Missing receipts are unknown, not completed or contradicted. */
export function matchingConsumption(r:ResourceReceipt,m:Extract<Preparation["proof"],{kind:"batch"}>) {
  if(r.resource!==m.item||r.delta!==-1||r.lots?.length!==1||r.lots[0]!.units!==1)return;
  const [lot]=r.lots;
  return Number(lot!.until===m.until&&matchingLeft(lot!.maker,m.maker));
}

/** Shared bounded lookup for historical proposals and replay. The caller
 * supplies the real prefix end, so a later note at this same time is hidden. */
export function practiceSequencePrefix(rows:readonly HistoryEntry[],end:number,from:number) {
  let lo=0, hi=end;
  while(lo<hi){
    const mid=Math.floor((lo+hi)/2);
    if(rows[mid]!.atMs<from)lo=mid+1;else hi=mid;
  }
  return rows.slice(lo,end);
}
