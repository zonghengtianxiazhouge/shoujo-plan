import assert from "node:assert/strict";
import test from "node:test";
import { RECEIPT } from "../src/adapters/r-series-commit.ts";
import { commitPracticeChange,commitTownPractice,discoverTownPracticeSequences,preparePracticeChange,prepareTownPractice } from "../src/app/town-practice.ts";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { json } from "../src/core/json.ts";
import type { EngineSnapshot,HistoryEntry } from "../src/core/world.ts";
import { evolutionCommand,evolutionNote } from "../src/interaction/evolution.ts";
import { inspectSequenceStart,matchingConsumption,sequenceMethod } from "../src/interaction/practice-sequence.ts";
import type { ResourceReceipt } from "../src/interaction/practice-sequence.ts";
import { predictionNote,readPracticeShadows } from "../src/interaction/practice-shadow.ts";
import { bindRecollectionBranch } from "../src/interaction/recollection.ts";
import { adjustSupply,expireSupplies,moveItem,transferItem } from "../src/life/economy.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Fact,Person } from "../src/life/types.ts";
import { localLifeMechanisms } from "../src/r3/local-life.ts";
import { readManualRecord,writeManualSave,writeRuntimeCache } from "../src/storage/schemas.ts";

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

test("从真实本人行动组成两步候选；真吃到本次自己做的饭才支持，未跨日不登记",()=>{
  const {t,e}=setup(), snapshot=e.snapshot(), lead=discoverTownPracticeSequences(t,e,line,"lead"),
    shiori=discoverTownPracticeSequences(t,e,line,"shiori");
  const food=lead.find(a=>a.key===meal)!, review=shiori.find(a=>a.key===study)!;
  assert.equal(food.candidate?.evidence.length,2);
  assert.equal(food.candidate?.counterEvidence?.length,1);
  assert.equal(review.candidate?.evidence.length,2);
  assert.equal(lead.find(a=>a.key===study)?.candidate,null);
  for(const {root,attempt,actual,started,completed} of food.candidate!.evidence){
    assert.ok(root.startsWith("lead/")&&attempt!==root&&started<completed&&actual?.kind==="sequence"&&actual.matchingConsumed===1);
    assert.deepEqual(actual.preparation.root,root);
    const receipt=notes(snapshot.journal,"life.resource").find(r=>{
      const x=r.payload as ResourceReceipt;
      return x.actor==="lead"&&x.action==="eat-home"&&x.delta===-1&&x.resource==="packed-meal"&&`lead/a-${x.serial}`===attempt;
    });
    assert.equal(receipt?.atMs,completed);
    assert.deepEqual((receipt!.payload as ResourceReceipt).lots?.[0]?.maker,
      {actor:"lead",serial:Number(root.split("a-")[1])});
  }
  assert.equal(new Set(food.candidate!.evidence.map(r=>Math.floor(r.started/DAY_MS))).size,2);
  assert.ok(review.candidate!.evidence.every(r=>r.root.startsWith("shiori/")&&r.actual?.kind==="sequence"&&
    r.actual.preparation.proof.kind==="energy"&&r.actual.preparation.proof.gain>=2));
  assert.equal(prepareTownPractice(t,e,line,"lead",study,"not-yet",e.nowMs+MINUTE),null);
  assert.throws(()=>prepareTownPractice(t,e,line,"lead","seq:cook:homework","not-a-method",e.nowMs+MINUTE),/没有绑定/u);
  assert.throws(()=>discoverTownPracticeSequences(t,e,{...line,id:"life-"+"2".repeat(32)},"lead"),/活动时间线/u);
});

test("同刻要有真实原制作流水；别人的饭、换掉的批次及同根再试都不能补算",()=>{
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
  assert.equal(inspectSequenceStart(before.filter(r=>r!==tracked),fact,row.atMs,method).excludedBy,"missing-start-proof");
  assert.equal(inspectSequenceStart(before,{...fact,practice:{kind:"batch",item,until,maker:{...maker,actor:"shiori"}}},row.atMs,method).excludedBy,"not-own-batch");
  const retry:Fact={...fact,serial:fact.serial+1};
  assert.equal(inspectSequenceStart([...before,row],retry,row.atMs+MINUTE,method).excludedBy,"preparation-already-tried");
  const consumed={...(tracked.payload as ResourceReceipt),action:"eat-home",delta:-1};
  assert.equal(matchingConsumption(consumed,proof.proof),1);
  assert.equal(matchingConsumption({...consumed,lots:[{units:1,until,maker:{...maker,serial:maker.serial+1}}]},proof.proof),0);
  const {e:preview}=setup(row.atMs), saved=preview.snapshot(), food=person(saved,"lead").supplies!.held[item]![0]!;
  assert.deepEqual(food.maker,maker);
  const reopened=t.restore(readManualRecord(writeManualSave(saved,line)).snapshot);
  reopened.advanceVirtual(17*MINUTE);
  preview.advanceVirtual(17*MINUTE);
  assert.deepEqual(reopened.snapshot(),preview.snapshot());
  delete food.maker;
  assert.throws(()=>t.restore(readManualRecord(writeManualSave(saved,line)).snapshot),/成品批次/u);
});

