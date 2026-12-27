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

test("已入账评价先于表达；同键重试、冲突、表达失败与恢复不重复改心情或关系", async () => {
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
  assert.equal(first.status,"committed");
  if(first.status!=="committed") assert.fail();
  assert.equal(interactionView(e).turns["inbound-one"]!.receipt,null);
  const reopened=town.restore(readRuntimeCache(checkpoint).snapshot);
  const s=interactionView(reopened), turn=s.turns["inbound-one"]!, receipt=turn.receipt!;
  assert.equal(receipt.appraisal?.rules,experimentalAppraisal);
  assert.equal(receipt.appraisal?.dimensions.conflicting,true);
  assert.ok(receipt.moodChange<0 && receipt.trustChange<0);
  assert.match(fitRequest({defaults:mockSettings},packet(s,town.options,s.jobs["v-inbound-one"]!,reopened)).prompt,
    /听出了一点关心，也不喜欢被替自己决定/u);
  const again=(value=payload,branchId=branch)=>commitRSeries(store,town.restore,{...t,
    identity:{...t.identity,branchId},attemptId:"try-2",expiresAt:0},value,2,()=>assert.fail("不得重结算"));
  assert.deepEqual(await again(),{status:"replayed",receipt:first.receipt});
  assert.deepEqual(await again({scope:"past",items:[care]}),{status:"idempotency_conflict"});
  assert.deepEqual(await again(payload,branch+"0"),{status:"wrong_branch"});
  const expression={timeline:s.timeline,id:"v-inbound-one",task:"express"};
  command(reopened,WORK,{...expression,op:"claim",attempt:0,refs:[]});
  command(reopened,WORK,{...expression,op:"fail",attempt:1,error:"timeout"});
  assert.equal(interactionView(reopened).turns["inbound-one"]!.reply,null);
  command(reopened,WORK,{...expression,op:"retry",attempt:1});
  command(reopened,WORK,{...expression,op:"claim",attempt:1,refs:[]});
  command(reopened,WORK,{...expression,op:"result",attempt:2,mode:"model",value:{text:"我自己想一下。",refs:[]}});
  const after=interactionView(reopened);
  assert.deepEqual(after.turns["inbound-one"]!.receipt,receipt);
  assert.equal(after.trust.lead,s.trust.lead);
  assert.equal(reopened.historyBetween(0,reopened.nowMs,new Set([assessedEvent])).length,1);
  assert.equal(writes,1);
  assert.deepEqual(town.restore(readManualSave(writeManualSave(reopened.snapshot()))).snapshot(),reopened.snapshot());
});

test("只评价本人实际参与的根；重复观察、转述和回想不给第二次结算", () => {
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
  sendStoryInput(e,{op:"tell",request:"relay-test-notes",actor:"shiori",to:"chinatsu",observation:observed.id});
  assert.ok(storyView(e).observations.some(o=>o.observer==="chinatsu" && o.channel==="told" && o.source===observed.id));
  const precedent=e.historyBetween(0,e.nowMs,new Set([assessedEvent]));
  assert.equal(precedent.length,1);
  assert.match(JSON.stringify(precedent[0]!.payload),/"stream":"experience","actor":"shiori"/u);
  assert.deepEqual(e.attribute("life.person.shiori"),before);
  const s=interactionView(e);
  const project=(who:string)=>s.memories[who]!.filter(m=>m.source==="claim" && m.text.includes("读书笔记"))
    .map(m=>({ref:m.ref,text:m.text}));
  const shiori=project("shiori"), lead=project("lead");
  assert.ok(shiori.length>=2 && lead.length>=1);
  assert.deepEqual(experienceCues(s,"lead",lead,e,e.nowMs),[]);
  assert.deepEqual(experienceCues(s,"chinatsu",project("chinatsu"),e,e.nowMs),[]);
  const cues=experienceCues(s,"shiori",shiori,e,e.nowMs);
  assert.equal(cues.length,1);
  const compiled=fitRequest({defaults:mockSettings},{task:"daily",data:{evidence:shiori,experienceCues:cues}});
  assert.match(compiled.prompt,/当时觉得这件事不错/u);
  assert.match(compiled.system,/不是现在的心情/u);
  const cut=fitRequest({defaults:mockSettings},{task:"daily",data:{evidence:[],experienceCues:cues}});
  assert.doesNotMatch(cut.prompt,/experienceCues/u);
  const archived=readManualSave(writeManualSave(e.snapshot()));
  assert.deepEqual(town.restore(archived).snapshot(),e.snapshot());
  assert.throws(()=>town.restore({...archived,world:{...archived.world,ruleset:archived.world.ruleset.replace(/\.v2$/u,".v1")}}),
    /旧 R1 试验档.*不会自动补算/u);
  const missing={...archived,journal:archived.journal.map(h=>h.id===assessedEvent ? {...h,id:"test.unrelated-note"} : h)};
  assert.throws(()=>town.restore(readManualSave(writeManualSave(missing))),/本人评价与已入账证据不一致/u);
  const forged={...archived,journal:archived.journal.map(h=>h.id===assessedEvent && h.payload && typeof h.payload==="object" &&
    !Array.isArray(h.payload) ? {...h,payload:{...h.payload,actor:"lead"}} : h)};
  assert.throws(()=>town.restore(forged),/本人评价与已入账证据不一致/u);
  assert.equal(e.historyBetween(0,e.nowMs,new Set([assessedEvent])).length,1);
  assert.notEqual(evaluateExperience({magnitude:52,valence:1},{sensitive:80,selfReliant:25,goalRelevance:12}).importance,
    evaluateExperience({magnitude:52,valence:1},{sensitive:33,selfReliant:70,goalRelevance:0}).importance);
});

test("理解服务不可用时只留中性程序回执与失败状态，不把占位文字写成她的答话", async()=>{
  const town=officialTown({rSeriesAppraisal:true}), e=ready(town);
  command(e,BEGIN,{id:"failed-hearing",actor:"lead",input:text,choice:null});
  const tasks:string[]=[];
  const runner=new InteractionRunner(e,town.options,{defaults:mockSettings},{mock:{async respond(r){tasks.push(r.task);throw Error("离线夹具");}}},1,
    {contact:false,accepts:j=>j.owner==="failed-hearing"});
  try {await runner.run();} finally {runner.close();}
  const s=interactionView(e), t=s.turns["failed-hearing"]!;
  assert.deepEqual(tasks,["understand"]);
  assert.equal(t.reply,null);
  assert.equal(t.silence,undefined);
  assert.equal(t.receipt?.appraisal?.source,"unavailable");
  assert.equal(t.receipt?.moodChange,0);
  assert.equal(s.jobs["v-failed-hearing"]?.error,"unavailable");
});
