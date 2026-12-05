import { addTime,json,sameJson } from "../core/json.ts";
import type { EngineSnapshot,HistoryEntry } from "../core/world.ts";
import { MINUTE } from "../life/types.ts";
import type { ActionAuditView,Fact } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { currentEvolution,evolutionNote,isPracticeEvolution } from "./evolution-ledger.ts";
import type { EvolutionDecision,PracticeEvolutionDecision } from "./evolution-ledger.ts";
import { advancePractice,beginPractice,meetsPracticeMeasure,practiceReadiness,practiceRoot } from "./practice-candidate.ts";
import type { PracticeAttempt } from "./practice-candidate.ts";
import { indexPracticeMeasures,observePracticeMeasure } from "./practice-measure.ts";
import { enoughAnnouncedOpening,practiceShadowEdition,predictionNote } from "./practice-prediction.ts";
import type { Forecast } from "./practice-prediction.ts";
import { practiceSequencePrefix,sequenceLookback,sequenceSources } from "./practice-sequence.ts";
import type { SequenceMeasure } from "./practice-sequence.ts";
import { recallBranchInput,recallBranchKey } from "./recollection.ts";

export { practiceShadowEdition,predictionNote };
export const practiceResultSources:ReadonlySet<string>=new Set(["life.action","life.resource","story.fact",predictionNote,evolutionNote,recallBranchInput]);
type Trial={forecast:Forecast;run:PracticeAttempt;cut?:"branch_changed"|"withdrawn"|"quarantined";cutCursor?:number};
const waiting=(t:Trial)=>!t.run.end||t.run.end.phase==="complete"&&t.forecast.method.outcome?.kind==="joint";

function forecasts(rows:readonly PracticeEvolutionDecision[],branch:string|null,fact:Readonly<Fact>,at:number,cursor:number,
  history:(m:SequenceMeasure)=>readonly HistoryEntry[]):Forecast[] {
  if(!branch||fact.phase!=="start"||fact.route)return [];
  const predictions:Forecast[]=[];
  for(const d of rows){
    if(d.branch!==branch||d.actor!==fact.actor||(d.status!=="shadow"&&d.status!=="active")||at>=d.expiresAt||cursor<=d.scope.journalCursor)continue;
    const {method,nearActions,announcedHours}=d.expected;
    const samePlace=method.place===null||method.place===fact.place;
    const exact=method.action===fact.action&&samePlace;
    const near=method.action===fact.action||samePlace&&nearActions.includes(fact.action);
    if(!exact&&!near)continue;
    const tooLate=exact&&announcedHours&&!enoughAnnouncedOpening(announcedHours,method.minWorkedMinutes,at);
    const readiness=exact&&!tooLate?practiceReadiness(fact,at,method,history):{};
    const excludedBy=tooLate?"announced-closing":readiness.excludedBy;
    const root=practiceRoot(fact);
    predictions.push({edition:practiceShadowEdition,ruleRevision:d.transactionId,proposalId:d.proposalId,
      episodeId:JSON.stringify([d.transactionId,root]),branch,lineage:d.lineage,actor:fact.actor,root,
      frozenContext:{at,journalCursor:cursor+predictions.length,action:fact.action,place:fact.place},
      predictedBefore:exact&&!excludedBy?{measure:d.expected.measure,by:addTime(at,method.withinMinutes*MINUTE)}:null,
      method,...(readiness.preparation?{preparation:readiness.preparation}:{}),...(excludedBy?{excludedBy}:{})});
  }
  return predictions;
}

/** Only annotations are writable here; the original town has already
 * independently chosen to start. No result for this run exists yet. */
export function annotatePracticeStart(view:ActionAuditView,fact:Readonly<Fact>) {
  const branch=view.getAttribute(recallBranchKey) as string|null;
  const own=currentEvolution(view.getAttribute,fact.actor);
  for(const prediction of forecasts(Object.values(own).filter(isPracticeEvolution),branch,fact,view.nowMs,view.journalCursor,
    m=>view.historyBetween(sequenceLookback(m,view.nowMs),view.nowMs,sequenceSources)))
    view.note(predictionNote,json(prediction));
}

/** Score from actual action receipts appearing *after* the frozen prediction.
 * Missing/no-attempt forecasts get no success credit. The same scan rejects
 * omitted, fabricated and late predictions on restore. */
export function readPracticeShadows(snapshot:EngineSnapshot) {
  const story=snapshot.world.attributes[STORY] as StoryState;
  return practiceShadowResults(snapshot.journal,story,snapshot.world.nowMs,story.nextObservation,true);
}

/** Admission uses a timestamped prefix of original authoritative notes.
 * Restore still verifies every forecast against the full journal positions. */
