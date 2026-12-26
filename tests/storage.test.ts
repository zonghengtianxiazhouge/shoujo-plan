import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { playerRuntime,TOWN_RUNTIME_KEY } from "../src/player/runtime.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import { integer, record } from "../src/core/json.ts";
import { createDebugRegistry, ENQUEUE_TEST, TEST_EVENT } from "../src/debug/rules.ts";
import { MockModel } from "../src/model/mock.ts";
import { VersionedCodec } from "../src/storage/codec.ts";
import { historyCodec, readManualSave, readRuntimeCache, worldCodec, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";

test("手动存档保留虚拟时刻、随机进度、时钟余数、同刻队列和历史，恢复后与连跑相同", () => {
  const registry = createDebugRegistry();
  const before = new SimulationEngine(registry, { seed: 902, startMs: 0 });
  before.scheduleAt(10, TEST_EVENT, "pre");
  before.advanceVirtual(10);
  before.runBehavior(ENQUEUE_TEST, "queued");
  before.scheduleAt(1010, TEST_EVENT, "same time");
  before.setRate("online", 0.333);
  before.setRate("offline", 14);
  before.advanceOnline(1);
  before.setPaused(true);
  const saved = writeManualSave(before.snapshot());
  const after = new SimulationEngine(registry, readManualSave(saved));
  assert.equal(writeManualSave(after.snapshot()), saved);
  for (const engine of [before, after]) {
    engine.setPaused(false);
    engine.advanceOnline(4);
    engine.advanceVirtual(1000);
    engine.runBehavior(ENQUEUE_TEST, "next");
    engine.advanceVirtual(1000);
  }
  assert.deepEqual(before.snapshot(), after.snapshot());
});

test("缓存、世界与历史可以分别编解码；手动文件与自动缓存不混用", () => {
  const snapshot = new SimulationEngine(createDebugRegistry(), { seed: 1, startMs: 0 }).snapshot();
  const cache = { checkpointWallMs: 123, snapshot };
  assert.deepEqual(readRuntimeCache(writeRuntimeCache(cache)), cache);
  assert.deepEqual(worldCodec.decode(worldCodec.encode(snapshot.world)), snapshot.world);
  const archive = { ruleset: snapshot.world.ruleset, endedAtMs: snapshot.world.nowMs, entries: snapshot.journal };
  assert.deepEqual(historyCodec.decode(historyCodec.encode(archive)), archive);
  assert.throws(() => readManualSave(JSON.stringify(historyCodec.encode(archive))), /需要 shoujo\.debug\.save/);
  assert.throws(() => readManualSave(writeRuntimeCache(cache)), /需要 shoujo\.debug\.save/);
  assert.throws(() => readRuntimeCache(writeManualSave(snapshot)), /需要 shoujo\.debug\.cache/);
});

test("迁移按版本逐步运行、验证新格式，并拒绝未来版或中断的迁移链", () => {
  const codec = new VersionedCodec("fixture", 3, (value) => integer(record(value, "样例").count, "count"),
    new Map<number, (data: unknown) => unknown>([
      [1, (data) => ({ n: data })],
      [2, (data) => ({ count: record(data, "v2").n })],
    ]));
  assert.equal(codec.decode({ kind: "fixture", version: 1, data: 4 }), 4);
  assert.throws(() => codec.decode({ kind: "fixture", version: 1, data: -1 }), /count/);
  assert.throws(() => codec.decode({ kind: "fixture", version: 4, data: {} }), /来自更新版本/);
  const gap = new VersionedCodec("fixture", 2, Number);
  assert.throws(() => gap.decode({ kind: "fixture", version: 1, data: 0 }), /缺少 v1 → v2/);
});

test("坏文件和不兼容规则显式失败，不替换原世界", () => {
  const registry = createDebugRegistry();
  const engine = new SimulationEngine(registry, { seed: 5, startMs: 0 });
  engine.scheduleAt(1, TEST_EVENT, null);
  const saved = writeManualSave(engine.snapshot());
  const badSequence = JSON.parse(saved);
  badSequence.data.world.data.events.push(badSequence.data.world.data.events[0]);
  assert.throws(() => readManualSave(JSON.stringify(badSequence)), /事件序号重复/);
  const badHistory = JSON.parse(saved);
  badHistory.data.journal.push({ atMs: 2, kind: "note", id: "debug", payload: null });
  assert.throws(() => readManualSave(JSON.stringify(badHistory)), /晚于世界时间/);
  const missingEvent = JSON.parse(saved);
  missingEvent.data.world.data.events[0].id = "missing";
  assert.throws(() => new SimulationEngine(registry, readManualSave(JSON.stringify(missingEvent))), /未注册的事件/);
  const differentRules = JSON.parse(saved);
  differentRules.data.world.data.ruleset = "future";
  assert.throws(() => new SimulationEngine(registry, readManualSave(JSON.stringify(differentRules))), /规则集不匹配/);
  assert.equal(writeManualSave(engine.snapshot()), saved);
});

test("模拟模型返回固定文本而非更改世界", async () => {
  const model = new MockModel();
  assert.deepEqual(await model.respond({ prompt: "测试" }), { text: "[模拟模型] 测试" });
});

test("新小镇进度不覆盖旧槽，拒读旧档不换局；行动留证，调度轨迹与离线任务不入档",()=>{
  const t=officialTown(),engine=t.start(undefined,"aoniwa-opening");
  engine.advanceVirtual(DAY_MS);
  const snapshot=engine.snapshot(),saved=writeManualSave(snapshot);
  assert.equal(JSON.parse(saved).kind,"shoujo.town.save");
  assert.notEqual(TOWN_RUNTIME_KEY,"shoujo.town.player.runtime.v1");
  assert.ok(snapshot.journal.some(h=>h.id==="life.action"));
  assert.ok(!snapshot.journal.some(h=>["life.decision","life.wake","life.decide"].includes(h.id)));
  const cache=writeRuntimeCache({snapshot,checkpointWallMs:0,offline:{mode:"model",targetMs:engine.nowMs+DAY_MS}});
  assert.ok(!cache.includes("offline"));
  assert.deepEqual(readRuntimeCache(cache,true).snapshot,snapshot);
  const back=t.restore(readManualSave(saved));
  for(const e of [engine,back])e.advanceVirtual(3_600_000);
  assert.deepEqual(back.snapshot(),engine.snapshot());
  const old={kind:"shoujo.debug.save",version:1,data:{...snapshot,world:worldCodec.encode(snapshot.world)}};
  const p=playerRuntime(new Date(),()=>0,undefined,false,"opening");
  try{
    p.load(saved);
    const before=p.save();
    assert.throws(()=>p.load(JSON.stringify(old)),/测试存档/);
    assert.equal(p.save(),before);
    assert.throws(()=>p.load(saved.replace('"version":1','"version":99')),/更新版本/);
  }finally{p.close();}
});
