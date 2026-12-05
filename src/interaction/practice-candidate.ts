import { DAY_MS } from "../core/clock.ts";
import type { EngineSnapshot,HistoryEntry } from "../core/world.ts";
import { MINUTE } from "../life/types.ts";
import type { Fact,LifeConfig,PracticeSample } from "../life/types.ts";
import type { TimelineOrigin } from "../storage/timeline.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { authorizedSources,sourceNotes } from "./memory-sources.ts";
import type { MemoryScope } from "./memory-sources.ts";
import { indexPracticeMeasures,observePracticeMeasure,practiceExclusion } from "./practice-measure.ts";
import type { ActualMeasure,PracticeExclusion,PracticeOutcome } from "./practice-measure.ts";
import { inspectSequenceStart,practiceSequencePrefix,sequenceLookback,sequenceRoot } from "./practice-sequence.ts";
import type { Preparation,SequenceMeasure } from "./practice-sequence.ts";
import { STATE } from "./state.ts";
import type { InteractionOptions,InteractionState } from "./types.ts";

export const practiceCandidateEdition="r5-practice-candidate.v1";
/** Registered by game content, never provided by a model. This first measure
 * promises a completed activity in a place, not a change in skill or mood. */
export type PracticeMethod=Readonly<{id:string;action:string;place:string|null;minWorkedMinutes:number;withinMinutes:number;outcome?:PracticeOutcome}>;
export type PracticeCut=Readonly<Omit<MemoryScope,"purpose">&{journalCursor:number}>;
type Terminal="complete"|"fail"|"abandon";
export type PracticeAttempt={root:string;started:number;segment:number|null;workedMs:number;place:string;sample?:PracticeSample;origin?:string;
  preparation?:Preparation;end?:{at:number;phase:Terminal;progress:number;place:string;reason?:string;sample?:PracticeSample}};
type Result="supports"|"incomplete"|"below_measure"|"unobserved"|"excluded";
type JudgedAttempt={root:string;started:number;workedMs:number;outcome:Result;end?:NonNullable<PracticeAttempt["end"]>;
  memory?:string;actual?:ActualMeasure;excludedBy?:PracticeExclusion;preparation?:Preparation};
type Evidence={root:string;started:number;completed:number;memory?:string;attempt?:string;actual?:ActualMeasure};
type CounterEvidence={root:string;at:number;reason:"incomplete"|"below_measure";preparation?:Preparation};
type Material=Parameters<typeof authorizedSources>[0];
type Labels=Pick<InteractionOptions,"claims"|"actorClaimView"|"rSeriesMemoryRevisions">;
export const practiceSourceNotes:ReadonlySet<string>=new Set([...sourceNotes,"life.resource"]);
export const practiceRoot=(fact:Readonly<Fact>)=>sequenceRoot(fact.actor,fact.serial);
export const beginPractice=(fact:Readonly<Fact>,at:number,preparation?:Preparation):PracticeAttempt=>({root:practiceRoot(fact),started:at,segment:at,workedMs:0,
  place:fact.place,...(fact.practice?{sample:fact.practice}:{}),...(fact.origin?{origin:fact.origin}:{}),...(preparation?{preparation}:{})});
export function practiceReadiness(fact:Readonly<Fact>,at:number,method:PracticeMethod,history:(m:SequenceMeasure)=>readonly HistoryEntry[]):
    {preparation?:Preparation;excludedBy?:PracticeExclusion} {
  if(method.outcome?.kind==="sequence")return inspectSequenceStart(history(method.outcome),fact,at,method.outcome);
  const excludedBy=practiceExclusion(fact,method);
  return excludedBy?{excludedBy}:{};
}
export function advancePractice(run:PracticeAttempt,fact:Readonly<Fact>,at:number,place:string) {
  if(run.end)return;
  if(fact.phase==="resume"&&run.segment===null&&fact.place===place)run.segment=at;
  if(fact.phase==="complete"||fact.phase==="fail"||fact.phase==="abandon"||fact.phase==="interrupt"){
    if(run.segment!==null)run.workedMs+=at-run.segment;
    run.segment=null;
    if(fact.phase!=="interrupt")run.end={at,phase:fact.phase,progress:fact.progress,place:fact.place,...(fact.reason?{reason:fact.reason}:{}),
      ...(fact.practice?{sample:fact.practice}:{})};
  }
}
export function meetsPracticeMeasure(run:PracticeAttempt,method:PracticeMethod) {
  const end=run.end;
  return end?.phase==="complete"&&end.progress===1&&end.place===run.place&&(method.place===null||end.place===method.place)&&run.workedMs>=method.minWorkedMinutes*MINUTE&&
    end.at-run.started<=method.withinMinutes*MINUTE;
}

/** A read-only proposal from a program-bound checkpoint. Each physical run
 * counts at most once, regardless of the number of recollections about it.
 * An open run is not a failure. A completion outside the part of history
 * actually available at this cut cannot provide positive evidence. */
