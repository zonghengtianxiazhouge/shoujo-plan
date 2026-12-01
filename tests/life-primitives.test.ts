import assert from "node:assert/strict";
import test from "node:test";
import { SimulationEngine, SimulationAdvanceError } from "../src/core/engine.ts";
import { SimulationRegistry } from "../src/core/registry.ts";
import { activity, curve } from "../src/life/attributes.ts";
import { inInterval, matches, route } from "../src/life/places.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Action, LifeConfig } from "../src/life/types.ts";

test("queue cancellation commits with the rest of a transaction and preserves ordering", () => {
  const registry = new SimulationRegistry("test.cancel");
  registry.registerEvent({ id: "noop", handle() {} });
  registry.registerBehavior({ id: "invalid", run(ctx) { ctx.cancelEvent(2); throw new Error("abort"); } });
  registry.registerBehavior({ id: "replace", run(ctx) {
    ctx.cancelEvent(0);
    ctx.cancelEvent(3);
    ctx.cancelEvent(ctx.scheduleAt(1, "noop", "new-but-canceled"));
    ctx.scheduleAt(2, "noop", "last");
  } });
  registry.registerEvent({ id: "broken", handle(ctx) { ctx.cancelEvent(2); throw new Error("abort event"); } });
  const engine = new SimulationEngine(registry, { startMs: 0, seed: 1 });
  for (const [at, label] of [[2, "removed"], [1, "first"], [2, "second"], [4, "removed"]] as const) engine.scheduleAt(at, "noop", label);
  assert.throws(() => engine.runBehavior("invalid", null), /abort/);
  assert.deepEqual(engine.snapshot().world.events.map((e) => e.sequence), [1, 0, 2, 3]);
  engine.runBehavior("replace", null);
  engine.advanceVirtual(2);
  assert.deepEqual(engine.historyTail(3).map((e) => e.payload), ["first", "second", "last"]);
  engine.scheduleAt(3, "broken", null);
  assert.throws(() => engine.advanceVirtual(1), SimulationAdvanceError);
  assert.equal(engine.snapshot().world.events[0]?.id, "broken");
});

test("needs curve, parallel intensity, place ancestry and timed routes", () => {
  assert.equal(curve([[0, 100], [20, 60], [50, 15], [100, 0]], 35), 37.5);
  const action = (intensity: number): Action => ({ label: "test", minutes: 1, channels: [], intensity });
  assert.equal(activity([action(2), action(1)]), 2);
  const config: Pick<LifeConfig, "places" | "edges"> = {
    places: { home: { label: "home" }, school: { label: "school", opens: [5, 12] },
      classroom: { label: "class", parent: "school" }, street: { label: "street" } },
    edges: [{ from: "home", to: "street", minutes: 2 }, { from: "street", to: "classroom", minutes: 4 }],
  };
  assert.equal(matches(config, "classroom", "school"), true);
  assert.equal(matches(config, "classroom", "school", true), false);
  assert.equal(inInterval(0, [1300, 120]), true);
  assert.deepEqual(route(config, { closed: [] }, "home", "classroom", 0),
    { nodes: ["home", "street", "classroom"], travelMinutes: 6 });
  assert.equal(route(config, { closed: [] }, "home", "classroom", 6 * MINUTE), null);
  assert.equal(route(config, { closed: ["school"] }, "home", "classroom", 0), null);
});
