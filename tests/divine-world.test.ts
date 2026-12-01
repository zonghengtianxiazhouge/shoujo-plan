import assert from "node:assert/strict";
import test from "node:test";
import { divineLab, labStart, workshopPlan } from "../src/content/divine-lab.ts";
import { startStoryWorld, storyView, sendStoryInput, createStoryRegistry } from "../src/story/runtime.ts";
import { knownBy } from "../src/story/ledger.ts";
import { createDivineRegistry, directPower, divineLife, divineView, outcome, restoreDivine } from "../src/divine/runtime.ts";
import { GRANT } from "../src/divine/protocol.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Person } from "../src/life/types.ts";
import type { Json } from "../src/core/json.ts";
import { campusLife } from "../src/content/story-lab.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

const op = (...operations: Json[]) => ({ operations });
const rain = { op: "weather", place: "room", weather: "rain" };
const coins = { op: "resource", actor: "lead", key: "coins", delta: 2 };
function setup(config = divineLab()) {
  const registry = createDivineRegistry(config);
  return { config, registry, world: startStoryWorld(registry, labStart) };
}
test("stage grants persist, repeated direct powers have no cooldown, witnessed facts use P3 local knowledge", () => {
  const { config, registry, world } = setup();
  assert.deepEqual(divineView(world).powers, ["observe", "communicate"]);
  assert.throws(() => directPower(world, "no", op(rain)));
  world.runBehavior(GRANT, "environment");
  const before = world.attribute("life.person.lead");
  directPower(world, "rain-a", op(rain));
  assert.deepEqual(world.attribute("life.person.lead"), before);
  assert.ok(knownBy(storyView(world), "lead", world.nowMs).some((o) => o.tag === "divine-weather"));
  directPower(world, "rain-b", op({ ...rain, weather: "clear" }));
  directPower(world, "remote", op({ ...rain, place: "shop" }));
  assert.equal(knownBy(storyView(world), "lead", world.nowMs).filter((o) => o.tag === "divine-weather").length, 2);
  world.runBehavior(GRANT, "resources");
  directPower(world, "coins", op(coins));
  const saved = writeManualSave(world.snapshot());
  const restored = restoreDivine(registry, config, readManualSave(saved));
  directPower(restored, "coins", op(coins));
  assert.equal(writeManualSave(restored.snapshot()), saved);
  assert.throws(() => directPower(restored, "coins", op({ ...coins, delta: -1 })));
  assert.ok(divineView(restored).powers.includes("weather"));
});
test("full rollback includes fact, knowledge, future queue, dynamic catalog, RNG and operation receipt", () => {
  const { world } = setup(); world.runBehavior(GRANT, "final");
  const before = writeManualSave(world.snapshot());
  const ops = (workshopPlan() as { operations: Json[] }).operations;
  assert.throws(() => directPower(world, "atomic", op(rain, ...ops, { ...coins, delta: -999 })));
  assert.equal(writeManualSave(world.snapshot()), before);
});
test("protected and indirect writes reject, only exactly bound opt-in extension operates", () => {
  const config = divineLab();
  config.policy.stages.extra = ["extension.study"];
  config.policy.extensions.attributes["extension.study"] = { actor: "lead", key: "knowledge" };
  const { world } = setup(config);
  world.runBehavior(GRANT, "final"); world.runBehavior(GRANT, "extra");
  const chain = (effects: Json[]) => ({ op: "chain.create", id: "x", version: 1, deadline: 10,
    steps: [{ kind: "occasion", start: 1, end: 8, effects }] });
  for (const bad of [
    { op: "extension.study", delta: 10 }, { op: "wish", operations: [rain] },
    chain([{ type: "mood", actor: "lead", key: "ease", delta: 8 }]),
    { ...chain([]), traits: [{ actor: "lead", key: "trust", delta: 99 }] },
    { op: "activity", id: "a", label: "a", place: "room", minutes: 2, phases: [{ mood: { ease: 9 } }] },
    { op: "person", id: "npc", label: "NPC", place: "room", memory: ["false"] },
    { op: "schedule", id: "forced", actor: "lead", activity: "divine-chat", place: "room", days: [1], start: 0, window: 5 },
  ]) {
    const before = world.snapshot();
    assert.throws(() => directPower(world, "bad", op(bad as Json)));
    assert.deepEqual(world.snapshot(), before);
  }
  config.policy.extensions.enabled = true;
  const enabled = setup(config).world; enabled.runBehavior(GRANT, "extra");
  const attr = () => (enabled.attribute("life.person.lead") as Person).attributes.knowledge!;
  const before = attr();
  directPower(enabled, "extra", op({ op: "extension.study", delta: 2 }));
  assert.equal(attr(), before + 2);
  assert.throws(() => directPower(enabled, "redirect", op({ op: "extension.study", delta: 2, key: "trust" })));
});
test("registered place, facility, item and activity participate in an autonomous cross-day P3 chain", () => {
  const { config, registry, world } = setup();
  world.runBehavior(GRANT, "final"); directPower(world, "craft", workshopPlan());
  const life = divineLife(world, config.life);
  assert.ok(life.edges.some((edge) => edge.to === "annex"));
  assert.equal(life.actions.craft?.facility, "workbench");
  assert.equal(outcome(world, "craft"), "pending");
  world.advanceVirtual(11 * MINUTE);
  const s = storyView(world).active["divine.workshop"];
  assert.ok(s?.slot, JSON.stringify(s?.decision)); assert.equal(s.slot.stage, "soft");
  const loaded = restoreDivine(registry, config, readManualSave(writeManualSave(world.snapshot())));
  for (const e of [world, loaded]) e.advanceVirtual(1540 * MINUTE);
  assert.deepEqual(loaded.snapshot(), world.snapshot());
  assert.equal(outcome(world, "craft"), "fulfilled", JSON.stringify(storyView(world).archive["divine.workshop"]?.decision));
  assert.equal((world.attribute("life.person.lead") as Person).resources.bookmark, 1);
  assert.ok(storyView(world).facts.some((f) => f.tag === "appointment-started"));
});
test("P3 migration keeps past facts, queue, journal and RNG intact", () => {
  const { config, registry } = setup();
  const old = startStoryWorld(createStoryRegistry(campusLife()), labStart);
  const loaded = restoreDivine(registry, config, old.snapshot());
  assert.deepEqual(loaded.snapshot().journal, old.snapshot().journal);
  assert.deepEqual(loaded.snapshot().world.events, old.snapshot().world.events);
  assert.deepEqual(loaded.snapshot().world.random, old.snapshot().world.random);
  assert.deepEqual(storyView(loaded), storyView(old));
  assert.deepEqual(divineView(loaded).receipts, {});
  assert.throws(() => sendStoryInput(loaded, { op: "cancel", id: "divine.workshop", request: "bad" }));
});
