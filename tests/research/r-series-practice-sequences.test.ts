import assert from "node:assert/strict";
import test from "node:test";
import { RECEIPT } from "../../src/adapters/r-series-commit.ts";
import { discoverTownPracticeSequences,prepareTownPractice } from "../../src/app/town-practice.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { json } from "../../src/core/json.ts";
import type { EngineSnapshot,HistoryEntry } from "../../src/core/world.ts";
import { evolutionCommand,evolutionNote } from "../../src/interaction/evolution.ts";
import { inspectSequenceStart,matchingConsumption,sequenceMethod } from "../../src/interaction/practice-sequence.ts";
import type { ResourceReceipt } from "../../src/interaction/practice-sequence.ts";
import { predictionNote,readPracticeShadows } from "../../src/interaction/practice-shadow.ts";
import { bindRecollectionBranch } from "../../src/interaction/recollection.ts";
import { MINUTE } from "../../src/life/types.ts";
import type { Fact,Person } from "../../src/life/types.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readManualRecord,writeManualSave } from "../../src/storage/schemas.ts";

const line={id:"life-"+String(19).padStart(32,"0"),parent:null,forkAt:null};
const date=(day:number,hour=22)=>Date.UTC(2026,11,day,hour);
const options={rSeriesContext:{recentTurns:30},rSeriesLife:localLifeMechanisms,rSeriesPersona:true,rSeriesRecall:"active",
  rSeriesSocial:"revisions",rSeriesPractice:true,rSeriesEvolution:true,rSeriesPracticeShadow:true,rSeriesPracticeFamilies:true} as const;
const setup=(end=date(8))=>{
  const t=officialTown({...options,rSeriesPracticeSequences:true}), e=t.start(19);
  bindRecollectionBranch(e,line.id);
  e.advanceVirtual(end-e.nowMs);
  return {t,e};
};
const meal="seq:cook:eat-home", study="seq:rest:homework";
const person=(s:EngineSnapshot,actor:string)=>s.world.attributes["life.person."+actor] as Person;
const notes=(entries:readonly HistoryEntry[],id:string)=>entries.filter(r=>r.kind==="note"&&r.id===id);

import {bench} from "./practice-bench.ts";

test("不同天本人亲历组成两步：食用的是本人制作批，休息后作业要有净体力增量",()=>{
  const {t,e}=setup();
  const find=(actor:string,key:string)=>discoverTownPracticeSequences(t,e,line,actor).find(r=>r.key===key)!.candidate;
  const cooking=find("lead",meal)!,reading=find("shiori",study)!;
  assert.deepEqual([cooking.evidence.length,cooking.counterEvidence?.length,reading.evidence.length],[2,1,2]);
  assert.equal(find("lead",study),null);
  const receipts=notes(e.snapshot().journal,"life.resource");
  const days=new Set<number>();
  for(const {root,attempt,actual,started,completed} of cooking.evidence){
    assert.ok(actual?.kind==="sequence"&&root.startsWith("lead/")&&attempt!==root&&started<completed);
    assert.deepEqual([actual.matchingConsumed,actual.preparation.root],[1,root]);
    days.add(Math.floor(started/DAY_MS));
    const mealReceipt=receipts.find(({payload})=>{
      const {actor,action,resource,serial,delta}=payload as ResourceReceipt;
      return actor==="lead"&&action==="eat-home"&&resource==="packed-meal"&&delta===-1&&actor+"/a-"+serial===attempt;
    })!;
    const maker=(mealReceipt.payload as ResourceReceipt).lots?.[0]?.maker;
    assert.deepEqual([mealReceipt.atMs,maker],[completed,{actor:"lead",serial:Number(root.split("a-")[1])}]);
  }
  assert.equal(days.size,2);
  for(const {actual,root} of reading.evidence){
    assert.ok(root.startsWith("shiori/")&&actual?.kind==="sequence");
    const {proof}=actual.preparation;
    assert.ok(proof.kind==="energy"&&proof.gain>=2);
  }
  assert.equal(prepareTownPractice(t,e,line,"lead",study,"not-yet",e.nowMs+MINUTE),null);
  assert.throws(()=>prepareTownPractice(t,e,line,"lead","seq:cook:homework","not-a-method",e.nowMs+MINUTE),/没有绑定/u);
  assert.throws(()=>discoverTownPracticeSequences(t,e,{...line,id:"life-"+"2".repeat(32)},"lead"),/活动时间线/u);
});

