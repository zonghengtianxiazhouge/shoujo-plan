import { commitRSeries } from "../adapters/r-series-commit.ts";
import type { BoundTicket,Checkpoint } from "../adapters/r-series-commit.ts";
import { townPracticeMethods } from "../content/town/practice-methods.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { json,sameJson } from "../core/json.ts";
import { evaluatePractice,practiceCandidateEdition } from "../interaction/practice-candidate.ts";
import type { PracticeMethod } from "../interaction/practice-candidate.ts";
import { sequenceKey,sequenceMethod } from "../interaction/practice-sequence.ts";
import { interactionView } from "../interaction/state.ts";
import { currentEvolution,evolutionCommand } from "../interaction/evolution.ts";
import type { EvolutionRequest } from "../interaction/evolution.ts";
import { isPracticeEvolution } from "../interaction/evolution-ledger.ts";
import { recallBranchKey } from "../interaction/recollection.ts";
import type { TimelineOrigin } from "../storage/timeline.ts";
import type { Fact } from "../life/types.ts";
import { storyView } from "../story/runtime.ts";
import type { officialTown } from "./town-session.ts";

type Town=Pick<ReturnType<typeof officialTown>,"options"|"config"|"restore">;
type Method=keyof typeof townPracticeMethods|`seq:${string}:${string}`;
type Prepared=Readonly<{ticket:BoundTicket;timeline:TimelineOrigin;method:Method;roots:readonly string[];baseRevision:number|null}>;
type Change=Readonly<{ticket:BoundTicket;request:EvolutionRequest}>;
export const practiceEffect="practice-candidate";
const sourceID=(method:Method,roots:readonly string[])=>JSON.stringify([practiceCandidateEdition,method,...roots]);
function methodFor(town:Town,method:Method):PracticeMethod|undefined {
  if(Object.hasOwn(townPracticeMethods,method)&&(method==="libraryNotes"||town.options.rSeriesPracticeFamilies))
    return townPracticeMethods[method as keyof typeof townPracticeMethods];
  return town.options.rSeriesPracticeSequences?sequenceMethod(town.config.life,method):undefined;
}
function current(town:Town,engine:SimulationEngine,timeline:TimelineOrigin,actor:string,method:Method) {
  const target=methodFor(town,method);
  if(town.options.rSeriesEvolution!==true||engine.attribute(recallBranchKey)!==timeline.id||
    !Object.hasOwn(town.config.life.actors,actor)||!target)throw Error("演化案没有绑定活动分支及本人");
  const choice=currentEvolution(engine.attribute.bind(engine),actor)[target.id];
  return isPracticeEvolution(choice)&&choice.branch===timeline.id?choice:undefined;
}

function practiceMaterial(engine:SimulationEngine,timeline:TimelineOrigin,actor:string){
  const s=interactionView(engine);
  return {bound:{snapshot:engine.snapshot(),timeline},cut:{actor,branch:timeline.id,at:engine.nowMs,journalCursor:engine.historySize,
    observationCursor:storyView(engine).nextObservation,memoryCursor:s.memories[actor]?.length??0}};
}
function review(town:Town,engine:SimulationEngine,timeline:TimelineOrigin,actor:string,method:Method) {
  const target=methodFor(town,method);
  if(town.options.rSeriesPractice!==true||!target)throw Error("当前未启用这个练习候选试验");
  const {bound,cut}=practiceMaterial(engine,timeline,actor);
  return evaluatePractice(bound,cut,town.config.life,town.options,target);
}

/** Read only the program's current branch. Pairs come from this person's
 * completed/start actions, not a table of named two-step practices. Retain
 * each discovered pair's exclusions, open attempts and contrary outcomes. */
export function discoverTownPracticeSequences(town:Town,engine:SimulationEngine,timeline:TimelineOrigin,actor:string) {
  if(!town.options.rSeriesPracticeSequences||engine.attribute(recallBranchKey)!==timeline.id||!Object.hasOwn(town.config.life.actors,actor))
    throw Error("两步练习只读取活动时间线的本人亲历");
  const {bound,cut}=practiceMaterial(engine,timeline,actor), done=new Set<string>(), starts=new Set<string>();
  for(const row of bound.snapshot.journal){
    if(row.kind!=="note"||row.id!=="life.action")continue;
    const f=row.payload as Fact;
    if(f.actor!==actor||f.route)continue;
    if(f.phase==="complete")done.add(f.action);
    else if(f.phase==="start")starts.add(f.action);
  }
  const outcomes=[];
  for(const first of done)for(const second of starts){
    const key=sequenceKey(first,second), method=sequenceMethod(town.config.life,key);
    if(!method)continue;
    const result=evaluatePractice(bound,cut,town.config.life,town.options,method);
    if(result.attempts.some(a=>a.preparation))outcomes.push({key,method,...result});
  }
  return outcomes;
}

