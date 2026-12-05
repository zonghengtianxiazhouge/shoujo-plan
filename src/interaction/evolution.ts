import { DAY_MS } from "../core/clock.ts";
import { addTime,integer,json,record,sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot,HistoryEntry } from "../core/world.ts";
import type { Fact,LifeConfig } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { evaluatePracticeMaterial,practiceSourceNotes } from "./practice-candidate.ts";
import type { PracticeCut,PracticeMethod } from "./practice-candidate.ts";
import { practiceMeasureLabel } from "./practice-measure.ts";
import { announcedHours,enoughAnnouncedOpening,predictionSources,publishedCounterexample } from "./practice-prediction.ts";
import type { ClosingEvidence } from "./practice-prediction.ts";
import { practiceSequencePrefix,sequenceMethod } from "./practice-sequence.ts";
import { isolatePractice,isolationPair,isTrialTerminal } from "./practice-isolation.ts";
import { recallBranchInput,recallBranchKey } from "./recollection.ts";
import { activePracticeTrial,currentEvolution,evolutionCommand,evolutionEdition,evolutionNote,evolutionStateKey,isPracticeEvolution } from "./evolution-ledger.ts";
import type { EvolutionDecision,EvolutionDecisions,EvolutionRequest,PracticeEvolutionDecision,TrialEvidence } from "./evolution-ledger.ts";
import { personaEvolutionTarget,transitionPersonaGrowth } from "./persona-evolution.ts";
import { measuredPracticeShadows,practiceResultSources } from "./practice-shadow.ts";
import { STATE,stateOf } from "./state.ts";
import type { InteractionOptions,InteractionState } from "./types.ts";

export { currentEvolution,evolutionCommand,evolutionEdition,evolutionNote };
export type { EvolutionDecision,EvolutionRequest,PracticeEvolutionDecision };
export const evolutionLimits=Object.freeze({days:7});
type PracticeCandidate=NonNullable<ReturnType<typeof evaluatePracticeMaterial>["candidate"]>;
export type PracticeEvolutionTarget=Readonly<{method:PracticeMethod;nearActions:readonly string[];postedHours?:true}>;
type Catalog=Readonly<Record<string,PracticeEvolutionTarget>>;
export type EvolutionPolicy=ReturnType<typeof practiceEvolutionPolicy>;

export function practiceEvolutionPolicy(life:LifeConfig,options:InteractionOptions,methods:Catalog,ruleset:string) {
  const targets:Catalog=Object.fromEntries(Object.values(methods).map(({method,nearActions,postedHours})=>{
    if(nearActions.some(action=>action===method.action||!Object.hasOwn(life.actions,action)))throw Error("成长近邻须是已登记的不同动作");
    return [method.id,Object.freeze({method:Object.freeze({...method}),nearActions:Object.freeze([...nearActions]),...(postedHours?{postedHours}:{})})];
  }));
  const target=(key:string):PracticeEvolutionTarget|undefined=>{
    if(Object.hasOwn(targets,key))return targets[key];
    const method=options.rSeriesPracticeSequences&&sequenceMethod(life,key);
    return method?{method,nearActions:[]}:undefined;
  };
  return {life,options,target,ruleset};
}
const invalid=()=>new Error("演化存档的提案、版本、本人依据或分支对不上");

function parse(raw:Json,policy:EvolutionPolicy):EvolutionRequest {
  const d=record(raw,"演化程序指令"), {actor,op,target}=d;
  if(Object.keys(d).sort().join(",")!=="actor,baseRevision,op,target"||typeof actor!=="string"||!Object.hasOwn(policy.life.actors,actor)||typeof target!=="string")
    throw Error("只允许程序登记的本人成长目标；身份、历史和其他字段不在此权限内");
  const persona=personaEvolutionTarget(policy.options.personaGrowth,actor,target);
  const practice=policy.target(target);
  if((!persona&&!practice)||(op!=="propose"&&op!=="shadow"&&op!=="withdraw"&&
    !(op==="narrow"&&!persona&&policy.options.rSeriesPracticeLimits)&&
    !(op==="activate"&&(persona||policy.options.rSeriesPracticeTrial&&practice?.method.outcome?.kind==="sequence"&&
       policy.life.actions[practice.method.action]?.auto))))
    throw Error("只允许程序登记的本人成长目标；身份、历史和其他字段不在此权限内");
  return {op,actor,target,baseRevision:integer(d.baseRevision,"成长基础版本")};
}

