import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [basePath, auditPath] = process.argv.slice(2);
if (!basePath || !auditPath) throw new Error("Use node replay.mjs BASE_CHECKOUT AUDIT_CHECKOUT after npm run check");
const evidence = async file => JSON.parse(await readFile(resolve(auditPath, "dist", file), "utf8"));
const { inputs: lifeInputs, startMs } = await evidence("p2-evidence/summary.json");
const { inputs: storyInputs } = await evidence("p3-evidence/seven-days.json");

async function loadCheckout(directory) {
  const root = pathToFileURL(resolve(directory) + "/");
  const load = name => import(new URL(`src/${name}.ts`, root));
  const { applyInput } = await load("core/input");
  const { DAY_MS } = await load("core/clock");
  const { lifeLab } = await load("content/life-lab");
  const { createLifeRegistry, startLifeWorld } = await load("life/runtime");
  const { campusLife, campusStories } = await load("content/story-lab");
  const { createStoryRegistry, startStoryWorld } = await load("story/runtime");
  const { writeRuntimeCache } = await load("storage/schemas");
  return (phase, seed) => {
    const start = { startMs, seed };
    const engine = phase === "P2" ? startLifeWorld(createLifeRegistry(lifeLab), start)
      : startStoryWorld(createStoryRegistry(campusLife(), campusStories()), start);
    if (seed !== 20261201) {
      if (phase === "P2") {
        for (const input of lifeInputs) applyInput(engine, input);
      } else {
        for (const { elapsed, input } of storyInputs) {
          engine.advanceVirtual(startMs + elapsed - engine.nowMs);
          applyInput(engine, input);
          engine.advanceVirtual(0);
        }
      }
    }
    engine.advanceVirtual(startMs + 92 * DAY_MS - engine.nowMs);
    const bytes = Buffer.from(writeRuntimeCache({ checkpointWallMs: 0, snapshot: engine.snapshot() }));
    return { bytes, historySize: engine.historySize };
  };
}

const base = await loadCheckout(basePath), audit = await loadCheckout(auditPath);
const rows = [];
for (const phase of ["P2", "P3"]) {
  for (const seed of [20261201, 7, 1510744102]) {
    const original = base(phase, seed), candidate = audit(phase, seed);
    assert.ok(original.bytes.equals(candidate.bytes), `${phase} seed ${seed} changed the runtime cache`);
    assert.equal(original.historySize, candidate.historySize);
    rows.push({ phase, seed, days: 92, historySize: candidate.historySize, bytes: candidate.bytes.length,
      sha256: createHash("sha256").update(candidate.bytes).digest("hex") });
  }
}
console.log(JSON.stringify({ startMs, byteIdentical: true, runs: rows }, null, 2));
