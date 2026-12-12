import test from "node:test";
import assert from "node:assert/strict";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { experimentalAppraisal } from "../src/interaction/appraisal.ts";
import { townStart, townStats } from "../src/content/town/simulation.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { startInteractionWorld } from "../src/interaction/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { publicBeats, episodeHighlights, replySlip } from "../src/player/town-moments.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { at, latestTurn, town } from "./fixtures/lived-stories.ts";
import { budgetGraph, musicGraph, withProposal } from "./fixtures/linked-stories.ts";

test("新小镇：测验中断不是缺考，伙食没算成不是已经算完；回来看得完，也能接着问",async()=>{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(16,18,40)-e.nowMs);
  assert.equal(townStats(e).storyEdition,2);
  const beats=publicBeats(e,townStart.startMs,e.nowMs);
  const pictures=episodeHighlights(beats);
  assert.equal(pictures.length,3);
  assert.ok(beats.some(b=>b.phase==="stopped"&&b.thread==="exam"&&b.line.includes("没做完")));
  assert.deepEqual(beats.filter(b=>b.thread==="money").map(b=>b.phase),["agreed","changed","missed"]);
  assert.doesNotMatch(JSON.stringify(pictures),/score|appointment|饥饿|承诺值|lead:/);
  for(const [text,pattern] of [["测验怎么样了？",/没做完/],["饭钱算过了？",/没翻开|没算/],
    ["那页复习后来呢？",/没接下去|没做完/],["还记得画的画吗？",/速写/]] as const){
    await s.say(text);
    assert.match(latestTurn(e).reply!.text,pattern);
    assert.ok(latestTurn(e).receipt?.scene?.fact);
  }
  const again=town.restore(readManualSave(writeManualSave(e.snapshot())));
  assert.deepEqual(publicBeats(again,townStart.startMs,e.nowMs),beats);
  s.close();
});

test("从未注册过演出的提案：拿到的只是动作和人，约好、改时、没做成各有证据",async()=>{
  const {town,e,s,until}=musicGraph();
  await until(at(7,16,11));
  await s.say("你打算听音乐呀？");
  assert.match(latestTurn(e).reply!.text,/打算听音乐/);
  await until(at(7,19,2));
  const beats=publicBeats(e,at(7,16),e.nowMs).filter(b=>b.thread==="life:listen-music");
  assert.deepEqual(beats.map(b=>b.phase),["agreed","changed","missed"]);
  assert.equal(new Set(beats.map(b=>b.decision)).size,1);
  await s.say("听完歌了吗？");
  assert.match(latestTurn(e).reply!.text,/没能|没听/);
  assert.doesNotMatch(JSON.stringify([beats,latestTurn(e).reply]),/mono|totally-new|protected-action/);
  town.restore(e.snapshot());
  s.close();
});

test("提案完成和她实际算账共用一处镜头，不能多算一件事",async()=>{
  const {town,e,s,until}=budgetGraph();
  await until(at(7,18,34));
  const beats=publicBeats(e,at(7,16),e.nowMs).filter(b=>b.thread==="money");
  assert.deepEqual(beats.map(b=>b.phase),["agreed","done"]);
  assert.equal(beats[0]!.decision,beats[1]!.decision);
  const archive=townChronicle(e,town.config.life).between(at(7,16),e.nowMs);
  assert.equal(archive.filter(a=>a.id==="life.experience"&&a.atMs===beats[1]!.at).length,1);
  await s.say("伙食费呢？");
  assert.match(latestTurn(e).reply!.text,/伙食开支/);
  town.restore(e.snapshot());
  s.close();
});

