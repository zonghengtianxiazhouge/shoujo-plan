import type { SimulationEngine } from "../core/engine.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { LifeConfig } from "../life/types.ts";
import type { StoryState } from "../story/types.ts";
import type { FictionalMemory } from "../divine/query.ts";

type Memory = { actor: string; at: number; source: string; ref: string; original: string;
  text: string; importance: number; strength: number; lastRecall: number | null };
type InteractionView = { memories: Record<string, Memory[]>; trust: Record<string, number> };
export interface InteractionKnowledge {
  view(engine: SimulationEngine): InteractionView;
  recordClaims(ctx: SimulationContext, life: LifeConfig, story: StoryState, first: number): void;
}
// P4 is the sole owner of memories. Source metadata is available even for conversations whose
// raw text can include real player information. Simulation-authored experiences are safe to read.
export function bindInteractionKnowledge(port: InteractionKnowledge) {
  return {
    observed: port.recordClaims,
    relations: (world: SimulationEngine) => ({ ...port.view(world).trust }),
    memories: (world: SimulationEngine): FictionalMemory[] => Object.values(port.view(world).memories).flat().map((m) => ({
      actor: m.actor, at: m.at, source: m.source, ref: m.ref, original: m.original, importance: m.importance,
      strength: m.strength, lastRecall: m.lastRecall,
      content: m.source === "claim" || m.source === "activity" ? m.text : "〔普通交流衍生记录〕",
    })),
  };
}
