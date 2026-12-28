import assert from "node:assert/strict";
import test from "node:test";
import type { SimulationEngine } from "../src/core/engine.ts";
import type { Json } from "../src/core/json.ts";
import { townLife } from "../src/content/town/life.ts";
import { townStart } from "../src/content/town/simulation.ts";
import { giftResource, validateWeatherOverrideRestore } from "../src/divine/power-effects.ts";
import { defaultPolicy } from "../src/divine/protocol.ts";
import { createDivineRegistry, directPower, restoreDivine } from "../src/divine/runtime.ts";
import { publicPassage } from "../src/content/town/power-rules.ts";
import { explicitWeatherAt, weatherAt } from "../src/life/places.ts";
import { lifeEnvironment } from "../src/life/runtime.ts";
import type { Environment, Person } from "../src/life/types.ts";
import { startStoryWorld, storyView } from "../src/story/runtime.ts";
import { forkSave, rejectAtomic, rejectEdits } from "./fixtures/world-contract.ts";
const life = townLife();
const op = (weather: string, place = "room") => ({ op: "weather.override", place, weather });
const gift = (key: string, quantity: Json, actor = "lead") => ({ op: "gift", actor, key, quantity });
const envOf = (e: SimulationEngine) => e.attribute("life.environment") as Environment;
const girl = (e: SimulationEngine) => e.attribute("life.person.lead") as Person;


function scenario() {
  const policy=defaultPolicy();
  policy.initial.push("resources","environment");
  const config={life,policy,opportunities:{activities:[],willingness:{}},
    formalPowers:{active:()=>true,protagonist:"lead",passage:publicPassage}};
  const registry=createDivineRegistry(config);
  registry.registerBehavior({id:"fixture.background",run(ctx,weather) {
    const env=lifeEnvironment(ctx);
    env.weather=weather as NonNullable<Environment["weather"]>;
    ctx.setAttribute("life.environment",env);
  }});
  const w=startStoryWorld(registry,townStart);
  const restore=(s:ReturnType<typeof w.snapshot>)=>restoreDivine(registry,config,s);
  const apply=(...operations:Json[])=>directPower(w,"try-"+w.historySize,{operations});
  return {w,restore,apply};
}

test("局部天象覆盖不改变街上天气，解除时读取最新自然状态而非旧预报",()=>{
  const {w,apply,restore}=scenario();
  assert.equal(explicitWeatherAt(life,envOf(w),"room"),undefined);
  w.runBehavior("fixture.background",{residential:"rain"});
  apply(op("clear"));
  assert.deepEqual(["room","street"].map(place=>weatherAt(life,envOf(w),place)),["clear","rain"]);
  apply(op("rain"),op("rain"));
  w.runBehavior("fixture.background",{residential:"cloudy"});
  const copy=forkSave(w,restore);
  for(const e of [w,copy]){
    for(const sky of ["cloudy","rain"]){
      if(sky==="rain"){
        e.runBehavior("fixture.background",{residential:sky});
        directPower(e,"repeat",{operations:[op("rain")]});
      }
      assert.equal(weatherAt(life,envOf(e),"room"),"rain");
      directPower(e,"release-"+sky,{operations:[op("release")]});
      assert.equal(envOf(e).weatherOverrides,undefined);
      assert.equal(weatherAt(life,envOf(e),"room"),sky);
      rejectAtomic(e,()=>directPower(e,"empty",{operations:[op("release")]}),/没有可以解除/);
    }
  }
  assert.deepEqual(w.snapshot(),copy.snapshot());
  assert.deepEqual(restore(copy.snapshot()).snapshot(),w.snapshot());
});

