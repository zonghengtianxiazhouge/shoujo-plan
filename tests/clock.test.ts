import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS, OFFLINE_LIMIT_MS, VirtualClock } from "../src/core/clock.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import { initialVirtualTime, OnlineSession, resumeCached } from "../src/app/session.ts";
import { COUNTER, createDebugRegistry, DEBUG_DAY, startDebugWorld, TEST_EVENT } from "../src/debug/rules.ts";

test("变速先以旧倍率结算，暂停和零倍速不推进也不积攒时间", () => {
  const engine = new SimulationEngine(createDebugRegistry(), { seed: 1, startMs: 0 });
  const session = new OnlineSession(engine, 100);
  session.change(350, { type: "rate", channel: "online", rate: 30 });
  assert.equal(engine.nowMs, 250);
  session.change(351, { type: "rate", channel: "online", rate: 0 });
  assert.equal(engine.nowMs, 280);
  session.change(800, { type: "rate", channel: "online", rate: 2 });
  assert.equal(engine.nowMs, 280);
  session.change(900, { type: "pause", paused: true });
  assert.equal(engine.nowMs, 480);
  session.change(99_999, { type: "pause", paused: false });
  assert.equal(engine.nowMs, 480);
  session.pulse(100_000);
  assert.equal(engine.nowMs, 482);
});

test("小数倍率跨帧、切换和恢复保留不足一毫秒的余数", () => {
  const a = new VirtualClock();
  a.setRate("online", 0.333);
  let chunked = 0;
  for (let i = 0; i < 10; i++) chunked += a.advanceOnline(1);
  const b = new VirtualClock();
  b.setRate("online", 0.333);
  assert.equal(b.advanceOnline(10), chunked);
  assert.deepEqual(b.snapshot(), a.snapshot());
  const restored = new VirtualClock(a.snapshot());
  restored.setRate("online", 0.67);
  assert.equal(restored.advanceOnline(1), 1);
  assert.equal(restored.snapshot().remainder, 0);
  for (const rate of [-1, 120.001, 0.0001, NaN, Infinity]) {
    assert.throws(() => a.setRate("online", rate), RangeError);
  }
  assert.throws(() => a.advanceOnline(-1), RangeError);
});

test("高速在线倍率和离线倍率限值独立，暂停、分步和存档不改变结算", () => {
  const clock = new VirtualClock();
  clock.setRate("online", 60);
  clock.setRate("offline", 30);
  assert.equal(clock.advanceOnline(100), 6000);
  assert.equal(clock.catchUp(100).advancedMs, 3000);
  assert.throws(() => clock.setRate("offline", 30.001), RangeError);
  clock.setRate("online", 119.999);
  clock.setPaused(true);
  assert.equal(clock.advanceOnline(1000), 0);
  const restored = new VirtualClock(clock.snapshot());
  restored.setPaused(false);
  assert.equal(restored.advanceOnline(1) + restored.advanceOnline(999), 119999);
  assert.equal(restored.rate("offline"), 30);
  restored.setRate("online", 120);
  const atLimit = new VirtualClock(restored.snapshot());
  assert.equal(atLimit.rate("online"), 120);
  assert.equal(atLimit.advanceOnline(1000), 120000);
  assert.throws(() => new VirtualClock({...clock.snapshot(), onlineRateUnits:120001}), RangeError);
  assert.throws(() => new VirtualClock({...clock.snapshot(), offlineRateUnits:30001}), RangeError);
});

test("迟到的在线采样不停止世界，变速后只结算超过最近采样的时间", () => {
  const engine = new SimulationEngine(createDebugRegistry(), { seed: 20261201, startMs: 0 });
  const session = new OnlineSession(engine, 100);
  engine.setRate("online", 0.333);
  session.pulse(104);
  const checkpoint = engine.snapshot();
  session.pulse(103);
  session.pulse(104);
  assert.deepEqual(engine.snapshot(), checkpoint);
  session.change(103, { type: "rate", channel: "online", rate: 2 });
  session.pulse(105);
  assert.equal(engine.nowMs, 3);
  assert.equal(engine.snapshot().clock.remainder, checkpoint.clock.remainder);
  assert.throws(() => session.pulse(-1), RangeError);
});

