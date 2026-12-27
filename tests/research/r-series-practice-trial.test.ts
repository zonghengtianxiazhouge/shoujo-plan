import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import { commitPracticeChange,commitTownPractice,preparePracticeChange,prepareTownPractice } from "../../src/app/town-practice.ts";
import { commitTownPersonaGrowth,prepareTownPersonaGrowth } from "../../src/app/town-persona-growth.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";
import { json } from "../../src/core/json.ts";
import type { EngineSnapshot } from "../../src/core/world.ts";
import { currentEvolution,currentPersonaRevision,evolutionCommand,evolutionNote,evolutionStateKey,isPracticeEvolution } from "../../src/interaction/evolution-ledger.ts";
import { practiceChoiceNote } from "../../src/interaction/practice-choice.ts";
import { readPracticeShadows } from "../../src/interaction/practice-shadow.ts";
import { bindRecollectionBranch } from "../../src/interaction/recollection.ts";
import { sendLifeInput } from "../../src/life/runtime.ts";
import { MINUTE } from "../../src/life/types.ts";
import type { Fact } from "../../src/life/types.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readManualRecord,writeManualSave,writeRuntimeCache } from "../../src/storage/schemas.ts";
import type { TimelineOrigin } from "../../src/storage/timeline.ts";

const method="seq:cook:eat-home", actor="lead";
const habit="persona.habit-home-meal";
const line={id:"life-"+"19".padStart(32,"0"),parent:null,forkAt:null};
const options={rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesPersonaGrowth:true,rSeriesLife:localLifeMechanisms,rSeriesRecall:"active",
  rSeriesPractice:true,rSeriesEvolution:true,rSeriesPracticeShadow:true,rSeriesPracticeFamilies:true,
  rSeriesPracticeSequences:true,rSeriesSocial:"revisions"} as const;
const date=(day:number,hour:number)=>Date.UTC(2026,11,day,hour);
const through=(e:SimulationEngine,at:number)=>e.advanceVirtual(at-e.nowMs);
const latest=(e:SimulationEngine)=>{
  const d=currentEvolution(e.attribute.bind(e),actor)[method];
  assert.ok(isPracticeEvolution(d));
  return d;
};
const persona=(e:SimulationEngine)=>currentPersonaRevision(currentEvolution(e.attribute.bind(e),actor));
const choices=(s:EngineSnapshot)=>s.journal.filter(h=>h.kind==="note"&&h.id===practiceChoiceNote);
const physicalRows=(s:EngineSnapshot)=>s.journal.filter(h=>h.id==="life.action"||h.id==="life.resource");

async function exportTrace(name:string,data:object){
  const dir=process.env.R5_TRIAL_EVIDENCE_DIR;
  if(!dir)return;
  await mkdir(dir,{recursive:true});
  await writeFile(resolve(dir,name),JSON.stringify(data)+"\n",{flag:"wx"});
}

