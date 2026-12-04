import type { SimulationEngine } from "../core/engine.ts";
import type { TimelineOrigin } from "../storage/timeline.ts";
import { storyView } from "./runtime.ts";
import type { Observation } from "./types.ts";

export type StoryKnowledgeRef = Readonly<{
  version:1; branchId: string; actorId: string; virtualTime: number; journalCursor: number; observationCursor: number;
}>;
type Claim = Readonly<{
  ref: string; learnedAt: number; tag: string; channel: Observation["channel"]; from: string | null;
}>;

/** Bind knowledge to a copy of the engine's committed story data, not a
 * query over the live world. A restored fork already contains its inherited
 * prefix; do not append a parent or sibling log to this snapshot. */
export function freezeStoryKnowledge(engine: SimulationEngine, branch: TimelineOrigin, actorId: string) {
  const state = storyView(engine);
  const ref: StoryKnowledgeRef = Object.freeze({
    version:1,branchId:branch.id, actorId, virtualTime:engine.nowMs, journalCursor:engine.historySize,
    observationCursor:state.nextObservation,
  });
  const received = state.observations
    .filter(o => o.observer === actorId && o.at <= ref.virtualTime && o.order < ref.observationCursor);
  const claims: readonly Claim[] = Object.freeze(received.map((o, index) => Object.freeze({
    ref:`k-${index}`, learnedAt:o.at, tag:o.tag, channel:o.channel, from:o.from,
  })));

  // The recipient learns the claim in their own record, not the full parent
  // fact. Root lookup is internal and works only for an already-known claim.
  function causalRoot(localRef: string): string | null {
    if (!/^k-(0|[1-9][0-9]*)$/u.test(localRef)) return null;
    let o = received[Number(localRef.slice(2))];
    while (o?.source) o = state.observations[Number(o.source.slice(2))];
    return o?.fact ?? null;
  }
  return { ref, claims, causalRoot };
}
