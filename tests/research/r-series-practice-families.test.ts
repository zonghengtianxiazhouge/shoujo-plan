import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../../src/app/town-session.ts";
import { commitPracticeChange,commitTownPractice,preparePracticeChange,prepareTownPractice } from "../../src/app/town-practice.ts";
import { townPracticeMethods } from "../../src/content/town/practice-methods.ts";
import type { EngineSnapshot,HistoryEntry } from "../../src/core/world.ts";
import { evaluatePractice } from "../../src/interaction/practice-candidate.ts";
import { practiceExclusion } from "../../src/interaction/practice-measure.ts";
import { readPracticeShadows } from "../../src/interaction/practice-shadow.ts";
import { bindRecollectionBranch } from "../../src/interaction/recollection.ts";
import { STATE } from "../../src/interaction/state.ts";
import type { InteractionState } from "../../src/interaction/types.ts";
import { MINUTE } from "../../src/life/types.ts";
import type { Fact } from "../../src/life/types.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readManualRecord,writeManualSave,writeRuntimeCache } from "../../src/storage/schemas.ts";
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

test("沙发休息用本人净体力；满精力的近邻不计为该假设的尝试，也不往旧记忆补写",()=>{
  const {t,e}=run(at(8));
  const result=evaluate(t,e.snapshot(),"lead","seatedRest");
  assert.ok(result.candidate&&result.candidate.evidence.length===4);
  assert.ok(result.candidate.evidence.every(r=>r.actual?.kind==="energy"&&r.actual.gain>=2&&!r.memory));
  assert.equal(evaluate(t,e.snapshot(),"rina","seatedRest").candidate,null);
  const pseudoFocus={actor:"lead",action:"rest",serial:42,phase:"start",place:"room",progress:0,
    practice:{kind:"energy",value:69,capacity:70}} as const;
  assert.equal(practiceExclusion(pseudoFocus,townPracticeMethods.seatedRest),"not-enough-energy-headroom");
  assert.equal(practiceExclusion({...pseudoFocus,practice:{kind:"energy",value:68,capacity:70}},townPracticeMethods.seatedRest),undefined);
  assert.deepEqual(evaluate(t,t.restore(readManualRecord(writeManualSave(e.snapshot(),line)).snapshot).snapshot(),"lead","seatedRest"),result);
  const legacy=officialTown(options);
  assert.throws(()=>prepareTownPractice(legacy,legacy.start(19),line,"lead","seatedRest","no-opt-in",at(8)),/没有绑定/u);
});

test("料理必须由同一人的同一灶上实际扣料和加成品，别次贮存与别人的食物不会帮它成功",()=>{
  const {t,e}=run(at(8)), original=e.snapshot(), actor="rina";
  const result=evaluate(t,original,actor,"basicMeal"), evidence=result.candidate?.evidence;
  assert.ok(evidence&&evidence.length===4);
  assert.ok(evidence.every(r=>r.actual?.kind==="meal"&&r.actual.consumed===1&&r.actual.produced===1));
  const root=evidence[0]!.root, serial=Number(root.split("/a-")[1]);
  const drop=(row:HistoryEntry)=>row.kind==="note"&&row.id==="life.resource"&&(row.payload as {actor:string}).actor===actor&&
    (row.payload as {serial:number}).serial===serial&&(row.payload as {resource:string}).resource==="packed-meal";
  const limited={...original,journal:original.journal.filter(row=>!drop(row))};
  const seen=evaluate(t,limited,actor,"basicMeal");
  assert.deepEqual(seen.attempts.find(a=>a.root===root)?.actual,{kind:"meal",consumed:1,produced:0});
  assert.deepEqual(seen.candidate?.counterEvidence,[{root,at:evidence[0]!.completed,reason:"below_measure"}]);
  assert.ok(!seen.candidate!.evidence.some(row=>row.root===root));
});

test("共同社交用一条共根而非两次练习；本人完成却未收到结算、以及只有一人实做均不升格",()=>{
  const {t,e}=run(at(11)), snapshot=e.snapshot(), actor="chinatsu";
  const reviewed=evaluate(t,snapshot,actor,"peerChat"), good=reviewed.candidate;
  assert.ok(good&&good.counterEvidence?.length===1);
  assert.equal(good.evidence.length,2);
  const r=good.evidence[0]!;
  assert.equal(r.actual?.kind,"joint");
  if(r.actual?.kind!=="joint")throw Error("missing proof");
  const id=r.actual.receipt;
  const who=evaluate(t,snapshot,"shiori","peerChat");
  assert.ok(who.attempts.some(a=>a.actual?.kind==="joint"&&a.actual.episodeRoot===r.root));
  assert.ok(!evaluate(t,snapshot,"lead","peerChat").attempts.some(a=>a.actual?.kind==="joint"&&a.actual.episodeRoot===r.root));
  const cut=snapshot.journal.findIndex(row=>row.id==="story.fact"&&(row.payload as {id:string}).id===id);
  const before=evaluate(t,snapshot,actor,"peerChat",cut,r.completed);
  assert.equal(before.attempts.find(a=>a.root===r.attempt)?.outcome,"unobserved");
  const from=(row:HistoryEntry):Fact=>row.payload as Fact;
  const began=snapshot.journal.find(row=>row.id==="life.action"&&from(row).phase==="start"&&actor+"/a-"+from(row).serial===r.attempt&&
    from(row).actor===actor)!;
  const missingPeer={...snapshot,journal:snapshot.journal.filter(row=>!(row.id==="life.action"&&from(row).origin===from(began).origin&&
    from(row).actor==="shiori"&&from(row).action==="r3-chat"&&from(row).phase==="complete"))};
  assert.equal(evaluate(t,missingPeer,actor,"peerChat").attempts.find(a=>a.root===r.attempt)?.outcome,"unobserved");
});

test("自然两人证据带反例一起入账；前瞻结果要等后来真正的共同回执",async()=>{
  const {t,e}=run(at(11)), actor="chinatsu", method="peerChat";
  let stored=writeRuntimeCache({snapshot:e.snapshot(),timeline:line,checkpointWallMs:0,offline:{mode:"program"}});
  const store={read:()=>stored,readAuthority:async()=>stored,async compareAndWrite(expected:string|null,next:string){assert.equal(expected,stored);stored=next;}};
  const draft=prepareTownPractice(t,e,line,actor,method,"paired-familiar",e.nowMs+MINUTE)!;
  const proposal=await commitTownPractice(t,store,draft,1);
  if(proposal.status!=="committed")assert.fail("candidate did not commit");
  const entry=preparePracticeChange(t,proposal.engine,line,actor,method,"shadow","real-prospective",e.nowMs+MINUTE);
  const opened=await commitPracticeChange(t,store,entry,2);
  if(opened.status!=="committed")assert.fail("shadow did not commit");
  const future=opened.engine;
  future.advanceVirtual(at(17,0)-future.nowMs);
  const record=readPracticeShadows(t.restore(future.snapshot()).snapshot());
  const both=record.records.filter(row=>row.result==="supports"&&row.actualMeasure?.kind==="joint");
  assert.equal(both.length,3);
  assert.ok(both.every(r=>r.forecast.actor===actor&&r.forecast.predictedBefore?.measure==="both-complete"&&
    r.outcomeAfter!.at>r.forecast.frozenContext.at));
  assert.equal(record.records.filter(row=>row.result==="counterexample").length,1);
});
