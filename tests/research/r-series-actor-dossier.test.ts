import assert from "node:assert/strict";
import test from "node:test";
import { InteractionRunner } from "../../src/adapters/interaction-runner.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { DAY_MS } from "../../src/core/clock.ts";
import { mioAuthorCard, mioBaseHelpBelief, mioExactPrivateLine, mioReviewedHelpBelief } from "../../src/content/town/mio-narrative-text.ts";
import { personaTaskView } from "../../src/interaction/actor-dossier.ts";
import type { PersonaOutlet } from "../../src/interaction/actor-dossier.ts";
import { MIO_REVIEW } from "../../src/interaction/mio-narrative-review.ts";
import { command } from "../../src/interaction/runtime.ts";
import { BEGIN, interactionView, WORK } from "../../src/interaction/state.ts";
import { packet } from "../../src/interaction/work.ts";
import { ContextInsufficient, fitRequest, mockSettings } from "../../src/model/tasks.ts";
import type { TaskRequest } from "../../src/model/tasks.ts";
import type { Task } from "../../src/model/language.ts";
import { townInteractionMock } from "../../src/model/town-mock.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";
import { publishWorldFact, storyView } from "../../src/story/runtime.ts";

const large={...mockSettings,inputBudget:64_000}; // Deterministic test port, not a provider capability.
const taskKinds=["dialogue","proactive_social","diary","reflection"] as const satisfies readonly PersonaOutlet[];
const phrases={known:"你和千夏见过面，聊过以前没说完的话。",later:"你和千夏后来又在约好的地方见过面。"};


function dossier(rSeriesAppraisal:boolean){
  const town=officialTown({rSeriesContext:{recentTurns:30},rSeriesPersona:true,rSeriesAppraisal});
  const life=town.config.life;
  // Authorized fixture producer uses the same observed-world/role ledger as
  // the game. It cannot change an author's words or directly set beliefs.
  town.registry.registerBehavior({id:"test.dossier-fact",run(ctx,value){
    assert.equal(typeof value,"string");
    const tag=String(value), views=tag==="shared-notes"?["shiori"]:["lead"];
    const actors=tag.startsWith("friend-")?["lead","chinatsu"]:
      tag==="shared-notes"?["lead","shiori"]:["lead"];
    publishWorldFact(ctx,life,{tag,actors,place:null,data:null,importance:3,
      observations:views.map(actor=>({actor,tag,channel:"experienced" as const}))},
      (target,story,first)=>town.bridge.observed(target,life,story,first));
  }});
  let engine=town.start(19);
  const emit=(tag:string)=>engine.runBehavior("test.dossier-fact",tag);
  engine.advanceVirtual(60*60_000);
  emit("study-help"); emit("study-tutor-return"); emit("friend-heard"); emit("shared-notes");
  const outgoing:TaskRequest[]=[];
  const work=async (filter:Task,owner?:string,budget=large) => {
    const runner=new InteractionRunner(engine,town.options,{defaults:budget},{mock:{async respond(r){
      if (r.task==="understand") return {text:'{"scope":"personal","items":[]}'};
      outgoing.push(r);
      if (r.task==="express") return {text:'{"say":"就这样吧。","refs":[]}'};
      if (r.task==="daily") return {text:'{"diary":"照常过完了一天。","refs":[],"summaries":[],"goal":null}'};
      return townInteractionMock.respond(r);
    }}},1,{contact:false,accepts:j=>(j.task===filter || filter==="express"&&j.task==="understand") && (!owner || j.owner===owner)});
    try {await runner.run();} finally {runner.close();}
  };

  return {
    town,outgoing,emit,work,get engine(){return engine;},
    reopen(){engine=town.restore(readManualSave(writeManualSave(engine.snapshot())));},
    request(id:string,budget=large){
      const state=interactionView(engine);
      return fitRequest({defaults:budget},packet(state,town.options,state.jobs[id]!,engine));
    }
  };
}

