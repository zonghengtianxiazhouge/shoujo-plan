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

async function activate(){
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
  const early=shadow.snapshot();
  await assert.rejects(commitPracticeChange(town,store,ticket(shadow,"activate"),3),/独立支持/);
  assert.deepEqual([writes,shadow.snapshot()],[2,early]);
  assert.throws(()=>shadow.runBehavior(evolutionCommand,json({op:"activate",actor,target:"peer-chat",baseRevision:0})),/登记/);
  const personaChange=async(op:"propose"|"shadow"|"activate",wall:number)=>{
    load(shadow);
    const prepared=prepareTownPersonaGrowth(town,shadow,line,actor,habit,op,"paired-persona-"+op,shadow.nowMs+MINUTE);
    const committed=await commitTownPersonaGrowth(town,store,prepared,wall);
    if(committed.status!=="committed")assert.fail("persona transaction did not commit");
    shadow=committed.engine;
  };
  for(const [time,op,wall] of [[date(9,22),"propose",10],[date(9,22),"shadow",11],[date(13,16),"activate",12]] as const){
    if(shadow.nowMs!==time)through(shadow,time);
    await personaChange(op,wall);
  }
  assert.equal(persona(shadow).length,1);
  const before=shadow.snapshot(),ready=ticket(shadow,"activate");
  load(town.restore(before));
  const committed=await commitPracticeChange(town,store,ready,4);
  assert.ok(committed.status==="committed");
  const again=await commitPracticeChange(town,store,ready,5);
  assert.deepEqual(again,{status:"replayed",receipt:committed.receipt});
  const restore=(snapshot:EngineSnapshot)=>town.restore(readManualRecord(writeManualSave(snapshot,line)).snapshot);
  const active=restore(committed.engine.snapshot()),d=latest(active),proof=d.activation;
  assert.ok(proof&&proof.supports.length>=2);
  assert.deepEqual([d.status,proof.shadow,d.expiresAt-d.effectiveAt],["active",latest(shadow).transactionId,7*DAY_MS]);
  assert.deepEqual(persona(active),persona(shadow));
  const roots=new Set(d.evidence.map(r=>r.root));
  for(const support of proof.supports)assert.ok(support.root.startsWith(actor+"/")&&!roots.has(support.root));
  const frozen=active.snapshot();
  assert.deepEqual(frozen.journal.slice(0,before.journal.length),before.journal);
  assert.deepEqual(physicalRows(frozen),physicalRows(before));
  assert.deepEqual(frozen.world.random,before.world.random);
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
  assert.throws(()=>officialTown(options).restore(frozen),/存档/);
  async function withdraw(live:SimulationEngine,time:number){
    load(live);
    const result=await commitPracticeChange(town,store,ticket(live,"withdraw"),time);
    assert.ok(result.status==="committed");
    const restored=restore(result.engine.snapshot());
    assert.deepEqual(restored.snapshot().journal.slice(0,live.historySize),live.snapshot().journal);
    assert.equal(latest(restored).status,"revoked");
    return restored;
  }
  return {town,active,shadow,other,committed,d,before,withdraw,restore,interruption};
}
const predictions=(s:EngineSnapshot,version:string)=>readPracticeShadows(s).records.filter(r=>r.forecast.ruleRevision===version);
function sameWorld(a:EngineSnapshot,b:EngineSnapshot){
  assert.deepEqual(physicalRows(a),physicalRows(b));
  assert.deepEqual(a.world.random,b.world.random);
}