/** Program-side only. It can inspect a registered method for the chosen actor
 * but cannot replace an actor, rule, root or clock via generated content. */
export function prepareTownPractice(town:Town,engine:SimulationEngine,timeline:TimelineOrigin,actor:string,method:Method,
  attemptId:string,expiresAt:number):Prepared|null {
  const baseRevision=town.options.rSeriesEvolution?(current(town,engine,timeline,actor,method)?.revision??0):null;
  const {candidate}=review(town,engine,timeline,actor,method);
  if(!candidate)return null;
  const roots=candidate.evidence.map(row=>row.root);
  return {timeline:{...timeline},method,roots,baseRevision,ticket:{identity:{branchId:timeline.id,actorId:actor,
    sourceId:sourceID(method,roots),effect:practiceEffect},attemptId,expiresAt,
    basedOn:{virtualTime:engine.nowMs,journalCursor:engine.historySize}}};
}

/** The shared checkpoint CAS records the versioned candidate without changing
 * the running simulation. Recompute its evidence at the authority's cut. */
export function commitTownPractice(town:Town,store:Checkpoint,prepared:Prepared,wallMs:number) {
  const {ticket,timeline,method,roots,baseRevision}=prepared, id=ticket.identity, target=methodFor(town,method);
  if(town.options.rSeriesPractice!==true||!target||id.effect!==practiceEffect||
      id.branchId!==timeline.id||id.sourceId!==sourceID(method,roots))throw Error("练习候选未绑定当前研究入口、角色和版本");
  return commitRSeries(store,town.restore,ticket,json({edition:practiceCandidateEdition,method,roots}),wallMs,staged=>{
    if(town.options.rSeriesEvolution){
      current(town,staged,timeline,id.actorId,method);
      const request:EvolutionRequest={op:"propose",actor:id.actorId,target:target.id,baseRevision:baseRevision!};
      staged.runBehavior(evolutionCommand,json(request));
      const decision=current(town,staged,timeline,id.actorId,method)!;
      if(!sameJson(json(decision.evidence.map(row=>row.root)),json(roots)))throw Error("演化候选的本人证据已不匹配");
      return json(decision);
    }
    const {candidate}=review(town,staged,timeline,id.actorId,method);
    if(!candidate||!sameJson(json(candidate.evidence.map(row=>row.root)),json(roots)))
      throw Error("练习候选的本人证据已不匹配");
    return json(candidate);
  });
}

export function preparePracticeChange(town:Town,engine:SimulationEngine,timeline:TimelineOrigin,actor:string,method:Method,
  op:"shadow"|"withdraw"|"narrow"|"activate",attemptId:string,expiresAt:number):Change {
  if(op==="activate"&&(!town.options.rSeriesPracticeTrial||methodFor(town,method)?.outcome?.kind!=="sequence"))
    throw Error("此入口未开放两步行动试用");
  const d=current(town,engine,timeline,actor,method);
  if(!d)throw Error("当前时间线没有这份成长候选");
  return {request:{op,actor,target:d.target.id,baseRevision:d.revision},ticket:{identity:{branchId:d.branch,actorId:actor,
    sourceId:d.transactionId,effect:"practice-"+op},attemptId,expiresAt,
    basedOn:{virtualTime:engine.nowMs,journalCursor:engine.historySize}}};
}

export function commitPracticeChange(town:Town,store:Checkpoint,change:Change,wallMs:number) {
  const {ticket,request}=change, id=ticket.identity;
  if(town.options.rSeriesEvolution!==true||request.op==="propose"||request.op==="activate"&&!town.options.rSeriesPracticeTrial||
    id.actorId!==request.actor||id.effect!=="practice-"+request.op)
    throw Error("演化变更没有绑定程序意图");
  return commitRSeries(store,town.restore,ticket,json(request),wallMs,staged=>{
    const read=staged.attribute.bind(staged), latest=currentEvolution(read,request.actor);
    if(read(recallBranchKey)!==id.branchId||!isPracticeEvolution(latest[request.target])||latest[request.target]?.transactionId!==id.sourceId)
      throw Error("演化变更不属于当前目标与版本");
    staged.runBehavior(evolutionCommand,json(request));
    return json(currentEvolution(read,request.actor)[request.target]);
  });
}
