import assert from "node:assert/strict";
import test from "node:test";
import { SimulationEngine } from "../src/core/engine.ts";
import type { Json } from "../src/core/json.ts";
import { townLife } from "../src/content/town/life.ts";
import { townStart } from "../src/content/town/simulation.ts";
import { applyWeatherOverride, giftResource, validateWeatherOverrideRestore } from "../src/divine/power-effects.ts";
import { defaultPolicy } from "../src/divine/protocol.ts";
import { createDivineRegistry, directPower } from "../src/divine/runtime.ts";
import { explicitWeatherAt, weatherAt } from "../src/life/places.ts";
import { createLifeRegistry, lifeEnvironment, startLifeWorld } from "../src/life/runtime.ts";
import type { Environment, Person } from "../src/life/types.ts";
import { startStoryWorld } from "../src/story/runtime.ts";

const life = townLife();
const op = (weather: string, place = "room") => ({ op: "weather.override", place, weather });
const gift = (key: string, quantity: Json, actor = "lead") => ({ op: "gift", actor, key, quantity });
const envOf = (e: SimulationEngine) => e.attribute("life.environment") as Environment;
const girl = (e: SimulationEngine) => e.attribute("life.person.lead") as Person;

function weatherFixture() {
  const r = createLifeRegistry(life);
  r.registerBehavior({id:"fixture.sky", run(ctx, raw) { applyWeatherOverride(life, ctx, "lead", raw); }});
  // The natural scheduler writes to this same layer; fixtures need not wait for a random shower.
  r.registerBehavior({id:"fixture.background", run(ctx, weather) {
    const env = lifeEnvironment(ctx);
    env.weather = weather as NonNullable<Environment["weather"]>;
    ctx.setAttribute("life.environment", env);
  }});
  return r;
}

test("weather overlay releases to current inherited weather, not a remembered forecast or forced clear", () => {
  const r = weatherFixture(), e = startLifeWorld(r, townStart);
  assert.equal(explicitWeatherAt(life, envOf(e), "room"), undefined);
  e.runBehavior("fixture.background", {residential:"rain"});
  e.runBehavior("fixture.sky", op("clear"));
  assert.equal(weatherAt(life, envOf(e), "room"), "clear");
  assert.equal(weatherAt(life, envOf(e), "street"), "rain");
  e.runBehavior("fixture.sky", op("rain"));
  e.runBehavior("fixture.sky", op("rain"));
  e.runBehavior("fixture.background", {residential:"cloudy"});
  const resumed = new SimulationEngine(r, e.snapshot());
  for (const w of [e,resumed]) {
    assert.equal(weatherAt(life, envOf(w), "room"), "rain");
    w.runBehavior("fixture.sky", op("release"));
    assert.deepEqual(envOf(w), {closed:[], weather:{residential:"cloudy"}});
    assert.equal(weatherAt(life, envOf(w), "room"), "cloudy");
    w.runBehavior("fixture.background", {residential:"rain"});
    w.runBehavior("fixture.sky", op("rain"));
    w.runBehavior("fixture.sky", op("release"));
    assert.equal(weatherAt(life, envOf(w), "room"), "rain");
    assert.throws(() => w.runBehavior("fixture.sky", op("release")), /没有可以解除/);
  }
  assert.deepEqual(resumed.snapshot(),e.snapshot());
});

test("weather inheritance is scoped, nested overrides do not erase their parent and old snapshots need no field", () => {
  const background = {closed:[], weather:{residential:"rain" as const,room:"cloudy" as const}};
  assert.equal(weatherAt(life, background, "room"), "cloudy");
  assert.equal(weatherAt(life, {...background, weatherOverrides:{residential:"clear"}}, "room"), "clear");
  const nested: Environment = {...background,weatherOverrides:{residential:"clear",room:"rain"}};
  assert.equal(weatherAt(life, nested, "room"), "rain");
  assert.equal(weatherAt(life, nested, "street"), "clear");
  assert.equal(explicitWeatherAt(life, nested, "school"), undefined);
  const registry=weatherFixture(), old=startLifeWorld(registry,townStart).snapshot();
  assert.equal(Object.hasOwn(old.world.attributes["life.environment"] as object,"weatherOverrides"),false);
  assert.deepEqual(new SimulationEngine(registry,old).snapshot(),old);
  for (const invalid of [{nowhere:"rain"},{room:"cloudy"},{room:1},["clear"]]) {
    const corrupt = structuredClone(old);
    corrupt.world.attributes["life.environment"] = {closed:[], weatherOverrides:invalid} as Json;
    assert.throws(()=>new SimulationEngine(registry,corrupt));
  }
});

