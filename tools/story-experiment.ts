import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { campusLife, campusStories } from "../src/content/story-lab.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import type { SimulationInput } from "../src/core/input.ts";
import { applyInput } from "../src/core/input.ts";
import type { EngineSnapshot } from "../src/core/world.ts";
import { lifeView } from "../src/life/runtime.ts";
import { HOUR } from "../src/life/types.ts";
import type { LifeConfig } from "../src/life/types.ts";
import { mockStoryProposal } from "../src/model/story-mock.ts";
import { readManualSave, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { createStoryRegistry, restoreStoryWorld, startStoryWorld, STORY_INPUT, STORY_TIMER, storyView } from "../src/story/runtime.ts";

const startMs = Date.UTC(2026, 11, 7, 7);
const seeds = [20261201, 7, 1510744102];
const root = "dist/p3-evidence";
const life = campusLife();
const registry = createStoryRegistry(life, campusStories());
const recorded: { elapsed: number; input: SimulationInput }[] = [
  { elapsed: HOUR, input: { type: "behavior", id: STORY_INPUT, payload: {
    op: "register", request: "experiment-add", id: "experiment-reading", definition: mockStoryProposal(),
  } } },
  { elapsed: 2 * HOUR, input: { type: "behavior", id: STORY_INPUT, payload: {
    op: "revise", request: "experiment-revise", id: "experiment-reading", definition: mockStoryProposal(true),
  } } },
];
function at(engine: SimulationEngine, elapsed: number): void {
  engine.advanceVirtual(startMs + elapsed - engine.nowMs);
}

function auditResources(snapshot: EngineSnapshot, config: LifeConfig, engine: SimulationEngine) {
  const expected = Object.fromEntries(Object.entries(config.actors).map(([id, a]) => [id, { ...a.resources }]));
  for (const log of snapshot.journal) {
    if (log.id !== "life.resource") continue;
    const e = log.payload as { actor: string; resource: string; delta: number; balance: number };
    const account = expected[e.actor]!;
    account[e.resource] = (account[e.resource] ?? 0) + e.delta;
    assert.equal(account[e.resource], e.balance);
    assert.ok(Number.isInteger(e.balance) && e.balance >= 0 && e.balance <= config.inventoryCaps[e.resource]!);
  }
  const copy = lifeView(engine, config);
  for (const person of copy.people) {
    assert.deepEqual(person.resources, expected[person.id]);
    for (const [resource, balance] of Object.entries(person.resources))
      assert.ok(person.active.reduce((sum, r) => sum + (r.reserved[resource] ?? 0), 0) <= balance);
  }
  return expected;
}

function checkpoints(seed: number, days: number, commands: typeof recorded) {
  const began = performance.now();
  const start = { startMs, seed };
  const direct = startStoryWorld(registry, start);
  const initial = direct.snapshot();
  for (const entry of commands) { at(direct, entry.elapsed); applyInput(direct, entry.input); direct.advanceVirtual(0); }
  at(direct, days * DAY_MS);
  const snapshot = direct.snapshot();
  let split = restoreStoryWorld(registry, life, initial);
  const samples = new Set([0, ...commands.map((c) => c.elapsed)]);
  for (let dt = 3 * HOUR; dt <= days * DAY_MS; dt += 3 * HOUR) samples.add(dt);
  let queueMax = 0, activeMax = 0, index = 0;
  const splitInputs: SimulationInput[] = [];
  let roundtripAt: number | null = null;
  for (const elapsed of [...samples].sort((a, b) => a - b)) {
    const rate = index++ % 2 ? .5 : 30;
    const frames: SimulationInput[] = [{ type: "rate", channel: "online", rate },
      { type: "online", elapsedMs: (startMs + elapsed - split.nowMs) / rate }];
    for (const frame of frames) { applyInput(split, frame); splitInputs.push(frame); }
    assert.equal(split.nowMs, startMs + elapsed);
    for (const command of commands.filter((e) => e.elapsed === elapsed)) {
      applyInput(split, command.input); splitInputs.push(command.input);
      const flush = { type: "virtual", elapsedMs: 0 } as const;
      applyInput(split, flush); splitInputs.push(flush);
    }
    const state = storyView(split);
    const active = Object.values(state.active);
    const timed = active.filter((c) => c.timer).length;
    assert.equal(split.pendingEventCount, 2 + 1 + 1 + timed); // P2 persons + encounter + day boundary + one per story.
    assert.ok(active.length <= state.limits.active);
    queueMax = Math.max(queueMax, split.pendingEventCount);
    activeMax = Math.max(activeMax, active.length);
    for (const person of lifeView(split, life).people) {
      for (const value of [...Object.values(person.attributes), ...Object.values(person.traits), ...Object.values(person.immediate)])
        assert.ok(Number.isFinite(value) && value >= 0 && value <= 100);
    }
    if (elapsed === Math.floor(days / 2) * DAY_MS) {
      split = restoreStoryWorld(registry, life, readManualSave(writeManualSave(split.snapshot())));
      roundtripAt = elapsed;
    }
  }
  split.setRate("online", 1);
  assert.deepEqual(split.snapshot(), snapshot);
  const final = restoreStoryWorld(registry, life, snapshot);
  const state = storyView(final);
  assert.equal(state.reports.length, days);
  assert.equal(snapshot.world.events.filter((e) => e.id === STORY_TIMER).length, Object.values(state.active).filter((c) => c.timer).length);
  const resources = auditResources(snapshot, life, final);
  const byStatus: Record<string, number> = {};
  for (const c of Object.values(state.archive)) byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
  const stats = { seed, days, samples: samples.size, queueMax, activeMax, finalQueue: snapshot.world.events.length,
    finalActive: Object.keys(state.active).length, byStatus, facts: state.facts.length,
    observations: state.observations.length, daily: state.reports.length, ledgerEntries: snapshot.journal.length,
    rolls: state.facts.filter((f) => f.tag === "probability-check").length, resources,
    cacheChars: writeRuntimeCache({ checkpointWallMs: 0, snapshot }).length,
    equality: true, elapsedMs: Number((performance.now() - began).toFixed(1)) };
  return { initial, snapshot, state, stats, splitInputs, roundtripAt };
}

await mkdir(root, { recursive: true });
const write = (filename: string, data: unknown) => writeFile(`${root}/${filename}`, JSON.stringify(data, null, 2) + "\n", "utf8");
const seven = checkpoints(seeds[0]!, 7, recorded);
await Promise.all([
  writeFile(`${root}/campus-monday.save.json`, writeManualSave(seven.initial), "utf8"),
  write("seven-days.json", { stats: seven.stats, narrative: seven.state, inputs: recorded }),
  write("seven-replay.json", { initial: seven.initial, directInputs: recorded, splitInputs: seven.splitInputs, roundtripAt: seven.roundtripAt }),
  writeFile(`${root}/seven-days.jsonl`, seven.snapshot.journal.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8"),
]);
const offline = startStoryWorld(registry, { startMs, seed: seeds[0]! });
offline.setRate("offline", 1);
const restored = restoreStoryWorld(registry, life, readManualSave(writeManualSave(offline.snapshot())));
assert.equal(restored.catchUp(8 * DAY_MS).advancedMs, 7 * DAY_MS);
offline.advanceVirtual(7 * DAY_MS);
assert.deepEqual(restored.snapshot(), offline.snapshot());

const long = [];
const failure = [];
for (const [i, seed] of seeds.entries()) try {
  long.push(checkpoints(seed, 92, i ? recorded : []).stats);
} catch (error) {
  failure.push({ seed, error: error instanceof Error ? error.stack : String(error) });
}
await write("summary.json", { startMs, seven: seven.stats, long, failure, offlineEqualsDirect: true });
console.log(JSON.stringify({ seven: seven.stats, long, offlineEqualsDirect: true, failure }, null, 2));
if (failure.length) process.exitCode = 1;
