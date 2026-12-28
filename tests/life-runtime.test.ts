import assert from "node:assert/strict";
import test from "node:test";
import { resumeCached } from "../src/app/session.ts";
import { lifeLab } from "../src/content/life-lab.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import { createDebugRegistry, startDebugWorld } from "../src/debug/rules.ts";
import { project } from "../src/life/attributes.ts";
import { createLifeRegistry, INPUT, lifeView, sendLifeInput, startLifeWorld, WAKE } from "../src/life/runtime.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Fact, LifeConfig, Person } from "../src/life/types.ts";
import { readManualSave, readRuntimeCache, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { advanceTogether, forkSave, rejectAtomic, rejectEdits } from "./fixtures/world-contract.ts";

const monday = Date.UTC(2026, 11, 7);
const options = (startMs = monday + 7 * 60 * MINUTE) => ({ seed: 20261201, startMs });
const start = (config: LifeConfig = lifeLab, at?: number) => startLifeWorld(createLifeRegistry(config), options(at));
const lead = (engine: SimulationEngine, config: LifeConfig = lifeLab) => lifeView(engine, config).people.find((p) => p.id === "lead")!;
const actorFacts = (engine: SimulationEngine, target = "lead") => engine.snapshot().journal
  .filter((e) => e.id === "life.action").map((e) => e.payload as Fact).filter((e) => e.actor === target);
const moves = (e: SimulationEngine, mins: number) => e.advanceVirtual(mins * MINUTE);
const op = (engine: SimulationEngine, id: string, actor = "lead") => sendLifeInput(engine, { type: "opportunity", id, actor });

// Compare one continuous step against a save, a sample one millisecond
// before the transition and a second sample at its exact timestamp.
function span(engine: SimulationEngine, minutes: number, config: LifeConfig = lifeLab) {
  const fork = forkSave(engine,s=>new SimulationEngine(createLifeRegistry(config),s));
  moves(engine,minutes);
  fork.advanceVirtual(minutes*MINUTE-1);
  fork.advanceVirtual(1);
  assert.deepEqual(fork.snapshot(),engine.snapshot());
}

test("隐藏的水分照常结算，禁用的体力不结算；投影时长与强度都不会改变引擎", () => {
  const config = structuredClone(lifeLab);
  config.attributes.rates.water!.visible = false;
  config.attributes.rates.energy!.enabled = false;
  const engine = start(config);
  const before = engine.snapshot();
  const person = engine.attribute("life.person.lead") as Person;
  const active = {...person,active:person.active.map(r=>({...r,id:"walk"}))};
  for (const minutes of [1,60]) {
    const at = person.lastMs + minutes*MINUTE;
    const low = project(config,person,at), high = project(config,active,at);
    for (const key of ["satiety","water"]) assert.ok(high.attributes[key]! < low.attributes[key]!);
    assert.equal(high.attributes.energy,person.attributes.energy);
    assert.equal(Object.hasOwn(lead(engine,config).attributes,"water"),false);
    assert.deepEqual(engine.snapshot(),before);
  }
});

function concurrentLesson() {
  const engine = start();
  moves(engine, 125);
  assert.equal(lead(engine).location, "classroom");
  assert.equal(lead(engine).active.some((x) => x.id === "study"), true);
  op(engine, "demand");
  assert.equal(lead(engine).active.some((x) => x.id === "divine-chat"), false);
  op(engine, "hello");
  assert.deepEqual(lead(engine).active.filter((x) => x.id !== "drink").map((x) => x.id), ["study", "divine-chat"]);
  op(engine, "rain");
  assert.ok(lead(engine).statuses.rain);
  assert.ok(lead(engine).statuses["class-time"]);
  return engine;
}

test("拒绝强求后仍可边上课边交谈；半程警报只挂起已获得的进度", () => {
  const engine = concurrentLesson();
  moves(engine, 26); // Study has already awarded its first half when the alarm arrives.
  const before = lead(engine).attributes.knowledge!;
  op(engine, "alarm");
  assert.ok(lead(engine).statuses.rattled);
  assert.equal(lead(engine).active.some((x) => x.id === "study"), false);
  assert.equal(lead(engine).suspended.some((x) => x.id === "study" && x.progress > 0.5), true);
  assert.equal(lead(engine).attributes.knowledge, before);
  span(engine, 43);
  const work = actorFacts(engine).filter((f) => f.action === "study");
  assert.deepEqual(work.map((f) => f.phase), ["start", "progress", "interrupt", "resume", "complete"]);
  assert.ok(work.every((f) => f.serial === work[0]!.serial));
  assert.equal(lead(engine).attributes.knowledge, 11.5);
});

test("同一堂课临时封校只清课堂状态，放行后可恢复，不影响并行交谈和下雨", () => {
  const engine = concurrentLesson();
  const reopened = forkSave(engine,s=>new SimulationEngine(createLifeRegistry(lifeLab),s));
  for (const world of [engine,reopened]) {
    sendLifeInput(world,{type:"environment",place:"school",closed:true});
    const p = lead(world);
    assert.equal(p.statuses["class-time"],undefined);
    assert.ok(p.statuses.rain);
    assert.ok(p.active.some(run=>run.id==="divine-chat"));
    assert.ok(!p.active.some(run=>run.id==="study"));
    op(world,"rain");
    assert.equal(lead(world).statuses["class-time"],undefined);
    sendLifeInput(world,{type:"environment",place:"school",closed:false});
    assert.ok(lead(world).statuses["class-time"]);
  }
  assert.deepEqual(reopened.snapshot(),engine.snapshot());
});

function shoppingConfig(coins: number): LifeConfig {
  const config = structuredClone(lifeLab);
  const actor = config.actors.lead!;
  actor.weekly = [];
  actor.resources.coins = coins;
  actor.resources.portions = 0;
  return config;
}

test("九枚才会出发：差一枚时留在家里，途中花掉一枚则到店不买", () => {
  const low = shoppingConfig(8);
  const blocked = start(low);
  assert.equal(lead(blocked, low).location, "room");
  assert.ok(lead(blocked, low).decision?.candidates.some((c) =>
    c.source === "autonomy:shop→shop" && c.reason === "resource:coins"));
  assert.equal(actorFacts(blocked).some((f) => f.phase === "start" && f.destination === "shop"), false);

  const config = shoppingConfig(9);
  config.opportunities.fee = { label: "临时花掉一枚零钱", bonus: 0, resource: { coins: -1 } };
  const engine = start(config);
  span(engine, 7, config);
  op(engine, "fee");
  assert.ok(lead(engine, config).active.some((run) => run.route?.nodes.at(-1) === "shop"));
  moves(engine, 7);
  const arrived = lead(engine, config);
  assert.equal(arrived.location, "shop");
  assert.ok(arrived.decision?.candidates.some((c) => c.action === "shop" && c.reason === "resource:coins"));
  assert.equal(actorFacts(engine).some((f) => f.action === "shop" && f.phase === "start"), false);
  assert.equal(arrived.resources.coins, 8);
  assert.equal(arrived.resources.portions, 0);
});

for (const debit of [false,true]) test("到店预留九枚，付款取货一次；预留时额外收费："+debit, () => {
  const config = shoppingConfig(9);
  config.opportunities.fee = {label:"临时收费",bonus:0,resource:{coins:-1},state:"rain"};
  const engine=start(config);
  assert.ok(lead(engine,config).active.some(r=>r.route?.nodes.at(-1)==="shop"));
  span(engine,14,config);
  const buyer=lead(engine,config);
  assert.equal(buyer.location,"shop");
  assert.equal(buyer.resources.coins,9);
  assert.equal(buyer.active.find(r=>r.id==="shop")?.reserved.coins,9);
  if (debit) {
    op(engine,"fee");
    assert.equal(lead(engine,config).resources.coins,9);
    assert.equal(lead(engine,config).statuses.rain,undefined);
    assert.ok(engine.historyTail(4).some(e=>e.id==="life.opportunity" &&
      (e.payload as {reason:string}).reason==="resource:coins"));
  }
  span(engine,8,config);
  assert.equal(lead(engine,config).resources.coins,0);
  assert.equal(lead(engine,config).resources.portions,4);
});

test("损坏预留或余额的购买单读回时拒绝", () => {
  const config = shoppingConfig(9), engine = start(config);
  moves(engine,14);
  const saved = engine.snapshot();
  const buyer = (s:typeof saved)=>s.world.attributes["life.person.lead"] as Person;
  rejectEdits(saved,s=>new SimulationEngine(createLifeRegistry(config),readManualSave(writeManualSave(s))),{
    "余额不足": s=>{buyer(s).resources.coins=8;},
    "删除预留": s=>{buyer(s).active.find(r=>r.id==="shop")!.reserved={};}
  },/预留/);
});

test("课前已经吃下的食物不会因上课中断退回，不能续做的动作直接放弃", () => {
  const config = structuredClone(lifeLab);
  const actor = config.actors.lead!;
  actor.place = "classroom";
  actor.attributes.satiety = 48;
  const engine = start(config, monday + (9 * 60 - 15) * MINUTE);
  assert.equal(lead(engine, config).active[0]?.id, "eat");
  span(engine, 15, config);
  const person = lead(engine, config);
  assert.ok(person.active.some((run) => run.id === "study"));
  assert.equal(person.suspended.some((run) => run.id === "eat"), false);
  assert.equal(person.resources.portions, 3);
  assert.ok(person.attributes.satiety! > 79);
  assert.deepEqual(actorFacts(engine).filter((f) => f.action === "eat").map((f) => f.phase),
    ["start", "progress", "interrupt", "abandon"]);
});

for (const minutesAfterStart of [7,15]) {
  test("进食中断后释放预留、继续吃只扣一份：第"+minutesAfterStart+"分钟",()=>{
    const config = structuredClone(lifeLab);
    config.actors.lead!.attributes.satiety = 39;
    config.actors.lead!.resources.portions = 2;
    config.actions.eat!.interrupt = { resume: true, minMinutes: 6, expiresMin: 90, commitment: 35 };
    delete config.actions.shop!.auto; // Isolate the pending meal from an independent shopping opportunity.
    for (const actor of Object.values(config.actors)) actor.weekly = [];
    const engine = start(config);
    assert.equal(lead(engine, config).active[0]?.reserved.portions, 1);
    moves(engine, minutesAfterStart);
    op(engine, "alarm");
    const before = lead(engine, config);
    assert.equal(before.resources.portions, minutesAfterStart === 7 ? 2 : 1);
    assert.deepEqual(before.suspended.find((r) => r.id === "eat")?.reserved, {});
    span(engine,34,config);
    const entry = actorFacts(engine).filter((f) => f.action === "eat" && f.serial === 0);
    assert.ok(entry.some((f) => f.phase === "resume"));
    assert.ok(entry.some((f) => f.phase === "complete"));
    const debits = engine.snapshot().journal.filter(({ id, payload }) => id === "life.resource" &&
      payload !== null && typeof payload === "object" && !Array.isArray(payload) &&
      payload.source === "eat:phase-1" && payload.actor === "lead");
    assert.equal(debits.length, 1);
    assert.equal(lead(engine, config).resources.portions, 1);
  });
}

test("挂起过期后不能退款或二次扣款",()=>{
  const config = structuredClone(lifeLab);
  config.actors.lead!.attributes.satiety = 39;
  const meal = config.actions.eat!;
  meal.interrupt = { resume: true, minMinutes: 6, expiresMin: 3, cost: { coins: -2 } };
  const engine = start(config);
  moves(engine, 15);
  op(engine, "alarm");
  span(engine,9,config);
  const lifecycle = actorFacts(engine).filter((f) => f.action === "eat" && f.serial === 0);
  assert.deepEqual(lifecycle.map((f) => f.phase), ["start", "progress", "interrupt", "abandon"]);
  assert.equal(lead(engine, config).resources.coins, 23);
  assert.equal(lead(engine, config).resources.portions, 3);
});

test("改课、封路、次日停课各自留下失败、错过与取消，不影响第三日迟到",()=>{
  const config = structuredClone(lifeLab);
  config.actors.lead!.weekly[0]!.lead = 8;
  const engine = start(config);
  const day = Math.floor(monday / DAY_MS);
  sendLifeInput(engine, { type: "schedule", actor: "lead", day, id: "lesson", override: { start: 565, window: 60, place: "classroom" } });
  moves(engine, 140);
  const inTransit = lead(engine, config);
  assert.equal(inTransit.location, null);
  assert.deepEqual(inTransit.active.find((r) => r.id === "walk")?.route?.nodes, ["room", "street", "classroom"]);
  sendLifeInput(engine, { type: "environment", place: "school", closed: true });
  span(engine,22,config);
  assert.ok(actorFacts(engine).some((f) => f.phase === "fail" && f.reason === "destination-closed"));
  assert.notEqual(lead(engine, config).location, "classroom");
  moves(engine, 45);
  assert.equal(lead(engine, config).plans[`${day}:lesson`], "missed");
  sendLifeInput(engine, { type: "environment", place: "school", closed: false });
  sendLifeInput(engine, { type: "schedule", actor: "lead", day: day + 1, id: "lesson", override: null });
  span(engine,2*1440,config);
  const plans = lead(engine, config).plans;
  assert.equal(plans[`${day + 1}:lesson`], "canceled");
  assert.equal(plans[`${day + 2}:lesson`], "late");
});

test("整点铃声和外部警报相撞，警报优先但不永久取消上课",()=>{
  const config = structuredClone(lifeLab);
  config.actors.lead!.place = "classroom";
  const engine = start(config, monday + 8 * 60 * MINUTE);
  engine.scheduleAt(monday + 9 * 60 * MINUTE, INPUT, { type: "opportunity", actor: "lead", id: "alarm" });
  span(engine,60,config);
  const decision = lead(engine, config).decision!;
  assert.equal(decision.candidates[0]?.source, "external:alarm");
  assert.ok(decision.chosen.includes("steady"));
  assert.equal(lead(engine, config).active.some((r) => r.id === "study"), false);
  moves(engine, 24);
  assert.ok(actorFacts(engine).some((f) => f.action === "study" && f.phase === "start"));
});

test("只有不重要的约定才给到场的主角让位，普通店员不占定时器",()=>{
  for (const important of [false, true]) {
    const config = structuredClone(lifeLab);
    const friend = config.actors.friend!;
    friend.weekly[0]!.important = important;
    friend.weekly[0]!.weight = 49;
    config.actors.lead!.weekly = [];
    friend.place = config.actors.lead!.place = "classroom";
    const engine = start(config, monday + (17 * 60 - 2) * MINUTE);
    span(engine,4,config);
    assert.equal(lifeView(engine, config).people.find((p) => p.id === "friend")?.active.some((r) => r.id === "study"), true);
    op(engine, "visit", "friend");
    assert.equal(actorFacts(engine, "friend").some((f) => f.action === "friend-talk" && f.phase === "start"), !important);
    assert.equal(lifeView(engine, config).ordinary[0]?.place, "shop");
    assert.equal(engine.snapshot().world.events.filter((e) => e.id === WAKE && e.payload === "clerk").length, 0);
  }
});

test("缓存七日上限、手动档分步与直达同一世界；拒绝不兼容世界、非法输入与负余额",()=>{
  const registry = createLifeRegistry(lifeLab);
  const original = startLifeWorld(registry, options());
  moves(original, 125);
  op(original, "hello");
  original.setRate("offline", 30);
  const initial = original.snapshot();
  const loaded = forkSave(original,s=>new SimulationEngine(registry,s));
  assert.deepEqual(loaded.snapshot(), initial);
  const cache = readRuntimeCache(writeRuntimeCache({ checkpointWallMs: 100, snapshot: initial }));
  const caughtUp = resumeCached(registry, cache, 100 + DAY_MS);
  assert.equal(caughtUp.status, "restored");
  assert.equal(caughtUp.advance.capped, true);
  assert.equal(caughtUp.advance.advancedMs, 7 * DAY_MS);
  original.advanceVirtual(7 * DAY_MS);
  assert.deepEqual(caughtUp.engine.snapshot(), original.snapshot());
  assert.throws(() => new SimulationEngine(registry, startDebugWorld(createDebugRegistry(), monday).snapshot()), /规则集不匹配/);
  rejectAtomic(loaded,() => sendLifeInput(loaded, { type: "opportunity", id: "unknown", actor: "lead" }), /未知生命配置/);
  assert.deepEqual(loaded.snapshot(), initial);
  loaded.advanceVirtual(DAY_MS);
  loaded.advanceVirtual(6*DAY_MS);
  assert.deepEqual(loaded.snapshot(),original.snapshot());
  const wrong = structuredClone(initial);
  (wrong.world.attributes["life.person.lead"] as Person).resources.coins = -1;
  assert.throws(() => new SimulationEngine(registry, wrong), /属性值无效/);
});

test("每位初始化的角色必须独占一个匹配的唤醒，手动与缓存检查一致",()=>{
  const registry = createLifeRegistry(lifeLab);
  const saved = startLifeWorld(registry, options()).snapshot();
  type Save = typeof saved;
  const person = (s: Save) => s.world.attributes["life.person.lead"] as Person;
  const wake = (s: Save) => s.world.events.find((e) => e.id === WAKE && e.payload === "lead")!;
  const cases = {
    "删除": (s:Save)=>{s.world.events.splice(s.world.events.indexOf(wake(s)),1);},
    "迟到一毫秒": (s:Save)=>{person(s).timer!.at++;},
    "挪用他人定时器": (s:Save)=>{person(s).timer!.sequence=(s.world.attributes["life.person.friend"] as Person).timer!.sequence;},
    "遗漏指针": (s:Save)=>{person(s).timer=null;},
    "换人": (s:Save)=>{Object.assign(wake(s),{payload:"friend"});},
    "伪造决定": (s:Save)=>{Object.assign(wake(s),{id:"life.decide"});},
    "重复唤醒": (s:Save)=>{
      s.world.events.push({...wake(s),sequence:s.world.nextSequence});
      Object.assign(s.world,{nextSequence:s.world.nextSequence+1});
    }
  };
  rejectEdits(saved,s=>new SimulationEngine(registry,readManualSave(writeManualSave(s))),cases,/唤醒/);
  rejectEdits(saved,s=>resumeCached(registry,readRuntimeCache(writeRuntimeCache({checkpointWallMs:0,snapshot:s})),1000),cases,/唤醒/);
  const unstarted = new SimulationEngine(registry, options()).snapshot();
  assert.deepEqual(new SimulationEngine(registry, unstarted).snapshot(), unstarted);
});

test("同刻唤醒已经结算但决定还未提交，重启只调度一次",()=>{
  const registry = createLifeRegistry(lifeLab);
  let interrupt = true;
  registry.registerEvent({ id: "test.interrupt", handle() {
    if (interrupt) throw new Error("test checkpoint");
  } });
  const engine = startLifeWorld(registry, options());
  const wake = engine.snapshot().world.events.find((e) => e.id === WAKE)!;
  engine.scheduleAt(wake.atMs, "test.interrupt", null);
  assert.throws(() => engine.advanceVirtual(wake.atMs - engine.nowMs), /test checkpoint/);
  const saved = engine.snapshot();
  assert.ok(saved.world.events.some((e) => e.id === "life.decide" && e.payload === wake.payload));
  assert.ok(!saved.world.events.some((e) => e.sequence === wake.sequence));
  const restored = new SimulationEngine(registry, readManualSave(writeManualSave(saved)));
  const bad = structuredClone(saved);
  const timer = (bad.world.attributes[`life.person.${wake.payload}`] as Person).timer!;
  timer.sequence = bad.world.events.find((e) => e.id === "test.interrupt")!.sequence;
  assert.throws(() => new SimulationEngine(registry, bad), /唤醒/);
  interrupt = false;
  advanceTogether(engine,restored,0,1,MINUTE-1);
});

test("周期遭遇不能缺席、改期；未启用则不补造事件",()=>{
  const registry = createLifeRegistry(lifeLab);
  const engine=startLifeWorld(registry,options());
  const saved=engine.snapshot();
  const encounter=(s:typeof saved)=>s.world.events.find(e=>e.id==="life.encounter")!;
  rejectEdits(saved,s=>new SimulationEngine(registry,s),{
    "取消": s=>{s.world.events.splice(s.world.events.indexOf(encounter(s)),1);},
    "改期": s=>{const event=encounter(s);Object.assign(event,{atMs:event.atMs+DAY_MS});}
  },/遭遇/);
  const copy = forkSave(engine,s=>new SimulationEngine(registry,s));
  advanceTogether(engine,copy,encounter(saved).atMs-engine.nowMs);
  const config=structuredClone(lifeLab);
  config.encounters=[];
  const disabled=start(config);
  forkSave(disabled,s=>new SimulationEngine(createLifeRegistry(config),s));
});
