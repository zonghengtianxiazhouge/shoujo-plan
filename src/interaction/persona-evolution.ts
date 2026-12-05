import { DAY_MS } from "../core/clock.ts";
import type { HistoryEntry } from "../core/world.ts";
import type { Fact } from "../life/types.ts";
import type { StoryState } from "../story/types.ts";
import { evolutionEdition,isPersonaEvolution,isPracticeEvolution } from "./evolution-ledger.ts";
import type { EvolutionDecisions,EvolutionRequest,PersonaEvidence,PersonaEvolutionDecision,PracticeEvolutionDecision } from "./evolution-ledger.ts";
import { practiceRoot } from "./practice-candidate.ts";
import type { PracticeCut } from "./practice-candidate.ts";
import { measuredPracticeShadows } from "./practice-shadow.ts";

type Slot=Readonly<{practice:string;text:string}>;
export type PersonaEvolutionTarget=Slot&(Readonly<{domain:"habit"}>|Readonly<{domain:"relationship";peer:string}>);
export type PersonaGrowthCatalog=Readonly<Record<string,Readonly<Record<string,PersonaEvolutionTarget>>>>;
const cooldownDays=7;
const day=(at:number)=>Math.floor(at/DAY_MS);
const dedupe=(rows:readonly PersonaEvidence[])=>[...new Map(rows.map(r=>[r.root,r])).values()];

export function personaEvolutionTarget(catalog:PersonaGrowthCatalog|undefined,actor:string,slot:string) {
  const own=catalog&&Object.hasOwn(catalog,actor)?catalog[actor]:undefined;
  return own&&Object.hasOwn(own,slot)?own[slot]:undefined;
}

const factBy=(story:StoryState,id:string)=>{
  const fact=story.facts[Number(id.slice(2))];
  return fact?.id===id?fact:undefined;
};
function ownedEvidence(actor:string,rule:PersonaEvolutionTarget,story:StoryState,cut:PracticeCut,
  data:{root:string;at:number;measure:PracticeEvolutionDecision["evidence"][number]["actual"];forecast?:string}):PersonaEvidence|undefined {
  const {root,at,measure,forecast}=data;
  if(at>cut.at)return;
  const e={root,at,...(forecast?{forecast}:{})};
  if(rule.domain==="habit")return measure?.kind==="sequence"&&measure.matchingConsumed===1&&measure.preparation.proof.kind==="batch"&&
    measure.preparation.proof.maker.actor===actor&&measure.preparation.root===root?e:undefined;
  if(measure?.kind!=="joint"||root!=="world/"+measure.receipt)return;
  const fact=factBy(story,measure.receipt);
  if(fact?.tag!=="r3-social-done"||fact.at!==at||!fact.place||fact.actors.length!==2||!fact.actors.includes(rule.peer)||!fact.actors.includes(actor)||
    !story.observations.some(o=>o.fact===fact.id&&o.observer===actor&&o.channel==="notified"&&o.tag===fact.tag&&o.at===at&&o.order<cut.observationCursor))return;
  return {...e,place:fact.place};
}

function prospective(read:()=>readonly HistoryEntry[],story:StoryState,cut:PracticeCut,origin:PersonaEvolutionDecision,rule:PersonaEvolutionTarget) {
  const rows=read(), starts=new Map<string,Fact>();
  for(const h of rows)if(h.kind==="note"&&h.id==="life.action"){
    const f=h.payload as Fact;
    if(f.actor===cut.actor&&f.phase==="start")starts.set(practiceRoot(f),f);
  }
  const scored=measuredPracticeShadows(rows,story,cut.at,cut.observationCursor);
  const supports:PersonaEvidence[]=[], misses:PersonaEvidence[]=[];
  let near:PersonaEvidence|undefined, priorMiss:string|null=null, repeatedContrary=false;
  const after=origin.activation?.at;
  for(const r of scored.records){
    const p=r.forecast, start=starts.get(p.root);
    if(p.ruleRevision!==origin.dependence.revision||p.branch!==origin.branch||p.actor!==cut.actor||
      p.frozenContext.journalCursor<=origin.scope.journalCursor||(after!==undefined&&p.frozenContext.at<after)||!start)continue;
    const same=rule.domain==="habit"||start.practice?.kind==="joint"&&start.practice.peer===rule.peer;
    if((r.result==="excluded"||r.result!=="unknown"&&!same)&&!near){
      near={root:p.root,at:p.frozenContext.at,place:p.frozenContext.place,forecast:p.episodeId};
      continue;
    }
    if(!same||!p.predictedBefore||!r.outcomeAfter)continue;
    if(r.result==="supports"){
      const actual=r.actualMeasure, root=actual?.kind==="joint"?actual.episodeRoot:actual?.kind==="sequence"?actual.preparation.root:p.root;
      const e=ownedEvidence(cut.actor,rule,story,cut,{root,at:actual?.kind==="joint"?actual.at:r.outcomeAfter.at,measure:actual,forecast:p.episodeId});
      if(e){supports.push(e);priorMiss=null;}
    }else if(r.result==="counterexample"){
      const terminal=r.outcomeAfter;
      const root=p.preparation?.root??p.root;
      misses.push({root,at:terminal.at,place:p.frozenContext.place,forecast:p.episodeId});
      if(priorMiss!==null&&priorMiss!==root)repeatedContrary=true;
      priorMiss=root;
    }
  }
  return {supports:dedupe(supports),near,misses:dedupe(misses),repeatedContrary};
}