test("约定用当时商量的时间，改约后能接着问；事后不把已错过的时间当新约",async()=>{
  const {town,e,s,until}=musicGraph();
  await until(at(7,16,12));
  await s.say("几点听音乐？");
  assert.match(latestTurn(e).reply!.text,/18:11/);
  const first=experiences(storyView(e),e.nowMs).find(r=>r.action==="listen-music")!;
  assert.deepEqual(first.date,{start:at(7,18,11),what:"听音乐",where:"澪的公寓"});
  await until(at(7,18,15));await s.say("那几点呢？");
  const second=latestTurn(e);
  assert.match(second.reply!.text,/改到.*18:19/);
  assert.deepEqual(replySlip(e,second.id),{...first.date,start:at(7,18,19),was:at(7,18,11)});
  await until(at(7,19,3));await s.say("几点听音乐？");
  assert.doesNotMatch(latestTurn(e).reply!.text,/18:19/);
  assert.match(latestTurn(e).reply!.text,/耳机/);
  const past=town.restore(readManualSave(writeManualSave(e.snapshot())));
  assert.equal(replySlip(past,latestTurn(past).id),undefined);
  const original=experiences(storyView(past),at(7,16,12)).find(r=>r.action==="listen-music");
  assert.deepEqual(original?.date,first.date);
  assert.ok(episodeHighlights(publicBeats(past,at(7,16),past.nowMs)).some(r=>/挪过.*没能/.test(r.line)));
  s.close();
});

test("莉奈自己的偶遇和没送到的邀约不变成澪的经历；校方送到的通知能聊",async()=>{
  const {town,e,s,until}=withProposal([{id:"just-rina",kind:"encounter",use:"project-question",window:[820,950],next:{pass:"completed",fail:"completed"}}]);
  await until(at(11,16,8));
  const st=storyView(e);
  assert.ok(st.observations.some(o=>o.observer==="rina"&&o.tag.includes("project-question")));
  assert.ok(!experiences(st,e.nowMs).some(r=>r.label.includes("project-question")||r.fact.tag==="make-a-plan-passed"));
  await s.say("听说有测验？");
  assert.match(latestTurn(e).reply!.text,/通知|老师/);
  assert.ok(!Object.values(interactionView(e).turns).some(t=>t.opening&&st.facts.some(f=>f.id===t.opening&&f.tag.includes("project-question"))));
  town.restore(e.snapshot());s.close();
});

test("表达对照各组保持同一份见闻，正式新局仍能记得去超市的事",()=>{
  const trial={languageRevision:2,appraisalRules:experimentalAppraisal} as const;
  const memories=(game:typeof town,edition:number)=>{
    const e=game.start(20261206,true);
    e.advanceVirtual(86_400_000);
    assert.equal(townStats(e).storyEdition,edition);
    return interactionView(e).memories.lead;
  };
  const control=memories(officialTown(trial),1);
  assert.deepEqual(memories(officialTown({...trial,languageRules:"intent"}),1),control);
  assert.deepEqual(memories(officialTown({languageRules:"context",appraisalRules:experimentalAppraisal}),1),control);
  const e=town.start(20261206,true);
  e.advanceVirtual(86_400_000);
  const mine=storyView(e).observations.filter(o=>o.observer==="lead");
  const bought=mine.findIndex(o=>o.tag==="happening-tried-staples");
  assert.ok(bought>=0);
  assert.ok(interactionView(e).memories.lead!.some(m=>m.source==="claim"&&m.original==="k-"+bought));
});

test("第一版手动档继续原来的三条经历，不重算当天见闻，也不改开局记录",async()=>{
  const legacy=startInteractionWorld(town.registry,townStart);
  legacy.runBehavior("town.start","lived-stories.v1");
  const e=town.restore(legacy.snapshot()),s=bindMioSession(e,town);
  await s.advance(at(7,21)-e.nowMs);
  assert.equal(townStats(e).storyEdition,1);
  assert.ok(!storyView(e).facts.some(f=>f.tag.startsWith("happening-")));
  assert.ok(publicBeats(e,townStart.startMs,e.nowMs).some(b=>b.tag==="book-bought"));
  town.restore(e.snapshot());
  s.close();
});
