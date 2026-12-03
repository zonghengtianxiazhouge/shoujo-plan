import assert from "node:assert/strict";
import test from "node:test";
import { townLife } from "../src/content/town/life.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import type { Json } from "../src/core/json.ts";
import { applyPassage, installPassage, PASSAGE_EXPIRY, validatePassageRestore } from "../src/divine/passage.ts";
import { COMMIT } from "../src/divine/protocol.ts";
import { finishDue, nextAction, startAction } from "../src/life/actions.ts";
import type { ActionWorld } from "../src/life/actions.ts";
import { conditions, location, open, route } from "../src/life/places.ts";
import { createLifeRegistry, sendLifeInput, startLifeWorld } from "../src/life/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Environment, Fact, Person, Route } from "../src/life/types.ts";

const config = townLife();
const rules = { places:["school","library","bookstore","park"], durations:[60,180,360] };
const at = (h: number, m = 0) => Date.UTC(2026, 11, 6, h, m);
const cmd = (place: string, closed = false, durationMinutes = 60) => ({ op:"passage", place, closed, durationMinutes });
const envOf = (e: SimulationEngine) => e.attribute("life.environment") as Environment;

// Small P2 clock/actor + P5 kernel fixture, apart from the production P5 permission/receipt integration tests.
function setup(startMs: number) {
  const registry = createLifeRegistry(config);
  installPassage(registry, () => config);
  registry.registerBehavior({id:COMMIT,run(ctx, raw) {
    for (const op of (raw as {plan:{operations:Json[]}}).plan.operations) applyPassage(ctx, config, rules, op);
  }});
  const engine = startLifeWorld(registry, {seed:248, startMs});
  return {registry, engine, run: (...operations: Json[]) => engine.runBehavior(COMMIT, {plan:{operations}})};
}

test("通行：限时开放改变真实营业时间和寻路，无通行操作的原存档不变", () => {
  const {engine,run} = setup(at(23,40));
  const before = engine.snapshot();
  validatePassageRestore(before,config,rules);
  assert.deepEqual(engine.snapshot(), before);
  assert.equal(route(config,envOf(engine),"commerce","bookstore",engine.nowMs,"lead"),null);
  run(cmd("bookstore"));
  const env = envOf(engine);
  assert.equal(route(config,env,"commerce","bookstore",engine.nowMs,"lead")?.travelMinutes,2);
  assert.equal(open(config,env,"bookstore",engine.nowMs+60*MINUTE),false);
  assert.equal(conditions(config,env,"bookstore",{facility:"screen"},engine.nowMs,()=>false), "missing-facility");
  assert.equal(conditions(config,env,"bookstore",{present:"bookseller"},engine.nowMs,()=>false), "not-present");
  assert.equal(open({...config,places:{...config.places,commerce:{...config.places.commerce!,opens:[500,600]}}},
    env,"bookstore",engine.nowMs,"lead"),false);
  assert.equal(route({...config,edges:[]},env,"commerce","bookstore",engine.nowMs,"lead"),null);
  const cut = {...config,edges:config.edges.map(e=>({...e,opens:[500,600] as const}))};
  assert.equal(route(cut,env,"commerce","bookstore",engine.nowMs,"lead"),null);
});

test("通行：私宅、访问限制、未登记地址和无效时长不可用；多操作事务不留半笔", () => {
  const {engine,run}=setup(at(12));
  const before=engine.snapshot();
  for (const invalid of [cmd("room"),cmd("classroom"),cmd("unregistered"),cmd("school",false,0),cmd("library",true,1.5)])
    assert.throws(()=>run(cmd("library"),invalid));
  assert.deepEqual(engine.snapshot(),before);
  assert.equal(open(config,{closed:[]},"room",engine.nowMs,"rina"),false);
  const registry=createLifeRegistry(config);
  installPassage(registry,()=>config);
  registry.registerBehavior({id:"test.private",run:ctx=>{ applyPassage(ctx,config,{places:["room"],durations:[60]},cmd("room")); }});
  const privateTest=startLifeWorld(registry,{seed:31,startMs:at(12)});
  assert.throws(()=>privateTest.runBehavior("test.private",null),/公共地点/);
});

test("通行：替代覆盖取消旧计时，保留底层自然变化，跨日读档与不中断完全相同", () => {
  const {engine,registry,run}=setup(at(23,40));
  run(cmd("bookstore"),cmd("bookstore",false,180));
  assert.equal(engine.snapshot().world.events.filter(e=>e.id===PASSAGE_EXPIRY).length,1);
  engine.advanceVirtual(30*MINUTE);  // crosses midnight
  sendLifeInput(engine,{type:"environment",place:"bookstore",closed:true}); // independent world change
  assert.ok(open(config,envOf(engine),"bookstore",engine.nowMs,"lead"));
  const live=engine.snapshot();
  validatePassageRestore(live,config,rules);
  const restored=new SimulationEngine(registry,live);
  engine.advanceVirtual(150*MINUTE); restored.advanceVirtual(150*MINUTE);
  assert.deepEqual(engine.snapshot(),restored.snapshot());
  assert.deepEqual(envOf(engine).closed,["bookstore"]);
  assert.equal(envOf(engine).passages,undefined);
  assert.equal(open(config,envOf(engine),"bookstore",engine.nowMs,"lead"),false);
  validatePassageRestore(engine.snapshot(),config,rules);
});

