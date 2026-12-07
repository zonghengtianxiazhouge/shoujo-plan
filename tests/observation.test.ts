import { openMioSession } from "../src/app/mio-session.ts";
import { directPower } from "../src/divine/runtime.ts";
import { GRANT } from "../src/divine/protocol.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { campusWorld } from "../src/observation/world.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { perform } from "../src/observation/interactions.ts";
import { notebookReader } from "../src/observation/notebook.ts";
import { ViewState } from "../src/observation/view-state.ts";
import { readManualSave, readRuntimeCache, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { MINUTE } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { createLifeRegistry, sendLifeInput, startLifeWorld } from "../src/life/runtime.ts";
import { sharedWords } from "../src/observation/catalog.ts";
import { observationCampus } from "../src/content/observation-campus.ts";
import { playerRuntime as runtime } from "../src/player/runtime.ts";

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
const playerRuntime = (wall: Date, clock: () => number, store?: Parameters<typeof runtime>[2]) => runtime(wall,clock,store,true);
test("player cache resumes the same off-screen simulation using its offline rate", () => {
  const w=campusWorld(afternoon),e=w.start();
  perform(e,w.life,{type:"rate",channel:"offline",rate:2});
  const saved=writeRuntimeCache({checkpointWallMs:afternoon,snapshot:e.snapshot()});
  const elapsed=4*MINUTE;
  const live=playerRuntime(new Date(afternoon+elapsed),()=>0,{read:()=>saved,write:()=>{}});
  e.catchUp(elapsed);
  assert.deepEqual(readManualSave(live.save()),e.snapshot());
});
test("damaged cache is protected until an imported world is explicitly written successfully", () => {
  const original = '{"broken":';
  let raw = original, attempts = 0, denyWrite = true;
  const store = { read: () => raw, write: (value: string) => {
    attempts++;
    if (denyWrite) throw new Error("storage full");
    raw = value;
  } };
  const runtime = playerRuntime(new Date(afternoon), () => 0, store);
  const source = writeManualSave(campusWorld(afternoon).start().snapshot());
  runtime.checkpoint();
  assert.throws(() => runtime.load("{}"));
  assert.equal(runtime.recoverCache(), false);
  assert.equal(attempts, 0);
  runtime.load(source);
  assert.equal(runtime.save(), source);
  runtime.submit({ type: "pause", paused: true });
  runtime.checkpoint();
  assert.equal(raw, original);
  assert.equal(attempts, 0);
  assert.equal(runtime.canRecoverCache, true);
  assert.match(runtime.notice, /刷新/);
  const current = runtime.save();
  assert.equal(runtime.recoverCache(), false);
  assert.match(runtime.notice, /写入失败/);
  assert.equal(raw, original);
  assert.equal(runtime.save(), current);
  runtime.checkpoint();
  assert.equal(attempts, 1);
  denyWrite = false;
  assert.equal(runtime.recoverCache(), true);
  assert.deepEqual(readRuntimeCache(raw).snapshot, readManualSave(current));
  assert.equal(runtime.canRecoverCache, false);
  assert.equal(runtime.notice, "");
  runtime.submit({ type: "pause", paused: false });
  assert.equal(attempts, 3);
  assert.equal(playerRuntime(new Date(), () => 0, store).save(), runtime.save());
});
test("a failed first checkpoint of a valid import keeps the previous cache and the new manual save", () => {
  const previous = writeRuntimeCache({ checkpointWallMs: afternoon, snapshot: campusWorld(afternoon).start().snapshot() });
  const changed = campusWorld(afternoon).start();
  changed.advanceVirtual(MINUTE);
  const imported = writeManualSave(changed.snapshot());
  let raw = previous, writable = false;
  const runtime = playerRuntime(new Date(afternoon), () => 0, { read: () => raw, write(value) {
    if (!writable) throw new Error("cannot write");
    raw = value;
  } });
  runtime.load(imported);
  assert.match(runtime.notice, /写入失败/);
  assert.equal(runtime.save(), imported);
  assert.equal(raw, previous);
  writable = true;
  assert.equal(runtime.recoverCache(), true);
  assert.deepEqual(readRuntimeCache(raw).snapshot, readManualSave(imported));
  const unavailable = playerRuntime(new Date(afternoon), () => 0);
  unavailable.load(imported);
  assert.equal(unavailable.recoverCache(), false);
  assert.equal(unavailable.save(), imported);
});

test("explicit weather at a Mio location or its parent supersedes an unexpired personal rain status", () => {
  const session = openMioSession();
  const { engine, config } = session;
  try {
    engine.runBehavior(GRANT, "environment");
    sendLifeInput(engine, { type:"opportunity", id:"rain", actor:"lead" });
    const observed = () => observeWorld(engine, config.life).weather;
    assert.equal(observed(), "rain");
    const parent = config.life.places.room!.parent!;
    assert.ok(parent);
    directPower(engine,"weather-parent",{operations:[{op:"weather",place:parent,weather:"clear"}]});
    assert.equal(observed(),"dry");
    directPower(engine,"weather-room",{operations:[{op:"weather",place:"room",weather:"rain"}]});
    assert.equal(observed(),"rain");
    directPower(engine,"weather-clear",{operations:[{op:"weather",place:"room",weather:"clear"}]});
    assert.equal(observed(),"dry");
  } finally { session.close(); }
});

test("reopening a long notebook keeps early shared memories but only the latest 30 public actions", () => {
  const w=campusWorld(Date.UTC(2026,11,7,7)), e=w.start();
  const incremental=notebookReader(e,w.life);e.advanceVirtual(122*MINUTE);
  perform(e,w.life,{type:"say",text:"最近记得什么？"});const early=incremental().memories[0]!;
  for(let i=0;i<8;i++){e.advanceVirtual(12*60*MINUTE);incremental();}
  const expected=incremental();
  assert.equal(expected.history.length,30);assert.deepEqual(expected.memories.at(-1),early);
  assert.ok(expected.history.every(m=>m.at>early.at));
  assert.deepEqual(notebookReader(e,w.life)(),expected);
});
