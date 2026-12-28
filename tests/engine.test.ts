import assert from "node:assert/strict";
import test from "node:test";
import { SimulationEngine } from "../src/core/engine.ts";
import { applyInput } from "../src/core/input.ts";
import type { SimulationInput } from "../src/core/input.ts";
import { json } from "../src/core/json.ts";
import { SeededRandom } from "../src/core/random.ts";
import { SimulationRegistry } from "../src/core/registry.ts";
import { createDebugRegistry, ENQUEUE_TEST, TEST_EVENT } from "../src/debug/rules.ts";
import { advanceTogether, forkSave, rejectAtomic } from "./fixtures/world-contract.ts";

function fresh(registry: SimulationRegistry, seed = 0) {
  return new SimulationEngine(registry,{startMs:0,seed});
}
function restart(engine: SimulationEngine, registry: SimulationRegistry) {
  return forkSave(engine,snapshot => new SimulationEngine(registry,snapshot));
}

test("交易预演、失败、重试与直达成功的提交量一样", () => {
  const registry = new SimulationRegistry("payments");
  let fail = true;
  registry.registerAttribute({id:"balance",initial:10,accepts:v=>typeof v==="number"});
  registry.registerEvent({id:"receipt",handle(){}});
  registry.registerEvent({id:"pay",handle(ctx) {
    ctx.setAttribute("balance",5);
    assert.equal(ctx.getAttribute("balance"),5);
    ctx.note("deducted",ctx.random());
    ctx.scheduleAt(20,"receipt",5);
    if (fail) throw Error("无效的交易");
  }});
  registry.registerBehavior({id:"update",run(ctx,invalid) {
    ctx.setAttribute("balance",1);
    ctx.note("updated",ctx.random());
    ctx.scheduleAt(20,"receipt",1);
    if (invalid) throw Error("无效的操作");
  }});
  const world = fresh(registry,4);
  world.scheduleAt(10,"pay",null);
  world.setRate("online",1.25);
  const control = restart(world,registry);
  world.inspectBehavior("update",false);
  assert.deepEqual(world.snapshot(),control.snapshot());
  rejectAtomic(world,()=>world.runBehavior("update",true),/无效的操作/);
  rejectAtomic(world,()=>world.advanceOnline(9),/事件 pay（10 ms）结算失败：无效的交易/);
  fail = false;
  for (const engine of [world,control]) engine.advanceOnline(9);
  assert.equal(world.attribute("balance"),5);
  advanceTogether(world,control,9);
  assert.equal(world.historyTail(1)[0]?.id,"receipt");
});

test("同刻追加排在兄弟后，读档也不能插队或安排过去的事件", () => {
  const registry = new SimulationRegistry("fixture");
  registry.registerEvent({
    id: "tick",
    handle(ctx, payload) {
      assert.equal(ctx.nowMs, payload === "first" ? 2 : 12);
      if (payload === "parent") ctx.scheduleAt(ctx.nowMs, "tick", "child");
    },
  });
  const engine = fresh(registry);
  engine.scheduleAt(12,"tick","parent");
  engine.scheduleAt(2,"tick","first");
  engine.scheduleAt(12,"tick","sibling");
  engine.advanceVirtual(11);
  assert.deepEqual(engine.historyTail(10).map(e=>e.payload),["first"]);
  advanceTogether(engine,restart(engine,registry),1,0);
  assert.deepEqual(engine.historyTail(10).map(e=>e.payload),["first","parent","sibling","child"]);
  rejectAtomic(engine,()=>engine.scheduleAt(11,"tick",null));
  assert.equal(engine.nowMs,12);
});

test("同刻死循环的保护只阻断超额项，不吞掉待处理事件", () => {
  const registry = new SimulationRegistry("loop-test");
  registry.registerEvent({id:"loop",handle(ctx){ctx.scheduleAt(ctx.nowMs,"loop",null);}});
  const engine = fresh(registry);
  engine.scheduleAt(10,"loop",null);
  assert.throws(()=>engine.advanceVirtual(100),/10000 条：10 ms/);
  const {world,journal} = engine.snapshot();
  assert.equal(world.nowMs,10);
  assert.equal(journal.length,10_000);
  assert.deepEqual(world.events.map(e=>[e.id,e.atMs]),[["loop",10]]);
});

