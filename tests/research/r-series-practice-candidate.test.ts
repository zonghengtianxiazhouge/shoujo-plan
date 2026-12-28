import assert from "node:assert/strict";
import test from "node:test";
import { RECEIPT } from "../../src/adapters/r-series-commit.ts";
import { commitTownPractice,prepareTownPractice } from "../../src/app/town-practice.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { townPracticeMethods } from "../../src/content/town/practice-methods.ts";
import { DAY_MS,nextVirtualMidnight } from "../../src/core/clock.ts";
import type { SimulationEngine } from "../../src/core/engine.ts";
import { evaluatePractice } from "../../src/interaction/practice-candidate.ts";
import type { PracticeMethod } from "../../src/interaction/practice-candidate.ts";
import { command } from "../../src/interaction/runtime.ts";
import { WORK,interactionView } from "../../src/interaction/state.ts";
import { MINUTE } from "../../src/life/types.ts";
import type { Fact } from "../../src/life/types.ts";
import { localLifeMechanisms } from "../../src/r3/local-life.ts";
import { readManualRecord,readRuntimeCache,writeManualSave,writeRuntimeCache } from "../../src/storage/schemas.ts";
import { publishWorldFact,sendStoryInput,storyView } from "../../src/story/runtime.ts";

const town=()=>officialTown({rSeriesLife:localLifeMechanisms,rSeriesContext:{recentTurns:30}});
const method=townPracticeMethods.libraryNotes, actor="shiori";
const line={id:"life-"+"1".padStart(32,"0"),parent:null,forkAt:null};
const at=(day:number,hour:number,minute:number)=>Date.UTC(2026,11,day,hour,minute);
const through=(e:SimulationEngine,time:number)=>e.advanceVirtual(time-e.nowMs);
const cut=(engine:SimulationEngine,who=actor)=>({actor:who,at:engine.nowMs,branch:line.id,journalCursor:engine.historySize,
  observationCursor:storyView(engine).nextObservation,memoryCursor:interactionView(engine).memories[who]!.length});
type Town=ReturnType<typeof town>;
const review=(t:Town,e:SimulationEngine,scope=cut(e),registered:PracticeMethod=method)=>
  evaluatePractice({snapshot:e.snapshot(),timeline:line},scope,t.config.life,t.options,registered);

import {knownBy} from "../../src/story/ledger.ts";

test("读书记录被重复提及，转述与日记摘要不再给本人或旁人计一次练习",()=>{
  const t=town(),life=t.config.life, tag="practice-reading-account";
  t.options.claims[tag]="图书馆的阅读笔记";
  t.registry.registerBehavior({id:"test.reading-account",run(ctx){
    publishWorldFact(ctx,life,{tag,actors:[actor],place:"library",importance:4,data:null,observations:[{actor,tag,channel:"experienced"}]},
      (c,f,o)=>t.bridge.observed(c,life,f,o));
  }});
  const e=t.start(19);
  through(e,at(7,16,57));
  const first=review(t,e);
  assert.equal(first.candidate,null);
  assert.equal(first.attempts.filter(x=>x.outcome==="supports").length,1);
  e.runBehavior("test.reading-account",null);
  const heard=knownBy(storyView(e),actor,e.nowMs).find(o=>o.tag===tag)!;
  sendStoryInput(e,{op:"tell",request:"repeat-the-reading-account",actor,to:"chinatsu",observation:heard.id});
  assert.deepEqual(review(t,e),first);
  through(e,nextVirtualMidnight(e.nowMs));
  const s=interactionView(e),job=s.jobs["d-"+actor+"-"+(Math.floor(e.nowMs/DAY_MS)-1)]!;
  const ref=first.attempts.find(x=>x.outcome==="supports")!.memory!;
  assert.ok(s.pages[job.id]!.frame.evidence.some(x=>x.ref===ref));
  const ticket={id:job.id,task:"daily",timeline:s.timeline};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[ref]});
  command(e,WORK,{...ticket,op:"result",attempt:1,mode:"model",value:{diary:"图书馆里抄下一段喜欢的文字。",refs:[ref],
    summaries:[{text:"在图书馆记了读书笔记",refs:[ref]}]}});
  const reopened=t.restore(readManualRecord(writeManualSave(e.snapshot(),line)).snapshot);
  assert.ok(interactionView(reopened).memories[actor]!.some(m=>m.source==="summary"));
  assert.ok(knownBy(storyView(reopened),"chinatsu",reopened.nowMs).some(o=>o.tag===tag&&o.channel==="told"));
  assert.deepEqual(review(t,reopened),first);
  assert.deepEqual(review(t,reopened,cut(reopened,"chinatsu")).attempts,[]);
});