test("有限启用只走本人的证据和权威检查点；留存同开始自然对照、撤回和期限",async t=>{
  const town=officialTown({...options,rSeriesPracticeTrial:true});
  const interruption="test-trial-interruption";
  town.config.life.opportunities[interruption]={label:"定向验证：突然需要坐下",action:"rest",facility:"living-room",bonus:500};
  const e=town.start(19);
  bindRecollectionBranch(e,line.id);
  through(e,date(8,22));
  let stored="", writes=0;
  const load=(engine:SimulationEngine,origin:TimelineOrigin=line)=>{
    stored=writeRuntimeCache({snapshot:engine.snapshot(),timeline:origin,checkpointWallMs:0,offline:{mode:"program"}});
  };
  const store={read:()=>stored,readAuthority:async()=>stored,async compareAndWrite(expected:string|null,next:string){
    assert.equal(expected,stored);stored=next;writes++;
  }};
  const ticket=(x:SimulationEngine,op:"activate"|"shadow"|"withdraw")=>
    preparePracticeChange(town,x,line,actor,method,op,`trial-${op}`,x.nowMs+MINUTE);
  load(e);
  const p=prepareTownPractice(town,e,line,actor,method,"observed-cook-and-eat",e.nowMs+MINUTE)!;
  const proposed=await commitTownPractice(town,store,p,1);
  if(proposed.status!=="committed")assert.fail("no proposal");
  const armed=await commitPracticeChange(town,store,ticket(proposed.engine,"shadow"),2);
  if(armed.status!=="committed")assert.fail("no shadow");
  let shadow=armed.engine;
  const early=shadow.snapshot(), earlyTicket=ticket(shadow,"activate");
  await assert.rejects(commitPracticeChange(town,store,earlyTicket,3),/独立支持/u);
  assert.equal(writes,2);
  assert.deepEqual(shadow.snapshot(),early);
  assert.throws(()=>shadow.runBehavior(evolutionCommand,json({op:"activate",actor:"lead",target:"peer-chat",baseRevision:0})),/登记/u);
  const personaChange=async(op:"propose"|"shadow"|"activate",wall:number)=>{
    load(shadow);
    const prepared=prepareTownPersonaGrowth(town,shadow,line,actor,habit,op,"paired-persona-"+op,shadow.nowMs+MINUTE);
    const committed=await commitTownPersonaGrowth(town,store,prepared,wall);
    if(committed.status!=="committed")assert.fail("persona transaction did not commit");
    shadow=committed.engine;
  };
  through(shadow,date(9,22));
  await personaChange("propose",10);
  await personaChange("shadow",11);

  through(shadow,date(13,16));
  await personaChange("activate",12);
  assert.equal(persona(shadow).length,1);
  const before=shadow.snapshot(), side=town.restore(before);
  const ready=ticket(shadow,"activate");
  load(side);
  const committed=await commitPracticeChange(town,store,ready,4);
  if(committed.status!=="committed")assert.fail("no active version");
  assert.deepEqual(await commitPracticeChange(town,store,ready,5),{status:"replayed",receipt:committed.receipt});
  assert.equal(writes,6);
  const active=town.restore(readManualRecord(writeManualSave(committed.engine.snapshot(),line)).snapshot);
  const d=latest(active);
  assert.equal(d.status,"active");
  assert.deepEqual(persona(active),persona(shadow)); // The frozen shadow remains the text's source.
  assert.equal(d.activation?.shadow,latest(shadow).transactionId);
  assert.equal(d.expiresAt,d.effectiveAt+7*DAY_MS);
  assert.ok(d.activation.supports.length>=2&&d.activation.supports.every(p=>p.root.startsWith("lead/")));
  assert.ok(!d.activation.supports.some(p=>d.evidence.some(e=>e.root===p.root)));
  assert.deepEqual(active.snapshot().journal.slice(0,before.journal.length),before.journal);
  assert.deepEqual(physicalRows(active.snapshot()),physicalRows(before));
  assert.deepEqual(active.snapshot().world.random,before.world.random);
  const switched={id:"life-"+"ab".repeat(16),parent:line.id,forkAt:active.nowMs};
  const other=town.restore(active.snapshot());
  bindRecollectionBranch(other,switched.id);
  load(other,switched);
  assert.equal((await commitPracticeChange(town,store,ready,6)).status,"wrong_branch");
  assert.equal(writes,6);
  const forged=committed.engine.snapshot(), bad=forged.journal.find(r=>r.id===evolutionNote&&
    (r.payload as {transactionId?:string}).transactionId===d.transactionId)!;
  const edit=json({...d,activation:{...d.activation!,near:{...d.activation!.near,root:"rina/a-1"}}});
  assert.throws(()=>town.restore({...forged,journal:forged.journal.map(r=>r===bad?{...r,payload:edit}:r)}),/演化存档/u);
  assert.throws(()=>officialTown(options).restore(active.snapshot()),/试验存档/u);

  for(const arm of [shadow,active,other])through(arm,date(15,18));
  const outcome=active.snapshot(), sibling=other.snapshot();
  const controlOutcome=shadow.snapshot();
  const activePredictions=readPracticeShadows(outcome).records.filter(r=>r.forecast.ruleRevision===d.transactionId);
  assert.ok(activePredictions.some(r=>r.result==="counterexample")); // Native appointment interrupts an actual run.
  assert.equal(latest(active).status,"active"); // Exactly one negative, plus excluded opportunities.
  assert.equal(choices(shadow.snapshot()).length,0);
  assert.equal(choices(sibling).length,0);
  // No qualified ranking change on this untouched development segment.
  assert.deepEqual(physicalRows(outcome),physicalRows(controlOutcome));

  load(active);
  const removed=await commitPracticeChange(town,store,ticket(active,"withdraw"),7);
  if(removed.status!=="committed")assert.fail("withdrawal was not committed");
  const inactive=town.restore(readManualRecord(writeManualSave(removed.engine.snapshot(),line)).snapshot);
  assert.deepEqual(inactive.snapshot().journal.slice(0,outcome.journal.length),outcome.journal);
  assert.equal(latest(inactive).status,"revoked");
  assert.deepEqual(latest(inactive).activation,d.activation);
  assert.deepEqual(persona(inactive),[]);
  assert.equal(persona(shadow).length,1);
  const expiring=town.restore(outcome), until=d.expiresAt+DAY_MS;
  for(const arm of [inactive,expiring,shadow])through(arm,until);
  assert.deepEqual(choices(inactive.snapshot()),choices(outcome));
  const afterTrial=expiring.snapshot(), naturalControl=shadow.snapshot();
  const naturalComparisons=choices(afterTrial);
  assert.equal(naturalComparisons.length,1);
  assert.ok(naturalComparisons.every(h=>h.atMs<d.expiresAt));
  assert.equal(latest(shadow).status,"shadow");
  assert.deepEqual(physicalRows(afterTrial),physicalRows(naturalControl));
  assert.deepEqual(afterTrial.world.random,naturalControl.world.random);
  await exportTrace("seed19-natural.json",{fixture:"deterministic program; realModelRequests=0",seed:19,
    controls:{shadow:naturalControl,sibling},before,activation:{decision:d,receipt:committed.receipt},
    active:outcome,comparisons:naturalComparisons,outcomes:readPracticeShadows(afterTrial).records.filter(r=>r.forecast.ruleRevision===d.transactionId),
    stateAfterWithdrawal:inactive.snapshot(),stateAfterExpiry:afterTrial});

  await t.test("受控同刻比较改变实际行动，同批食物仅结算一次，撤回不删原件",async()=>{
    const at=Date.UTC(2026,11,18,9,32), control=town.restore(controlOutcome), enabled=town.restore(outcome);
    for(const arm of [control,enabled])through(arm,at-1);
    const cut=enabled.snapshot(), controlCut=control.snapshot();
    assert.deepEqual(physicalRows(cut),physicalRows(controlCut));
    assert.deepEqual(cut.world.attributes["life.person.lead"],controlCut.world.attributes["life.person.lead"]);
    assert.deepEqual(cut.world.random,controlCut.world.random);
    // Both arms share the one controlled change: rank ordinary rest between
    // the unweighted meal and its +6 score. No action or receipt is injected.
    const rest=town.config.life.actions.rest!.auto!, original=rest.base;
    assert.ok(original!==undefined);
    try{rest.base=20;for(const arm of [control,enabled])through(arm,at);}
    finally{rest.base=original;}
    const selections=(e:SimulationEngine)=>physicalRows(e.snapshot()).filter(r=>r.id==="life.action"&&r.atMs===at&&
      (r.payload as Fact).actor===actor&&(r.payload as Fact).phase==="start").map(r=>r.payload as Fact);
    assert.deepEqual(selections(control).map(f=>f.action),["rest"]);
    assert.deepEqual(selections(enabled).map(f=>f.action),["eat-home"]);
    const row=choices(enabled.snapshot()).find(h=>h.atMs===at);
    assert.ok(row);
    const comp=row.payload as {actor:string;rule:string;delta:number;serial:number;baseScore:number;
      selected:{action:string;score:number};without:{action:string;score:number}};
    assert.ok(comp.actor===actor&&comp.rule===d.transactionId&&comp.delta===6);
    assert.equal(comp.serial,selections(enabled)[0]!.serial);
    assert.equal(comp.selected.action,"eat-home");
    assert.equal(comp.selected.score,comp.baseScore+6);
    assert.equal(comp.without.action,"rest");
    assert.ok(comp.baseScore<comp.without.score&&comp.without.score<comp.selected.score);
    for(const arm of [control,enabled])through(arm,at+17*MINUTE);
    const world=enabled.snapshot(), consumed=readPracticeShadows(world).records.find(r=>r.forecast.root===`lead/a-${comp.serial}`);
    assert.ok(consumed?.result==="supports"&&consumed.actualMeasure?.kind==="sequence"&&consumed.actualMeasure.matchingConsumed===1);
    load(enabled);
    const withdrawn=await commitPracticeChange(town,store,ticket(enabled,"withdraw"),8);
    if(withdrawn.status!=="committed")assert.fail("no compensation after actual action");
    const restored=town.restore(readManualRecord(writeManualSave(withdrawn.engine.snapshot(),line)).snapshot);
    assert.deepEqual(restored.snapshot().journal.slice(0,world.journal.length),world.journal);
    assert.deepEqual(physicalRows(restored.snapshot()),physicalRows(world));
    assert.deepEqual(readPracticeShadows(restored.snapshot()).records.find(r=>r.forecast.root===consumed.forecast.root),consumed);
    await exportTrace("seed19-controlled.json",{fixture:"controlled identical temporary rest.base=20 in both arms; realModelRequests=0",seed:19,
      at,cut,controlCut,control:control.snapshot(),active:world,comparison:row,actual:consumed,afterWithdrawal:restored.snapshot()});
  });

  await t.test("第二个同版独立反例在终止的同一次结算中隔离，删掉隔离也不能读档",async()=>{
    const start=Date.UTC(2026,11,18,9,32), when=start+10*MINUTE, beforeBreak=town.restore(outcome);
    through(beforeBreak,start);
    const open=beforeBreak.snapshot(), noBreak=town.restore(open), tooSoon=town.restore(open);
    const cue={type:"opportunity",actor,id:interruption} as const;
    through(tooSoon,start+5*MINUTE);
    sendLifeInput(tooSoon,cue);
    assert.equal(latest(tooSoon).status,"active");
    assert.ok(tooSoon.historyBetween(tooSoon.nowMs,tooSoon.nowMs,new Set(["life.opportunity"]))
      .some(h=>(h.payload as {reason:string}).reason==="protected-action"));

    through(beforeBreak,when);
    const activeAtSameTime=beforeBreak.snapshot();
    assert.equal(latest(beforeBreak).status,"active");
    sendLifeInput(beforeBreak,cue);
    const saved=beforeBreak.snapshot(), isolated=latest(beforeBreak);
    assert.equal(isolated.status,"quarantined");
    assert.equal(isolated.effectiveAt,when);
    assert.equal(isolated.parent,d.transactionId);
    assert.deepEqual(isolated.isolation?.map(r=>r.root),["lead/a-255","lead/a-407"]);
    assert.deepEqual(persona(beforeBreak),[]);
    const cursor=isolated.scope.journalCursor;
    assert.equal(saved.journal[cursor]?.id,evolutionNote);
    assert.equal(saved.journal[cursor-1]?.id,"life.action");
    assert.equal((saved.journal[cursor-1]!.payload as Fact).phase,"abandon");
    assert.deepEqual(saved.journal.slice(0,activeAtSameTime.journal.length),activeAtSameTime.journal);
    const reopened=town.restore(readManualRecord(writeManualSave(saved,line)).snapshot);
    assert.deepEqual(reopened.snapshot(),saved);
    assert.throws(()=>reopened.runBehavior(evolutionCommand,json({op:"activate",actor,target:method,baseRevision:isolated.revision})),/仍有效/u);
    assert.throws(()=>reopened.runBehavior(evolutionCommand,json({op:"quarantine",actor,target:method,baseRevision:isolated.revision})),/登记/u);
    const dropped={...saved,world:{...saved.world,attributes:{...saved.world.attributes,
      [evolutionStateKey(actor)]:activeAtSameTime.world.attributes[evolutionStateKey(actor)]!}},
      journal:saved.journal.filter((_,i)=>i!==cursor)};
    assert.throws(()=>town.restore(dropped),/演化存档/u);
    const repeated=json({...isolated,isolation:[isolated.isolation![0],isolated.isolation![0]]});
    assert.throws(()=>town.restore({...saved,journal:saved.journal.map((r,i)=>i===cursor?{...r,payload:repeated}:r)}),/演化存档/u);

    const later=when+60*MINUTE;
    for(const arm of [reopened,noBreak])through(arm,later);
    assert.equal(latest(noBreak).status,"active");
    assert.equal(persona(noBreak).length,1);
    assert.ok(!choices(reopened.snapshot()).some(h=>h.atMs>=when));
    const actual=readPracticeShadows(reopened.snapshot()).records.filter(r=>r.result==="counterexample"&&r.forecast.ruleRevision===d.transactionId);
    assert.equal(actual.length,2);
    assert.equal(actual.at(-1)?.outcomeAfter?.at,when);
    await exportTrace("seed19-isolation.json",{fixture:"one natural interrupted meal, one controlled native external opportunity; realModelRequests=0",
      seed:19,when,activeAtSameTime,ignoredEarlyCue:tooSoon.snapshot(),after:reopened.snapshot(),noBreak:noBreak.snapshot(),saved,isolated,actual});
  });
});
