import type { SimulationEngine } from "../core/engine.ts";
import { json, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { readRuntimeCache, writeRuntimeCache } from "../storage/schemas.ts";

const COMMIT = "r-series.commit";
export const RECEIPT = "r-series.committed";
const RECEIPT_IDS = new Set([RECEIPT]);

// Both the business identity and ticket are bound by the calling program.
// Neither comes from the model response.
export type BusinessIdentity = Readonly<{
  branchId: string;
  actorId: string;
  sourceId: string;
  effect: string;
}>;
export type BoundTicket = Readonly<{
  identity: BusinessIdentity;
  attemptId: string;
  expiresAt: number;
  basedOn: Readonly<{ virtualTime: number; journalCursor: number }>;
}>;
export type Receipt = Readonly<{
  version: 1; key: string; command: Json; result: Json; attemptId: string; committedAt: number;
}>;
export type Checkpoint = {
  read(): string | null;
  readAuthority(): Promise<string | null>;
  compareAndWrite(expected: string | null, next: string): Promise<void>;
};
type Outcome =
  | { status: "committed"; receipt: Receipt; engine: SimulationEngine }
  | { status: "replayed"; receipt: Receipt }
  | { status: "wrong_branch" | "idempotency_conflict" | "expired" | "stale" };

export function registerRSeriesReceipts(registry: SimulationRegistry): void {
  registry.registerBehavior({ id:COMMIT, run(ctx, input) { ctx.note(RECEIPT, input); } });
}

/** Commit an isolated working copy with the existing town cache CAS. No live
 * engine, persisted old save or renderer is mutated by staging this command.
 * Only an internal registered effect may be supplied as apply. */
export async function commitRSeries(
  store: Checkpoint, restore: (snapshot: EngineSnapshot) => SimulationEngine,
  ticket: BoundTicket, command: Json, checkpointWallMs: number,
  apply: (staged: SimulationEngine, command: Json) => Json,
): Promise<Outcome> {
  const expected = store.read();
  if (expected === null) throw Error("R 系列事务缺少权威检查点");
  const saved = readRuntimeCache(expected);
  const { branchId, actorId, sourceId, effect } = ticket.identity;
  if (saved.timeline?.id !== branchId) return { status:"wrong_branch" };
  const key = JSON.stringify([branchId, actorId, sourceId, effect]);
  const normalized = json(command);
  const staged = restore(saved.snapshot);
  for (const entry of staged.historyBetween(0, staged.nowMs, RECEIPT_IDS)) {
    const receipt = entry.payload as Receipt;
    if (receipt.key !== key) continue;
    // A replay does not go through CAS. Fence it with a read-only check of
    // the same checkpoint, including replacements which kept the timeline ID.
    const current = await store.readAuthority();
    if (current !== expected) {
      return { status:current !== null && readRuntimeCache(current).timeline?.id !== branchId ? "wrong_branch" : "stale" };
    }
    return sameJson(receipt.command, normalized)
      ? { status:"replayed", receipt }
      : { status:"idempotency_conflict" };
  }
  if (staged.nowMs >= ticket.expiresAt) return { status:"expired" };
  if (staged.nowMs !== ticket.basedOn.virtualTime || staged.historySize !== ticket.basedOn.journalCursor)
    return { status:"stale" };
  const result = json(apply(staged, json(normalized)));
  const receipt: Receipt = {
    version:1, key, command:normalized, result, attemptId:ticket.attemptId, committedAt:staged.nowMs,
  };
  staged.runBehavior(COMMIT, receipt);
  // CAS failure/abort leaves the old checkpoint available. After a successful
  // write, a client which died before render replays the stored receipt.
  await store.compareAndWrite(expected, writeRuntimeCache({ ...saved, checkpointWallMs, snapshot:staged.snapshot() }));
  return { status:"committed", receipt, engine:staged };
}
