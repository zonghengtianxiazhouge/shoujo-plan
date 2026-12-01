import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [originalPath, candidatePath] = process.argv.slice(2);
if (!originalPath || !candidatePath) throw new Error("Use node migrations.mjs BASE_CHECKOUT AUDIT_CHECKOUT");
const start = { seed: 20261201, startMs: Date.UTC(2026, 11, 7, 7) };

async function loadCheckout(directory) {
  const root = pathToFileURL(resolve(directory) + "/");
  const load = name => import(new URL(`src/${name}.ts`, root));
  const { campusLife, campusStories } = await load("content/story-lab");
  const { lifeLab } = await load("content/life-lab");
  const { createLifeRegistry, startLifeWorld } = await load("life/runtime");
  const { createStoryRegistry, startStoryWorld, upgradeP2 } = await load("story/runtime");
  const { createInteractionRegistry, startInteractionWorld, upgradeStoryWorld } = await load("interaction/runtime");
  const { interactionLife, interactionOptions } = await load("content/interaction-lab");
  const { divineLab, workshopPlan } = await load("content/divine-lab");
  const { createDivineRegistry, restoreDivine, directPower } = await load("divine/runtime");
  const { GRANT } = await load("divine/protocol");
  const { createDivineInteraction } = await load("adapters/divine-p4-session");
  const { writeManualSave, readManualSave } = await load("storage/schemas");

  const stories = campusStories();
  const p3 = createStoryRegistry(campusLife(), stories);
  const life = interactionLife(), options = interactionOptions();
  const p4 = createInteractionRegistry(life, stories, options);
  const config = divineLab(), p5 = createDivineRegistry(config);
  const combined = createDivineInteraction();
  const worlds = {
    P2: () => startLifeWorld(createLifeRegistry(lifeLab), start),
    P3: () => startStoryWorld(p3, start),
    P4: () => startInteractionWorld(p4, start),
    P5: () => startStoryWorld(p5, start),
    combined: () => startInteractionWorld(combined.registry, start),
  };
  function makeFile(kind) {
    const world = worlds[kind]();
    if (kind === "P5" || kind === "combined") {
      world.runBehavior(GRANT, "final");
      directPower(world, "workshop", workshopPlan());
    }
    world.advanceVirtual(25 * 60_000);
    return writeManualSave(world.snapshot());
  }
  const restore = {
    P3: snapshot => upgradeP2(snapshot, p3),
    P4: snapshot => upgradeStoryWorld(p4, life, options, snapshot),
    P5: snapshot => restoreDivine(p5, config, snapshot),
    combined: snapshot => combined.restore(snapshot),
  };
  return { makeFile, restore, readManualSave, writeManualSave };
}

const original = await loadCheckout(originalPath);
const candidate = await loadCheckout(candidatePath);
const paths = { P2: ["P3", "P5", "combined"], P3: ["P4", "P5", "combined"], P4: ["combined"],
  P5: ["combined"], combined: ["combined"] };
const rows = [];
for (const [from, targets] of Object.entries(paths)) {
  const file = original.makeFile(from);
  for (const to of targets) {
    const source = candidate.readManualSave(file);
    const expected = original.restore[to](original.readManualSave(file)).snapshot();
    const restored = candidate.restore[to](source).snapshot();
    assert.deepEqual(restored.journal.slice(0, source.journal.length), source.journal);
    assert.equal(restored.world.nowMs, source.world.nowMs);
    assert.deepEqual(restored.world.random, source.world.random);
    const bytes = Buffer.from(candidate.writeManualSave(restored));
    assert.ok(bytes.equals(Buffer.from(original.writeManualSave(expected))), `${from} to ${to} changed the export`);

    const bad = structuredClone(source);
    const wake = bad.world.attributes["life.person.lead"].timer.sequence;
    bad.world.events = bad.world.events.filter(event => event.sequence !== wake);
    assert.throws(() => candidate.restore[to](bad), /唤醒/);
    rows.push({ from, to, sourceEntries: source.journal.length, outEntries: restored.journal.length,
      bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"),
      sameAsBaseline: true, missingWakeRejected: true });
  }
}
console.log(JSON.stringify(rows, null, 2));
