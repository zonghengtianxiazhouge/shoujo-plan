import assert from "node:assert/strict";
import test from "node:test";
import { SimulationEngine } from "../src/core/engine.ts";
import { integer, record } from "../src/core/json.ts";
import { createDebugRegistry, ENQUEUE_TEST, TEST_EVENT } from "../src/debug/rules.ts";
import { MockModel } from "../src/model/mock.ts";
import { VersionedCodec } from "../src/storage/codec.ts";
import { historyCodec, readManualSave, readRuntimeCache, worldCodec, writeManualSave, writeLiveRuntimeCache, writeRuntimeCache } from "../src/storage/schemas.ts";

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

test("incremental player checkpoints are byte-identical across appends, failed work, branches and restores", () => {
  const registry = createDebugRegistry();
  registry.registerBehavior({id:"rollback",run(ctx) {ctx.note("discard",1);ctx.random();throw Error("rollback");}});
  const e = new SimulationEngine(registry,{seed:17,startMs:0});
  const origin = {id:"life-"+"e".repeat(32),parent:null,forkAt:null};
  const metadata = {checkpointWallMs:1234, timeline:origin,offline:{mode:"program" as const}};
  const verify = (instance:SimulationEngine) => {
    for (const m of [{checkpointWallMs:1234}, metadata, {...metadata,transfer:{key:'括号},"\\',at:0,elapsed:0}}]) {
      const {checkpointWallMs,...extra} = m;
      const expected = writeRuntimeCache({checkpointWallMs,snapshot:instance.snapshot(),...extra});
      const encoded = writeLiveRuntimeCache(instance,m);
      assert.equal(encoded,expected);assert.deepEqual(readRuntimeCache(encoded).snapshot,instance.snapshot());
    }
  };
  verify(e);
  e.scheduleAt(2,TEST_EVENT,JSON.parse('{"__proto__":{"text":"测试"},"data":["{}","<key>"]}'));verify(e);
  e.advanceVirtual(2);verify(e);
  assert.throws(()=>e.runBehavior("rollback",null),/rollback/);e.inspectBehavior(ENQUEUE_TEST,"not committed");verify(e);
  const before=e.snapshot();
  // A valid staged prefix may have a different insertion order for its object keys.
  const reordered={...before,journal:before.journal.map(({id,payload,kind,atMs})=>({id,payload,kind,atMs}))};
  const staged=new SimulationEngine(registry,reordered);
  staged.runBehavior(ENQUEUE_TEST,"branch");e.installPersistedContinuation(before,staged);verify(e);
  staged.advanceVirtual(1000);verify(staged);verify(e);
  const restored=new SimulationEngine(registry,readRuntimeCache(writeLiveRuntimeCache(e,metadata)).snapshot);
  restored.advanceVirtual(1000);e.advanceVirtual(1000);verify(restored);verify(e);
  assert.deepEqual(e.snapshot(),restored.snapshot());assert.deepEqual(e.snapshot(),staged.snapshot());
});

test("a cache larger than the retained journal budget never loses a character", () => {
  const registry=createDebugRegistry(),engine=new SimulationEngine(registry,{seed:19,startMs:0});
  engine.runBehavior(ENQUEUE_TEST,"first");engine.advanceVirtual(1000);
  writeLiveRuntimeCache(engine,{checkpointWallMs:0});
  engine.runBehavior(ENQUEUE_TEST,"雪".repeat(4*1024*1024+1));engine.advanceVirtual(1000);
  const check=()=>assert.equal(writeLiveRuntimeCache(engine,{checkpointWallMs:0}),
    writeRuntimeCache({checkpointWallMs:0,snapshot:engine.snapshot()}));
  check();engine.runBehavior(ENQUEUE_TEST,"after the cap");check();
});

test("crossing the journal entry cache bound preserves every entry and later appends", () => {
  const registry = createDebugRegistry();
  registry.registerBehavior({ id: "marker", run() {} });
  const engine = new SimulationEngine(registry, { seed: 61, startMs: 0 });
  for (let n = 0; n < 32_767; n++) engine.runBehavior("marker", n);
  for (const expectedSize of [32_767, 32_768, 32_769]) {
    assert.equal(engine.historySize, expectedSize);
    const meta = { checkpointWallMs: expectedSize };
    assert.equal(writeLiveRuntimeCache(engine, meta), writeRuntimeCache({ ...meta, snapshot: engine.snapshot() }));
    engine.runBehavior("marker", expectedSize);
  }
});
