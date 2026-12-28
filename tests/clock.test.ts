import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS, OFFLINE_LIMIT_MS, VirtualClock } from "../src/core/clock.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import { initialVirtualTime, OnlineSession, resumeCached } from "../src/app/session.ts";
import { COUNTER, createDebugRegistry, DEBUG_DAY, startDebugWorld, TEST_EVENT } from "../src/debug/rules.ts";
import { readRuntimeCache, writeRuntimeCache } from "../src/storage/schemas.ts";

function persisted(engine: SimulationEngine, checkpointWallMs = 100) {
  return readRuntimeCache(writeRuntimeCache({snapshot: engine.snapshot(), checkpointWallMs}));
}

test("连续采样：变速按旧档结清；迟到、重发、暂停和零速均不挪动结算起点", () => {
  const engine = new SimulationEngine(createDebugRegistry(), {seed:1,startMs:0});
  const session = new OnlineSession(engine,100);
  for (const [at, action, expected] of [
    [350,30,250], [351,0,280], [800,2,280], [900,true,480],
    [99_999,false,480], [100_000,0.333,482]
  ] as const) {
    session.change(at, typeof action === "boolean" ? {type:"pause",paused:action} : {type:"rate",channel:"online",rate:action});
    assert.equal(engine.nowMs,expected);
  }
  session.pulse(100_004);
  const checkpoint = engine.snapshot();
  assert.equal(checkpoint.clock.remainder,332);
  for (const at of [100_003,100_004]) {
    session.pulse(at);
    assert.deepEqual(engine.snapshot(),checkpoint);
  }
  session.change(100_003,{type:"rate",channel:"online",rate:2});
  session.pulse(100_005);
  assert.equal(engine.nowMs,485);
  assert.equal(engine.snapshot().clock.remainder,332);
  assert.throws(() => session.pulse(-1),RangeError);
});

test("整毫秒结算等于千分单位的累积商，余数随暂停、读档、换速传递", () => {
  let clock = new VirtualClock(), units=0, elapsed=0;
  clock.setRate("offline",30);
  for (const [rate, frames] of [[333,10],[670,1],[60_000,100],[119_999,1000],[120_000,1000]] as const) {
    clock.setRate("online",rate/1000);
    const direct = new VirtualClock(clock.snapshot());
    const initial = elapsed;
    for (let i=0; i<frames; i++) {
      elapsed += clock.advanceOnline(1);
      units += rate;
      assert.equal(elapsed,Math.floor(units/1000));
    }
    assert.equal(direct.advanceOnline(frames),elapsed-initial);
    assert.deepEqual(direct.snapshot(),clock.snapshot());
    clock.setPaused(true);
    const frozen = clock.snapshot();
    assert.equal(clock.advanceOnline(1000),0);
    assert.deepEqual(clock.catchUp(DAY_MS),{advancedMs:0,capped:false});
    assert.deepEqual(clock.snapshot(),frozen);
    clock = new VirtualClock(frozen);
    clock.setPaused(false);
    assert.equal(clock.snapshot().remainder,units%1000);
    assert.equal(clock.rate("offline"),30);
  }
  assert.equal(clock.catchUp(100).advancedMs,3000);
});

test("在线与离线限额各自生效，拒绝非法倍率或存档时钟", () => {
  const clock = new VirtualClock();
  for (const [channel,max] of [["online",120],["offline",30]] as const) {
    clock.setRate(channel,max);
    for (const value of [-1,max+0.001,0.0001,NaN,Infinity]) {
      assert.throws(()=>clock.setRate(channel,value),RangeError);
      assert.equal(clock.rate(channel),max);
    }
    assert.throws(()=>new VirtualClock({...clock.snapshot(),[channel+"RateUnits"]:max*1000+1}),RangeError);
  }
  assert.throws(()=>clock.advanceOnline(-1),RangeError);
  assert.throws(()=>new VirtualClock({...clock.snapshot(),remainder:1000}),RangeError);
});