function activatePractice(d:EvolutionRequest,scope:PracticeCut,old:PracticeEvolutionDecision|undefined,
  own:Readonly<EvolutionDecisions>,story:StoryState,rows:readonly HistoryEntry[]):PracticeEvolutionDecision {
  const at=scope.at;
  if(!old||old.branch!==scope.branch||old.revision!==d.baseRevision||old.status!=="shadow"||at>=old.expiresAt)
    throw Error("限幅练习只可启用本分支仍有效的影子版本");
  if(activePracticeTrial(own,scope.branch,at))
    throw Error("本人已有另一项仍有效的行动试用");
  const historical=new Set(old.evidence.map(e=>e.root)), supports=new Map<string,TrialEvidence>(), misses=new Set<string>();
  let near:TrialEvidence|undefined, contradicted=false;
  const outcomes=measuredPracticeShadows(rows,story,at,scope.observationCursor);
  for(const row of outcomes.records){
    const p=row.forecast, end=row.outcomeAfter;
    if(p.ruleRevision!==old.transactionId||p.branch!==scope.branch||p.actor!==d.actor)continue;
    if(!near&&row.result==="excluded"&&(p.excludedBy==="no-recent-preparation"||p.excludedBy==="not-own-batch"))
      near={root:p.root,at:p.frozenContext.at,episode:p.episodeId};
    if(!p.predictedBefore||!p.preparation||!end)continue;
    const root=p.preparation.root;
    if(row.result==="supports"&&row.actualMeasure?.kind==="sequence"&&row.actualMeasure.preparation.root===root){
      misses.clear();
      if(!historical.has(root))supports.set(root,{root,at:end.at,episode:p.episodeId});
    }else if(row.result==="counterexample"){
      misses.add(root);
      if(misses.size>=2)contradicted=true;
    }
  }
  const dates=new Set([...old.evidence.map(e=>e.completed),...[...supports.values()].map(e=>e.at)].map(t=>Math.floor(t/DAY_MS)));
  if(supports.size<2||supports.size+historical.size<3||dates.size<2||!near||contradicted)
    throw Error("限幅练习还缺跨日独立支持或有效近邻排除，或已有连续反例");
  const revision=old.revision+1;
  return {...old,status:"active",transactionId:JSON.stringify([scope.branch,old.lineage,d.actor,d.target,revision]),
    parent:old.transactionId,baseRevision:old.revision,revision,scope,effectiveAt:at,expiresAt:addTime(at,evolutionLimits.days*DAY_MS),
    activation:{shadow:old.transactionId,supports:[...supports.values()],near}};
}

function practiceTransition(policy:EvolutionPolicy,d:EvolutionRequest,scope:PracticeCut,lineage:string,
  previous:PracticeEvolutionDecision|undefined,proposedToday:boolean,
  review:(eligibleAt?: (at:number)=>boolean)=>PracticeCandidate|null,negative:(old:PracticeEvolutionDecision)=>ClosingEvidence|null):PracticeEvolutionDecision {
  const at=scope.at, old=previous?.branch===scope.branch?previous:undefined;
  const newProposal=d.op==="propose"||d.op==="narrow", target=policy.target(d.target)!;
  if(d.baseRevision!==(old?.revision??0))throw Error("成长基础版本已变化");
  if(newProposal&&proposedToday)throw Error("本人今天已登记一份成长候选");
  if(d.op==="propose"&&old&&old.status!=="revoked"&&at<old.expiresAt)throw Error("已有未结束的同目标候选");
  if(d.op==="shadow"&&(!old||old.status!=="candidate"||at>=old.expiresAt))throw Error("只有仍有效的候选才进入影子验证");
  if(d.op==="withdraw"&&(!old||old.status==="revoked"))throw Error("没有可撤回的当前候选");
  if(d.op==="narrow"&&(!old||old.status!=="shadow"||at>=old.expiresAt||old.expected.announcedHours||!target.postedHours||target.method.place===null))
    throw Error("只有当前未收窄、有公告时段的影子可以检查这一反例");
  const amendment=d.op==="narrow"?negative(old!):old?.amendment;
  if(d.op==="narrow"&&!amendment)throw Error("缺少已预报、后发生且可由公告时段解释的本人反例");
  const hours=d.op==="narrow"?announcedHours(policy.life,target.method.place!):d.op==="shadow"?old?.expected.announcedHours:undefined;
  const measured=d.op!=="withdraw"?review(hours?at=>enoughAnnouncedOpening(hours,target.method.minWorkedMinutes,at):undefined):null;
  const roots=new Set(measured?.evidence.map(e=>e.root));
  if(d.op!=="withdraw"&&(!measured||d.op==="shadow"&&old!.evidence.some(e=>!roots.has(e.root))||
    d.op==="propose"&&old&&measured.evidence.every(e=>old.evidence.some(x=>x.root===e.root))))
    throw Error("成长候选欠缺本人独立完成的依据，或已有反证");
  const version=d.baseRevision+1, id=JSON.stringify([scope.branch,lineage,d.actor,d.target,version]);
  const author=policy.options.personaDossiers?.[d.actor]?.version;
  if(!author||!lineage)throw Error("成长候选缺少本人作者档案");
  const counterEvidence=measured?.counterEvidence??old?.counterEvidence;
  return {policyVersion:evolutionEdition,engineRuleset:policy.ruleset,lineage,actor:d.actor,branch:scope.branch,
    target:{domain:"practice",id:d.target},transactionId:id,proposalId:newProposal?id:old!.proposalId,
    parent:old?.transactionId??null,baseDossierVersion:author,baseRevision:d.baseRevision,revision:version,effectiveAt:at,
    expiresAt:newProposal?addTime(at,evolutionLimits.days*DAY_MS):old!.expiresAt,
    status:newProposal?"candidate":d.op==="shadow"?"shadow":"revoked",approval:"program",scope,
    expected:newProposal?{measure:practiceMeasureLabel(measured!.method),method:{...measured!.method},nearActions:target.nearActions,
      ...(hours?{announcedHours:hours}:{})}:old!.expected,
    evidence:newProposal?measured!.evidence:old!.evidence,...(counterEvidence?{counterEvidence}:{}),...(amendment&&d.op!=="propose"?{amendment}:{}),
    ...(!newProposal&&old?.activation?{activation:old.activation}:{}),...(!newProposal&&old?.isolation?{isolation:old.isolation}:{})};
}