for(const appraisal of [false,true])test("人物卡按用途投影、按截止时刻冻结；本人评价开关："+appraisal,async t=>{
  const scene=dossier(appraisal);
  const {town,outgoing,emit,work,request}=scene;
  let engine=scene.engine;
  const incomplete=engine.snapshot();
  delete incomplete.world.attributes["mio.narrative-review.state"];
  assert.throws(()=>town.restore(incomplete));
  const speak=async(id:string,input:string)=>{
    command(engine,BEGIN,{id,actor:"lead",input,choice:null});
    await work("express",id);
    const delivered=outgoing.at(-1)!;
    assert.equal(delivered.personaAudit?.outlet,"dialogue");
    assert.ok(delivered.personaAudit?.inputHash);
    return delivered;
  };
  await t.test("来话保留在请求中，不能写进作者正文",async()=>{
    const entry=await speak("initial",mioExactPrivateLine);
    const {turns,since}=interactionView(engine);
    const f=turns.initial!.frame!;
    const views=taskKinds.map(kind=>personaTaskView(town.options,f,f.profile,f.evidence,kind,since));
    assert.equal(new Set(views.map(v=>v.viewHash)).size,4);
    for(const v of views){
      assert.equal(v.source.author,"mio-author.v1");
      assert.equal(v.source.belief,"mio-help.base.v1");
      assert.equal(v.author,views[0]!.author);
    }
    for(const required of ["# 朝仓澪｜完整角色卡 V1.0",mioAuthorCard.split("\n").slice(-5).join("\n"),phrases.known])
      assert.ok(entry.system.includes(required));
    for(const forbidden of ["交换过读书笔记",mioExactPrivateLine])assert.ok(!entry.system.includes(forbidden));
    assert.equal(JSON.parse(entry.prompt).input,mioExactPrivateLine);
    if(appraisal)assert.ok(engine.historyTail(50).some(h=>h.id==="r-series.event-assessed"));
    assert.throws(()=>request("v-initial",mockSettings),ContextInsufficient);
  });
  const day=Math.floor(engine.nowMs/DAY_MS),cutoff=(day+1)*DAY_MS-1;
  engine.advanceVirtual(cutoff-engine.nowMs);
  emit("friend-returned");
  const observed=storyView(engine).observations.filter(o=>o.observer==="lead");
  assert.equal(observed.filter(o=>o.tag==="friend-returned").at(-1)?.at,cutoff);
  engine.advanceVirtual(1);
  const ids=observed.filter(o=>["study-help","study-tutor-return"].includes(o.tag)).map(o=>o.id);
  assert.equal(ids.length,2);
  const approve=(evidence:string[])=>command(engine,MIO_REVIEW,{evidence,reason:"经历两次以后重新考虑求助"});
  assert.throws(()=>approve([ids[0]!,ids[0]!]),/两项/);
  approve(ids);
  const id="d-lead-"+day;
  const bad=readManualSave(writeManualSave(engine.snapshot()));
  const world=bad.world.attributes["interaction.world"] as unknown as ReturnType<typeof interactionView>;
  world.pages[id]!.frame.dossier!.beliefVersion="mio-help.approved.v1";
  assert.throws(()=>town.restore(bad),/冻结记录不一致/);
  scene.reopen();engine=scene.engine;
  const diary=request(id);
  await t.test("批准前日记不偷看同毫秒的后来事实，诗织的请求不借用澪",async()=>{
    const audit=diary.personaAudit!;
    assert.equal(audit.cutoff,cutoff);
    assert.equal(audit.beliefVersion,"mio-help.base.v1");
    assert.ok(audit.reflectionHash && diary.system.includes(mioBaseHelpBelief));
    assert.ok(!diary.system.includes(mioReviewedHelpBelief)&&!diary.system.includes(phrases.later));
    assert.doesNotMatch(diary.prompt,/又在约好的地方/);
    const peer=request("d-shiori-"+day);
    assert.match(peer.system,/你是小林诗织/);
    assert.doesNotMatch(peer.system,/完整角色卡 V1.0|草莓牛奶|日后答疑/);
    assert.match(peer.prompt,/你认识澪，你们偶尔说几句话/);
    const count=outgoing.length;
    await work("daily",id,mockSettings);
    const {pages,jobs,timeline}=interactionView(engine);
    assert.deepEqual([outgoing.length,pages[id]!.result,jobs[id]!.error],[count,null,"context_insufficient"]);
    command(engine,WORK,{op:"retry",id,task:"daily",timeline,attempt:jobs[id]!.attempt});
    await work("daily",id);
    const page=interactionView(engine).pages[id]!;
    assert.deepEqual([page.result?.diary,page.result?.summaries.length],["照常过完了一天。",0]);
    assert.equal(request(id).personaAudit?.inputHash,audit.inputHash);
    assert.equal(page.frame.dossier!.beliefVersion,audit.beliefVersion);
    assert.ok(engine.historyTail(50).some(h=>h.id==="r-series.persona-view"));
  });
  engine.advanceVirtual(19*60*60_000);
  const latest=await speak("after","我刚才在想答疑的事。");
  assert.equal(latest.personaAudit?.authorVersion,diary.personaAudit?.authorVersion);
  assert.equal(latest.personaAudit?.beliefVersion,"mio-help.approved.v1");
  assert.ok(latest.system.includes(mioReviewedHelpBelief)&&latest.system.includes(phrases.later));
  assert.ok(!latest.system.includes(mioBaseHelpBelief));
  scene.reopen();
  assert.deepEqual(scene.engine.snapshot(),engine.snapshot());
});
