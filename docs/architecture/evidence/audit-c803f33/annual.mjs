import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [basePath, auditPath] = process.argv.slice(2);
if (!basePath || !auditPath) throw new Error("Use node annual.mjs BASE_CHECKOUT AUDIT_CHECKOUT");
const startMs = Date.UTC(2026, 11, 7, 7);
const seeds = [20261201, 7, 1510744102];

async function loadWorld(directory) {
  const root = pathToFileURL(resolve(directory) + "/");
  const module = (name) => import(new URL(`src/${name}.ts`, root));
  const { campusLife, campusStories } = await module("content/story-lab");
  const { createStoryRegistry, startStoryWorld, restoreStoryWorld } = await module("story/runtime");
  const { readRuntimeCache, writeRuntimeCache } = await module("storage/schemas");
  const { DAY_MS } = await module("core/clock");
  const life = campusLife(), registry = createStoryRegistry(life, campusStories());
  return {
    day: DAY_MS,
    actors: Object.keys(life.actors),
    start: (seed) => startStoryWorld(registry, { seed, startMs }),
    save: (e) => writeRuntimeCache({ checkpointWallMs: 0, snapshot: e.snapshot() }),
    restore: (text) => restoreStoryWorld(registry, life, readRuntimeCache(text).snapshot),
  };
}

const base = await loadWorld(basePath);
const audit = await loadWorld(auditPath);
const target = startMs + 365 * audit.day;
const rows = [];
for (const seed of seeds) {
  const old = base.start(seed);
  assert.throws(() => old.advanceVirtual(target - old.nowMs), /story\.timer.*属性值无效：life\.person\./);
  const first = old.snapshot().world.events[0];
  assert.equal(first.id, "story.timer");
  const finished = base.actors.filter((id) => old.attribute(`life.person.${id}`).active.some((run) =>
    run.id === "read" && run.duration === 95 * 60_000 && run.elapsed + first.atMs - run.segmentStart === run.duration));
  assert.equal(finished.length, 1);

  const fresh = audit.start(seed);
  fresh.advanceVirtual(target - fresh.nowMs);
  const recovered = audit.restore(base.save(old));
  recovered.advanceVirtual(target - recovered.nowMs);
  const bytes = Buffer.from(audit.save(fresh));
  assert.ok(bytes.equals(Buffer.from(audit.save(recovered))), `seed ${seed}: recovered annual cache differs`);
  rows.push({ seed, failureDays: (first.atMs - startMs) / base.day, actor: finished[0], event: first,
    days: 365, journal: fresh.historySize, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
}
console.log(JSON.stringify(rows, null, 2));
