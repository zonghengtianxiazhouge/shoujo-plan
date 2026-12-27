import test from "node:test";
import assert from "node:assert/strict";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { experimentalAppraisal } from "../src/interaction/appraisal.ts";
import { townStart, townStats } from "../src/content/town/simulation.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { lifeView } from "../src/life/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { publicBeats, episodeHighlights, replySlip } from "../src/player/town-moments.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { at, latestTurn, scenarioTown as town } from "./fixtures/lived-stories.ts";
import { budgetGraph, musicGraph, withProposal } from "./fixtures/linked-stories.ts";

test("事件回顾按本局的真实凭据还原；内部数值和预约标识不公开",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(16,18,40)-e.nowMs);
  assert.equal(townStats(e).storyEdition,2);
  const beats=publicBeats(e,townStart.startMs,e.nowMs);
  const pictures=episodeHighlights(beats);
  assert.equal(pictures.length,3);
  const factIds=new Set(storyView(e).facts.map(f=>f.id));
  assert.ok(beats.some(b=>b.point));
  for(const b of beats)if(b.point)assert.ok(factIds.has(b.point));
  assert.doesNotMatch(JSON.stringify(pictures),/score|appointment|饥饿|承诺值|lead:/);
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
  assert.equal(experiences(storyView(e),e.nowMs).find(r=>r.action==="listen-music"&&r.phase==="missed")?.missing,"headphones");
  await s.say("听完歌了吗？");
  assert.match(latestTurn(e).reply!.text,/没能|没听/);
  assert.doesNotMatch(JSON.stringify([beats,latestTurn(e).reply]),/mono|totally-new|protected-action/);
  town.restore(e.snapshot());
  s.close();
});

test("耳机始终在手边就能如约听完，不消耗耳机",async()=>{
  const {town,e,s,until}=musicGraph("kept");
  await until(at(7,18,36));
  const music=experiences(storyView(e),e.nowMs).filter(r=>r.action==="listen-music");
  assert.deepEqual(music.map(r=>r.phase),["agreed","done"]);
  assert.equal(lifeView(e,town.config.life).people.find(p=>p.id==="lead")!.resources.headphones,1);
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

test("约定用当时商量的时间，事后不把已错过的时间当新约",async()=>{
  const {town,e,s,until}=musicGraph();
  await until(at(7,16,12));
  await s.say("几点听音乐？");
  assert.match(latestTurn(e).reply!.text,/18:11/);
  const first=experiences(storyView(e),e.nowMs).find(r=>r.action==="listen-music")!;
  assert.deepEqual(first.date,{start:at(7,18,11),what:"听音乐",where:"澪的公寓"});
  const offered=latestTurn(e);
  assert.deepEqual(replySlip(e,offered.id),first.date);
  await until(at(8,7));await s.say("几点听音乐？");
  assert.ok(!latestTurn(e).reply?.takeIdea);
  const past=town.restore(readManualSave(writeManualSave(e.snapshot())));
  assert.equal(replySlip(past,latestTurn(past).id),undefined);
  const original=experiences(storyView(past),at(7,16,12)).find(r=>r.action==="listen-music");
  assert.deepEqual(original?.date,first.date);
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
    const e=game.start(20261206,"aoniwa");
    e.advanceVirtual(86_400_000);
    assert.equal(townStats(e).storyEdition,edition);
    return interactionView(e).memories.lead;
  };
  const control=memories(officialTown(trial),1);
  assert.deepEqual(memories(officialTown({...trial,languageRules:"intent"}),1),control);
  assert.deepEqual(memories(officialTown({languageRules:"context",appraisalRules:experimentalAppraisal}),1),control);
  const e=officialTown().start(20261206,"aoniwa");
  e.advanceVirtual(86_400_000);
  const mine=storyView(e).observations.filter(o=>o.observer==="lead");
  const bought=mine.findIndex(o=>o.tag==="happening-tried-pantry");
  assert.ok(bought>=0);
  assert.ok(interactionView(e).memories.lead!.some(m=>m.source==="claim"&&m.original==="k-"+bought));
});

test("第一版叙事标记不能借现行手动档载入",()=>{
  const current=town.start(),snap=current.snapshot();
  Object.assign(snap.world.attributes["town.life"] as object,{storyEdition:1});
  assert.throws(()=>town.restore(snap),/当前青庭规则/);
  assert.deepEqual(town.restore(current.snapshot()).snapshot(),current.snapshot());
});
