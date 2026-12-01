import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { DAY_MS } from "../src/core/clock.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import { applyInput } from "../src/core/input.ts";
import type { SimulationInput } from "../src/core/input.ts";
import { integer } from "../src/core/json.ts";
import { SimulationRegistry } from "../src/core/registry.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

const QUARTER_DAY = DAY_MS / 4;
const SEED = 0x5a0c2026;
const registry = new SimulationRegistry("test.soak.v1");
registry.registerSystem({
  id: "test.soak",
  register(definitions) {
    definitions.registerAttribute({
      id: "roll-total", initial: 0, accepts: (value) => Number.isSafeInteger(value),
    });
    definitions.registerEvent({
      id: "day.start",
      handle(ctx) {
        ctx.scheduleAt(ctx.nowMs, "roll", "first");
        ctx.scheduleAt(ctx.nowMs, "roll", "second");
        ctx.scheduleAt(ctx.nowMs + DAY_MS / 2, "roll", "later");
        ctx.scheduleAt(ctx.nowMs + DAY_MS, "day.start", null);
      },
    });
    definitions.registerEvent({
      id: "roll",
      handle(ctx) {
        ctx.setAttribute("roll-total", (ctx.getAttribute("roll-total") as number) + Math.floor(ctx.random() * 100));
      },
    });
  },
});

function start(): SimulationEngine {
  const engine = new SimulationEngine(registry, { seed: SEED, startMs: 0 });
  engine.scheduleAt(QUARTER_DAY, "day.start", null);
  return engine;
}

const { values } = parseArgs({ options: { days: { type: "string", default: "92" }, evidence: { type: "string" } } });
const days = integer(Number(values.days), "测试天数", 1);
const totalMs = days * DAY_MS;

const startedAt = performance.now();
const initial = start().snapshot();
const continuous = new SimulationEngine(registry, initial);
const direct: SimulationInput = { type: "virtual", elapsedMs: totalMs };
applyInput(continuous, direct);
let chunked = new SimulationEngine(registry, initial);
const split: SimulationInput[] = [];
let checkpointAfterInputs: number | null = null;
for (let day = 1; day <= days; day++) {
  for (const elapsedMs of [3 * QUARTER_DAY, QUARTER_DAY]) {
    const input: SimulationInput = { type: "virtual", elapsedMs };
    split.push(input);
    applyInput(chunked, input);
  }
  if (day === Math.floor(days / 2)) {
    chunked = new SimulationEngine(registry, readManualSave(writeManualSave(chunked.snapshot())));
    checkpointAfterInputs = split.length;
  }
}
const snapshot = continuous.snapshot();
assert.deepEqual(chunked.snapshot(), snapshot);
assert.equal(snapshot.world.nowMs, totalMs);
assert.equal(snapshot.journal.length, 4 * days);
assert.equal(snapshot.world.events.length, 1);
assert.equal(snapshot.world.events[0]?.atMs, totalMs + QUARTER_DAY);
for (let day = 0; day < days; day++) {
  const atMs = day * DAY_MS + QUARTER_DAY;
  assert.deepEqual(snapshot.journal.slice(day * 4, day * 4 + 4).map(({ id, payload, atMs }) => [id, payload, atMs]), [
    ["day.start", null, atMs],
    ["roll", "first", atMs],
    ["roll", "second", atMs],
    ["roll", "later", atMs + 2 * QUARTER_DAY],
  ]);
}
const result = {
  virtualDays: days,
  virtualMs: totalMs,
  seed: SEED,
  processedEvents: snapshot.journal.length,
  pendingEvents: snapshot.world.events.length,
  pendingAtMs: snapshot.world.events[0]?.atMs,
  randomRollTotal: snapshot.world.attributes["roll-total"],
  snapshotMatchesAfterChunkingAndReload: true,
  elapsedMs: Number((performance.now() - startedAt).toFixed(1)),
};
if (values.evidence) {
  await writeFile(values.evidence, JSON.stringify({
    initial, inputs: { direct: [direct], split, checkpointAfterInputs }, final: snapshot, result,
  }, null, 2) + "\n", "utf8");
}
console.log(JSON.stringify(result, null, 2));
