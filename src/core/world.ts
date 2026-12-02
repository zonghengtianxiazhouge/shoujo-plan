import type { ClockState } from "./clock.ts";
import type { Json } from "./json.ts";
import type { RandomState } from "./random.ts";
import type { ScheduledEvent } from "./scheduler.ts";

export interface WorldState {
  readonly ruleset: string;
  readonly nowMs: number;
  readonly random: RandomState;
  readonly attributes: Record<string, Json>;
  readonly events: ScheduledEvent[];
  readonly nextSequence: number;
}

export interface HistoryEntry {
  readonly atMs: number;
  readonly kind: "event" | "behavior" | "note";
  readonly id: string;
  readonly payload: Json;
}

export interface ArchiveEntry extends HistoryEntry {
  readonly visibility?: "transparent";
}

export interface HistoryArchive {
  readonly ruleset: string;
  readonly endedAtMs: number;
  readonly entries: readonly ArchiveEntry[];
}

export interface EngineSnapshot {
  readonly world: WorldState;
  readonly clock: ClockState;
  readonly journal: readonly HistoryEntry[];
}
