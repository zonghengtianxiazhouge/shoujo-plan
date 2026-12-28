import assert from "node:assert/strict";
import test from "node:test";
import { divineLab, labStart, studyPower, workshopPlan } from "../src/content/divine-lab.ts";
import { startStoryWorld, storyView, createStoryRegistry } from "../src/story/runtime.ts";
import { knownBy } from "../src/story/ledger.ts";
import { createDivineRegistry, directPower, divineLife, divineView, outcome, restoreDivine } from "../src/divine/runtime.ts";
import { COMMIT, GRANT, SET_EXTENSIONS, STATE } from "../src/divine/protocol.ts";
import { freezeQueries } from "../src/divine/query.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Person } from "../src/life/types.ts";
import type { Json } from "../src/core/json.ts";
import { campusLife } from "../src/content/story-lab.ts";
import { rejectAtomic, rejectEdits, forkSave, advanceTogether } from "./fixtures/world-contract.ts";
const op = (...operations: Json[]) => ({ operations });
const rain = { op: "weather", place: "room", weather: "rain" };
const coins = { op: "resource", actor: "lead", key: "coins", delta: 2 };
function setup(config = divineLab()) {
  const registry = createDivineRegistry(config);
  return { config, registry, world: startStoryWorld(registry, labStart) };
}

test("授予不含冷却：同地两次天气均目击，远处一次只有客观记录",()=>{
  const {world:w,config,registry}=setup();
  const restore=(data:ReturnType<typeof w.snapshot>)=>restoreDivine(registry,config,data);
  assert.deepEqual(divineView(w).powers,["observe","communicate"]);
  rejectAtomic(w,()=>directPower(w,"rain",op(rain)),/解锁/);
  w.runBehavior(GRANT,"environment");
  const actor=w.attribute("life.person.lead");
  const events=[rain,{...rain,weather:"clear"},{...rain,place:"shop"}];
  for(const [i,event] of events.entries()){
    directPower(w,"sky-"+i,op(event));
    const state=storyView(w);
    assert.equal(state.facts.filter(f=>f.tag==="divine-weather").length,i+1);
    assert.equal(knownBy(state,"lead",w.nowMs).filter(o=>o.tag==="divine-weather").length,Math.min(i+1,2));
    assert.deepEqual(w.attribute("life.person.lead"),actor);
  }
  rejectAtomic(w,()=>directPower(w,"grant",op(coins)),/解锁/);
  w.runBehavior(GRANT,"resources");
  const receipt=directPower(w,"grant",op(coins));
  const copy=forkSave(w,restore);
  assert.deepEqual(directPower(copy,"grant",op(coins)),receipt);
  assert.deepEqual(copy.snapshot(),w.snapshot());
  rejectAtomic(copy,()=>directPower(copy,"grant",op({...coins,delta:-1})),/不一致/);
  assert.ok(divineView(copy).powers.includes("weather"));
  const foreign=startStoryWorld(createStoryRegistry(campusLife()),labStart);
  assert.throws(()=>restore(foreign.snapshot()),/规则集/);
});

test("批内目录和计划共同回滚；改正后同一请求可履约一次",()=>{
  const {world:w,registry,config}=setup();
  w.runBehavior(GRANT,"final");
  const steps=(workshopPlan() as {operations:Json[]}).operations;
  const run=(...tail:Json[])=>directPower(w,"craft",op(rain,...steps,...tail));
  rejectAtomic(w,()=>run({...coins,delta:-999}));
  assert.equal(outcome(w,"craft"),"unknown");
  run();
  const life=divineLife(w,config.life);
  assert.ok(life.edges.some(edge=>edge.to==="annex"));
  assert.equal(life.actions.craft?.facility,"workbench");
  w.advanceVirtual(11*MINUTE);
  assert.equal(storyView(w).active["divine.workshop"]?.slot?.stage,"soft");
  assert.equal(outcome(w,"craft"),"pending");
  const copy=forkSave(w,s=>restoreDivine(registry,config,s));
  advanceTogether(w,copy,1540*MINUTE);
  assert.equal(outcome(w,"craft"),"fulfilled");
  assert.equal((w.attribute("life.person.lead") as Person).resources.bookmark,1);
  assert.ok(storyView(w).facts.some(f=>f.tag==="appointment-started"));
  run();
  assert.deepEqual(w.snapshot(),copy.snapshot());
});