export function measuredPracticeShadows(rows:readonly HistoryEntry[],story:StoryState,at:number,observationCursor:number) {
  return practiceShadowResults(rows,story,at,observationCursor,false);
}

function practiceShadowResults(rows:readonly HistoryEntry[],story:StoryState,at:number,observationCursor:number,verify:boolean) {
  const invalid=()=>new Error("影子预测不在对应本人动作开始之前，或与当时规则不同");
  let branch:string|null=null;
  const revisions=new Map<string,Map<string,PracticeEvolutionDecision>>(), opened:PracticeEvolutionDecision[]=[];
  const trials:Trial[]=[], pending:HistoryEntry[]=[];
  const running=new Map<string,Trial[]>();
  for(const [index,row] of rows.entries()){
    if(row.kind==="note"&&row.id===predictionNote){pending.push(row);continue;}
    const fact=row.kind==="note"&&row.id==="life.action"?row.payload as Fact:null;
    if(fact?.phase==="start"){
      const end=index-pending.length;
      const expected=verify?forecasts([...(revisions.get(fact.actor)?.values()??[])],branch,fact,row.atMs,end,
        m=>practiceSequencePrefix(rows,end,sequenceLookback(m,row.atMs))):pending.map(p=>p.payload as Forecast);
      if(expected.length!==pending.length||expected.some((p,i)=>pending[i]!.atMs!==row.atMs||p.actor!==fact.actor||
        p.root!==practiceRoot(fact)||verify&&!sameJson(pending[i]!.payload,json(p))))throw invalid();
      pending.length=0;
      if(expected.length){
        const records=expected.map(forecast=>({forecast,run:beginPractice(fact,row.atMs,forecast.preparation)}));
        const root=practiceRoot(fact);
        if(running.has(root))throw invalid();
        trials.push(...records);
        running.set(root,records);
      }
    }else{
      if(pending.length)throw invalid();
      if(fact){
        const root=practiceRoot(fact), records=running.get(root);
        if(!records)continue;
        if(records[0]!.forecast.frozenContext.action!==fact.action)throw invalid();
        for(const t of records)advancePractice(t.run,fact,row.atMs,t.forecast.frozenContext.place);
        if(records[0]!.run.end)running.delete(root);
      }else if(row.kind==="behavior"&&row.id===recallBranchInput){
        if(branch!==row.payload){
          for(const t of trials)if(!t.cut&&waiting(t)){t.cut="branch_changed";t.cutCursor=index;}
          running.clear();
        }
        branch=row.payload as string;
      }else if(row.kind==="note"&&row.id===evolutionNote){
        const d=row.payload as unknown as EvolutionDecision;
        if(!isPracticeEvolution(d))continue;
        const own=revisions.get(d.actor)??new Map<string,PracticeEvolutionDecision>();
        own.set(d.target.id,d);
        revisions.set(d.actor,own);
        if(d.status==="shadow"||d.status==="active")opened.push(d);
        if(d.status==="revoked"||d.status==="quarantined"){
          for(const t of trials)if(!t.cut&&waiting(t)&&t.forecast.proposalId===d.proposalId){
            t.cut=d.status==="revoked"?"withdrawn":"quarantined";t.cutCursor=index;
          }
          for(const [root,list] of running){
            const keep=list.filter(t=>!t.cut);
            if(keep.length)running.set(root,keep);else running.delete(root);
          }
        }
      }
    }
  }
  if(pending.length)throw invalid();
  const proof=trials.some(t=>t.forecast.method.outcome)?indexPracticeMeasures(story,rows):null;
  const records=trials.map(({forecast,run,cut,cutCursor})=>{
    const native=proof&&observePracticeMeasure(run,forecast.method,proof,forecast.actor,at,observationCursor,cutCursor);
    const missingResult=!run.end||run.end.phase==="complete"&&forecast.method.outcome&&!native;
    const unknownBecause=forecast.excludedBy==="missing-start-proof"?forecast.excludedBy:forecast.predictedBefore&&missingResult?
      cut??(!run.end?"unobserved_terminal":"unobserved_measure"):null;
    return {forecast,outcomeAfter:run.end??null,workedMs:run.workedMs,
      result:unknownBecause?"unknown" as const:!forecast.predictedBefore?"excluded" as const:
        meetsPracticeMeasure(run,forecast.method)&&(!native||native.met)?"supports" as const:"counterexample" as const,
      unknownBecause,...(native?{actualMeasure:native.actual}:{})};
  });
  const seen=new Set(records.filter(t=>t.forecast.predictedBefore).map(t=>t.forecast.ruleRevision));
  const noPrediction=opened.filter(d=>!seen.has(d.transactionId)).map(d=>d.transactionId);
  return {records,noPrediction};
}