test("七日截止事件本次执行，截止后一毫秒仍排队；精确到限不算被截断", () => {
  assert.equal(OFFLINE_LIMIT_MS,7*DAY_MS);
  for (const extra of [0,1,9*DAY_MS]) {
    const engine = new SimulationEngine(createDebugRegistry(),{seed:2,startMs:0});
    engine.setRate("online",15);
    assert.deepEqual(engine.catchUp(DAY_MS),{advancedMs:0,capped:false});
    engine.setRate("offline",2);
    assert.deepEqual(engine.catchUp(1),{advancedMs:2,capped:false});
    const limit = engine.nowMs+OFFLINE_LIMIT_MS;
    for (const at of [limit,limit+1]) engine.scheduleAt(at,TEST_EVENT,null);
    assert.deepEqual(engine.catchUp(OFFLINE_LIMIT_MS/2+extra),{advancedMs:OFFLINE_LIMIT_MS,capped:extra>0});
    assert.equal(engine.nowMs,limit);
    assert.equal(engine.attribute(COUNTER),1);
    assert.deepEqual(engine.snapshot().world.events.map(e=>e.atMs),[limit+1]);
    engine.setPaused(true);
    assert.deepEqual(engine.catchUp(DAY_MS),{advancedMs:0,capped:false});
  }
});

test("首次墙钟按当地日历对齐，之后只计非负间隔；跨日重启不重复午夜事件", () => {
  const registry = createDebugRegistry();
  const wall = Date.UTC(2026, 11, 1, 15, 59, 59, 500);
  const start = initialVirtualTime(wall, 480);
  assert.equal(new Date(start).toISOString(), "2026-12-01T23:59:59.500Z");
  const world = startDebugWorld(registry, start);
  world.setRate("offline", 1);
  world.advanceOnline(499);
  assert.deepEqual(world.historyTail(3), []);
  world.advanceOnline(1);
  const first = start + 500;
  const cache = persisted(world,wall);
  for (const now of [wall-10,wall,wall+1]) {
    assert.equal(resumeCached(registry,cache,now).engine.nowMs,first+Math.max(0,now-wall));
  }
  const halfway = resumeCached(registry,cache,wall+DAY_MS).engine;
  const engine = resumeCached(registry,persisted(halfway,wall+DAY_MS),wall+2*DAY_MS).engine;
  assert.deepEqual(engine.snapshot(),resumeCached(registry,cache,wall+2*DAY_MS).engine.snapshot());
  assert.equal(world.nowMs,first);
  assert.deepEqual(engine.historyTail(3).map(({atMs,id})=>[atMs,id]),[0,1,2].map(index=>[first+index*DAY_MS,DEBUG_DAY]));
  assert.equal(engine.snapshot().world.events[0]?.atMs,first+3*DAY_MS);
});

test("设备时间倒退不回滚，读回后的离线倍率仍独立", () => {
  const registry = createDebugRegistry();
  const e = new SimulationEngine(registry,{seed:3,startMs:50});
  e.setRate("offline",3);
  const cache = persisted(e);
  for (const [at,expected] of [[90,50],[100,50],[105,65]] as const)
    assert.equal(resumeCached(registry,cache,at).engine.nowMs,expected);
  assert.equal(e.nowMs,50);
});

test("补算溢出仅保留成功前缀，重试不丢失败项、后续项或重复计账", () => {
  const registry = createDebugRegistry();
  const engine = new SimulationEngine(registry, { seed: 3, startMs: 0 });
  engine.setRate("offline", 1);
  // 先让计数器合法到达上限；下一事件试图越界，因此结算失败。
  const initial = engine.snapshot();
  const cached = new SimulationEngine(registry, {
    ...initial,
    world: { ...initial.world, attributes: { ...initial.world.attributes, [COUNTER]: Number.MAX_SAFE_INTEGER - 1 } },
  });
  cached.scheduleAt(1, TEST_EVENT, "committed");
  cached.scheduleAt(2, TEST_EVENT, "failed");
  cached.scheduleAt(3, TEST_EVENT, "future");
  const cache = persisted(cached);
  const original = structuredClone(cache);
  const expected = new SimulationEngine(registry,cache.snapshot);
  expected.catchUp(1);
  for (const at of [102,103,999]) {
    const resumed = resumeCached(registry,cache,at);
    assert.equal(resumed.status,"interrupted");
    assert.match(resumed.error.message,/debug\.tick.*2 ms/);
    assert.deepEqual(resumed.engine.snapshot(),expected.snapshot());
    assert.equal(resumed.engine.attribute(COUNTER),Number.MAX_SAFE_INTEGER);
    assert.deepEqual(resumed.engine.snapshot().world.events.map(e=>e.payload),["failed","future"]);
    assert.deepEqual(cache,original);
  }
  assert.throws(()=>resumeCached(registry,{
    ...cache, snapshot:{...initial,world:{...initial.world,ruleset:"unknown"}}
  },103),/规则集不匹配/);
});
