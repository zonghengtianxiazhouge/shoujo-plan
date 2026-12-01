import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { lifeLab } from "../src/content/life-lab.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import type { SimulationInput } from "../src/core/input.ts";
import { applyInput } from "../src/core/input.ts";
import type { EngineSnapshot } from "../src/core/world.ts";
import { project, rates } from "../src/life/attributes.ts";
import { createLifeRegistry, INPUT, lifeView, startLifeWorld, WAKE } from "../src/life/runtime.ts";
import { HOUR, MINUTE } from "../src/life/types.ts";
import type { Command, Fact, LifeConfig, Person } from "../src/life/types.ts";
import { readManualSave, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";

const startMs = Date.UTC(2026, 11, 7, 7);
const date = Math.floor(startMs / DAY_MS);
const seeds = [20261201, 7, 0x5a0c2026];
const output = "dist/p2-evidence";
const calendarInputs: [number, Command][] = [
  [2.15, { type: "opportunity", actor: "lead", id: "demand" }],
  [2.25, { type: "opportunity", actor: "lead", id: "hello" }],
  [2.52, { type: "opportunity", actor: "lead", id: "alarm" }],
  [19, { type: "schedule", actor: "lead", day: date + 1, id: "lesson", override: null }],
  [49, { type: "schedule", actor: "lead", day: date + 2, id: "lesson", override: { start: 600, window: 35, place: "classroom" } }],
  [73, { type: "environment", place: "school", closed: true }],
  [78, { type: "environment", place: "school", closed: false }],
];
const inputs: SimulationInput[] = calendarInputs.map(([hours, payload]) =>
  ({ type: "schedule", atMs: startMs + Math.round(hours * HOUR), id: INPUT, payload }));

function audit(snapshot: EngineSnapshot, config: LifeConfig) {
  const resources = Object.fromEntries(Object.entries(config.actors).map(([id, entry]) => [id, { ...entry.resources }]));
  const flows: Record<string, number> = {};
  const phases: Record<string, Fact["phase"]> = {};
  const valid: Record<Fact["phase"], (Fact["phase"] | undefined)[]> = {
    start: [undefined], progress: ["start", "resume", "progress"], complete: ["start", "progress", "resume"],
    interrupt: ["start", "progress", "resume"], resume: ["interrupt"], abandon: ["interrupt"], fail: ["start", "progress", "resume"],
  };
  for (const { id, payload } of snapshot.journal) {
    if (id === "life.resource") {
      const event = payload as { actor: string; resource: string; delta: number; balance: number; source: string };
      const values = resources[event.actor]!;
      const value = (values[event.resource] ?? 0) + event.delta;
      assert.equal(value, event.balance);
      assert.ok(value >= 0 && value <= config.inventoryCaps[event.resource]!);
      values[event.resource] = value;
      if (event.actor === "lead") {
        const key = `${event.resource}/${event.source}`;
        flows[key] = (flows[key] ?? 0) + event.delta;
      }
    }
    if (id === "life.action") {
      const fact = payload as Fact;
      const key = `${fact.actor}/${fact.serial}`;
      assert.ok(valid[fact.phase].includes(phases[key]), `bad lifecycle: ${key}, ${phases[key]} → ${fact.phase}`);
      assert.ok(fact.progress >= 0 && fact.progress <= 1);
      phases[key] = fact.phase;
    }
  }
  for (const [id, expected] of Object.entries(resources)) {
    const person = snapshot.world.attributes[`life.person.${id}`] as Person;
    assert.deepEqual(person.resources, expected);
    for (const resource of Object.keys(expected)) {
      const held = person.active.reduce((sum, run) => sum + (run.reserved[resource] ?? 0), 0);
      assert.ok(held <= expected[resource]!);
    }
  }
  return flows;
}

function analyze(snapshot: EngineSnapshot, days: number) {
  const data = Array.from({ length: days }, (_, day) => ({
    start: new Date(startMs + day * DAY_MS).toISOString().slice(0, 16),
    meals: [] as string[], sleepHours: 0, completed: {} as Record<string, number>,
    schedule: [] as string[], opportunities: [] as string[],
  }));
  const sleepStarts = new Map<number, number>();
  for (const { atMs, id, payload } of snapshot.journal) {
    const value = payload as Record<string, unknown>;
    if (value?.actor !== "lead") continue;
    const row = data[Math.floor((atMs - startMs) / DAY_MS)];
    if (id === "life.resource" && value.source === "eat:phase-1" && value.delta === -1 && row)
      row.meals.push(new Date(atMs).toISOString().slice(0, 16));
    if (id === "life.schedule" && row) row.schedule.push(String(value.result));
    if (id === "life.opportunity" && row) row.opportunities.push(`${value.opportunity}:${value.result}`);
    if (id !== "life.action") continue;
    const fact = payload as Fact;
    if (row && fact.phase === "complete") row.completed[fact.action] = (row.completed[fact.action] ?? 0) + 1;
    if (fact.action !== "sleep") continue;
    if (fact.phase === "start") sleepStarts.set(fact.serial, atMs);
    if (["complete", "interrupt", "fail"].includes(fact.phase)) {
      const from = sleepStarts.get(fact.serial)!;
      for (let index = 0; index < days; index++) {
        const a = Math.max(from, startMs + index * DAY_MS);
        const b = Math.min(atMs, startMs + (index + 1) * DAY_MS);
        if (a < b) data[index]!.sleepHours += (b - a) / HOUR;
      }
      sleepStarts.delete(fact.serial);
    }
  }
  for (const from of sleepStarts.values()) for (let index = 0; index < days; index++) {
    const a = Math.max(from, startMs + index * DAY_MS);
    const b = Math.min(snapshot.world.nowMs, startMs + (index + 1) * DAY_MS);
    if (a < b) data[index]!.sleepHours += (b - a) / HOUR;
  }
  return data.map((row) => ({ ...row, sleepHours: Number(row.sleepHours.toFixed(2)) }));
}

async function runSeven(config: LifeConfig, name: string, interventions: SimulationInput[]) {
  const registry = createLifeRegistry(config);
  const engine = startLifeWorld(registry, { startMs, seed: seeds[0]! });
  const initial = engine.snapshot();
  for (const input of interventions) applyInput(engine, input);
  const elapsed = { type: "virtual", elapsedMs: 7 * DAY_MS } as const;
  applyInput(engine, elapsed);
  const snapshot = engine.snapshot();
  const daily = analyze(snapshot, 7);
  const averageMeals = daily.reduce((sum, row) => sum + row.meals.length, 0) / daily.length;
  assert.ok(averageMeals >= 1.5 && averageMeals <= 2.6, `meal cadence out of range: ${averageMeals}`);
  const flows = audit(snapshot, config);
  await writeFile(`${output}/${name}.jsonl`, snapshot.journal.filter((e) => e.kind === "note")
    .map((entry) => JSON.stringify({ ...entry, virtualTime: new Date(entry.atMs).toISOString().slice(0, -1) })).join("\n") + "\n");
  await writeFile(`${output}/${name}-replay.json`, JSON.stringify({ initial, inputs: [...interventions, elapsed] }, null, 2) + "\n");
  return { name, averageMeals, daily, flows };
}

function sample(engine: SimulationEngine, config: LifeConfig, observed: Record<string, [number, number]>): number {
  for (const person of lifeView(engine, config).people) {
    for (const [id, value] of Object.entries({ ...person.attributes, ...person.derived,
      ...Object.fromEntries(Object.entries(person.immediate).map(([key, val]) => [`immediate-${key}`, val])) })) {
      assert.ok(Number.isFinite(value) && value >= 0 && value <= 100, `attribute overflow: ${person.id}/${id}`);
      const key = `${person.id}/${id}`;
      const before = observed[key] ?? [Infinity, -Infinity];
      observed[key] = [Math.min(before[0], value), Math.max(before[1], value)];
    }
  }
  return engine.pendingEventCount;
}

function soak(seed: number, interventions: SimulationInput[], days: number) {
  const began = performance.now();
  const registry = createLifeRegistry(lifeLab);
  const total = days * DAY_MS;
  const direct = startLifeWorld(registry, { seed, startMs });
  const initial = direct.snapshot();
  const mode = interventions.length ? "interventions" : "unassisted";
  for (const input of interventions) applyInput(direct, input);
  direct.advanceVirtual(total);
  let split = new SimulationEngine(registry, initial);
  for (const input of interventions) applyInput(split, input);
  const ranges: Record<string, [number, number]> = {};
  const queueTrace = [sample(split, lifeLab, ranges)];
  const checkpointMs = Math.floor(days / 2) * DAY_MS;
  for (let elapsedMs = 3 * HOUR; elapsedMs <= total; elapsedMs += 3 * HOUR) {
    const rate = elapsedMs % (6 * HOUR) === 0 ? 0.5 : 30;
    split.setRate("online", rate);
    split.advanceOnline(3 * HOUR / rate);
    queueTrace.push(sample(split, lifeLab, ranges));
    const futureInputs = interventions.filter((i) => i.type === "schedule" && i.atMs > split.nowMs).length;
    assert.equal(queueTrace.at(-1), 3 + futureInputs, `unbounded queue in seed ${seed} after ${elapsedMs} ms`);
    if (elapsedMs === checkpointMs) split = new SimulationEngine(registry, readManualSave(writeManualSave(split.snapshot())));
  }
  split.setRate("online", 1);
  const final = direct.snapshot();
  assert.deepEqual(split.snapshot(), final);
  assert.equal(final.world.nowMs, startMs + total);
  assert.equal(final.world.events.filter((event) => event.id === WAKE).length, Object.keys(lifeLab.actors).length);
  const flows = audit(final, lifeLab);
  const dayStats = analyze(final, days);
  return {
    seed, mode, days, elapsedMs: Number((performance.now() - began).toFixed(1)),
    journalEntries: final.journal.length, settledEvents: final.journal.filter((e) => e.kind === "event").length,
    maxQueueAtSamples: Math.max(...queueTrace), pendingAtEnd: final.world.events.length,
    effectiveQueueWithNoInputs: Math.max(...queueTrace.slice(interventions.length ? 30 : 0)),
    physicalSamples: queueTrace.length, ranges, flows, finalResources: lifeView(direct, lifeLab).people.map((p) => [p.id, p.resources]),
    rainEvents: dayStats.reduce((n, day) => n + day.opportunities.filter((op) => op === "rain:observed").length, 0),
    averageMeals: dayStats.reduce((n, day) => n + day.meals.length, 0) / days,
    averageSleepHours: dayStats.reduce((n, day) => n + day.sleepHours, 0) / days,
    cacheChars: writeRuntimeCache({ checkpointWallMs: 0, snapshot: final }).length,
  };
}

await mkdir(output, { recursive: true });
const began = performance.now();
const low = structuredClone(lifeLab);
low.id = "life-lab.low-activity.v1";
for (const action of Object.values(low.actions)) if (action.intensity) action.intensity *= .35;
const baseline = await runSeven(low, "seven-days-low", []);
const intervention = await runSeven(lifeLab, "seven-days-events", inputs);
assert.ok(intervention.daily.flatMap((row) => row.opportunities).includes("hello:accepted"));
assert.ok(intervention.daily.flatMap((row) => row.opportunities).includes("demand:declined"));
const base = startLifeWorld(createLifeRegistry(lifeLab), { seed: seeds[0]!, startMs }).attribute("life.person.lead") as Person;
const walking = { ...base, active: base.active.map((r) => ({ ...r, id: "walk" })) };
const lossPerHour = { lowWalk: rates(low, walking), standardWalk: rates(lifeLab, walking), reading: rates(lifeLab, base) };
assert.ok(project(low, walking, startMs + HOUR).attributes.satiety! > project(lifeLab, walking, startMs + HOUR).attributes.satiety!);
const soaks = [];
const failures = [];
for (const [index, seed] of seeds.entries()) {
  try { soaks.push(soak(seed, index === 0 ? [] : inputs, 92)); }
  catch (error) { failures.push({ seed, error: String(error instanceof Error ? error.stack : error) }); }
}
const evidence = { startMs, inputs, baseline, intervention, lossPerHour, soaks, failures, elapsedMs: Number((performance.now() - began).toFixed(1)) };
await writeFile(`${output}/summary.json`, JSON.stringify(evidence, null, 2) + "\n");
for (const result of [baseline, intervention]) console.log(`${result.name}: ${result.daily.map((day) => day.meals.length).join("/")} meals, mean ${result.averageMeals.toFixed(2)}`);
for (const result of soaks) console.log(`92 d, seed ${result.seed}: ${result.settledEvents} events, queue max ${result.maxQueueAtSamples} / end ${result.pendingAtEnd}, ${result.elapsedMs} ms, cache ${result.cacheChars} chars`);
if (failures.length) { console.error(failures); process.exitCode = 1; }
console.log(`Evidence: ${output}/summary.json (+ full 7-day JSONL and replay inputs)`);
