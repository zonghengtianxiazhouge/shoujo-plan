import assert from "node:assert/strict";
import test from "node:test";
import { divineLab, labStart, studyPower, workshopPlan } from "../src/content/divine-lab.ts";
import { startStoryWorld, storyView, sendStoryInput, createStoryRegistry } from "../src/story/runtime.ts";
import { knownBy } from "../src/story/ledger.ts";
import { createDivineRegistry, directPower, divineLife, divineView, outcome, restoreDivine } from "../src/divine/runtime.ts";
import { COMMIT, GRANT, SET_EXTENSIONS, STATE } from "../src/divine/protocol.ts";
import { freezeQueries } from "../src/divine/query.ts";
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
  const enabled = setup(config).world; enabled.runBehavior(GRANT, "extra");
  enabled.runBehavior(SET_EXTENSIONS, true);
  const attr = () => (enabled.attribute("life.person.lead") as Person).attributes.knowledge!;
  const before = attr();
  directPower(enabled, "extra", op({ op: "extension.study", delta: 2 }));
  assert.equal(attr(), before + 2);
  assert.throws(() => directPower(enabled, "redirect", op({ op: "extension.study", delta: 2, key: "trust" })));
});
test("extension settings belong to one save, preserve legacy bytes and replay independently from grants", () => {
  const { config, registry, world } = setup();
  const original = world.snapshot();
  assert.equal(Object.hasOwn(original.world.attributes[STATE] as Record<string, Json>, "extensionsEnabled"), false);
  const legacy = restoreDivine(registry, config, readManualSave(writeManualSave(original)));
  assert.equal(divineView(legacy).extensionsEnabled, false);
  assert.deepEqual(legacy.snapshot(), original);
  const change = op({ op: studyPower, delta: 1 });
  const needsSetting = () => directPower(world, "study", change);
  const read = () => freezeQueries(world, config, "preview", "f".repeat(64));
  world.runBehavior(SET_EXTENSIONS, true);
  world.runBehavior(GRANT, "resources");
  assert.throws(needsSetting, /解锁/);
  assert.deepEqual(read()({ topic: "powers", path: ["extensions"] }), { rows: [], next: null });
  world.runBehavior(GRANT, "fixture-study");
  assert.deepEqual(read()({ topic: "powers", path: ["extensions", studyPower, "key"] }), { value: "knowledge" });
  needsSetting();
  const active = restoreDivine(registry, config, world.snapshot());
  assert.equal(divineView(active).extensionsEnabled, true);
  world.runBehavior(SET_EXTENSIONS, false);
  const off = world.snapshot();
  assert.throws(() => directPower(world, "new-study", change), /开关已关闭/);
  assert.throws(() => world.runBehavior(SET_EXTENSIONS, { enabled: true }), /布尔/);
  assert.deepEqual(world.snapshot(), off);
  assert.equal(divineView(active).extensionsEnabled, true);
  assert.equal(divineView(restoreDivine(registry, config, off)).extensionsEnabled, false);
  assert.equal(divineView(world).powers.includes(studyPower), true);
  directPower(world, "ordinary-resource", op(coins));
  const forged = structuredClone(off);
  (forged.world.attributes[STATE] as Record<string, Json>).extensionsEnabled = true;
  assert.throws(() => restoreDivine(registry, config, forged), /设置记录/);
  for (const entry of world.snapshot().journal.slice(original.journal.length)) {
    if (entry.kind === "behavior" && [GRANT, SET_EXTENSIONS, COMMIT].includes(entry.id)) legacy.runBehavior(entry.id, entry.payload);
  }
  assert.deepEqual(legacy.snapshot(), world.snapshot());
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