test("离线按独立倍率结算并最多推进七个虚拟日，仍执行区间内事件", () => {
  const registry = createDebugRegistry();
  const engine = new SimulationEngine(registry, { seed: 2, startMs: 0 });
  engine.setRate("online", 15);
  assert.deepEqual(engine.catchUp(DAY_MS), { advancedMs: 0, capped: false });
  engine.setRate("offline", 2);
  assert.deepEqual(engine.catchUp(1), { advancedMs: 2, capped: false });
  engine.scheduleAt(2 + OFFLINE_LIMIT_MS, TEST_EVENT, null);
  engine.scheduleAt(3 + OFFLINE_LIMIT_MS, TEST_EVENT, null);
  assert.deepEqual(engine.catchUp(9 * DAY_MS), { advancedMs: OFFLINE_LIMIT_MS, capped: true });
  assert.equal(engine.nowMs, 2 + OFFLINE_LIMIT_MS);
  assert.equal(engine.attribute(COUNTER), 1);
  assert.equal(engine.snapshot().world.events.length, 1);
  assert.deepEqual(new VirtualClock({ paused: false, onlineRateUnits: 0, offlineRateUnits: 1000, remainder: 0 })
    .catchUp(OFFLINE_LIMIT_MS), { advancedMs: OFFLINE_LIMIT_MS, capped: false });
  engine.setPaused(true);
  assert.deepEqual(engine.catchUp(DAY_MS), { advancedMs: 0, capped: false });
});

test("缓存按设备时间差恢复，设备时间倒退时不回滚世界", () => {
  const registry = createDebugRegistry();
  const engine = new SimulationEngine(registry, { seed: 3, startMs: 0 });
  engine.advanceVirtual(50);
  engine.setRate("offline", 3);
  const cache = { checkpointWallMs: 100, snapshot: engine.snapshot() };
  assert.equal(resumeCached(registry, cache, 105).engine.nowMs, 65);
  assert.equal(resumeCached(registry, cache, 90).engine.nowMs, 50);
  assert.equal(engine.nowMs, 50);
});

test("世界首次对齐本地墙钟，跨日队列逐日触发，恢复后没有重复跨日", () => {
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
  assert.equal(world.historyTail(1)[0]?.atMs, first);
  const cache = { checkpointWallMs: wall, snapshot: world.snapshot() };
  const { engine } = resumeCached(registry, cache, wall + 2 * DAY_MS);
  assert.deepEqual(engine.historyTail(3).map(({ atMs, id }) => [atMs, id]), [
    [first, DEBUG_DAY], [first + DAY_MS, DEBUG_DAY], [first + 2 * DAY_MS, DEBUG_DAY],
  ]);
  assert.equal(engine.snapshot().world.events[0]?.atMs, first + 3 * DAY_MS);
});

test("离线补算中断时交还最后成功的世界；原缓存和失败事件保持原样", () => {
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
  const cache = { checkpointWallMs: 100, snapshot: cached.snapshot() };
  const original = structuredClone(cache);
  const expected = new SimulationEngine(registry, original.snapshot);
  expected.catchUp(1);

  const resume = resumeCached(registry, cache, 103);
  assert.equal(resume.status, "interrupted");
  assert.match(resume.error.message, /debug\.tick.*2 ms/);
  assert.deepEqual(resume.engine.snapshot(), expected.snapshot());
  assert.equal(resume.engine.attribute(COUNTER), Number.MAX_SAFE_INTEGER);
  assert.deepEqual(resume.engine.snapshot().world.events.map((entry) => entry.payload), ["failed", "future"]);
  assert.deepEqual(cache, original);
  assert.throws(() => resumeCached(createDebugRegistry(), {
    ...cache, snapshot: { ...initial, world: { ...initial.world, ruleset: "unknown" } },
  }, 103), /规则集不匹配/);
});
