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

const monday = Date.UTC(2026, 11, 7);
const options = (startMs = monday + 7 * 60 * MINUTE) => ({ seed: 20261201, startMs });
const start = (config: LifeConfig = lifeLab, at?: number) => startLifeWorld(createLifeRegistry(config), options(at));
const lead = (engine: SimulationEngine, config: LifeConfig = lifeLab) => lifeView(engine, config).people.find((p) => p.id === "lead")!;
const actorFacts = (engine: SimulationEngine, target = "lead") => engine.snapshot().journal
  .filter((e) => e.id === "life.action").map((e) => e.payload as Fact).filter((e) => e.actor === target);
const moves = (e: SimulationEngine, mins: number) => e.advanceVirtual(mins * MINUTE);
const op = (engine: SimulationEngine, id: string, actor = "lead") => sendLifeInput(engine, { type: "opportunity", id, actor });

test("projection is read-only, supports independent display/simulation switches, and higher intensity consumes more", () => {
  const config = structuredClone(lifeLab);
  config.attributes.rates.water!.visible = false;
  config.attributes.rates.energy!.enabled = false;
  const engine = start(config);
  const before = engine.snapshot();
  const person = engine.attribute("life.person.lead") as Person;
  const low = project(config, person, person.lastMs + 60 * MINUTE);
  const active = { ...person, active: person.active.map((r) => ({ ...r, id: "walk" })) };
  const high = project(config, active, person.lastMs + 60 * MINUTE);
  assert.equal(high.attributes.satiety! < low.attributes.satiety!, true);
  assert.equal(high.attributes.water! < low.attributes.water!, true);
  assert.equal(high.attributes.energy, person.attributes.energy);
  assert.equal(Object.hasOwn(lead(engine, config).attributes, "water"), false);
  assert.deepEqual(engine.snapshot(), before);
});

test("communication can be declined, or run alongside a scheduled action; alarm interrupts and work resumes", () => {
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
  moves(engine, 26); // Study has already awarded its first half when the alarm arrives.
  const before = lead(engine).attributes.knowledge!;
  op(engine, "alarm");
  assert.ok(lead(engine).statuses.rattled);
  assert.equal(lead(engine).active.some((x) => x.id === "study"), false);
  assert.equal(lead(engine).suspended.some((x) => x.id === "study" && x.progress > 0.5), true);
  assert.equal(lead(engine).attributes.knowledge, before);
  moves(engine, 43);
  const work = actorFacts(engine).filter((f) => f.action === "study");
  assert.deepEqual(work.map((f) => f.phase), ["start", "progress", "interrupt", "resume", "complete"]);
  assert.ok(work.every((f) => f.serial === work[0]!.serial));
  assert.equal(lead(engine).attributes.knowledge, 11.5);
});

test("closing the school clears the class situation, not a parallel divine chat or rain", () => {
  const engine = start();
  moves(engine, 125);
  op(engine, "hello");
  assert.ok(lead(engine).statuses["class-time"]);
  assert.ok(lead(engine).active.some((run) => run.id === "study"));
  assert.ok(lead(engine).active.some((run) => run.id === "divine-chat"));
  op(engine, "rain");

  sendLifeInput(engine, { type: "environment", place: "school", closed: true });
  const closed = lead(engine);
  assert.equal(closed.statuses["class-time"], undefined);
  assert.ok(closed.statuses.rain);
  assert.ok(closed.active.some((run) => run.id === "divine-chat"));
  assert.equal(closed.active.some((run) => run.id === "study"), false);
  op(engine, "rain");
  assert.equal(lead(engine).statuses["class-time"], undefined);

  sendLifeInput(engine, { type: "environment", place: "school", closed: false });
  assert.ok(lead(engine).statuses["class-time"]);
});

function shoppingConfig(coins: number): LifeConfig {
  const config = structuredClone(lifeLab);
  const actor = config.actors.lead!;
  actor.weekly = [];
  actor.resources.coins = coins;
  actor.resources.portions = 0;
  return config;
}

