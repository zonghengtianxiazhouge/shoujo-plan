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

test("本人第一次实际完成只有一根；日记、当事人叙述和转述不把它克隆成成长候选",()=>{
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
  const source=storyView(e).observations.find(x=>x.tag===tag)!;
  sendStoryInput(e,{op:"tell",request:"repeat-the-reading-account",actor,to:"chinatsu",observation:source.id});
  through(e,nextVirtualMidnight(e.nowMs));
  const s=interactionView(e),job=s.jobs["d-"+actor+"-"+(Math.floor(e.nowMs/DAY_MS)-1)]!;
  const ref=first.attempts.find(x=>x.outcome==="supports")!.memory!;
  assert.ok(s.pages[job.id]!.frame.evidence.some(x=>x.ref===ref));
  const ticket={id:job.id,task:"daily",timeline:s.timeline};
  command(e,WORK,{...ticket,op:"claim",attempt:0,refs:[ref]});
  command(e,WORK,{...ticket,op:"result",attempt:1,mode:"model",value:{diary:"图书馆里抄下一段喜欢的文字。",refs:[ref],
    summaries:[{text:"在图书馆记了读书笔记",refs:[ref]}]}});
  assert.ok(interactionView(e).memories[actor]!.some(x=>x.source==="summary"));
  assert.ok(storyView(e).observations.some(x=>x.observer==="chinatsu"&&x.tag===tag&&x.channel==="told"));
  assert.deepEqual(review(t,e),first);
  assert.deepEqual(review(t,e,cut(e,"chinatsu")).attempts,[]);
});

test("另一天独立完成才提出候选；尚未完成不算反例，真实失败或达不到标准不能支持它",()=>{
  const t=town(),e=t.start(19),close=at(8,16,40);
  through(e,close-1);
  const before=cut(e), during=review(t,e);
  assert.ok(during.attempts.some(x=>x.outcome==="unobserved"));
  assert.equal(during.reason,"fewer_than_two_days");
  through(e,close);
  assert.deepEqual(review(t,e,{...before,at:close}),during);
  const after=review(t,e), proposed=after.candidate!;
  assert.equal(after.reason,"candidate");
  assert.equal(proposed.scope.actor,actor);
  assert.equal(proposed.scope.branch,line.id);
  assert.equal(proposed.method.place,"library");
  assert.equal(proposed.evidence.length,2);
  assert.equal(new Set(proposed.evidence.map(x=>x.root)).size,2);
  assert.equal(after.attempts.filter(x=>x.outcome==="supports").length,2);
  assert.ok(after.attempts.every(x=>x.outcome!=="supports"||x.workedMs===35*MINUTE));
  const saved=readManualRecord(writeManualSave(e.snapshot(),line));
  assert.deepEqual(review(t,t.restore(saved.snapshot)),after);
  assert.equal(review(t,e,cut(e,"lead")).candidate,null);
  assert.throws(()=>review(t,e,{...cut(e),branch:"life-"+"2".padStart(32,"0")}),/当前分支/u);
  assert.throws(()=>review(t,e,{...cut(e),journalCursor:e.historySize+1}),/日志游标/u);

  const below=review(t,e,cut(e),{...method,minWorkedMinutes:36});
  assert.equal(below.reason,"contrary_evidence");
  assert.equal(below.attempts.filter(x=>x.outcome==="below_measure").length,2);
  through(e,at(9,18,0));
  const failed=review(t,e), miss=failed.attempts.find(x=>x.outcome==="incomplete")!;
  assert.equal(failed.reason,"contrary_evidence");
  assert.equal(failed.candidate,null);
  assert.equal(miss.end?.phase,"fail");
  assert.equal(miss.end?.reason,"closed");
  const actual=e.historyBetween(miss.started,e.nowMs,new Set(["life.action"])).filter(row=>{
    const f=row.payload as Fact;
    return f.actor===actor&&f.action===method.action&&actor+"/a-"+f.serial===miss.root;
  });
  assert.deepEqual(actual.map(row=>(row.payload as Fact).phase),["start","fail"]);
  const original=e.snapshot();
  assert.deepEqual(review(t,e,proposed.scope),after);
  assert.deepEqual(e.snapshot(),original);
});