test("通行：同刻过期不依赖同刻唤醒顺序；恢复时拒绝残缺、重复及篡改的记录", () => {
  const {engine,run}=setup(at(12));
  run(cmd("park",true),cmd("library",true));
  const saved=engine.snapshot(), expires=engine.nowMs+60*MINUTE;
  for (const place of ["park","library"]) {
    assert.equal(open(config,envOf(engine),place,expires-1),false);
    assert.equal(open(config,envOf(engine),place,expires),true); // BEFORE cleanup handlers run
  }
  const missing=structuredClone(saved);
  const gate=(missing.world.attributes["life.environment"] as Environment).passages!;
  delete gate.park;
  missing.world.events.splice(missing.world.events.findIndex(e=>e.id===PASSAGE_EXPIRY&&e.payload==="park"),1);
  assert.throws(()=>validatePassageRestore(missing,config,rules),/通行/);
  for (const tweak of ["queue","state","sequence","note","extra"] as const) {
    const bad=structuredClone(saved), e=bad.world.events.find(e=>e.id===PASSAGE_EXPIRY)!, env=bad.world.attributes["life.environment"] as Environment;
    if (tweak==="queue") bad.world.events.splice(bad.world.events.indexOf(e),1);
    if (tweak==="state") env.passages!.park!.closed=false;
    if (tweak==="sequence") env.passages!.park!.sequence++;
    if (tweak==="extra") bad.world.events.push({...e,sequence:99999});
    if (tweak==="note") (bad.journal.find(j=>j.id==="divine.passage-timer")!.payload as {until:number}).until++;
    assert.throws(()=>validatePassageRestore(bad,config,rules),/通行/);
  }
  engine.advanceVirtual(60*MINUTE);
  assert.equal(envOf(engine).passages,undefined);
  validatePassageRestore(engine.snapshot(),config,rules);
});

test("通行：父级关闭允许沿现有边离开，即使出口先穿过同校教室；不能借此进入或停留", () => {
  const {engine,run}=setup(at(13));
  run(cmd("school",true),cmd("library"));
  const env=envOf(engine);
  assert.equal(open(config,env,"library",engine.nowMs,"lead"),false);
  assert.equal(route(config,env,"street","library",engine.nowMs,"lead"),null);
  const exit=route(config,env,"rooftop","street",engine.nowMs,"lead");
  assert.deepEqual(exit?.nodes,["rooftop","classroom","school","street"]);
  assert.equal(exit?.travelMinutes,17);
  assert.equal(route(config,env,"rooftop","classroom",engine.nowMs,"lead"),null);
  const priv={...config,places:{...config.places,classroom:{...config.places.classroom!,access:["rina"]}}};
  assert.equal(route(priv,env,"rooftop","street",engine.nowMs,"lead"),null);
});

test("通行：在途者不瞬移；到达被封的中间路口才停止，已走过的路段不会倒退", () => {
  const {engine}=setup(at(13)), start=engine.nowMs;
  const path:Route={nodes:["rooftop","classroom","school","street","room"],travelMinutes:20,passageChecked:true};
  const w:ActionWorld={config,person:engine.attribute("life.person.lead") as Person,env:{closed:[]},now:start,
    actor:"lead",peerPlace:()=>null,resource:()=>{},fact:f=>facts.push(f)};
  const facts:Fact[]=[];
  w.person.active=[];w.person.suspended=[];w.person.place="rooftop";
  startAction(w,{id:config.travelAction,source:"test",score:0,route:path});
  w.now+=4*MINUTE;
  w.env={closed:[],passages:{street:{closed:true,start:w.now,until:w.now+60*MINUTE,sequence:0}}};
  assert.equal(location(w.person),null);
  assert.equal(nextAction(w),start+17*MINUTE);
  finishDue(w);assert.equal(location(w.person),null);
  w.now=start+17*MINUTE;finishDue(w);
  assert.equal(location(w.person),"school");
  assert.equal(facts.at(-1)?.phase,"fail");
  assert.equal(facts.some(f=>f.phase==="complete"),false);
  // A closure behind the traveler cannot pull them back to their starting point.
  w.now=start;w.person.place="rooftop";w.env={closed:[]};
  startAction(w,{id:config.travelAction,source:"test",score:0,route:path});
  w.now=start+4*MINUTE;w.env={closed:[],passages:{classroom:{closed:true,start:w.now,until:w.now+60*MINUTE,sequence:0}}};
  finishDue(w);
  w.now=start+20*MINUTE;finishDue(w);
  assert.equal(location(w.person),"room");
});