test("wrong place, stale place, unknown arguments or travelling cannot create a weather fact", () => {
  const registry=weatherFixture(), e=startLifeWorld(registry,townStart);
  const before=e.snapshot();
  for (const bad of [op("cloudy"),op("rain","park"),op("rain","unknown"),{...op("rain"),future:true}]) {
    assert.throws(()=>e.runBehavior("fixture.sky",bad));
    assert.deepEqual(e.snapshot(),before);
  }
  // Advance the real schedule until she walks; no fabricated route or fake actor.
  let steps=0;
  while (!girl(e).active.some(r=>r.route) && steps++<1440) e.advanceVirtual(60_000);
  assert.ok(girl(e).active.some(r=>r.route));
  const inTransit=e.snapshot();
  assert.throws(()=>e.runBehavior("fixture.sky",op("rain",girl(e).place)),/正在路上/);
  assert.deepEqual(e.snapshot(),inTransit);
});

test("gift accepts positive known items and currency only; only existing inventory operation is produced", () => {
  assert.deepEqual(giftResource(life,"lead",gift("cny",60)), {op:"resource",actor:"lead",key:"cny",delta:60});
  for(const bad of [gift("milk",0),gift("milk",2.5),gift("cny",-12),gift("novel","1"),gift("milk",3),gift("unknown",1),
    gift("milk",1,"shiori"),{...gift("pudding",1),mood:3},{...gift("pudding",1),op:"item"}]) {
    assert.throws(()=>giftResource(life,"lead",bad));
  }
  const lab = {...life, inventoryCaps:{...life.inventoryCaps,testflag:10}};
  assert.throws(()=>giftResource(lab,"lead",gift("testflag",1)), /物品/);
});

test("gift through shared resource settlement actually credits balance and real perishable lots, never turns it into consumption", () => {
  const policy = defaultPolicy();
  policy.initial.push("resources");
  const r = createDivineRegistry({life,policy,opportunities:{activities:[],willingness:{},encounters:{}}});
  const e=startStoryWorld(r,townStart), before=girl(e), journal=e.historySize;
  const tx=(id:string,items:Json[]) => directPower(e,id,{operations:items.map(g=>giftResource(life,"lead",g))});
  tx("basic-gift",[gift("cny",60),gift("pudding",1)]);
  const after=girl(e);
  assert.equal(after.resources.cny,before.resources.cny!+60);
  assert.equal(after.resources.pudding,(before.resources.pudding??0)+1);
  assert.ok(after.supplies!.held.pudding!.some(lot=>lot.until!==null && lot.until>e.nowMs));
  assert.deepEqual(before.mood,after.mood);
  assert.deepEqual(before.traits,after.traits);
  assert.deepEqual(before.active,after.active);
  assert.ok(e.historyTail(e.historySize-journal).some(n=>n.id==="life.resource"));
  const done=e.snapshot();
  tx("basic-gift",[gift("cny",60),gift("pudding",1)]);
  assert.deepEqual(e.snapshot(),done);
  assert.throws(()=>tx("overflow",[gift("cny",4),gift("pudding",2)]),/超出/);
  assert.deepEqual(e.snapshot(),done);
});

test("restore checks settled weather operations rather than trusting a valid-looking state or editing old saves", () => {
  // Exercise an actual registry transaction with the P5 journal envelope. The integrated adapter
  // also checks permissions, receipt identity and grants; this assertion isolates the weather evidence.
  const r = createLifeRegistry(life);
  r.registerBehavior({id:"divine.commit",run(ctx,raw) {
    const cmd = raw as {plan:{operations:Json[]}};
    for (const op of cmd.plan.operations) applyWeatherOverride(life,ctx,"lead",op);
  }});
  const e = startLifeWorld(r,townStart), previous=e.snapshot();
  validateWeatherOverrideRestore(previous,life,false);
  validateWeatherOverrideRestore(previous,life,true);
  const commit = (weather: string) => e.runBehavior("divine.commit", {id:"fixture",source:"direct",identity:null,plan:{operations:[op(weather)]}});
  commit("rain");
  const snapshot = e.snapshot();
  validateWeatherOverrideRestore(snapshot,life,true);
  assert.throws(()=>validateWeatherOverrideRestore(snapshot,life,false));
  assert.throws(()=>validateWeatherOverrideRestore({...snapshot,journal:previous.journal},life,true));
  for(const env of [{closed:[]},{closed:[],weatherOverrides:{room:"clear"}}]) {
    const corrupt=structuredClone(snapshot);
    corrupt.world.attributes["life.environment"]=env as Json;
    assert.throws(()=>validateWeatherOverrideRestore(corrupt,life,true));
  }
  commit("release");
  validateWeatherOverrideRestore(e.snapshot(),life,true);
  assert.throws(()=>validateWeatherOverrideRestore(e.snapshot(),life,false));
});