test("shopping travel starts with 9 coins, not 8, and debits only after buying", () => {
  const low = shoppingConfig(8);
  const blocked = start(low);
  assert.equal(lead(blocked, low).location, "room");
  assert.ok(lead(blocked, low).decision?.candidates.some((c) =>
    c.source === "autonomy:shop→shop" && c.reason === "resource:coins"));
  assert.equal(actorFacts(blocked).some((f) => f.phase === "start" && f.destination === "shop"), false);

  const enough = shoppingConfig(9);
  const engine = start(enough);
  assert.ok(lead(engine, enough).active.some((run) => run.route?.nodes.at(-1) === "shop"));
  moves(engine, 14);
  const arrived = lead(engine, enough);
  assert.equal(arrived.location, "shop");
  assert.equal(arrived.resources.coins, 9);
  assert.equal(arrived.active.find((run) => run.id === "shop")?.reserved.coins, 9);
  moves(engine, 8);
  assert.equal(lead(engine, enough).resources.coins, 0);
  assert.equal(lead(engine, enough).resources.portions, 4);
});

test("shopping checks affordability again if the balance drops while walking", () => {
  const config = shoppingConfig(9);
  config.opportunities.fee = { label: "临时花掉一枚零钱", bonus: 0, resource: { coins: -1 } };
  const engine = start(config);
  moves(engine, 7);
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

test("an external debit cannot spend a running purchase's reservation or apply a partial opportunity", () => {
  const config = shoppingConfig(9);
  config.opportunities.fee = { label: "临时收费", bonus: 0, resource: { coins: -1 }, state: "rain" };
  const engine = start(config);
  moves(engine, 14);
  const before = lead(engine, config);
  assert.equal(before.active.find((r) => r.id === "shop")!.reserved.coins, 9);
  op(engine, "fee");
  assert.equal(lead(engine, config).resources.coins, 9);
  assert.equal(lead(engine, config).statuses.rain, undefined);
  assert.ok(engine.historyTail(4).some((e) => e.id === "life.opportunity" &&
    (e.payload as { reason: string }).reason === "resource:coins"));
  moves(engine, 8);
  assert.equal(lead(engine, config).resources.coins, 0);
  assert.equal(lead(engine, config).resources.portions, 4);
});

test("restore rejects a purchase whose pending debit is uncovered or no longer reserved", () => {
  const config = shoppingConfig(9);
  const engine = start(config);
  moves(engine, 14);
  for (const change of [
    (p: Person) => { p.resources.coins = 8; },
    (p: Person) => { p.active.find((r) => r.id === "shop")!.reserved = {}; },
  ]) {
    const saved = engine.snapshot();
    change(saved.world.attributes["life.person.lead"] as Person);
    assert.throws(() => new SimulationEngine(createLifeRegistry(config), saved), /预留/);
  }
});

test("class interrupts an immediate meal without retaining its run or reversing the consumed serving", () => {
  const config = structuredClone(lifeLab);
  const actor = config.actors.lead!;
  actor.place = "classroom";
  actor.attributes.satiety = 48;
  const engine = start(config, monday + (9 * 60 - 15) * MINUTE);
  assert.equal(lead(engine, config).active[0]?.id, "eat");
  moves(engine, 15);
  const person = lead(engine, config);
  assert.ok(person.active.some((run) => run.id === "study"));
  assert.equal(person.suspended.some((run) => run.id === "eat"), false);
  assert.equal(person.resources.portions, 3);
  assert.ok(person.attributes.satiety! > 79);
  assert.deepEqual(actorFacts(engine).filter((f) => f.action === "eat").map((f) => f.phase),
    ["start", "progress", "interrupt", "abandon"]);
});

test("an explicitly resumable behavior releases unused reservation or preserves a consumed serving", () => {
  for (const minutesAfterStart of [7, 15]) {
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
    moves(engine, 34);
    const entry = actorFacts(engine).filter((f) => f.action === "eat" && f.serial === 0);
    assert.ok(entry.some((f) => f.phase === "resume"));
    assert.ok(entry.some((f) => f.phase === "complete"));
    const debits = engine.snapshot().journal.filter(({ id, payload }) => id === "life.resource" &&
      payload !== null && typeof payload === "object" && !Array.isArray(payload) &&
      payload.source === "eat:phase-1" && payload.actor === "lead");
    assert.equal(debits.length, 1);
    assert.equal(lead(engine, config).resources.portions, 1);
  }
});

test("plan changed only for target day; canceled, late, missed and route failure remain facts", () => {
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
  moves(engine, 22);
  assert.ok(actorFacts(engine).some((f) => f.phase === "fail" && f.reason === "destination-closed"));
  assert.notEqual(lead(engine, config).location, "classroom");
  moves(engine, 45);
  assert.equal(lead(engine, config).plans[`${day}:lesson`], "missed");
  sendLifeInput(engine, { type: "environment", place: "school", closed: false });
  sendLifeInput(engine, { type: "schedule", actor: "lead", day: day + 1, id: "lesson", override: null });
  moves(engine, 2 * 1440);
  const plans = lead(engine, config).plans;
  assert.equal(plans[`${day + 1}:lesson`], "canceled");
  assert.equal(plans[`${day + 2}:lesson`], "late");
});

test("abandonment expires a suspension without refunding performed work or charging twice", () => {
  const config = structuredClone(lifeLab);
  config.actors.lead!.attributes.satiety = 39;
  const meal = config.actions.eat!;
  meal.interrupt = { resume: true, minMinutes: 6, expiresMin: 3, cost: { coins: -2 } };
  const engine = start(config);
  moves(engine, 15);
  op(engine, "alarm");
  moves(engine, 9);
  const lifecycle = actorFacts(engine).filter((f) => f.action === "eat" && f.serial === 0);
  assert.deepEqual(lifecycle.map((f) => f.phase), ["start", "progress", "interrupt", "abandon"]);
  assert.equal(lead(engine, config).resources.coins, 23);
  assert.equal(lead(engine, config).resources.portions, 3);
});

test("same-instant external input is considered before a fixed lesson", () => {
  const config = structuredClone(lifeLab);
  config.actors.lead!.place = "classroom";
  const engine = start(config, monday + 8 * 60 * MINUTE);
  engine.scheduleAt(monday + 9 * 60 * MINUTE, INPUT, { type: "opportunity", actor: "lead", id: "alarm" });
  moves(engine, 60);
  const decision = lead(engine, config).decision!;
  assert.equal(decision.candidates[0]?.source, "external:alarm");
  assert.ok(decision.chosen.includes("steady"));
  assert.equal(lead(engine, config).active.some((r) => r.id === "study"), false);
  moves(engine, 24);
  assert.ok(actorFacts(engine).some((f) => f.action === "study" && f.phase === "start"));
});

test("core NPC yields to present protagonist only on low-importance commitments; ordinary NPC has no world timer", () => {
  for (const important of [false, true]) {
    const config = structuredClone(lifeLab);
    const friend = config.actors.friend!;
    friend.weekly[0]!.important = important;
    friend.weekly[0]!.weight = 49;
    config.actors.lead!.weekly = [];
    friend.place = config.actors.lead!.place = "classroom";
    const engine = start(config, monday + (17 * 60 - 2) * MINUTE);
    moves(engine, 4);
    assert.equal(lifeView(engine, config).people.find((p) => p.id === "friend")?.active.some((r) => r.id === "study"), true);
    op(engine, "visit", "friend");
    assert.equal(actorFacts(engine, "friend").some((f) => f.action === "friend-talk" && f.phase === "start"), !important);
    assert.equal(lifeView(engine, config).ordinary[0]?.place, "shop");
    assert.equal(engine.snapshot().world.events.filter((e) => e.id === WAKE && e.payload === "clerk").length, 0);
  }
});

test("resume from manual save and capped offline replay produce the same held resources, time and facts", () => {
  const registry = createLifeRegistry(lifeLab);
  const original = startLifeWorld(registry, options());
  moves(original, 125);
  op(original, "hello");
  original.setRate("offline", 30);
  const initial = original.snapshot();
  const text = writeManualSave(initial);
  const loaded = new SimulationEngine(registry, readManualSave(text));
  assert.deepEqual(loaded.snapshot(), initial);
  const cache = readRuntimeCache(writeRuntimeCache({ checkpointWallMs: 100, snapshot: initial }));
  const caughtUp = resumeCached(registry, cache, 100 + DAY_MS);
  assert.equal(caughtUp.status, "restored");
  assert.equal(caughtUp.advance.capped, true);
  assert.equal(caughtUp.advance.advancedMs, 7 * DAY_MS);
  original.advanceVirtual(7 * DAY_MS);
  assert.deepEqual(caughtUp.engine.snapshot(), original.snapshot());
  assert.throws(() => new SimulationEngine(registry, startDebugWorld(createDebugRegistry(), monday).snapshot()), /规则集不匹配/);
  assert.throws(() => sendLifeInput(loaded, { type: "opportunity", id: "unknown", actor: "lead" }), /未知生命配置/);
  assert.deepEqual(loaded.snapshot(), initial);
  const wrong = structuredClone(initial);
  (wrong.world.attributes["life.person.lead"] as Person).resources.coins = -1;
  assert.throws(() => new SimulationEngine(registry, wrong), /属性值无效/);
});

test("manual and cached life restores require one matching wake per initialized actor", () => {
  const registry = createLifeRegistry(lifeLab);
  const saved = startLifeWorld(registry, options()).snapshot();
  type Save = typeof saved;
  const person = (s: Save) => s.world.attributes["life.person.lead"] as Person;
  const wake = (s: Save) => s.world.events.find((e) => e.id === WAKE && e.payload === "lead")!;
  const cases: ((s: Save) => void)[] = [
    (s) => { s.world.events.splice(s.world.events.indexOf(wake(s)), 1); },
    (s) => { person(s).timer!.at++; },
    (s) => { person(s).timer!.sequence = (s.world.attributes["life.person.friend"] as Person).timer!.sequence; },
    (s) => { person(s).timer = null; },
    (s) => { Object.assign(wake(s), { payload: "friend" }); },
    (s) => { Object.assign(wake(s), { id: "life.decide" }); },
    (s) => {
      s.world.events.push({ ...wake(s), sequence: s.world.nextSequence });
      Object.assign(s.world, { nextSequence: s.world.nextSequence + 1 });
    },
  ];
  for (const damage of cases) {
    const bad = structuredClone(saved);
    damage(bad);
    assert.throws(() => new SimulationEngine(registry, readManualSave(writeManualSave(bad))), /唤醒/);
    const cache = readRuntimeCache(writeRuntimeCache({ checkpointWallMs: 0, snapshot: bad }));
    assert.throws(() => resumeCached(registry, cache, 1000), /唤醒/);
  }
  const unstarted = new SimulationEngine(registry, options()).snapshot();
  assert.deepEqual(new SimulationEngine(registry, unstarted).snapshot(), unstarted);
});

test("a committed wake followed by a pending same-instant decision can resume exactly once", () => {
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
  engine.advanceVirtual(MINUTE);
  restored.advanceVirtual(MINUTE);
  assert.deepEqual(restored.snapshot(), engine.snapshot());
});

test("the recurring encounter survives restore at its configured time and cannot disappear", () => {
  const registry = createLifeRegistry(lifeLab);
  const saved = startLifeWorld(registry, options()).snapshot();
  const next = saved.world.events.find((e) => e.id === "life.encounter")!;
  const missing = { ...saved, world: { ...saved.world, events: saved.world.events.filter((e) => e !== next) } };
  assert.throws(() => new SimulationEngine(registry, missing), /遭遇/);
  const delayed = { ...saved, world: { ...saved.world, events: saved.world.events.map((e) =>
    e === next ? { ...e, atMs: e.atMs + DAY_MS } : e) } };
  assert.throws(() => new SimulationEngine(registry, delayed), /遭遇/);
  const config = structuredClone(lifeLab);
  config.encounters = [];
  const disabled = start(config).snapshot();
  assert.deepEqual(new SimulationEngine(createLifeRegistry(config), disabled).snapshot(), disabled);
});
