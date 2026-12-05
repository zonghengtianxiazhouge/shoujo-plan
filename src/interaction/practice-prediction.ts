import { DAY_MS } from "../core/clock.ts";
import type { HistoryEntry } from "../core/world.ts";
import { ancestors,inInterval } from "../life/places.ts";
import { MINUTE } from "../life/types.ts";
import type { Fact,Interval,LifeConfig } from "../life/types.ts";
import type { PracticeEvolutionDecision } from "./evolution-ledger.ts";
import { practiceRoot } from "./practice-candidate.ts";
import type { PracticeMethod } from "./practice-candidate.ts";
import type { MeasureLabel,PracticeExclusion } from "./practice-measure.ts";
import type { Preparation } from "./practice-sequence.ts";

export const practiceShadowEdition="r5-practice-shadow.v1";
export const practiceLimitsEdition="r5-practice-limits.v1";
export const practiceFamiliesEdition="r5-practice-families.v1";
export const predictionNote="r5.practice-prediction";
export const predictionSources:ReadonlySet<string>=new Set([predictionNote,"life.action"]);
export type Forecast=Readonly<{
  edition:typeof practiceShadowEdition; ruleRevision:string; proposalId:string; episodeId:string;
  branch:string; lineage:string; actor:string; root:string;
  frozenContext:{at:number;journalCursor:number;action:string;place:string};
  predictedBefore:{measure:MeasureLabel;by:number}|null;
  method:PracticeMethod;
  preparation?:Preparation;
  excludedBy?:"announced-closing"|PracticeExclusion;
}>;
export type ClosingEvidence=Readonly<{root:string;ruleRevision:string;began:number;failed:number;announcedClose:number}>;

/** Only the authored public timetable. No future interventions, private
 * schedules or inferred world state. An end at closing time is too late. */
export function announcedHours(life:LifeConfig,place:string) {
  return ancestors(life,place).flatMap(id=>{
    const opens=life.places[id]!.opens;
    return !opens||opens[0]===0&&opens[1]===1440?[]:[[...opens] as Interval];
  });
}
export function nextAnnouncedClosing(hours:readonly Interval[],at:number):number|null {
  let closing:number|null=null;
  for(const opens of hours){
    if(!inInterval(at,opens))return at;
    let end=Math.floor(at/DAY_MS)*DAY_MS+opens[1]*MINUTE;
    if(end<=at)end+=DAY_MS;
    closing=closing===null?end:Math.min(closing,end);
  }
  return closing;
}

export function enoughAnnouncedOpening(hours:readonly Interval[],minWorkedMinutes:number,at:number) {
  const close=nextAnnouncedClosing(hours,at);
  return close===null||at+minWorkedMinutes*MINUTE<close;
}

/** One admissible reason to hypothesize a narrower rule: an outcome after a
 * prediction for this very revision was prevented within a too-short public
 * window. A surprise early closure while normal hours suffice is not this. */
export function publishedCounterexample(rows:readonly HistoryEntry[],d:PracticeEvolutionDecision,life:LifeConfig):ClosingEvidence|null {
  const predictions=new Map<string,Forecast>();
  const method=d.expected.method;
  if(method.place===null)return null;
  const hours=announcedHours(life,method.place);
  for(const row of rows){
    if(row.kind!=="note"||row.atMs<d.effectiveAt)continue;
    if(row.id===predictionNote){
      const p=row.payload as Forecast;
      if(p.ruleRevision===d.transactionId&&p.branch===d.branch&&p.actor===d.actor&&p.predictedBefore)predictions.set(p.root,p);
    }else if(row.id==="life.action"){
      const fact=row.payload as Fact;
      if(fact.actor!==d.actor||fact.action!==method.action||fact.place!==method.place||fact.phase!=="fail"||fact.reason!=="closed")continue;
      const p=predictions.get(practiceRoot(fact)), began=p?.frozenContext.at;
      if(began===undefined||row.atMs<=began||enoughAnnouncedOpening(hours,method.minWorkedMinutes,began))continue;
      const announcedClose=nextAnnouncedClosing(hours,began);
      if(announcedClose!==null&&row.atMs>=announcedClose)return {root:p!.root,ruleRevision:d.transactionId,began,failed:row.atMs,announcedClose};
    }
  }
  return null;
}
