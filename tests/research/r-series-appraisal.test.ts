import {knownBy} from "../../src/story/ledger.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { commitRSeries, registerRSeriesReceipts } from "../../src/adapters/r-series-commit.ts";
import type { BoundTicket } from "../../src/adapters/r-series-commit.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { assessedEvent, evaluateExperience, experienceCues } from "../../src/interaction/lived-appraisal.ts";
import { experimentalAppraisal } from "../../src/interaction/appraisal.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, interactionView, WORK } from "../../src/interaction/state.ts";
import { packet } from "../../src/interaction/work.ts";
import { fitRequest, mockSettings } from "../../src/model/tasks.ts";
import { readManualSave, readRuntimeCache, writeManualSave, writeRuntimeCache } from "../../src/storage/schemas.ts";
import { publishWorldFact, sendStoryInput, storyView } from "../../src/story/runtime.ts";

const text="你辛苦了。你必须按我说的来。";
const care={kind:"care",quote:"你辛苦了"}, dictate={kind:"request",quote:"你必须按我说的来"};
const payload={scope:"personal",items:[care,dictate]};
const ready=(town:ReturnType<typeof officialTown>)=>{const e=town.start(19);e.advanceVirtual(60*60_000);return e;};

async function receive(){
  const town=officialTown({rSeriesAppraisal:true});
  registerRSeriesReceipts(town.registry);
  const e=ready(town);
  command(e,BEGIN,{id:"inbound-one",actor:"lead",input:text,choice:null});
  const hearing={timeline:interactionView(e).timeline,id:"u-inbound-one",task:"understand"};
  command(e,WORK,{...hearing,op:"claim",attempt:0,refs:[]});
  const branch="life-00000000000000000000000000000009";
  let checkpoint=writeRuntimeCache({checkpointWallMs:0,timeline:{id:branch,parent:null,forkAt:null},snapshot:e.snapshot()}), writes=0;
  const store={read:()=>checkpoint,readAuthority:async()=>checkpoint,async compareAndWrite(expected:string|null,next:string){
    assert.equal(checkpoint,expected);writes++;checkpoint=next;
  }};
  const t:BoundTicket={identity:{branchId:branch,actorId:"lead",sourceId:"inbound-one",effect:"inbound-appraisal"},
    attemptId:"try-1",expiresAt:e.nowMs+1,basedOn:{virtualTime:e.nowMs,journalCursor:e.historySize}};
  const first=await commitRSeries(store,town.restore,t,payload,1,(staged,c)=>{
    command(staged,WORK,{...hearing,op:"result",attempt:1,mode:"model",value:c});
    const receipt=interactionView(staged).turns["inbound-one"]!.receipt!;
    return {mood:receipt.moodChange,trust:receipt.trustChange};
  });
  const repeat=(value=payload,branchId=branch)=>commitRSeries(store,town.restore,{...t,
    identity:{...t.identity,branchId},attemptId:"try-2",expiresAt:0},value,2,()=>assert.fail("不得重结算"));
  return {town,e,first,repeat,reopen:()=>town.restore(readRuntimeCache(checkpoint).snapshot),writes:()=>writes};
}

test("一份混合感受先写进分支，随后核验重放和独立表达重试",async()=>{
  const {town,e,first,repeat,reopen,writes}=await receive();
  assert.ok(first.status==="committed");
  assert.equal(interactionView(e).turns["inbound-one"]!.receipt,null);
  const live=reopen(),state=interactionView(live);
  const receipt=state.turns["inbound-one"]!.receipt!;
  assert.equal(receipt.appraisal?.rules,experimentalAppraisal);
  assert.ok(receipt.appraisal?.dimensions.conflicting&&receipt.moodChange<0&&receipt.trustChange<0);
  const id="v-inbound-one";
  const meaning=fitRequest({defaults:mockSettings},packet(state,town.options,state.jobs[id]!,live));
  assert.match(meaning.prompt,/听出了一点关心，也不喜欢被替自己决定/);
  assert.deepEqual(await repeat(),{status:"replayed",receipt:first.receipt});
  assert.deepEqual(await repeat({scope:"past",items:[care]}),{status:"idempotency_conflict"});
  assert.deepEqual(await repeat(payload,"life-00000000000000000000000000000010"),{status:"wrong_branch"});
  assert.equal(writes(),1);
  const handle={timeline:state.timeline,id,task:"express"};
  for(const attempt of [0,1]){
    if(attempt)command(live,WORK,{...handle,op:"retry",attempt});
    command(live,WORK,{...handle,op:"claim",attempt,refs:[]});
    if(attempt===0)command(live,WORK,{...handle,op:"fail",attempt:1,error:"timeout"});
    else command(live,WORK,{...handle,op:"result",attempt:2,mode:"model",value:{text:"我自己想一下。",refs:[]}});
    const after=interactionView(live);
    if(!attempt)assert.equal(after.turns["inbound-one"]!.reply,null);
    assert.deepEqual(after.turns["inbound-one"]!.receipt,receipt);
    assert.equal(after.trust.lead,state.trust.lead);
    assert.equal(live.historyBetween(0,live.nowMs,new Set([assessedEvent])).length,1);
  }
  assert.deepEqual(town.restore(readManualSave(writeManualSave(live.snapshot()))).snapshot(),live.snapshot());
});