test("同保质时刻的成品保持原制作者；原生赠送、存取和过期不洗掉批次",()=>{
  const {t,e}=setup(), config=t.config.life.economy!, item="packed-meal", now=e.nowMs, until=now+MINUTE;
  const from=person(e.snapshot(),"lead"), to=person(e.snapshot(),"shiori"), maker={actor:"lead",serial:1};
  for(const p of [from,to]){p.supplies={held:{},stored:{}};p.resources[item]=1;}
  adjustSupply(config,from,item,1,now,until,maker);
  adjustSupply(config,to,item,1,now,until);
  assert.deepEqual(transferItem(config,from,to,item,1),[{units:1,until,maker}]);
  assert.deepEqual(moveItem(config,to,item,1,"store"),[{units:1,until}]);
  assert.deepEqual(moveItem(config,to,item,1,"store"),[{units:1,until,maker}]);
  assert.deepEqual(moveItem(config,to,item,1,"retrieve"),[{units:1,until}]);
  const losses:unknown[]=[];
  expireSupplies(to,until,(_,qty,balance,lots)=>losses.push({qty,balance,lots}));
  assert.deepEqual(losses,[{qty:-1,balance:0,lots:[{units:1,until}]},{qty:-1,balance:0,lots:[{units:1,until,maker}]}]);
});

test("两个新组合走同一检查点，先于动作冻结；读档、撤回、同一世界对照",async()=>{
  const {t,e}=setup(), initial=e.snapshot(), control=t.restore(initial);
  let next=writeRuntimeCache({snapshot:initial,timeline:line,checkpointWallMs:0,offline:{mode:"program"}}), run=e;
  const store={read:()=>next,readAuthority:async()=>next,async compareAndWrite(expected:string|null,value:string){
    assert.equal(expected,next);next=value;
  }};
  const actorMethods=[["lead",meal],["shiori",study]] as const;
  for(const [actor,method] of actorMethods){
    const prep=prepareTownPractice(t,run,line,actor,method,method+"-propose",run.nowMs+MINUTE)!;
    assert.ok(prep);
    const commit=await commitTownPractice(t,store,prep,1);
    if(commit.status!=="committed")assert.fail("candidate was not committed");
    const request=preparePracticeChange(t,commit.engine,line,actor,method,"shadow",method+"-arm",run.nowMs+MINUTE);
    const shadow=await commitPracticeChange(t,store,request,2);
    if(shadow.status!=="committed")assert.fail("shadow was not committed");
    run=shadow.engine;
  }
  const stop=date(13);
  run.advanceVirtual(stop-run.nowMs);control.advanceVirtual(stop-control.nowMs);
  const snapshot=t.restore(run.snapshot()).snapshot(), score=readPracticeShadows(snapshot);
  assert.ok(score.records.some(r=>r.result==="supports"&&r.forecast.method.id===meal));
  assert.ok(score.records.some(r=>r.result==="supports"&&r.forecast.method.id===study));
  assert.ok(score.records.some(r=>r.result==="excluded"&&r.forecast.method.id===meal));
  for(const {forecast,outcomeAfter} of score.records.filter(r=>r.forecast.predictedBefore)){
    assert.ok(forecast.preparation&&forecast.preparation.root.startsWith(forecast.actor+"/")&&outcomeAfter&&
      forecast.preparation.completed<=forecast.frozenContext.at&&forecast.frozenContext.at<outcomeAfter.at);
  }
  const remove=new Set([evolutionCommand,evolutionNote,predictionNote,"r-series.commit",RECEIPT]);
  const physical=(s:EngineSnapshot)=>({...s,world:{...s.world,attributes:Object.fromEntries(Object.entries(s.world.attributes)
    .filter(([key])=>!key.startsWith("r6.evolution.")))},journal:s.journal.filter(r=>!remove.has(r.id))});
  assert.deepEqual(physical(snapshot),physical(control.snapshot()));
  const misplaced=snapshot.journal.find(r=>r.id===predictionNote&&(r.payload as {preparation?:unknown}).preparation)!;
  const savedNote=misplaced.payload as {preparation:{root:string}};
  const mixed=writeManualSave({...snapshot,journal:snapshot.journal.map(row=>row===misplaced?
    {...row,payload:json({...savedNote,preparation:{...savedNote.preparation,root:"rina/a-1"}})}:row)},line);
  assert.throws(()=>t.restore(readManualRecord(mixed).snapshot),/影子预测/u);
  next=writeRuntimeCache({snapshot,timeline:line,checkpointWallMs:3,offline:{mode:"program"}});
  const cancel=preparePracticeChange(t,run,line,"lead",meal,"withdraw","later",run.nowMs+MINUTE);
  const withdrawn=await commitPracticeChange(t,store,cancel,4);
  if(withdrawn.status!=="committed")assert.fail("not withdrawn");
  assert.deepEqual(readPracticeShadows(withdrawn.engine.snapshot()),score);
  const future=date(15), unwithdrawn=t.restore(snapshot);
  for(const branch of [withdrawn.engine,unwithdrawn])branch.advanceVirtual(future-branch.nowMs);
  const revoked=readPracticeShadows(t.restore(withdrawn.engine.snapshot()).snapshot());
  assert.ok(readPracticeShadows(unwithdrawn.snapshot()).records.some(r=>r.forecast.method.id===meal&&r.forecast.predictedBefore&&
    r.forecast.frozenContext.at>stop&&r.result==="counterexample"));
  assert.ok(!revoked.records.some(r=>r.forecast.method.id===meal&&r.forecast.frozenContext.at>stop));
  assert.deepEqual(physical(withdrawn.engine.snapshot()),physical(unwithdrawn.snapshot()));
  const old=officialTown(options);
  assert.throws(()=>old.restore(snapshot),/试验存档/u);
});