test("授予、按档开关与绑定三者缺一不可；关闭后不影响普通授权和已完成操作",()=>{
  const {world:w,registry,config}=setup();
  const restore=(s:ReturnType<typeof w.snapshot>)=>restoreDivine(registry,config,s);
  const base=w.snapshot(), replay=forkSave(w,restore);
  assert.equal(divineView(w).extensionsEnabled,false);
  const study=(id:string,extra:Record<string,Json>={})=>directPower(w,id,op({op:studyPower,delta:2,...extra}));
  const query=()=>freezeQueries(w,config,"preview","f".repeat(64));
  const knowledge=()=>(w.attribute("life.person.lead") as Person).attributes.knowledge!;
  w.runBehavior(SET_EXTENSIONS,true);
  w.runBehavior(GRANT,"resources");
  rejectAtomic(w,()=>study("learn"),/解锁/);
  assert.deepEqual(query()({topic:"powers",path:["extensions"]}),{rows:[],next:null});
  w.runBehavior(GRANT,"fixture-study");
  assert.deepEqual(query()({topic:"powers",path:["extensions",studyPower,"key"]}),{value:"knowledge"});
  rejectAtomic(w,()=>study("learn",{key:"trust"}));
  const before=knowledge();
  study("learn");
  assert.equal(knowledge(),before+2);
  const other=forkSave(w,restore);
  w.runBehavior(SET_EXTENSIONS,false);
  rejectAtomic(w,()=>study("learn-more"),/开关已关闭/);
  rejectAtomic(w,()=>w.runBehavior(SET_EXTENSIONS,{enabled:true}),/布尔/);
  assert.equal(divineView(other).extensionsEnabled,true);
  assert.ok(divineView(w).powers.includes(studyPower));
  directPower(w,"coins",op(coins));
  for(const row of w.snapshot().journal.slice(base.journal.length)){
    if(row.kind==="behavior"&&[COMMIT,GRANT,SET_EXTENSIONS].includes(row.id)) replay.runBehavior(row.id,row.payload);
  }
  assert.deepEqual(w.snapshot(),replay.snapshot());
  assert.equal(divineView(forkSave(w,restore)).extensionsEnabled,false);
  rejectEdits(w.snapshot(),restore,{
    "删除设置":s=>{Reflect.deleteProperty(s.world.attributes[STATE] as object,"extensionsEnabled");},
    "只改状态":s=>{(s.world.attributes[STATE] as Record<string,Json>).extensionsEnabled=true;},
    "执行时未启用":s=>{Object.assign(s,{journal:s.journal.filter(e=>e.id!==SET_EXTENSIONS||e.payload!==true)});},
  });
});

test("完整授权不等于可直接写人物、伪造活动或篡改意愿",()=>{
  const {world}=setup();
  world.runBehavior(GRANT,"final");
  world.runBehavior(GRANT,"fixture-study");
  const chain = (effects: Json[]) => ({ op: "chain.create", id: "x", version: 1, deadline: 10,
    steps: [{ kind: "occasion", start: 1, end: 8, effects }] });
  for (const bad of [
    { op: "extension.study", delta: 10 }, { op: "wish", operations: [rain] },
    chain([{ type: "mood", actor: "lead", key: "ease", delta: 8 }]),
    { ...chain([]), traits: [{ actor: "lead", key: "trust", delta: 99 }] },
    { op: "activity", id: "a", label: "a", place: "room", minutes: 2, phases: [{ mood: { ease: 9 } }] },
    { op: "person", id: "npc", label: "NPC", place: "room", memory: ["false"] },
    { op: "schedule", id: "forced", actor: "lead", activity: "divine-chat", place: "room", days: [1], start: 0, window: 5 },
  ]) rejectAtomic(world,()=>directPower(world,"batch",op(coins,bad as Json)));
});