test("终局与读回的终局都冻结虚拟时间、余数、预约额度和行为", () => {
  const registry = new SimulationRegistry("terminal");
  registry.registerAttribute({id:"ended", initial:false, accepts:v => typeof v === "boolean"});
  registry.registerBehavior({id:"finish", run(ctx){ctx.setAttribute("ended",true);}});
  registry.stopWhen(read => read("ended") === true);
  const engine = new SimulationEngine(registry, {seed:9,startMs:0});
  engine.setRate("offline",0.25);
  engine.setRate("online",0.5);
  engine.advanceOnline(1);
  engine.runBehavior("finish",null);
  const ended=engine.snapshot();
  assert.equal(ended.clock.remainder,500);
  for (const world of [engine,restart(engine,registry)]) {
    for (const elapsed of [1,10_000_000_000]) {
      assert.deepEqual(world.catchUp(elapsed),{advancedMs:0,capped:false});
      assert.deepEqual(world.reserveOffline(elapsed),{advancedMs:0,capped:false});
      assert.equal(world.advanceOnline(elapsed),0);
      world.advanceVirtual(elapsed);
      assert.deepEqual(world.snapshot(),ended);
    }
    rejectAtomic(world,()=>world.runBehavior("finish",null),/已经结束/);
  }
});

test("各输入后都可换进程重放，只有换种子才改变抽签历史", () => {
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
  const direct = new SimulationEngine(registry,initial), different = fresh(registry,102);
  let replay = new SimulationEngine(registry,initial);
  for (const input of inputs) {
    for (const engine of [direct,different]) applyInput(engine,input);
    replay = restart(replay,registry);
    applyInput(replay,JSON.parse(JSON.stringify(input)));
    assert.deepEqual(replay.snapshot(),direct.snapshot(),input.type);
  }
  const end = direct.snapshot();
  assert.equal(end.world.nowMs,2385);
  assert.deepEqual(end.journal.filter(e=>e.kind==="event").map(e=>e.payload),["alpha","beta"]);
  assert.notDeepEqual(end.journal,different.snapshot().journal);
});

test("随机流的每个前缀都能用 seed 和内部状态独立接续", () => {
  const random = new SeededRandom(0);
  for (const word of [129708002,582399676,1006035121,1462727737,2264681948]) {
    const {seed,state} = random.snapshot();
    assert.equal(random.nextUint32(),word);
    assert.equal(new SeededRandom(seed,state).nextUint32(),word);
    const next = random.snapshot();
    assert.equal(new SeededRandom(next.seed,next.state).next(),new SeededRandom(next.seed,next.state).nextUint32()/2**32);
  }
});

test("JSON 在入队和提交时隔离引用，保留自有 __proto__，非 JSON 输入整笔拒绝", () => {
  const registry = new SimulationRegistry("isolation");
  registry.registerEvent({id:"echo",handle(){}});
  const engine = fresh(registry);
  const data = JSON.parse('{"__proto__":{"label":"saved"},"items":[{"count":1}]}');
  const copy = json(data);
  assert.deepEqual(copy, data);
  assert.equal(Object.getPrototypeOf(copy), Object.prototype);
  engine.scheduleAt(1,"echo",data);
  data.items[0].count++;
  assert.notDeepEqual(copy,data);
  engine.advanceVirtual(1);
  assert.deepEqual(engine.historyTail(1)[0]?.payload,copy);
  assert.equal(json(-0),0);
  for (const invalid of [undefined,NaN,new Date(),Array(1),{nested:[Infinity]}]) {
    assert.throws(()=>json(invalid),TypeError);
    rejectAtomic(engine,()=>engine.scheduleAt(2,"echo",invalid as never));
  }
});

test("注册期查重、运行期冻结，验证器和调用方都不持有已提交属性的写权限", () => {
  const registry = new SimulationRegistry("validate");
  const next = {count:1};
  registry.registerSystem({id:"test",register(defs) {
    defs.registerAttribute({id:"value",initial:{count:0},accepts(value) {
      if (!value || typeof value !== "object") return false;
      (value as typeof next).count++;
      return true;
    }});
    defs.registerBehavior({id:"update",run(ctx) {ctx.setAttribute("value",next);}});
    defs.registerBehavior({id:"broken",run(ctx) {ctx.setAttribute("value",1);}});
  }});
  assert.throws(()=>registry.registerSystem({id:"test",register(){}}),/重复注册/);
  const engine = fresh(registry);
  assert.throws(()=>registry.registerEvent({id:"late",handle(){}}),/不能继续注册/);
  rejectAtomic(engine,()=>engine.runBehavior("broken",null),/属性值无效/);
  rejectAtomic(engine,()=>engine.scheduleAt(0,"missing",null),/未注册的事件/);
  engine.runBehavior("update",null);
  assert.equal(next.count,1);
  next.count++;
  Object.assign(engine.snapshot().world.attributes.value as object,{count:99});
  assert.deepEqual(engine.attribute("value"),{count:1});
});