test("开始吃饭时保存：同一制作记录只用一次，错人或换批次都拒绝",()=>{
  const {t,e}=setup(), snapshot=e.snapshot();
  const method=sequenceMethod(t.config.life,meal)!.outcome!;
  if(method.kind!=="sequence")assert.fail("sequence not enabled");
  const starts=snapshot.journal.findIndex(r=>r.kind==="note"&&r.id==="life.action"&&(r.payload as Fact).actor==="lead"&&
    (r.payload as Fact).action==="eat-home"&&(r.payload as Fact).phase==="start");
  const row=snapshot.journal[starts]!, before=snapshot.journal.slice(0,starts), fact=row.payload as Fact;
  const proof=inspectSequenceStart(before,fact,row.atMs,method).preparation;
  assert.ok(proof?.proof.kind==="batch"&&proof.completed===row.atMs);
  const {maker,item,until}=proof.proof;
  const tracked=notes(before,"life.resource").find(r=>{
    const x=r.payload as ResourceReceipt;
    return x.actor===maker.actor&&x.serial===maker.serial&&x.resource===item;
  })!;
  assert.ok(tracked);
  const different={...fact,practice:{kind:"batch" as const,item,until,maker:{...maker,actor:"shiori"}}};
  const invalid=[
    inspectSequenceStart(before.filter(x=>x!==tracked),fact,row.atMs,method),
    inspectSequenceStart(before,different,row.atMs,method),
    inspectSequenceStart([...before,row],fact,row.atMs+MINUTE,method)
  ];
  assert.deepEqual(invalid.map(x=>x.excludedBy),["missing-start-proof","not-own-batch","preparation-already-tried"]);
  const eaten={...(tracked.payload as ResourceReceipt),action:"eat-home",delta:-1};
  const swapped={...eaten,lots:[{units:1,until,maker:{...maker,serial:maker.serial+1}}]};
  assert.deepEqual([matchingConsumption(eaten,proof.proof),matchingConsumption(swapped,proof.proof)],[1,0]);
  const {e:live}=setup(row.atMs),save=live.snapshot(),held=person(save,"lead").supplies!.held[item]![0]!;
  const resume=()=>t.restore(readManualRecord(writeManualSave(save,line)).snapshot);
  assert.deepEqual(held.maker,maker);
  const restored=resume();
  for(const active of [restored,live])active.advanceVirtual(17*MINUTE);
  assert.deepEqual(restored.snapshot(),live.snapshot());
  delete held.maker;
  assert.throws(resume,/成品批次/);
});

const remove=new Set([evolutionCommand,evolutionNote,predictionNote,"r-series.commit",RECEIPT]);
const physical=(s:EngineSnapshot)=>({...s,world:{...s.world,attributes:Object.fromEntries(Object.entries(s.world.attributes)
  .filter(([key])=>!key.startsWith("r6.evolution.")))},journal:s.journal.filter(r=>!remove.has(r.id))});
test("两种前瞻先登记再观察，撤回只改变将来的预测，不改变世界",async()=>{
  const {t,e}=setup(),control=t.restore(e.snapshot()),trial=bench(t,e,line);
  await trial.shadow("lead",meal);
  await trial.shadow("shiori",study);
  const stop=date(13);
  for(const sim of [trial.engine,control])sim.advanceVirtual(stop-sim.nowMs);
  const snapshot=t.restore(trial.engine.snapshot()).snapshot(),score=readPracticeShadows(snapshot);
  for(const [method,result] of [[meal,"supports"],[study,"supports"],[meal,"excluded"]] as const)
    assert.ok(score.records.some(r=>r.forecast.method.id===method&&r.result===result));
  for(const {forecast:f,outcomeAfter} of score.records){
    if(!f.predictedBefore)continue;
    assert.ok(f.preparation&&f.preparation.root.startsWith(f.actor+"/"));
    assert.ok(f.preparation.completed<=f.frozenContext.at&&f.frozenContext.at<outcomeAfter!.at);
  }
  assert.deepEqual(physical(snapshot),physical(control.snapshot()));
  const misplaced=snapshot.journal.find(r=>r.id===predictionNote&&(r.payload as {preparation?:unknown}).preparation)!;
  const savedNote=misplaced.payload as {preparation:{root:string}};
  const mixed=writeManualSave({...snapshot,journal:snapshot.journal.map(row=>row===misplaced?
    {...row,payload:json({...savedNote,preparation:{...savedNote.preparation,root:"rina/a-1"}})}:row)},line);
  assert.throws(()=>t.restore(readManualRecord(mixed).snapshot),/影子预测/u);
  trial.sync();
  await trial.change("lead",meal,"withdraw");
  const off=trial.engine,on=t.restore(snapshot);
  assert.deepEqual(readPracticeShadows(off.snapshot()),score);
  for(const sim of [off,on])sim.advanceVirtual(date(15)-sim.nowMs);
  const future=(snap:EngineSnapshot)=>readPracticeShadows(t.restore(snap).snapshot()).records
    .filter(r=>r.forecast.method.id===meal&&r.forecast.frozenContext.at>stop);
  assert.deepEqual(future(off.snapshot()),[]);
  assert.ok(future(on.snapshot()).some(r=>r.forecast.predictedBefore&&r.result==="counterexample"));
  assert.deepEqual(physical(off.snapshot()),physical(on.snapshot()));
  assert.throws(()=>officialTown(options).restore(snapshot),/存档/);
});
