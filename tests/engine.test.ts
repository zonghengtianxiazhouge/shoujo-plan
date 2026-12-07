import assert from "node:assert/strict";
import test from "node:test";
import { SimulationEngine } from "../src/core/engine.ts";
import { applyInput } from "../src/core/input.ts";
import type { SimulationInput } from "../src/core/input.ts";
import { json } from "../src/core/json.ts";
import { SeededRandom } from "../src/core/random.ts";
import { SimulationRegistry } from "../src/core/registry.ts";
import { createDebugRegistry, ENQUEUE_TEST, TEST_EVENT } from "../src/debug/rules.ts";

test("JSON copies preserve own keys and nested isolation, and reject non-JSON values", () => {
  const data = JSON.parse('{"__proto__":{"label":"saved"},"items":[{"count":1}]}');
  const copy = json(data);
  assert.deepEqual(copy, data);
  assert.equal(Object.getPrototypeOf(copy), Object.prototype);
  data.items[0].count++;
  assert.notDeepEqual(copy, data);
  assert.equal(json(-0), 0);
  for (const invalid of [undefined, NaN, new Date(), Array(1), { nested: [Infinity] }]) {
    assert.throws(() => json(invalid), TypeError);
  }
});

test("attribute validation and handler-owned values cannot mutate committed state", () => {
  const registry = new SimulationRegistry("validate");
  const next = { count: 1 };
  registry.registerAttribute({ id: "value", initial: { count: 0 }, accepts(value) {
    (value as typeof next).count++;
    return true;
  } });
  registry.registerBehavior({ id: "update", run(ctx) { ctx.setAttribute("value", next); } });
  const engine = new SimulationEngine(registry, { seed: 0, startMs: 0 });
  engine.runBehavior("update", null);
  assert.equal(next.count, 1);
  next.count++;
  assert.deepEqual(engine.attribute("value"), { count: 1 });
});

test("随机流有固定向量，恢复内部状态后接续产生同一个随机数", () => {
  const random = new SeededRandom(0);
  assert.deepEqual(Array.from({ length: 5 }, () => random.nextUint32()),
    [129708002, 582399676, 1006035121, 1462727737, 2264681948]);
  const { seed, state } = random.snapshot();
  assert.equal(random.next(), new SeededRandom(seed, state).next());
});

test("队列先按时间再按入队顺序，同刻新事件排在已入队事件之后", () => {
  const registry = new SimulationRegistry("fixture");
  registry.registerEvent({
    id: "tick",
    handle(ctx, payload) {
      assert.equal(ctx.nowMs, payload === "first" ? 2 : 12);
      if (payload === "parent") ctx.scheduleAt(ctx.nowMs, "tick", "child");
    },
  });
  const engine = new SimulationEngine(registry, { seed: 0, startMs: 0 });
  engine.scheduleAt(12, "tick", "parent");
  engine.scheduleAt(2, "tick", "first");
  engine.scheduleAt(12, "tick", "sibling");
  engine.advanceVirtual(11);
  assert.deepEqual(engine.historyTail(10).map((entry) => entry.payload), ["first"]);
  engine.advanceVirtual(1);
  assert.deepEqual(engine.historyTail(10).map((entry) => entry.payload), ["first", "parent", "sibling", "child"]);
  assert.throws(() => engine.scheduleAt(11, "tick", null), RangeError);
  assert.equal(engine.nowMs, 12);
});

test("同一初始快照、种子和输入记录重放得到同一完整快照", () => {
  const registry = createDebugRegistry();
  const initial = new SimulationEngine(registry, { seed: 101, startMs: 0 }).snapshot();
  const inputs: SimulationInput[] = [
    { type: "behavior", id: ENQUEUE_TEST, payload: "alpha" },
    { type: "schedule", atMs: 1000, id: TEST_EVENT, payload: "beta" },
    { type: "rate", channel: "online", rate: 2.75 },
    { type: "online", elapsedMs: 135 },
    { type: "pause", paused: true },
    { type: "online", elapsedMs: 2345 },
    { type: "pause", paused: false },
    { type: "rate", channel: "offline", rate: 2 },
    { type: "offline", elapsedMs: 1000 },
    { type: "virtual", elapsedMs: 14 },
  ];
  const a = new SimulationEngine(registry, initial);
  const b = new SimulationEngine(registry, initial);
  for (const input of inputs) {
    applyInput(a, input);
    applyInput(b, JSON.parse(JSON.stringify(input)) as SimulationInput);
  }
  const end = a.snapshot();
  assert.deepEqual(end, b.snapshot());
  assert.equal(end.world.nowMs, 2385);
  assert.deepEqual(end.journal.filter((entry) => entry.kind === "event").map((entry) => entry.payload),
    ["alpha", "beta"]);
  const differentSeed = new SimulationEngine(registry, { seed: 102, startMs: 0 });
  for (const input of inputs) applyInput(differentSeed, input);
  assert.notDeepEqual(end.journal, differentSeed.snapshot().journal);
});