export function transitionPersonaGrowth(rule:PersonaEvolutionTarget,d:EvolutionRequest,cut:PracticeCut,lineage:string,author:string,ruleset:string,
  own:Readonly<EvolutionDecisions>,proposedToday:boolean,story:StoryState,read:()=>readonly HistoryEntry[]):PersonaEvolutionDecision {
  const old=own[d.target], dep=own[rule.practice], at=cut.at;
  if((old&&!isPersonaEvolution(old))||d.baseRevision!==(old?.revision??0))throw Error("人格条目基础版本已变化");
  const bound=isPracticeEvolution(dep)&&dep.status==="shadow"&&dep.branch===cut.branch&&dep.baseDossierVersion===author&&at<dep.expiresAt;
  if(d.op==="propose"){
    if(proposedToday)throw Error("本人今天已登记一份成长候选");
    if(old&&(old.status==="active"||old.status!=="revoked"&&at<old.expiresAt||old.activation&&at-old.activation.at<cooldownDays*DAY_MS))
      throw Error("人格条目仍有效或仍在冷却");
    if(!bound||old?.dependence.revision===dep.transactionId)throw Error("人格候选需要本分支的新本人影子");
  }else if(d.op==="shadow"||d.op==="activate"){
    const wanted=d.op==="shadow"?"candidate":"shadow";
    if(old?.status!==wanted||old.branch!==cut.branch||!bound||old.dependence.revision!==dep.transactionId)
      throw Error("人格变更没有仍有效的本人版本和练习影子");
  }else if(d.op!=="withdraw"||!old||old.status==="revoked")throw Error("没有可撤回的人格条目");

  const evidence=d.op==="propose"?dedupe((dep as PracticeEvolutionDecision).evidence.flatMap(value=>{
    const e=ownedEvidence(d.actor,rule,story,cut,{root:value.root,at:value.completed,measure:value.actual});
    return e?[e]:[];
  })):old!.evidence;
  if(!evidence.length||d.op==="propose"&&old&&evidence.every(e=>[...old.evidence,...(old.activation?.supports??[])].some(p=>p.root===e.root)))
    throw Error("人格候选需要新的本人独立亲历");
  let activation=old?.activation, counterEvidence=old?.counterEvidence;
  if(d.op==="activate"||d.op==="withdraw"&&old?.status==="active"){
    const next=prospective(read,story,cut,old!,rule);
    if(d.op==="activate"){
      const historical=new Set(evidence.map(e=>e.root)), fresh=next.supports.filter(e=>!historical.has(e.root));
      const total=dedupe([...evidence,...fresh]), span=Math.max(...total.map(e=>e.at))-Math.min(...total.map(e=>e.at));
      if(fresh.length<2||total.length<3||new Set(total.map(e=>day(e.at))).size<2||!next.near||next.repeatedContrary||
        rule.domain==="relationship"&&(span<cooldownDays*DAY_MS||new Set(total.map(e=>e.place)).size<2))
        throw Error("人格影子还缺独立后续支持、近邻排除或跨日情境，或已有连续反例");
      activation={at,shadow:old!.transactionId,supports:fresh,near:next.near};
    }
    counterEvidence=dedupe([...(counterEvidence??[]),...next.misses]);
  }
  const proposing=d.op==="propose", revision=d.baseRevision+1, transactionId=JSON.stringify([cut.branch,lineage,d.actor,d.target,revision]);
  return {policyVersion:evolutionEdition,engineRuleset:ruleset,lineage,actor:d.actor,branch:cut.branch,target:{domain:rule.domain,id:d.target},
    transactionId,proposalId:proposing?transactionId:old!.proposalId,parent:old?.transactionId??null,
    baseDossierVersion:author,baseRevision:d.baseRevision,revision,effectiveAt:at,expiresAt:proposing?dep!.expiresAt:old!.expiresAt,
    status:proposing?"candidate":d.op==="shadow"?"shadow":d.op==="activate"?"active":"revoked",approval:"program",scope:cut,
    dependence:proposing?{target:rule.practice,revision:dep!.transactionId}:old!.dependence,evidence,
    ...(proposing||!activation?{}:{activation}),...(proposing||!counterEvidence?.length?{}:{counterEvidence})};
}
