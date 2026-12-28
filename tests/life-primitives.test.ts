import assert from "node:assert/strict";
import test from "node:test";
import { SimulationEngine, SimulationAdvanceError } from "../src/core/engine.ts";
import { SimulationRegistry } from "../src/core/registry.ts";
import { activity, curve } from "../src/life/attributes.ts";
import { inInterval, matches, route } from "../src/life/places.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Action, LifeConfig } from "../src/life/types.ts";
import { advanceTogether, forkSave, rejectAtomic } from "./fixtures/world-contract.ts";

test("撤销定时器和排入新事件是同一笔提交；事件执行失败不能误删后续项", () => {
  const registry = new SimulationRegistry("test.cancel");
  registry.registerEvent({id:"noop",handle(){}});
  registry.registerBehavior({id:"replace",run(ctx,abort) {
    ctx.cancelEvent(0);
    ctx.cancelEvent(3);
    ctx.cancelEvent(ctx.scheduleAt(1,"noop","new-but-canceled"));
    ctx.scheduleAt(2,"noop","last");
    if (abort) throw Error("abort");
  }});
  registry.registerEvent({id:"broken",handle(ctx) {
    ctx.cancelEvent(7);
    throw Error("abort event");
  }});
  const engine = new SimulationEngine(registry,{startMs:0,seed:1});
  for (const [at,label] of [[2,"removed"],[1,"first"],[2,"second"],[4,"removed"]] as const)
    engine.scheduleAt(at,"noop",label);
  rejectAtomic(engine,()=>engine.runBehavior("replace",true),/abort/);
  assert.deepEqual(engine.snapshot().world.events.map(e=>e.sequence),[1,0,2,3]);
  engine.runBehavior("replace",false);
  engine.scheduleAt(3,"broken",null);
  engine.scheduleAt(4,"noop","future");
  const copy = forkSave(engine,s=>new SimulationEngine(registry,s));
  advanceTogether(engine,copy,1,1);
  assert.deepEqual(engine.historyTail(3).map(e=>e.payload),["first","second","last"]);
  for (const world of [engine,copy]) {
    const before = world.snapshot();
    assert.throws(()=>world.advanceVirtual(1),SimulationAdvanceError);
    assert.deepEqual(world.snapshot(),before);
    assert.deepEqual(world.snapshot().world.events.map(e=>e.id),["broken","noop"]);
  }
});

test("需求曲线两端钳位，中间插值；并行动作按最高强度而非累加消耗", () => {
  const points = [[0,100],[20,60],[50,15],[100,0]] as const;
  for (const [at,expected] of [[-1,100],[0,100],[20,60],[35,37.5],[50,15],[110,0]] as const)
    assert.equal(curve(points,at),expected);
  const action = (intensity:number):Action=>({label:"test",minutes:1,channels:[],intensity});
  assert.equal(activity([]),0);
  for (const levels of [[1,2],[2,1],[2,2]]) assert.equal(activity(levels.map(action)),2);
});

test("跨夜区间和继承的开门时间都按左闭右开判定，以实际到达时间为准", () => {
  const config: Pick<LifeConfig, "places" | "edges"> = {
    places: { home: { label: "home" }, school: { label: "school", opens: [5, 12] },
      classroom: { label: "class", parent: "school" }, street: { label: "street" } },
    edges: [{ from: "home", to: "street", minutes: 2 }, { from: "street", to: "classroom", minutes: 4 }],
  };
  assert.equal(matches(config, "classroom", "school"), true);
  assert.equal(matches(config, "classroom", "school", true), false);
  for (const [minute,expected] of [[0,true],[119,true],[120,false],[1299,false],[1300,true]] as const)
    assert.equal(inInterval(minute*MINUTE,[1300,120]),expected);
  const path = {nodes:["home","street","classroom"],travelMinutes:6};
  for (const delay of [0,6*MINUTE-1,6*MINUTE]) {
    assert.deepEqual(route(config,{closed:[]},"home","classroom",delay),delay===6*MINUTE ? null : path);
    assert.equal(route(config,{closed:["school"]},"home","classroom",delay),null);
  }
});
