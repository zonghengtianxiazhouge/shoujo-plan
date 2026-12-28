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
import { advanceTogether, rejectAtomic, rejectEdits, forkSave } from "./fixtures/world-contract.ts";

const config = townLife();
const rules = { places:["school","library","bookstore","park"], durations:[60,180,360] };
const at = (h: number, m = 0) => Date.UTC(2026, 11, 6, h, m);
const cmd = (place: string, closed = false, durationMinutes = 60) => ({ op:"passage", place, closed, durationMinutes });
const envOf = (e: SimulationEngine) => e.attribute("life.environment") as Environment;

// 这里独立开放学校父节点以检验离场算法，实际青庭权限表始终不开放学校。
function setup(startMs: number) {
  const registry = createLifeRegistry(config);
  installPassage(registry, () => config);
  registry.registerBehavior({id:COMMIT,run(ctx, raw) {
    for (const op of (raw as {plan:{operations:Json[]}}).plan.operations) applyPassage(ctx, config, rules, op);
  }});
  const engine = startLifeWorld(registry, {seed:248, startMs});
  return {registry, engine, run: (...operations: Json[]) => engine.runBehavior(COMMIT, {plan:{operations}})};
}

test("深夜特许只解除营业时间，不创建道路、设施、工作人员和通向封闭父地点的捷径",()=>{
  const {engine,run}=setup(at(23,40));
  const before=engine.snapshot();
  validatePassageRestore(before,config,rules);
  assert.deepEqual(engine.snapshot(),before);
  const path=(map=config)=>route(map,envOf(engine),"commerce","bookstore",engine.nowMs,"lead");
  assert.equal(path(),null);
  run(cmd("bookstore"));
  assert.equal(path()?.travelMinutes,2);
  const env=envOf(engine);
  for(const [need,missing] of [[{facility:"screen"},"missing-facility"],[{present:"bookseller"},"not-present"]] as const)
    assert.equal(conditions(config,env,"bookstore",need,engine.nowMs,()=>false),missing);
  for(const map of [{...config,edges:[]},{...config,edges:config.edges.map(e=>({...e,opens:[500,600] as const}))}])
    assert.equal(path(map),null);
  assert.equal(open({...config,places:{...config.places,commerce:{...config.places.commerce!,opens:[500,600]}}},
    env,"bookstore",engine.nowMs,"lead"),false);
  assert.equal(open(config,env,"bookstore",engine.nowMs+60*MINUTE-1),true);
  assert.equal(open(config,env,"bookstore",engine.nowMs+60*MINUTE),false);
});

test("私宅与未授权通行不会留下同批计时器，即使临时允许表错列私宅",()=>{
  const {engine,run}=setup(at(12));
  for (const invalid of [cmd("room"),cmd("classroom"),cmd("unregistered"),cmd("school",false,0),cmd("library",true,1.5)])
    rejectAtomic(engine,()=>run(cmd("library"),invalid));
  assert.equal(open(config,{closed:[]},"room",engine.nowMs,"rina"),false);
  const registry=createLifeRegistry(config);
  installPassage(registry,()=>config);
  registry.registerBehavior({id:"test.private",run:ctx=>{ applyPassage(ctx,config,{places:["room"],durations:[60]},cmd("room")); }});
  const privateTest=startLifeWorld(registry,{seed:31,startMs:at(12)});
  rejectAtomic(privateTest,()=>privateTest.runBehavior("test.private",null),/公共地点/);
});

test("续期取消旧定时器，跨午夜自然闭馆在新期限结束后重新生效",()=>{
  const {engine,registry,run}=setup(at(23,40));
  run(cmd("bookstore"),cmd("bookstore",false,180));
  assert.equal(engine.snapshot().world.events.filter(e=>e.id===PASSAGE_EXPIRY).length,1);
  engine.advanceVirtual(30*MINUTE);  // crosses midnight
  sendLifeInput(engine,{type:"environment",place:"bookstore",closed:true}); // independent world change
  assert.ok(open(config,envOf(engine),"bookstore",engine.nowMs,"lead"));
  const clone=forkSave(engine,s=>{validatePassageRestore(s,config,rules);return new SimulationEngine(registry,s);});
  advanceTogether(engine,clone,30*MINUTE,120*MINUTE-1);
  assert.ok(open(config,envOf(clone),"bookstore",clone.nowMs,"lead"));
  advanceTogether(engine,clone,1);
  assert.deepEqual(envOf(engine).closed,["bookstore"]);
  assert.equal(envOf(engine).passages,undefined);
  assert.equal(open(config,envOf(engine),"bookstore",engine.nowMs,"lead"),false);
  validatePassageRestore(engine.snapshot(),config,rules);
});

