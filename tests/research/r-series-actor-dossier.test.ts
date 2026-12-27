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

for (const rSeriesAppraisal of [false,true]) test(`四个用途和日末冻结共用一份作者正文（${rSeriesAppraisal?"接入本人评价":"单独人格档案"}）`, async () => {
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

  command(engine,BEGIN,{id:"before-approval",actor:"lead",input:mioExactPrivateLine,choice:null});
  await work("express","before-approval");
  let s=interactionView(engine);
  const before=s.turns["before-approval"]!.frame!;
  const order=taskKinds.map(outlet=>personaTaskView(town.options,before,before.profile,before.evidence,outlet,s.since));
  assert.deepEqual([...new Set(order.map(v=>v.source.author))],["mio-author.v1"]);
  assert.equal(new Set(order.map(v=>v.author)).size,1);
  assert.equal(new Set(order.map(v=>v.viewHash)).size,4);
  assert.equal(order[0]!.source.belief,"mio-help.base.v1");
  assert.match(outgoing[0]!.system,/# 朝仓澪｜完整角色卡 V1.0/u);
  assert.ok(outgoing[0]!.system.includes(mioAuthorCard.split("\n").slice(-5).join("\n")));
  assert.ok(outgoing[0]!.system.includes(phrases.known));
  assert.ok(!outgoing[0]!.system.includes("交换过读书笔记"));
  assert.ok(!outgoing[0]!.system.includes(mioExactPrivateLine));
  assert.equal(JSON.parse(outgoing[0]!.prompt).input,mioExactPrivateLine);
  assert.equal(outgoing[0]!.personaAudit?.outlet,"dialogue");
  assert.ok(outgoing[0]!.personaAudit?.inputHash);
  if (rSeriesAppraisal) assert.ok(engine.historyTail(50).some(h=>h.id==="r-series.event-assessed"));
  const natural=packet(s,town.options,s.jobs["v-before-approval"]!,engine);
  assert.throws(()=>fitRequest({defaults:mockSettings},natural),e=>e instanceof ContextInsufficient);

  const day=Math.floor(engine.nowMs/DAY_MS), cutoff=(day+1)*DAY_MS-1;
  engine.advanceVirtual(cutoff-engine.nowMs);
  emit("friend-returned"); // Same millisecond, after the cutoff event.
  const fact=storyView(engine).observations.filter(o=>o.observer==="lead"&&o.tag==="friend-returned").at(-1)!;
  assert.equal(fact.at,cutoff);
  engine.advanceVirtual(1);
  const ids=storyView(engine).observations.filter(o=>o.observer==="lead" && ["study-help","study-tutor-return"].includes(o.tag)).map(o=>o.id);
  assert.equal(ids.length,2);
  assert.throws(()=>command(engine,MIO_REVIEW,{evidence:[ids[0]!,ids[0]!],reason:"同一根不能重复批准"}),/两项/u);
  command(engine,MIO_REVIEW,{evidence:ids,reason:"夹具：两项不同的本人经历后批准局部求助信念"});
  const dayId=`d-lead-${day}`;
  const shioriId=`d-shiori-${day}`;
  const saved=readManualSave(writeManualSave(engine.snapshot()));
  const corrupted=structuredClone(saved);
  (corrupted.world.attributes["interaction.world"] as unknown as ReturnType<typeof interactionView>).pages[dayId]!.frame.dossier!.beliefVersion="mio-help.approved.v1";
  assert.throws(()=>town.restore(corrupted),/冻结记录不一致/u);
  engine=town.restore(saved);
  s=interactionView(engine);
  const diary=fitRequest({defaults:large},packet(s,town.options,s.jobs[dayId]!,engine));
  const peer=fitRequest({defaults:large},packet(s,town.options,s.jobs[shioriId]!,engine));
  assert.equal(diary.personaAudit?.cutoff,cutoff);
  assert.equal(diary.personaAudit?.beliefVersion,"mio-help.base.v1");
  assert.ok(diary.personaAudit?.reflectionHash);
  assert.ok(diary.system.includes(mioBaseHelpBelief));
  assert.ok(!diary.system.includes(mioReviewedHelpBelief));
  assert.ok(!diary.system.includes(phrases.later));
  assert.ok(!diary.prompt.includes("又在约好的地方"));
  assert.match(peer.system,/你是小林诗织/u);
  assert.doesNotMatch(peer.system,/完整角色卡 V1.0|草莓牛奶|日后答疑/u);
  assert.match(peer.prompt,/你认识澪，你们偶尔说几句话/u);
  const n=outgoing.length;
  await work("daily",dayId,mockSettings);
  const failed=interactionView(engine);
  assert.equal(outgoing.length,n);
  assert.equal(failed.pages[dayId]!.result,null);
  assert.equal(failed.jobs[dayId]!.error,"context_insufficient");
  command(engine,WORK,{op:"retry",id:dayId,task:"daily",timeline:failed.timeline,attempt:failed.jobs[dayId]!.attempt});
  await work("daily",dayId);
  const afterDiary=interactionView(engine);
  assert.equal(afterDiary.pages[dayId]!.result?.diary,"照常过完了一天。");
  assert.equal(afterDiary.pages[dayId]!.result?.summaries.length,0);
  assert.equal(fitRequest({defaults:large},packet(afterDiary,town.options,afterDiary.jobs[dayId]!,engine)).personaAudit?.inputHash,diary.personaAudit?.inputHash);
  assert.equal(afterDiary.pages[dayId]!.frame.dossier!.beliefVersion,"mio-help.base.v1");
  assert.ok(engine.historyTail(50).some(h=>h.id==="r-series.persona-view"));

  engine.advanceVirtual(19*60*60_000);
  command(engine,BEGIN,{id:"after-approval",actor:"lead",input:"我刚才在想答疑的事。",choice:null});
  await work("express","after-approval");
  const approved=outgoing.at(-1)!;
  assert.equal(approved.personaAudit?.outlet,"dialogue");
  assert.equal(approved.personaAudit?.authorVersion,diary.personaAudit?.authorVersion);
  assert.equal(approved.personaAudit?.beliefVersion,"mio-help.approved.v1");
  assert.ok(approved.system.includes(mioReviewedHelpBelief));
  assert.ok(!approved.system.includes(mioBaseHelpBelief));
  assert.ok(approved.system.includes(phrases.later));
  assert.deepEqual(town.restore(readManualSave(writeManualSave(engine.snapshot()))).snapshot(),engine.snapshot());
});