test("注册检查重复、冻结与属性有效性，快照不能改写引擎", () => {
  const registry = new SimulationRegistry("fixture");
  registry.registerSystem({
    id: "test",
    register(registrations) {
      registrations.registerAttribute({ id: "key", initial: { value: 1 }, accepts: (value) => typeof value === "object" });
      registrations.registerBehavior({ id: "broken", run(ctx) { ctx.setAttribute("key", 1); } });
    },
  });
  assert.throws(() => registry.registerSystem({ id: "test", register() {} }), /重复注册/);
  const engine = new SimulationEngine(registry, { seed: 0, startMs: 0 });
  assert.throws(() => registry.registerEvent({ id: "late", handle() {} }), /不能继续注册/);
  assert.throws(() => engine.runBehavior("broken", null), /属性值无效/);
  assert.throws(() => engine.scheduleAt(0, "missing", null), /未注册的事件/);
  const snapshot = engine.snapshot();
  Object.assign(snapshot.world.attributes.key as object, { value: 99 });
  assert.deepEqual(engine.attribute("key"), { value: 1 });
});

test("同刻无限重排时停止并报告出错时刻", () => {
  const registry = new SimulationRegistry("fixture");
  registry.registerEvent({ id: "loop", handle(ctx) { ctx.scheduleAt(ctx.nowMs, "loop", null); } });
  const engine = new SimulationEngine(registry, { seed: 0, startMs: 0 });
  engine.scheduleAt(10, "loop", null);
  assert.throws(() => engine.advanceVirtual(100), /10000 条：10 ms/);
  assert.equal(engine.nowMs, 10);
});

test("失败的事件或行为不会留下半笔属性、随机数、日志或后续事件", () => {
  const registry = new SimulationRegistry("fixture");
  registry.registerAttribute({ id: "balance", initial: 10, accepts: (value) => typeof value === "number" });
  registry.registerEvent({ id: "future", handle() {} });
  registry.registerEvent({
    id: "broken",
    handle(ctx) {
      ctx.setAttribute("balance", 5);
      assert.equal(ctx.getAttribute("balance"), 5);
      ctx.random();
      ctx.note("deducted", 5);
      ctx.scheduleAt(20, "future", null);
      throw new Error("无效的交易");
    },
  });
  registry.registerBehavior({
    id: "broken",
    run(ctx) { ctx.setAttribute("balance", 1); throw new Error("无效的操作"); },
  });
  const engine = new SimulationEngine(registry, { seed: 4, startMs: 0 });
  engine.scheduleAt(10, "broken", null);
  engine.setRate("online", 1.25);
  const before = engine.snapshot();
  assert.throws(() => engine.runBehavior("broken", null), /无效的操作/);
  assert.deepEqual(engine.snapshot(), before);
  assert.throws(() => engine.advanceOnline(9), /事件 broken（10 ms）结算失败：无效的交易/);
  assert.deepEqual(engine.snapshot(), before);
});

test("projected attribute reads always detach the current transaction's own member", () => {
  const registry=new SimulationRegistry("member-test");
  registry.registerAttribute({id:"entry",initial:{active:{n:1},archive:["history"]},accepts:()=>true});
  registry.registerBehavior({id:"update",run(ctx){
    const a = ctx.getAttribute("entry","active") as {n:number};a.n=50;
    assert.deepEqual(ctx.getAttribute("entry","active"),{n:1});
    ctx.setAttribute("entry",JSON.parse('{"active":{"n":2},"__proto__":{"label":"own"}}'));
    assert.deepEqual(ctx.getAttribute("entry","active"),{n:2});
    assert.deepEqual(ctx.getAttribute("entry","__proto__"),{label:"own"});
    assert.throws(()=>ctx.getAttribute("entry","toString"));
  }});
  const engine=new SimulationEngine(registry,{seed:0,startMs:0});engine.runBehavior("update",null);
  const field=engine.attribute("entry","active") as {n:number};field.n++;
  assert.deepEqual(engine.attribute("entry","active"),{n:2});
  assert.throws(()=>engine.attribute("entry","archive"));
});
