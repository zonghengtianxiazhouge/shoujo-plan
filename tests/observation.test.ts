import assert from "node:assert/strict";
import test from "node:test";
import { campusWorld } from "../src/observation/world.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { perform } from "../src/observation/interactions.ts";
import { notebookReader } from "../src/observation/notebook.ts";
import { ViewState } from "../src/observation/view-state.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { MINUTE } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { createLifeRegistry, sendLifeInput, startLifeWorld } from "../src/life/runtime.ts";
import { sharedWords } from "../src/observation/catalog.ts";
import { observationCampus } from "../src/content/observation-campus.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { writeRuntimeCache } from "../src/storage/schemas.ts";

const afternoon = Date.UTC(2026, 11, 7, 16, 20);
test("same live world: choosing a view never ticks, writes a save, or changes a future branch", () => {
  const w = campusWorld(afternoon), e = w.start(), control = w.start(), state = new ViewState(null);
  assert.equal(state.mode, "scene");
  const initial = e.snapshot();
  for (const mode of ["text", "scene", "text", "scene"] as const) {
    state.select(mode);
    const view = observeWorld(e, w.life);
    assert.equal(view.place, "高二教室"); assert.equal(view.people[0].activity, "写作业");
    assert.deepEqual(e.snapshot(), initial);
  }
  e.advanceVirtual(180 * MINUTE); control.advanceVirtual(180 * MINUTE);
  assert.deepEqual(e.snapshot(), control.snapshot());
});
test("local powers and offline dialogue settle through P2; unsupported words and powers do not execute", () => {
  const w = campusWorld(afternoon), e = w.start();
  const initial = e.snapshot();
  assert.equal(perform(e, w.life, { type: "say", text: "不要下雨，修改天气" }).accepted, false);
  assert.equal(perform(e, w.life, { type: "intervene", power: "local-rain" }, []).accepted, false);
  assert.equal(perform(e, w.life, { type: "intervene", power: "unlock" }).accepted, false);
  assert.deepEqual(e.snapshot(), initial);
  assert.match(perform(e, w.life, { type: "say", text: "在做什么？" }).text, /写作业/);
  assert.equal(observeWorld(e, w.life).people[0].activity, "写作业 · 和你说话");
  perform(e, w.life, { type: "intervene", power: "local-rain" });
  const before = observeWorld(e, w.life);
  assert.equal(before.time, afternoon); assert.equal(before.weather, "rain");
  assert.match(before.paragraphs.join(""), /阵雨/);
  const loaded = w.restore(readManualSave(writeManualSave(e.snapshot())));
  assert.deepEqual(observeWorld(loaded, w.life), before);
  e.advanceVirtual(51 * MINUTE); loaded.advanceVirtual(51 * MINUTE);
  assert.equal(observeWorld(e, w.life).weather, "dry");
  assert.deepEqual(loaded.snapshot(), e.snapshot());
});
test("notebooks contain shared words and witnessed actions, never private knowledge or a side plot", () => {
  const w = campusWorld(Date.UTC(2026, 11, 7, 7)), e = w.start();
  const readBook = notebookReader(e, w.life);
  e.advanceVirtual(122 * MINUTE);
  assert.ok(storyView(e).observations.some(o => o.tag === "notebook-lent" && o.observer === "lead"));
  assert.deepEqual(readBook().memories, []);
  const reply = perform(e, w.life, { type: "say", text: "最近记得什么？" });
  assert.match(reply.text, /笔记本/); assert.match(readBook().memories[0]!.text, /收到消息说，笔记本已经借出去了/);
  assert.match(sharedWords({tag:"notebook-lent",channel:"told"})!,/^我听人说/);
  const restored = w.restore(readManualSave(writeManualSave(e.snapshot())));
  assert.deepEqual(notebookReader(restored, w.life)(), readBook());
  e.advanceVirtual(38 * 60 * MINUTE);
  assert.ok(storyView(e).facts.some(f => f.tag === "building-inspection"));
  const display = JSON.stringify([observeWorld(e, w.life), readBook()]);
  assert.doesNotMatch(display, /building-inspection|class-canceled|停课|检查校舍|story\.|notebook-lent|campus-loan|decision|traits|score|causes|待触发/);
});
test("a conversation with a present NPC exposes its participant, not the relationship", () => {
  const w=campusWorld(Date.UTC(2026,11,7,23)),e=w.start();
  sendLifeInput(e,{type:"opportunity",actor:"friend",id:"visit"});
  const v=observeWorld(e,w.life);
  assert.equal(v.people[1]?.talkingTo,"少女");
  assert.equal(v.people[1]?.pose,"talk");
  assert.match(v.paragraphs.join(""),/同学正在和她说话/);
});
test("first launch keeps local time; the girl at home and a co-present person are observable without their internals", () => {
  const t = Date.UTC(2026, 11, 7, 23), w = campusWorld(t), e = w.start();
  const v = observeWorld(e, w.life);
  assert.equal(v.time, t); assert.equal(v.scene, "room"); assert.equal(v.light, "night");
  assert.equal(v.people[0].pose, "read"); assert.equal(v.people.length, 2);
  assert.deepEqual(Object.keys(v.people[1]!).sort(), ["activity","appearance","name","pose","speaking","travelProgress"]);
});
test("new content without art retains its real label, a neutral posture and a running clock", () => {
  const life=observationCampus(afternoon);
  life.places.loft={label:"阁楼",facilities:["sill"]};life.actors.lead!.place="loft";
  life.actions.fold={label:"折纸",channels:["body"],minutes:12,facility:"sill",auto:{base:35,localOnly:true}};
  const e=startLifeWorld(createLifeRegistry(life),{startMs:afternoon,seed:1}),v=observeWorld(e,life);
  assert.equal(v.scene,"unpictured");assert.equal(v.place,"阁楼");assert.equal(v.people[0].activity,"折纸");
  assert.equal(v.people[0].pose,"stand");assert.match(v.paragraphs.join(""),/折纸/);
  e.advanceOnline(5000);assert.equal(e.nowMs,afternoon+5000);
});
test("player cache resumes the same off-screen simulation using its offline rate", () => {
  const w=campusWorld(afternoon),e=w.start();
  perform(e,w.life,{type:"rate",channel:"offline",rate:2});
  const saved=writeRuntimeCache({checkpointWallMs:afternoon,snapshot:e.snapshot()});
  const elapsed=4*MINUTE;
  const live=playerRuntime(new Date(afternoon+elapsed),()=>0,{read:()=>saved,write:()=>{}});
  e.catchUp(elapsed);
  assert.deepEqual(readManualSave(live.save()),e.snapshot());
});