test("实际恢复只是一场练习的后段；停顿和在别处接着读不计入本地练习",()=>{
  const t=town(),e=t.start(19);
  through(e,at(13,14,8));
  const inBedroom={id:"read-in-room",action:"read",place:"room",minWorkedMinutes:33,withinMinutes:90};
  const own=review(t,e,cut(e,"lead"),inBedroom);
  const run=own.attempts.find(x=>x.root==="lead/a-220")!;
  const phases=e.historyBetween(run.started,e.nowMs,new Set(["life.action"]))
    .filter(row=>{const f=row.payload as Fact;return f.actor==="lead"&&f.serial===220;});
  assert.deepEqual(phases.map(row=>(row.payload as Fact).phase),["start","interrupt","resume","complete"]);
  assert.equal(run.workedMs,phases[1]!.atMs-phases[0]!.atMs);
  assert.ok(run.workedMs>=24*MINUTE&&run.workedMs<25*MINUTE);
  assert.equal(run.end?.phase,"complete");
  assert.equal(run.end?.place,"library");
  assert.equal(run.outcome,"below_measure");
  assert.equal(own.attempts.filter(x=>x.root===run.root).length,1);
});

test("候选以本人原根写进共用耐久检查点；错人、过时、失败和重复提交不改变世界",async()=>{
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
  const swapped={...draft,ticket:{...draft.ticket,identity:{...draft.ticket.identity,actorId:"lead"}}};
  await assert.rejects(commitTownPractice(t,store,swapped,272),/本人证据已不匹配/u);
  const late={...draft,ticket:{...draft.ticket,basedOn:{...draft.ticket.basedOn,journalCursor:e.historySize-1}}};
  assert.deepEqual(await commitTownPractice(t,store,late,272),{status:"stale"});
  refuse=true;
  await assert.rejects(commitTownPractice(t,store,draft,272),/write refused/u);
  assert.equal(authority,original);
  refuse=false;
  const committed=await commitTownPractice(t,store,draft,272);
  assert.equal(committed.status,"committed");
  if(committed.status!=="committed")assert.fail("candidate did not commit");
  const saved=readRuntimeCache(authority);
  assert.deepEqual(saved.snapshot.world,before.world);
  assert.deepEqual(saved.snapshot.clock,before.clock);
  assert.deepEqual(saved.snapshot.journal.slice(0,before.journal.length),before.journal);
  assert.deepEqual(e.snapshot(),before);
  assert.deepEqual(t.restore(saved.snapshot).snapshot(),saved.snapshot);
  assert.equal(saved.offline?.mode,"program");
  assert.deepEqual(saved.snapshot.journal.filter(row=>row.id===RECEIPT).map(row=>row.payload),[committed.receipt]);
  const retry={...draft,ticket:{...draft.ticket,attemptId:"reopen-same-candidate"}};
  const reopened=t.restore(saved.snapshot);
  through(reopened,at(9,18,0));
  local=authority=writeRuntimeCache({...saved,snapshot:reopened.snapshot()});
  assert.equal(prepareTownPractice(t,reopened,line,actor,"libraryNotes","seen-closure",reopened.nowMs+MINUTE),null);
  assert.deepEqual(await commitTownPractice(t,store,retry,273),{status:"replayed",receipt:committed.receipt});
  authority=writeRuntimeCache({...readRuntimeCache(local),timeline:{id:"life-"+"2".padStart(32,"0"),parent:line.id,forkAt:reopened.nowMs}});
  assert.deepEqual(await commitTownPractice(t,store,retry,274),{status:"wrong_branch"});
  assert.equal(writes,1);
  assert.throws(()=>town().restore(saved.snapshot),/从相应试验入口打开/u);
});
