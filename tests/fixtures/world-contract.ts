import assert from "node:assert/strict";
import type { SimulationEngine } from "../../src/core/engine.ts";
import type { EngineSnapshot } from "../../src/core/world.ts";
import { readManualSave, writeManualSave } from "../../src/storage/schemas.ts";

export function rejectAtomic(world: SimulationEngine, run: () => unknown, reason?: RegExp) {
  const initial = world.snapshot();
  if (reason) assert.throws(run, reason);
  else assert.throws(run);
  assert.deepEqual(world.snapshot(), initial, "拒绝操作不得留下回执、事实、财物、随机数或定时器的变化");
}

export function forkSave(world: SimulationEngine, restore: (s: EngineSnapshot) => SimulationEngine) {
  const snapshot = world.snapshot();
  const copy = restore(readManualSave(writeManualSave(snapshot)));
  assert.deepEqual(copy.snapshot(), snapshot, "当前手动档应完整还原");
  return copy;
}

export function advanceTogether(a: SimulationEngine, b: SimulationEngine, ...deltas: number[]) {
  for (const delta of deltas) {
    a.advanceVirtual(delta);
    b.advanceVirtual(delta);
    assert.deepEqual(b.snapshot(), a.snapshot(), "读档后推进结果不一致：" + delta);
  }
}

export function rejectEdits(original: EngineSnapshot, read: (s: EngineSnapshot) => unknown,
  edits: Record<string, (s: EngineSnapshot) => void>, reason?: RegExp) {
  for (const [name, edit] of Object.entries(edits)) {
    const changed = structuredClone(original);
    edit(changed);
    if (reason) assert.throws(() => read(changed), reason, name);
    else assert.throws(() => read(changed), name);
  }
}