function sharedNotes(){
  const town=officialTown({rSeriesAppraisal:true}), life=town.config.life;
  town.registry.registerBehavior({id:"test.peer-story",run(ctx){
    publishWorldFact(ctx,life,{tag:"shared-notes",actors:["lead","shiori"],place:null,data:null,importance:3,observations:[
      {actor:"shiori",tag:"shared-notes",channel:"experienced"},
      {actor:"shiori",tag:"shared-notes",channel:"experienced"},
      {actor:"lead",tag:"shared-notes",channel:"notified"},
    ]},(target,story,first)=>town.bridge.observed(target,life,story,first));
  }});
  const e=ready(town);
  const before=e.attribute("life.person.shiori");
  e.runBehavior("test.peer-story",null);
  const observed=storyView(e).observations.find(o=>o.observer==="shiori" && o.tag==="shared-notes")!;
  const ref=knownBy(storyView(e),"shiori",e.nowMs).find(o=>o.tag===observed.tag)!;
  sendStoryInput(e,{op:"tell",request:"relay-test-notes",actor:"shiori",to:"chinatsu",observation:ref.id});
  assert.ok(storyView(e).observations.some(o=>o.observer==="chinatsu"&&o.channel==="told"&&o.source===observed.id));
  assert.deepEqual(e.attribute("life.person.shiori"),before);
  return {town,e};
}

test("亲历两次记录同一根，只评一次；被通知和转述者都不继承感受",()=>{
  const {e}=sharedNotes(),s=interactionView(e);
  const events=e.historyBetween(0,e.nowMs,new Set([assessedEvent]));
  assert.equal(events.length,1);
  assert.match(JSON.stringify(events[0]!.payload),/"stream":"experience","actor":"shiori"/);
  for(const [actor,min] of [["shiori",2],["lead",1],["chinatsu",0]] as const){
    const evidence=s.memories[actor]!.filter(m=>m.source==="claim"&&m.text.includes("读书笔记")).map(({ref,text})=>({ref,text}));
    assert.ok(evidence.length>=min);
    const cues=experienceCues(s,actor,evidence,e,e.nowMs);
    assert.equal(cues.length,actor==="shiori"?1:0);
    if(!cues.length)continue;
    const render=(keep:boolean)=>fitRequest({defaults:mockSettings},{task:"daily",data:{evidence:keep?evidence:[],experienceCues:cues}});
    assert.match(render(true).prompt,/当时觉得这件事不错/);
    assert.match(render(true).system,/不是现在的心情/);
    assert.doesNotMatch(render(false).prompt,/experienceCues/);
  }
  const sizes=[{sensitive:80,selfReliant:25,goalRelevance:12},{sensitive:33,selfReliant:70,goalRelevance:0}]
    .map(input=>evaluateExperience({magnitude:52,valence:1},input).importance);
  assert.notEqual(sizes[0],sizes[1]);
});

test("读回逐项重核本人评价：拒绝缺回执和借用他人评价",()=>{
  const {town,e}=sharedNotes();
  const manual=()=>readManualSave(writeManualSave(e.snapshot()));
  assert.deepEqual(town.restore(manual()).snapshot(),e.snapshot());
  for(const mode of ["missing","swapped"]){
    const edited=manual();
    const event=edited.journal.find(row=>row.id===assessedEvent)!;
    const journal=edited.journal.map(row=>row!==event?row:mode==="missing"
      ? {...row,id:"test.unrelated-note"}
      : {...row,payload:{...row.payload as {actor:string},actor:"lead"}});
    assert.throws(()=>town.restore({...edited,journal}),/本人评价与已入账证据不一致/);
  }
});

test("理解失败不产生答话或沉默决定",async()=>{
  const town=officialTown({rSeriesAppraisal:true}), e=ready(town);
  command(e,BEGIN,{id:"failed-hearing",actor:"lead",input:text,choice:null});
  const tasks:string[]=[];
  const runner=new InteractionRunner(e,town.options,{defaults:mockSettings},{mock:{async respond(r){tasks.push(r.task);throw Error("离线夹具");}}},1,
    {contact:false,accepts:j=>j.owner==="failed-hearing"});
  try {await runner.run();} finally {runner.close();}
  const {turns,jobs}=interactionView(e);
  const {reply,silence,receipt}=turns["failed-hearing"]!;
  assert.deepEqual(tasks,["understand"]);
  assert.deepEqual([reply,silence,receipt?.appraisal?.source,receipt?.moodChange,jobs["v-failed-hearing"]?.error],
    [null,undefined,"unavailable",0,"unavailable"]);
});
