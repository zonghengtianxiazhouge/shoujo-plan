import assert from "node:assert/strict";
import test from "node:test";
import { VirtualClock } from "../src/core/clock.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import { OnlineSession } from "../src/app/session.ts";
import { createDebugRegistry } from "../src/debug/rules.ts";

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
    assert.deepEqual(clock.snapshot(),frozen);
    clock = new VirtualClock(frozen);
    clock.setPaused(false);
    assert.equal(clock.snapshot().remainder,units%1000);
  }
});

test("在线限额生效，拒绝非法倍率或存档时钟", () => {
  const clock = new VirtualClock();
  const max=120;
  clock.setRate("online",max);
  for (const value of [-1,max+0.001,0.0001,NaN,Infinity]) {
    assert.throws(()=>clock.setRate("online",value),RangeError);
    assert.equal(clock.rate("online"),max);
  }
  assert.throws(()=>new VirtualClock({...clock.snapshot(),onlineRateUnits:max*1000+1}),RangeError);
  assert.throws(()=>clock.advanceOnline(-1),RangeError);
  assert.throws(()=>new VirtualClock({...clock.snapshot(),remainder:1000}),RangeError);
});