export function evaluatePractice(bound:{snapshot:EngineSnapshot;timeline:TimelineOrigin},cut:PracticeCut,life:LifeConfig,
  labels:Labels,method:PracticeMethod,eligibleAt?:(at:number)=>boolean) {
  const {snapshot,timeline}=bound, {journalCursor}=cut;
  if(!Number.isSafeInteger(journalCursor)||journalCursor<0||journalCursor>snapshot.journal.length)
    throw Error("实践资格须绑定冻结的世界日志游标");
  const material={branch:timeline.id,now:snapshot.world.nowMs,state:snapshot.world.attributes[STATE] as InteractionState,
    story:snapshot.world.attributes[STORY] as StoryState,journal:snapshot.journal.slice(0,journalCursor)};
  return evaluatePracticeMaterial(material,cut,snapshot.world.ruleset,life,labels,method,eligibleAt);
}

/** The engine transaction supplies the same authoritative input without
 * making a second world snapshot. */
export function evaluatePracticeMaterial(material:Material,cut:PracticeCut,ruleset:string,life:LifeConfig,labels:Labels,method:PracticeMethod,
  eligibleAt?:(at:number)=>boolean) {
  const {actor,at}=cut, {journal}=material;
  if(!method.id||!Object.hasOwn(life.actions,method.action)||method.action===life.travelAction||method.action===life.waitAction||
    method.place!==null&&!Object.hasOwn(life.places,method.place)||!Number.isSafeInteger(method.minWorkedMinutes)||method.minWorkedMinutes<1||
    !Number.isSafeInteger(method.withinMinutes)||method.withinMinutes<method.minWorkedMinutes)
    throw Error("实践方法必须登记合法动作、场地和成功标准");
  const known=authorizedSources(material,{...cut,purpose:"practice"},life,labels);
  const memories=new Map<string,string>();
  for(const item of known.items)if(item.channel==="acted"&&item.concepts.action===method.action){
    const root=item.roots[0]!;
    if(root.kind==="activity"&&!memories.has(root.id))memories.set(root.id,item.ref.memory);
  }

  const byRun=new Map<number,{run:PracticeAttempt;excludedBy?:PracticeExclusion}>();
  for(const [index,row] of journal.entries()){
    if(row.atMs>at)break;
    if(row.kind!=="note"||row.id!=="life.action")continue;
    const f=row.payload as Fact;
    if(f.actor!==actor||f.action!==method.action||f.route)continue;
    if(f.phase==="start"&&(method.place===null||f.place===method.place)&&!byRun.has(f.serial)&&(!eligibleAt||eligibleAt(row.atMs))){
      const {preparation,excludedBy}=practiceReadiness(f,row.atMs,method,m=>practiceSequencePrefix(journal,index,sequenceLookback(m,row.atMs)));
      byRun.set(f.serial,{run:beginPractice(f,row.atMs,preparation),...(excludedBy?{excludedBy}:{})});
      continue;
    }
    const run=byRun.get(f.serial)?.run;
    if(run)advancePractice(run,f,row.atMs,run.place);
  }

  const proof=method.outcome?indexPracticeMeasures(material.story,journal):null;
  const attempts:JudgedAttempt[]=[...byRun.values()].map(({run,excludedBy})=>{
    const {root,started,workedMs,end}=run, memory=memories.get(root);
    const native=proof&&observePracticeMeasure(run,method,proof,actor,at,cut.observationCursor);
    const outcome:Result=excludedBy?excludedBy==="missing-start-proof"?"unobserved":"excluded":
      !end?"unobserved":end.phase!=="complete"?"incomplete":(method.outcome?!native:!memory)?"unobserved":
      meetsPracticeMeasure(run,method)&&(!native||native.met)?"supports":"below_measure";
    return {root,started,workedMs,outcome,...(end&&(end.phase!=="complete"||memory||method.outcome)?{end}:{}),...(memory?{memory}:{}),
      ...(run.preparation?{preparation:run.preparation}:{}),
      ...(excludedBy?{excludedBy}:{}),...(native?{actual:native.actual}:{})};
  });
  const separate=new Map<string,Evidence>();
  for(const row of attempts.filter(x=>x.outcome==="supports")){
    const root=row.actual?.kind==="joint"?row.actual.episodeRoot:row.preparation?.root??row.root;
    if(separate.has(root))continue;
    separate.set(root,{root,started:row.started,completed:row.actual?.kind==="joint"?row.actual.at:row.end!.at,
      ...(row.memory?{memory:row.memory}:{}),...(row.actual?{actual:row.actual,attempt:row.root}:{})});
  }
  const dependencies=[...separate.values()];
  const counterEvidence=attempts.flatMap(x=>x.outcome==="incomplete"||x.outcome==="below_measure"?
    [{root:x.root,at:x.end!.at,reason:x.outcome,...(x.preparation?{preparation:x.preparation}:{})} satisfies CounterEvidence]:[]);
  // The original reading protocol still stops on contrary evidence. A native
  // measure can enter an observational trial despite earlier misses, which
  // remain explicit counterevidence. A trial is not approval to change behavior.
  if(!method.outcome&&counterEvidence.length||new Set(dependencies.map(x=>Math.floor(
    (x.actual?.kind==="sequence"?x.actual.preparation.completed:x.started)/DAY_MS))).size<2)
    return {attempts,candidate:null,reason:counterEvidence.length?"contrary_evidence":"fewer_than_two_days"} as const;
  return {attempts,reason:"candidate",candidate:{edition:practiceCandidateEdition,source:"program",status:"candidate",
    scope:{...cut},basedOn:ruleset,method:{...method},
    evidence:dependencies,...(method.outcome?{counterEvidence}:{})
  }} as const;
}