test("同时到期的通行按半开区间判定；定时器、环境和交易凭证必须一一对应",()=>{
  const {engine,run}=setup(at(12));
  run(cmd("park",true),cmd("library",true));
  const saved=engine.snapshot(), expires=engine.nowMs+60*MINUTE;
  for (const place of ["park","library"]) {
    assert.equal(open(config,envOf(engine),place,expires-1),false);
    assert.equal(open(config,envOf(engine),place,expires),true); // BEFORE cleanup handlers run
  }
  const timer=(s:typeof saved)=>s.world.events.find(e=>e.id===PASSAGE_EXPIRY&&e.payload==="park")!;
  const gate=(s:typeof saved)=>(s.world.attributes["life.environment"] as Environment).passages!;
  const remove=(s:typeof saved)=>s.world.events.splice(s.world.events.indexOf(timer(s)),1);
  rejectEdits(saved,s=>validatePassageRestore(s,config,rules),{
    "删除队列与状态":s=>{remove(s);delete gate(s).park;},
    "删除队列":remove,
    "重复队列":s=>{s.world.events.push({...timer(s),sequence:99999});},
    "改写开关":s=>{gate(s).park!.closed=false;},
    "改写序号":s=>{gate(s).park!.sequence++;},
    "改写回执时刻":s=>{(s.journal.find(e=>e.id==="divine.passage-timer")!.payload as {until:number}).until++;},
  },/通行/);
  engine.advanceVirtual(60*MINUTE);
  assert.equal(envOf(engine).passages,undefined);
  validatePassageRestore(engine.snapshot(),config,rules);
});

test("学校封闭只允许沿有效边撤离，不能进场、校内转移或穿越私属房间",()=>{
  const {engine,run}=setup(at(13));
  run(cmd("school",true),cmd("library"));
  const env=envOf(engine);
  assert.equal(open(config,env,"library",engine.nowMs,"lead"),false);
  for(const [from,to] of [["street","library"],["rooftop","classroom"]] as const)
    assert.equal(route(config,env,from,to,engine.nowMs,"lead"),null);
  const exit=route(config,env,"rooftop","street",engine.nowMs,"lead");
  assert.deepEqual(exit?.nodes,["rooftop","classroom","school","street"]);
  assert.equal(exit?.travelMinutes,17);
  const priv={...config,places:{...config.places,classroom:{...config.places.classroom!,access:["rina"]}}};
  assert.equal(route(priv,env,"rooftop","street",engine.nowMs,"lead"),null);
});

for(const [blocked,minutes,destination,phase] of [["street",17,"school","fail"],["classroom",20,"room","complete"]] as const)
  test("行走中临时封路，只在真实抵达时结算："+blocked,()=>{
  const {engine}=setup(at(13)), start=engine.nowMs;
  const path:Route={nodes:["rooftop","classroom","school","street","room"],travelMinutes:20,passageChecked:true};
  const w:ActionWorld={config,person:engine.attribute("life.person.lead") as Person,env:{closed:[]},now:start,
    actor:"lead",peerPlace:()=>null,resource:()=>{},fact:f=>facts.push(f)};
  const facts:Fact[]=[];
  w.person.active=[];w.person.suspended=[];w.person.place="rooftop";
  startAction(w,{id:config.travelAction,source:"test",score:0,route:path});
  w.now+=4*MINUTE;
  w.env={closed:[],passages:{[blocked]:{closed:true,start:w.now,until:w.now+60*MINUTE,sequence:0}}};
  if(blocked==="street") assert.equal(nextAction(w),start+17*MINUTE);
  for(const time of [w.now,start+minutes*MINUTE-1]) {
    w.now=time;
    finishDue(w);
    assert.equal(location(w.person),null);
  }
  w.now=start+minutes*MINUTE;
  finishDue(w);
  assert.equal(location(w.person),destination);
  assert.equal(facts.at(-1)?.phase,phase);
  assert.equal(facts.filter(f=>f.phase==="complete").length,phase==="complete"?1:0);
});
