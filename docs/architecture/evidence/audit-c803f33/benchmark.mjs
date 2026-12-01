import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// node --expose-gc benchmark.mjs /path/to/original /path/to/audit
const initial = { seed: 20261201, startMs: Date.UTC(2026, 11, 7, 7) };
const days = 92;
async function loadTrial(directory) {
  const root = pathToFileURL(resolve(directory) + '/');
  const load = (name) => import(new URL(`src/${name}.ts`, root));
  const { campusLife, campusStories } = await load('content/story-lab');
  const { createStoryRegistry, startStoryWorld } = await load('story/runtime');
  const { writeRuntimeCache } = await load('storage/schemas');
  const { DAY_MS } = await load('core/clock');
  const registry = createStoryRegistry(campusLife(), campusStories());
  return () => {
    global.gc();
    const engine = startStoryWorld(registry, initial);
    const start = performance.now();
    engine.advanceVirtual(days * DAY_MS);
    const advanced = performance.now();
    const cache = writeRuntimeCache({ checkpointWallMs: 0, snapshot: engine.snapshot() });
    const saved = performance.now();
    return { advanceMs: advanced - start, checkpointMs: saved - advanced, journal: engine.historySize,
      bytes: Buffer.byteLength(cache), sha256: createHash('sha256').update(cache).digest('hex') };
  };
}
if (process.argv.length !== 4 || !global.gc) throw new Error('Use node --expose-gc benchmark.mjs BASE CANDIDATE');
const base = await loadTrial(process.argv[2]);
const candidate = await loadTrial(process.argv[3]);
const expected = base().sha256;
assert.equal(candidate().sha256, expected);
const samples = { base: [], candidate: [] };
for (let round = 0; round < 7; round++) {
  const trials = [['base', base], ['candidate', candidate]];
  if (round % 2) trials.reverse();
  for (const [name, run] of trials) {
    const result = run();
    assert.equal(result.sha256, expected);
    samples[name].push(result);
  }
}
const median = (rows, key) => rows.map((r) => r[key]).sort((a, b) => a - b)[Math.floor(rows.length / 2)];
const summary = Object.fromEntries(Object.entries(samples).map(([name, rows]) => [name, {
  advanceMedianMs: median(rows, 'advanceMs'), checkpointMedianMs: median(rows, 'checkpointMs'),
}]));
console.log(JSON.stringify({ initial, days, warmupsPerCheckout: 1, measuredPairs: 7, summary, samples }, null, 2));