test("父子覆盖分别生效；只改状态或抹去历史都无法伪装成人工天气",()=>{
  const background = {closed:[], weather:{residential:"rain" as const,room:"cloudy" as const}};
  assert.equal(weatherAt(life, background, "room"), "cloudy");
  assert.equal(weatherAt(life, {...background, weatherOverrides:{residential:"clear"}}, "room"), "clear");
  const nested: Environment = {...background,weatherOverrides:{residential:"clear",room:"rain"}};
  assert.equal(weatherAt(life, nested, "room"), "rain");
  assert.equal(weatherAt(life, nested, "street"), "clear");
  assert.equal(explicitWeatherAt(life, nested, "school"), undefined);
  const {w,restore,apply}=scenario();
  const blank=w.snapshot();
  validateWeatherOverrideRestore(blank,life,false);
  assert.equal(envOf(w).weatherOverrides,undefined);
  for(const invalid of [{nowhere:"rain"},{room:"cloudy"},{room:1},["clear"]]){
    const bad=w.snapshot();
    bad.world.attributes["life.environment"]={closed:[],weatherOverrides:invalid} as Json;
    assert.throws(()=>restore(bad));
  }
  apply(op("rain"));
  const live=w.snapshot();
  validateWeatherOverrideRestore(live,life,true);
  assert.throws(()=>validateWeatherOverrideRestore(live,life,false));
  rejectEdits(live,s=>validateWeatherOverrideRestore(s,life,true),{
    "记录缺失":s=>{Object.assign(s,{journal:blank.journal});},
    "丢失状态":s=>{s.world.attributes["life.environment"]={closed:[]};},
    "篡改天气":s=>{s.world.attributes["life.environment"]={closed:[],weatherOverrides:{room:"clear"}};},
  });
  apply(op("release"));
  assert.throws(()=>validateWeatherOverrideRestore(w.snapshot(),life,false));
  assert.deepEqual(restore(w.snapshot()).snapshot(),w.snapshot());
});

test("定点施法需要人确实在场，在途不能套用上一处地址",()=>{
  const {w,apply}=scenario();
  for(const bad of [op("cloudy"),op("rain","park"),op("rain","unknown"),{...op("rain"),future:true}])
    rejectAtomic(w,()=>apply(gift("cny",1),bad));
  for(let step=0;step<1440&&!girl(w).active.some(r=>r.route);step++) w.advanceVirtual(60_000);
  assert.ok(girl(w).active.some(r=>r.route));
  rejectAtomic(w,()=>apply(op("rain",girl(w).place)),/正在路上/);
});

test("赠予只接受有定义的正整数；整批落到财物与实际保质期，不虚构心情或已食用",()=>{
  const {w,restore,apply}=scenario();
  assert.deepEqual(giftResource(life,"lead",gift("cny",60)), {op:"resource",actor:"lead",key:"cny",delta:60});
  for(const bad of [gift("milk",0),gift("milk",2.5),gift("cny",-12),gift("novel","1"),gift("milk",3),gift("unknown",1),
    gift("milk",1,"shiori"),{...gift("pudding",1),mood:3},{...gift("pudding",1),op:"item"}]) {
    rejectAtomic(w,()=>apply(gift("cny",1),bad));
  }
  const lab = {...life, inventoryCaps:{...life.inventoryCaps,testflag:10}};
  assert.throws(()=>giftResource(lab,"lead",gift("testflag",1)), /物品/);
  const before=girl(w), journal=w.historySize;
  const operations=[gift("cny",60),gift("pudding",1)];
  directPower(w,"parcel",{operations});
  const after=girl(w);
  assert.equal(after.resources.cny,before.resources.cny!+60);
  assert.equal(after.resources.pudding,(before.resources.pudding??0)+1);
  assert.ok(after.supplies!.held.pudding!.some(lot=>lot.until!==null&&lot.until>w.nowMs));
  for(const field of ["mood","traits","active"] as const) assert.deepEqual(after[field],before[field]);
  assert.ok(w.historyTail(w.historySize-journal).some(n=>n.id==="life.resource"));
  assert.ok(!storyView(w).observations.some(o=>o.tag==="divine-resource"));
  const other=forkSave(w,restore);
  directPower(other,"parcel",{operations});
  assert.deepEqual(other.snapshot(),w.snapshot());
  rejectAtomic(w,()=>apply(gift("cny",4),gift("pudding",2)),/超出/);
});