test("第二次完成前后 1ms：只把不同天独立的根计入候选",()=>{
  const t=town(),e=t.start(19),end=at(8,16,40);
  through(e,end-1);
  const cursor=cut(e),pending=review(t,e);
  assert.ok(pending.attempts.some(a=>a.outcome==="unobserved"));
  assert.equal(pending.reason,"fewer_than_two_days");
  through(e,end);
  assert.deepEqual(review(t,e,{...cursor,at:end}),pending);
  const report=review(t,e),c=report.candidate!;
  assert.deepEqual([report.reason,c.scope.actor,c.scope.branch,c.method.place],["candidate",actor,line.id,"library"]);
  assert.equal(c.evidence.length,2);
  assert.equal(new Set(c.evidence.map(a=>a.root)).size,2);
  const support=report.attempts.filter(a=>a.outcome==="supports");
  assert.deepEqual(support.map(a=>a.workedMs),[35*MINUTE,35*MINUTE]);
  const restored=t.restore(readManualRecord(writeManualSave(e.snapshot(),line)).snapshot);
  assert.deepEqual(review(t,restored),report);
  assert.equal(review(t,e,cut(e,"lead")).candidate,null);
  assert.throws(()=>review(t,e,{...cut(e),branch:"life-"+"2".repeat(32)}),/当前分支/);
  assert.throws(()=>review(t,e,{...cut(e),journalCursor:e.historySize+1}),/日志游标/);
  const strict=review(t,e,cut(e),{...method,minWorkedMinutes:36});
  assert.equal(strict.reason,"contrary_evidence");
  assert.equal(strict.attempts.filter(a=>a.outcome==="below_measure").length,2);

  through(e,at(9,18,0));
  const later=review(t,e),failure=later.attempts.find(x=>x.outcome==="incomplete")!;
  assert.deepEqual([later.reason,later.candidate,failure.end?.phase,failure.end?.reason],["contrary_evidence",null,"fail","closed"]);
  const phases=e.historyBetween(failure.started,e.nowMs,new Set(["life.action"])).map(row=>row.payload as Fact)
    .filter(f=>f.actor===actor&&f.action===method.action&&actor+"/a-"+f.serial===failure.root).map(f=>f.phase);
  assert.deepEqual(phases,["start","fail"]);
  const unchanged=e.snapshot();
  assert.deepEqual(review(t,e,c.scope),report);
  assert.deepEqual(e.snapshot(),unchanged);
});

test("卧室阅读恢复到图书馆：同一根只有前段在目标地点，暂停不计时",()=>{
  const t=town(),e=t.start(19);
  through(e,at(13,14,8));
  const inBedroom={id:"read-in-room",action:"read",place:"room",minWorkedMinutes:33,withinMinutes:90};
  const own=review(t,e,cut(e,"lead"),inBedroom);
  const records=own.attempts.filter(a=>a.root==="lead/a-220");
  assert.equal(records.length,1);
  const run=records[0]!;
  const phases=e.historyBetween(run.started,e.nowMs,new Set(["life.action"]))
    .map(row=>({time:row.atMs,f:row.payload as Fact})).filter(({f})=>f.actor==="lead"&&f.serial===220);
  assert.deepEqual(phases.map(p=>p.f.phase),["start","interrupt","resume","complete"]);
  assert.equal(run.workedMs,phases[1]!.time-phases[0]!.time);
  assert.equal(Math.floor(run.workedMs/MINUTE),24);
  assert.deepEqual([run.end?.phase,run.end?.place,run.outcome],["complete","library","below_measure"]);
});

test("登记候选：错人、过时、写失败不应改变现场；读档、换分支不重复提交",async()=>{
  const t=officialTown({rSeriesLife:localLifeMechanisms,rSeriesContext:{recentTurns:30},rSeriesPractice:true}), e=t.start(19);
  through(e,at(7,16,57));
  assert.equal(prepareTownPractice(t,e,line,actor,"libraryNotes","first-practice",e.nowMs+MINUTE),null);
  through(e,at(8,16,40));
  const before=e.snapshot(), draft=prepareTownPractice(t,e,line,actor,"libraryNotes","registered-trial",e.nowMs+MINUTE)!;
  const original=writeRuntimeCache({snapshot:before,timeline:line,checkpointWallMs:271,offline:{mode:"program"}});
  let local=original, authority=original, writes=0, refuse=false;
  const store={read:()=>local,readAuthority:async()=>authority,async compareAndWrite(expected:string|null,next:string){
    assert.equal(expected,authority);
    if(refuse)throw Error("write refused");
    writes++; local=authority=next;
  }};
  const submit=(ticket=draft.ticket,wall=272)=>commitTownPractice(t,store,{...draft,ticket},wall);
  const ticket=draft.ticket;
  await assert.rejects(submit({...ticket,identity:{...ticket.identity,actorId:"lead"}}),/本人证据已不匹配/);
  assert.equal((await submit({...ticket,basedOn:{...ticket.basedOn,journalCursor:e.historySize-1}})).status,"stale");
  refuse=true;
  await assert.rejects(submit(),/write refused/);
  assert.deepEqual([authority,local,writes],[original,original,0]);
  refuse=false;
  const answer=await submit();
  assert.ok(answer.status==="committed");
  const saved=readRuntimeCache(authority),snap=saved.snapshot;
  assert.deepEqual({...snap,journal:snap.journal.slice(0,before.journal.length)},before);
  assert.deepEqual(e.snapshot(),before);
  const reopened=t.restore(snap);
  assert.deepEqual(reopened.snapshot(),snap);
  assert.equal(saved.offline?.mode,"program");
  assert.deepEqual(snap.journal.filter(h=>h.id===RECEIPT).map(h=>h.payload),[answer.receipt]);
  through(reopened,at(9,18,0));
  local=authority=writeRuntimeCache({...saved,snapshot:reopened.snapshot()});
  assert.equal(prepareTownPractice(t,reopened,line,actor,"libraryNotes","after-failure",reopened.nowMs+MINUTE),null);
  const retry={...ticket,attemptId:"reopen-same-candidate"};
  assert.deepEqual(await submit(retry,273),{status:"replayed",receipt:answer.receipt});
  authority=writeRuntimeCache({...readRuntimeCache(local),timeline:{id:"life-"+"2".repeat(32),parent:line.id,forkAt:reopened.nowMs}});
  assert.equal((await submit(retry,274)).status,"wrong_branch");
  assert.equal(writes,1);
  assert.throws(()=>town().restore(saved.snapshot),/存档/);
});