function transition(policy:EvolutionPolicy,d:EvolutionRequest,scope:PracticeCut,state:InteractionState,story:StoryState,
  own:Readonly<EvolutionDecisions>,proposedToday:boolean,history:(ids:ReadonlySet<string>)=>readonly HistoryEntry[]):EvolutionDecision {
  const persona=personaEvolutionTarget(policy.options.personaGrowth,d.actor,d.target), old=own[d.target];
  if(persona){
    const author=policy.options.personaDossiers?.[d.actor]?.version;
    if(!author||!state.timeline)throw Error("人格候选缺少本人作者档案");
    return transitionPersonaGrowth(persona,d,scope,state.timeline,author,policy.ruleset,own,proposedToday,story,()=>history(practiceResultSources));
  }
  if(old&&!isPracticeEvolution(old))throw invalid();
  if(d.op==="activate")return activatePractice(d,scope,old,own,story,history(practiceResultSources));
  return practiceTransition(policy,d,scope,state.timeline,old,proposedToday,eligibleAt=>evaluatePracticeMaterial({
    branch:scope.branch,now:scope.at,state,story,journal:history(practiceSourceNotes)},scope,policy.ruleset,policy.life,policy.options,
    policy.target(d.target)!.method,eligibleAt).candidate,d=>publishedCounterexample(history(predictionSources),d,policy.life));
}

export function registerEvolution(reg:SimulationRegistry,policy:EvolutionPolicy) {
  for(const [actor,targets] of Object.entries(policy.options.personaGrowth??{}))for(const [id,slot] of Object.entries(targets)){
    const mode=policy.target(slot.practice)?.method.outcome?.kind;
    if(policy.target(id)||mode!==(slot.domain==="habit"?"sequence":"joint"))throw Error(`人格条目冲突或缺少本人练习度量：${actor}/${id}`);
  }
  for(const actor of Object.keys(policy.life.actors))reg.registerAttribute({id:evolutionStateKey(actor),initial:{},
    accepts:v=>v!==null&&typeof v==="object"&&!Array.isArray(v)});
  const notes=new Set([evolutionNote]);
  reg.registerBehavior({id:evolutionCommand,run(ctx,raw){
    const d=parse(raw,policy), branch=ctx.getAttribute(recallBranchKey), state=stateOf(ctx), story=ctx.getAttribute(STORY) as StoryState;
    if(typeof branch!=="string")throw Error("成长案必须先绑定活动时间线");
    const scope={actor:d.actor,branch,at:ctx.nowMs,journalCursor:ctx.journalCursor,
      memoryCursor:state.memories[d.actor]!.length,observationCursor:story.nextObservation};
    const own=currentEvolution(ctx.getAttribute,d.actor);
    const today=Math.floor(ctx.nowMs/DAY_MS)*DAY_MS;
    const proposedToday=(d.op==="propose"||d.op==="narrow")&&ctx.historyBetween(today,ctx.nowMs,notes).some(row=>{
      const e=row.payload as unknown as EvolutionDecision;
      return e.branch===branch&&e.actor===d.actor&&e.status==="candidate";
    });
    const next=transition(policy,d,scope,state,story,own,proposedToday,ids=>ctx.historyBetween(0,ctx.nowMs,ids));
    ctx.setAttribute(evolutionStateKey(d.actor),json({...own,[d.target]:next}));
    ctx.note(evolutionNote,json(next));
  }});
}

