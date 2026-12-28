import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../../src/app/town-session.ts";
import { prepareTownPractice } from "../../src/app/town-practice.ts";
import { townPracticeMethods } from "../../src/content/town/practice-methods.ts";
import type { EngineSnapshot,HistoryEntry } from "../../src/core/world.ts";
import { evaluatePractice } from "../../src/interaction/practice-candidate.ts";
import { practiceExclusion } from "../../src/interaction/practice-measure.ts";
import { readPracticeShadows } from "../../src/interaction/practice-shadow.ts";
import { bindRecollectionBranch } from "../../src/interaction/recollection.ts";
import { STATE } from "../../src/interaction/state.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import {bench} from "./practice-bench.ts";
import type { Fact } from "../../src/life/types.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readManualRecord,writeManualSave } from "../../src/storage/schemas.ts";
import { STORY } from "../../src/story/runtime.ts";
import type { StoryState } from "../../src/story/types.ts";

const options={rSeriesContext:{recentTurns:30},rSeriesLife:localLifeMechanisms,rSeriesPersona:true,rSeriesRecall:"active",
  rSeriesSocial:"revisions",rSeriesPractice:true,rSeriesEvolution:true,rSeriesPracticeShadow:true} as const;
const town=()=>officialTown({...options,rSeriesPracticeFamilies:true});
const line={id:"life-"+"4".padStart(32,"0"),parent:null,forkAt:null};
const at=(day:number,hour=22)=>Date.UTC(2026,11,day,hour);
type Town=ReturnType<typeof town>;
type Method=keyof typeof townPracticeMethods;
function run(through:number){
  const t=town(),e=t.start(19);
  bindRecollectionBranch(e,line.id);
  e.advanceVirtual(through-e.nowMs);
  return {t,e};
}
function evaluate(t:Town,snapshot:EngineSnapshot,actor:string,method:Method,journalCursor=snapshot.journal.length,cut=snapshot.world.nowMs){
  const state=snapshot.world.attributes[STATE] as InteractionState, story=snapshot.world.attributes[STORY] as StoryState;
  return evaluatePractice({snapshot,timeline:line},{actor,at:cut,branch:line.id,memoryCursor:state.memories[actor]!.length,
    observationCursor:story.nextObservation,journalCursor},t.config.life,t.options,townPracticeMethods[method]);
}

test("沙发休息按净增加量判断，余量不足不构成尝试",()=>{
  const {t,e}=run(at(8)),snapshot=e.snapshot();
  const result=evaluate(t,snapshot,"lead","seatedRest");
  const proof=result.candidate?.evidence??[];
  assert.equal(proof.length,4);
  for(const row of proof)assert.ok(row.actual?.kind==="energy"&&row.actual.gain>=2&&!row.memory);
  assert.equal(evaluate(t,snapshot,"rina","seatedRest").candidate,null);
  const start={actor:"lead",action:"rest",serial:42,phase:"start",place:"room",progress:0} as const;
  const reason=(value:number)=>practiceExclusion({...start,practice:{kind:"energy",value,capacity:70}},townPracticeMethods.seatedRest);
  assert.deepEqual([reason(69),reason(68)],["not-enough-energy-headroom",undefined]);
  const reopened=t.restore(readManualRecord(writeManualSave(snapshot,line)).snapshot);
  assert.deepEqual(evaluate(t,reopened.snapshot(),"lead","seatedRest"),result);
  const disabled=officialTown(options);
  assert.throws(()=>prepareTownPractice(disabled,disabled.start(19),line,"lead","seatedRest","not-on",at(8)),/没有绑定/);
});

test("料理逐批扣原料、添成品；只拿掉一次成品记录，只有该根落入反例",()=>{
  const {t,e}=run(at(8)),base=e.snapshot(),actor="rina";
  const meals=evaluate(t,base,actor,"basicMeal").candidate!.evidence;
  assert.equal(meals.length,4);
  for(const {actual} of meals)assert.ok(actual?.kind==="meal"&&actual.consumed===1&&actual.produced===1);
  const {root,completed}=meals[0]!;
  const journal=base.journal.filter(row=>{
    if(row.kind!=="note"||row.id!=="life.resource")return true;
    const r=row.payload as {actor:string;serial:number;resource:string};
    return r.resource!=="packed-meal"||r.actor+"/a-"+r.serial!==root;
  });
  const changed=evaluate(t,{...base,journal},actor,"basicMeal");
  assert.deepEqual(changed.attempts.find(a=>a.root===root)?.actual,{kind:"meal",consumed:1,produced:0});
  assert.deepEqual(changed.candidate?.counterEvidence,[{root,at:completed,reason:"below_measure"}]);
  assert.ok(!changed.candidate!.evidence.some(r=>r.root===root));
});

test("双方实践共享根，少了共同结算或一人的完成都只能等待",()=>{
  const {t,e}=run(at(11)),snapshot=e.snapshot(),actor="chinatsu";
  const selected=evaluate(t,snapshot,actor,"peerChat").candidate!;
  assert.deepEqual([selected.evidence.length,selected.counterEvidence?.length],[2,1]);
  const r=selected.evidence[0]!;
  assert.ok(r.actual?.kind==="joint");
  const id=r.actual.receipt;
  for(const who of ["shiori","lead"]){
    const {attempts}=evaluate(t,snapshot,who,"peerChat");
    assert.equal(attempts.some(a=>a.actual?.kind==="joint"&&a.actual.episodeRoot===r.root),who==="shiori");
  }
  const cut=snapshot.journal.findIndex(row=>row.id==="story.fact"&&(row.payload as {id:string}).id===id);
  const before=evaluate(t,snapshot,actor,"peerChat",cut,r.completed);
  const from=(row:HistoryEntry):Fact=>row.payload as Fact;
  const began=snapshot.journal.find(row=>row.id==="life.action"&&from(row).phase==="start"&&actor+"/a-"+from(row).serial===r.attempt&&
    from(row).actor===actor)!;
  const missingPeer={...snapshot,journal:snapshot.journal.filter(row=>!(row.id==="life.action"&&from(row).origin===from(began).origin&&
    from(row).actor==="shiori"&&from(row).action==="r3-chat"&&from(row).phase==="complete"))};
  for(const partial of [before,evaluate(t,missingPeer,actor,"peerChat")])
    assert.equal(partial.attempts.find(a=>a.root===r.attempt)?.outcome,"unobserved");
});

test("由真实共同实践生成前瞻：三次确认和一次反例均保留",async()=>{
  const {t,e}=run(at(11)),trial=bench(t,e,line);
  await trial.shadow("chinatsu","peerChat");
  trial.engine.advanceVirtual(at(17,0)-trial.engine.nowMs);
  const {records}=readPracticeShadows(t.restore(trial.engine.snapshot()).snapshot());
  const support=records.filter(r=>r.result==="supports"&&r.actualMeasure?.kind==="joint");
  assert.deepEqual([support.length,records.filter(r=>r.result==="counterexample").length],[3,1]);
  for(const {forecast,outcomeAfter} of support){
    assert.equal(forecast.actor,"chinatsu");
    assert.equal(forecast.predictedBefore?.measure,"both-complete");
    assert.ok(outcomeAfter!.at>forecast.frozenContext.at);
  }
});
