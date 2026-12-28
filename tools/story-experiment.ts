import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { campusLife, campusStories } from "../src/content/story-lab.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { SimulationEngine } from "../src/core/engine.ts";
import type { SimulationInput } from "../src/core/input.ts";
import { applyInput } from "../src/core/input.ts";
import type { EngineSnapshot } from "../src/core/world.ts";
import { lifeView, WAKE } from "../src/life/runtime.ts";
import { HOUR } from "../src/life/types.ts";
import { mockStoryProposal } from "../src/model/story-mock.ts";
import { writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { createStoryRegistry, restoreStoryWorld, startStoryWorld, STORY_INPUT, STORY_TIMER, STORY_DAY, storyView } from "../src/story/runtime.ts";
import { playback, reconcile, reload } from "./simulation-contract.ts";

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

const restore=(snapshot:EngineSnapshot)=>restoreStoryWorld(registry,life,snapshot);
const actors=Object.keys(life.actors);

function inspect(engine:SimulationEngine) {
  const state=storyView(engine),active=Object.values(state.active);
  const timers=active.filter(chain=>chain.timer);
  assert.ok(active.length<=state.limits.active);
  assert.equal(engine.pendingEventCount,actors.length+2+timers.length);
  for (const person of lifeView(engine,life).people) {
    for (const metrics of [person.attributes,person.traits,person.immediate]) {
      for (const [key,value] of Object.entries(metrics)) {
        assert.ok(Number.isFinite(value)&&value>=0&&value<=100,person.id+"/"+key);
      }
    }
  }
  return active.length;
}

// A count alone cannot detect a clock assigned to the wrong story.
function inspectTimers(snapshot:EngineSnapshot) {
  const engine=restore(snapshot),state=storyView(engine);
  const queue=snapshot.world.events;
  const daily=queue.filter(event=>event.id===STORY_DAY);
  assert.ok(state.day);
  assert.deepEqual(daily.map(e=>[e.sequence,e.atMs]),[[state.day.sequence,state.day.at]]);
  assert.deepEqual(queue.filter(e=>e.id===WAKE).map(e=>String(e.payload)).sort(),[...actors].sort());
  assert.equal(queue.filter(e=>e.id==="life.encounter").length,1);
  const timers=new Map(queue.filter(e=>e.id===STORY_TIMER).map(e=>[e.sequence,e]));
  for (const chain of Object.values(state.active)) {
    if (!chain.timer) continue;
    const event=timers.get(chain.timer.sequence);
    assert.ok(event,chain.id);
    assert.deepEqual([event.payload,event.atMs],[chain.id,chain.timer.at]);
    timers.delete(event.sequence);
  }
  assert.equal(timers.size,0);
  return state;
}

function checkpoints(seed:number,days:number,commands:typeof recorded) {
  const began=performance.now();
  const direct=startStoryWorld(registry,{startMs,seed});
  const initial=direct.snapshot(),end=days*DAY_MS;
  const samples=new Set([0]);
  for(const {elapsed,input} of commands) {
    direct.advanceVirtual(startMs+elapsed-direct.nowMs);
    applyInput(direct,input);
    direct.advanceVirtual(0);
    samples.add(elapsed);
  }
  direct.advanceVirtual(startMs+end-direct.nowMs);
  const snapshot=direct.snapshot();
  const state=inspectTimers(snapshot);
  assert.equal(state.reports.length,days);
  assert.equal(new Set(state.reports.map(report=>report.day)).size,days);
  const {balances:resources}=reconcile(snapshot,life);

  let split=restore(initial),queueMax=0,activeMax=0;
  const splitInputs:SimulationInput[]=[];
  const roundtripAt=Math.floor(days/2)*DAY_MS;
  let checkpointAfterInputs=0;
  for (let elapsed=3*HOUR;elapsed<=end;elapsed+=3*HOUR) samples.add(elapsed);
  for (const [index,elapsed] of [...samples].sort((a,b)=>a-b).entries()) {
    const recorder=playback(split,splitInputs);
    recorder.reach(startMs+elapsed,index%2 ? .5 : 30);
    for (const command of commands) {
      if (command.elapsed!==elapsed) continue;
      recorder.send(command.input);
      recorder.send({type:"virtual",elapsedMs:0});
    }
    activeMax=Math.max(activeMax,inspect(split));
    queueMax=Math.max(queueMax,split.pendingEventCount);
    if (elapsed===roundtripAt) {
      split=reload(split,restore);
      checkpointAfterInputs=splitInputs.length;
    }
  }
  assert.ok(checkpointAfterInputs>0);
  playback(split,splitInputs).send({type:"rate",channel:"online",rate:1});
  assert.deepEqual(split.snapshot(),snapshot);
  const byStatus: Record<string, number> = {};
  for (const c of Object.values(state.archive)) byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
  const stats = { seed, days, samples: samples.size, queueMax, activeMax, finalQueue: snapshot.world.events.length,
    finalActive: Object.keys(state.active).length, byStatus, facts: state.facts.length,
    observations: state.observations.length, daily: state.reports.length, ledgerEntries: snapshot.journal.length,
    rolls: state.facts.filter((f) => f.tag === "probability-check").length, resources,
    cacheChars: writeRuntimeCache({ checkpointWallMs: 0, snapshot }).length,
    equality: true, elapsedMs: Number((performance.now() - began).toFixed(1)) };
  return {initial,snapshot,state,stats,splitInputs,roundtripAt,checkpointAfterInputs};
}

await mkdir(root, { recursive: true });
const write = (filename: string, data: unknown) => writeFile(`${root}/${filename}`, JSON.stringify(data, null, 2) + "\n", "utf8");
const seven = checkpoints(seeds[0]!, 7, recorded);
await Promise.all([
  writeFile(`${root}/campus-monday.save.json`, writeManualSave(seven.initial), "utf8"),
  write("seven-days.json", { stats: seven.stats, narrative: seven.state, inputs: recorded }),
  write("seven-replay.json", { initial: seven.initial, directInputs: recorded, splitInputs: seven.splitInputs, roundtripAt: seven.roundtripAt, checkpointAfterInputs: seven.checkpointAfterInputs }),
  writeFile(`${root}/seven-days.jsonl`, seven.snapshot.journal.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8"),
]);
const offline=startStoryWorld(registry,{startMs,seed:seeds[0]!});
offline.setRate("offline",1);
const restored=reload(offline,restore);
assert.deepEqual(restored.catchUp(8*DAY_MS),{advancedMs:7*DAY_MS,capped:true});
offline.advanceVirtual(7*DAY_MS);
assert.deepEqual(restored.snapshot(),offline.snapshot());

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