test("料理习惯试用：由本人跨日证据获批，而非写入预设活动",async t=>{
  const {town,active,other,shadow,committed,d,before,withdraw,restore,interruption}=await activate();
  for(const arm of [shadow,active,other])through(arm,date(15,18));
  const outcome=active.snapshot(),sibling=other.snapshot(),controlOutcome=shadow.snapshot();
  assert.ok(predictions(outcome,d.transactionId).some(r=>r.result==="counterexample"));
  assert.equal(latest(active).status,"active");
  for(const snap of [sibling,controlOutcome])assert.deepEqual(choices(snap),[]);
  assert.deepEqual(physicalRows(outcome),physicalRows(controlOutcome));

  await t.test("自然对照：撤回、到期、只观察，三条路径都不修改旧活动",async()=>{
    const inactive=await withdraw(active,7);
    assert.deepEqual(latest(inactive).activation,d.activation);
    assert.deepEqual(persona(inactive),[]);
    assert.equal(persona(shadow).length,1);
    const expiring=town.restore(outcome);
    for(const sim of [inactive,expiring,shadow])through(sim,d.expiresAt+DAY_MS);
    assert.deepEqual(choices(inactive.snapshot()),choices(outcome));
    const afterTrial=expiring.snapshot(),naturalControl=shadow.snapshot();
    const naturalComparisons=choices(afterTrial);
    assert.equal(naturalComparisons.length,1);
    assert.ok(naturalComparisons[0]!.atMs<d.expiresAt);
    assert.equal(latest(shadow).status,"shadow");
    sameWorld(afterTrial,naturalControl);
  await exportTrace("seed19-natural.json",{fixture:"deterministic program; realModelRequests=0",seed:19,
    controls:{shadow:naturalControl,sibling},before,activation:{decision:d,receipt:committed.receipt},
    active:outcome,comparisons:naturalComparisons,outcomes:readPracticeShadows(afterTrial).records.filter(r=>r.forecast.ruleRevision===d.transactionId),
    stateAfterWithdrawal:inactive.snapshot(),stateAfterExpiry:afterTrial});
  });

  const start=Date.UTC(2026,11,18,9,32);
  await t.test("调到名次接近的受控时刻：从休息改为吃饭，只消耗一批",async()=>{
    const control=town.restore(controlOutcome),enabled=town.restore(outcome),at=start;
    const worlds=[control,enabled];
    for(const sim of worlds)through(sim,at-1);
    const cut=enabled.snapshot(),controlCut=control.snapshot();
    sameWorld(cut,controlCut);
    assert.deepEqual(cut.world.attributes["life.person.lead"],controlCut.world.attributes["life.person.lead"]);
    // Both arms share the one controlled change: rank ordinary rest between
    // the unweighted meal and its +6 score. No action or receipt is injected.
    const rest=town.config.life.actions.rest!.auto!, original=rest.base;
    assert.ok(original!==undefined);
    try{rest.base=20;for(const arm of [control,enabled])through(arm,at);}
    finally{rest.base=original;}
    const pick=(e:SimulationEngine)=>physicalRows(e.snapshot()).filter(r=>r.id==="life.action"&&r.atMs===at)
      .map(r=>r.payload as Fact).filter(f=>f.actor===actor&&f.phase==="start");
    assert.deepEqual(worlds.map(sim=>pick(sim).map(f=>f.action)),[["rest"],["eat-home"]]);
    const row=choices(enabled.snapshot()).find(r=>r.atMs===at)!;
    const comp=row.payload as {actor:string;rule:string;delta:number;serial:number;baseScore:number;
      selected:{action:string;score:number};without:{action:string;score:number}};
    assert.deepEqual([comp.actor,comp.rule,comp.delta,comp.serial],[actor,d.transactionId,6,pick(enabled)[0]!.serial]);
    assert.deepEqual([comp.selected.action,comp.selected.score,comp.without.action],["eat-home",comp.baseScore+6,"rest"]);
    assert.ok(comp.baseScore<comp.without.score&&comp.without.score<comp.selected.score);
    for(const sim of worlds)through(sim,at+17*MINUTE);
    const world=enabled.snapshot(),key="lead/a-"+comp.serial;
    const find=(s:EngineSnapshot)=>readPracticeShadows(s).records.find(r=>r.forecast.root===key);
    const consumed=find(world);
    assert.ok(consumed?.result==="supports"&&consumed.actualMeasure?.kind==="sequence");
    assert.equal(consumed.actualMeasure.matchingConsumed,1);
    const restored=await withdraw(enabled,8);
    assert.deepEqual(physicalRows(restored.snapshot()),physicalRows(world));
    assert.deepEqual(find(restored.snapshot()),consumed);
    await exportTrace("seed19-controlled.json",{fixture:"controlled identical temporary rest.base=20 in both arms; realModelRequests=0",seed:19,
      at,cut,controlCut,control:control.snapshot(),active:world,comparison:row,actual:consumed,afterWithdrawal:restored.snapshot()});
  });

  await t.test("第二个独立反例触发即时隔离，删决定和重复根都读不回",async()=>{
    const when=start+10*MINUTE,beforeBreak=town.restore(outcome);
    through(beforeBreak,start);
    const open=beforeBreak.snapshot(),noBreak=town.restore(open),tooSoon=town.restore(open);
    const cue={type:"opportunity",actor,id:interruption} as const;
    through(tooSoon,start+5*MINUTE);sendLifeInput(tooSoon,cue);
    assert.equal(latest(tooSoon).status,"active");
    const early=tooSoon.historyBetween(tooSoon.nowMs,tooSoon.nowMs,new Set(["life.opportunity"]));
    assert.ok(early.some(h=>(h.payload as {reason:string}).reason==="protected-action"));
    through(beforeBreak,when);
    const activeAtSameTime=beforeBreak.snapshot();
    assert.equal(latest(beforeBreak).status,"active");
    sendLifeInput(beforeBreak,cue);
    const saved=beforeBreak.snapshot(),isolated=latest(beforeBreak);
    assert.deepEqual([isolated.status,isolated.effectiveAt,isolated.parent],["quarantined",when,d.transactionId]);
    assert.deepEqual(isolated.isolation?.map(r=>r.root),["lead/a-255","lead/a-407"]);
    assert.deepEqual(persona(beforeBreak),[]);
    const cursor=isolated.scope.journalCursor;
    assert.deepEqual(saved.journal.slice(cursor-1,cursor+1).map(h=>h.id),["life.action",evolutionNote]);
    assert.equal((saved.journal[cursor-1]!.payload as Fact).phase,"abandon");
    assert.deepEqual(saved.journal.slice(0,activeAtSameTime.journal.length),activeAtSameTime.journal);
    const reopened=restore(saved);assert.deepEqual(reopened.snapshot(),saved);
    for(const [op,error] of [["activate",/仍有效/],["quarantine",/登记/]] as const)
      assert.throws(()=>reopened.runBehavior(evolutionCommand,json({op,actor,target:method,baseRevision:isolated.revision})),error);
    const dropped={...saved,world:{...saved.world,attributes:{...saved.world.attributes,
      [evolutionStateKey(actor)]:activeAtSameTime.world.attributes[evolutionStateKey(actor)]!}},
      journal:saved.journal.filter((_,i)=>i!==cursor)};
    assert.throws(()=>town.restore(dropped),/演化存档/u);
    const repeated=json({...isolated,isolation:[isolated.isolation![0],isolated.isolation![0]]});
    assert.throws(()=>town.restore({...saved,journal:saved.journal.map((r,i)=>i===cursor?{...r,payload:repeated}:r)}),/演化存档/u);
    for(const sim of [reopened,noBreak])through(sim,when+60*MINUTE);
    assert.deepEqual([latest(noBreak).status,persona(noBreak).length],["active",1]);
    assert.ok(choices(reopened.snapshot()).every(h=>h.atMs<when));
    const actual=predictions(reopened.snapshot(),d.transactionId).filter(r=>r.result==="counterexample");
    assert.deepEqual([actual.length,actual.at(-1)?.outcomeAfter?.at],[2,when]);
    await exportTrace("seed19-isolation.json",{fixture:"one natural interrupted meal, one controlled native external opportunity; realModelRequests=0",
      seed:19,when,activeAtSameTime,ignoredEarlyCue:tooSoon.snapshot(),after:reopened.snapshot(),noBreak:noBreak.snapshot(),saved,isolated,actual});
  });
});