/** Verify the materialized view against the same transitions and source
 * prefix. Missing, forged or reordered evolution entries fail to load. */
export function assertEvolutionRestore(snapshot:EngineSnapshot,policy:EvolutionPolicy) {
  const s=snapshot.world.attributes[STATE] as InteractionState;
  const story=snapshot.world.attributes[STORY] as StoryState;
  const own=new Map(Object.keys(policy.life.actors).map(actor=>[actor,{} as EvolutionDecisions])), days=new Set<string>();
  let branch:string|null=null, pending:EvolutionDecision|null=null;
  let automatic:PracticeEvolutionDecision|null=null;
  function restoreCut(saved:PracticeCut|undefined,actor:string,at:number,cursor:number):PracticeCut {
    if(!saved||saved.actor!==actor||saved.branch!==branch||saved.at!==at||saved.journalCursor!==cursor)throw invalid();
    return {actor,branch:saved.branch,at,journalCursor:cursor,
      memoryCursor:integer(saved.memoryCursor,"本人记忆游标",0,s.memories[actor]!.length),
      observationCursor:integer(saved.observationCursor,"世界观察游标",0,story.nextObservation)};
  }
  for(const [index,row] of snapshot.journal.entries()){
    if(automatic){
      if(row.kind!=="note"||row.id!==evolutionNote||row.atMs!==automatic.effectiveAt||!sameJson(row.payload,json(automatic)))throw invalid();
      own.get(automatic.actor)![automatic.target.id]=automatic;
      automatic=null;
    }else if(pending){
      if(row.id!==evolutionCommand||row.kind!=="behavior"||row.atMs!==pending.effectiveAt)throw invalid();
      const d=parse(row.payload,policy), scope=restoreCut(pending.scope,d.actor,row.atMs,index-1);
      const latest=own.get(d.actor)!, day=JSON.stringify([branch,d.actor,Math.floor(scope.at/DAY_MS)]);
      const expected=transition(policy,d,scope,s,story,latest,days.has(day),
        ids=>snapshot.journal.slice(0,scope.journalCursor).filter(h=>ids.has(h.id)));
      if(!sameJson(json(expected),json(pending)))throw invalid();
      latest[d.target]=expected;
      if(d.op==="propose"||d.op==="narrow")days.add(day);
      pending=null;
    }else if(row.kind==="behavior"&&row.id===recallBranchInput)branch=row.payload as string;
    else if(policy.options.rSeriesPracticeTrial&&branch&&row.kind==="note"&&row.id==="life.action"){
      const fact=row.payload as Fact, who=own.get(fact.actor);
      const trial=who&&activePracticeTrial(who,branch,row.atMs);
      if(!trial||!isTrialTerminal(trial,fact))continue;
      const source=practiceSequencePrefix(snapshot.journal,index+1,trial.effectiveAt).filter(h=>practiceResultSources.has(h.id));
      const pair=isolationPair(trial,fact,source,story,row.atMs);
      if(!pair)continue;
      const saved=snapshot.journal[index+1];
      if(saved?.id!==evolutionNote||saved.kind!=="note"||!saved.payload||typeof saved.payload!=="object"||Array.isArray(saved.payload))throw invalid();
      automatic=isolatePractice(trial,restoreCut((saved.payload as unknown as EvolutionDecision).scope,fact.actor,row.atMs,index+1),pair);
    }
    else if(row.id===evolutionNote&&row.kind==="note"){
      if(!row.payload||typeof row.payload!=="object"||Array.isArray(row.payload))throw invalid();
      pending=row.payload as unknown as EvolutionDecision;
    }else if(row.id===evolutionCommand)throw invalid();
  }
  if(pending||automatic||[...own].some(([actor,value])=>!sameJson(snapshot.world.attributes[evolutionStateKey(actor)],json(value))))throw invalid();
}
