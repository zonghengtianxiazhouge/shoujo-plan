import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { DAY_MS } from "../src/core/clock.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import { applyInput } from "../src/core/input.ts";
import type { SimulationInput } from "../src/core/input.ts";
import { integer } from "../src/core/json.ts";
import { SimulationRegistry } from "../src/core/registry.ts";
import { SeededRandom } from "../src/core/random.ts";
import { playback, reload } from "./simulation-contract.ts";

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
const continuous = new SimulationEngine(registry,initial);
const direct:SimulationInput={type:"virtual",elapsedMs:totalMs};
applyInput(continuous,direct);

// Straddle the first and last event of every day, including the millisecond
// immediately before each one. The mid-run save has a pending roll.
const split:SimulationInput[]=[];
const random=new SeededRandom(SEED);
let chunked=new SimulationEngine(registry,initial);
let checkpointAfterInputs:number|null=null;
let total=0;
for (let day=0;day<days;day++) {
  const first=day*DAY_MS+QUARTER_DAY;
  const last=first+2*QUARTER_DAY;
  for (const [target,count] of [[first-1,0],[first,3],[last-1,3],[last,4],[(day+1)*DAY_MS,4]] as const) {
    playback(chunked,split).send({type:"virtual",elapsedMs:target-chunked.nowMs});
    assert.equal(chunked.historySize,4*day+count);
    if (target===first && day===Math.floor(days/2)) {
      checkpointAfterInputs=split.length;
      chunked=reload(chunked,s=>new SimulationEngine(registry,s));
    }
  }
  assert.deepEqual(chunked.historyTail(4).map(e=>[e.id,e.payload,e.atMs]),[
    ["day.start",null,first],["roll","first",first],["roll","second",first],["roll","later",last]
  ]);
  for (let roll=0;roll<3;roll++) total+=Math.floor(random.next()*100);
  assert.equal(chunked.attribute("roll-total"),total);
  assert.equal(chunked.pendingEventCount,1);
}
assert.notEqual(checkpointAfterInputs,null);
const snapshot=continuous.snapshot();
assert.deepEqual(chunked.snapshot(),snapshot);
assert.equal(snapshot.world.nowMs,totalMs);
assert.equal(snapshot.journal.length,4*days);
assert.deepEqual(snapshot.world.random,random.snapshot());
assert.deepEqual(snapshot.world.events.map(e=>[e.id,e.atMs]),[["day.start",totalMs+QUARTER_DAY]]);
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
