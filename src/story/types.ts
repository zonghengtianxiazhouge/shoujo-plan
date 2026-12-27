import type { Json } from "../core/json.ts";
import type { Metrics, Weather } from "../life/types.ts";

export type Limit = { active: number; newPerDay: number; importantPerDay: number; nodes: number; branches: number;
  visits: number; rolls: number; maxMinutes: number; dailyPicks: number; bytes: number; traceDepth: number };
export type Compare = "gte" | "lte" | "eq";
export type Query =
  | { type: "time"; minute: number }
  | { type: "resource" | "attribute" | "trait"; actor: string; key: string; op: Compare; value: number }
  | { type: "relation"; actor: string; other: string; op: Compare; value: number }
  | { type: "weather"; place: string; value: Weather }
  | { type: "open"; place: string }
  | { type: "reachable"; actor: string; place: string }
  | { type: "present"; actor: string; place: string }
  | { type: "state"; actor: string; key: string }
  | { type: "fact"; tag: string; withinChain?: true }
  | { type: "known"; actor: string; tag: string }
  | { type: "free"; actor: string; action: string; minute: number; duration: number };
export type DeclaredEffect =
  | { type: "resource"; actor: string; key: string; delta: number; exact?: true }
  | { type: "attribute" | "mood" | "lasting"; actor: string; key: string; delta: number }
  | { type: "relation"; actor: string; other: string; delta: number }
  | { type: "weather"; place: string; value: Weather }
  | { type: "environment"; place: string; closed: boolean }
  | { type: "schedule"; actor: string; id: string; minute: number; duration: number; place: string; cancel: boolean };
export type ObservationRule = { actor: string; channel: "experienced" | "witnessed" | "notified"; tag: string; place?: string };
export type Branch = { on: string; next: string; effects: DeclaredEffect[]; tag: string; observations: ObservationRule[] };
export type Appointment = { actors: string[]; action: string; places: string[]; earliest: number; latest: number; intervalDays?: number };
export type Score = { actor: string; threshold: number; base: number; trait: string; weight: number; other?: string; relationWeight?: number };
export type Check = { id: string; actor: string; attribute: string; base: number; weight: number; maximum: number;
  unlock?: { query: Query; delta: number } };
export type Node = {
  kind: "objective" | "choice" | "encounter"; start: number; end: number; conditions: Query[];
  branches: Branch[]; repeat: number; score?: Score; consents?: Score[]; check?: Check; offer?: Appointment; perform?: boolean;
  routes?: { on: string; tag: string }[];
  importance: number;
};
export type Definition = { id: string; version: number; entry: string; deadline: number; size: "small" | "medium" | "large";
  nodes: Record<string, Node>; traits: { actor: string; key: string; delta: number; on: string; experience?: string }[] };
export type Status = "pending" | "active" | "paused" | "completed" | "failed" | "expired" | "canceled";
export type Timer = { at: number; sequence: number };
export type Lock = { attempts: number; chance: number; draw: number; pass: boolean; value: number | null; fingerprint: string | null; locked: boolean };
export type Slot = { start: number; end: number; depart: number; actors: string[]; action: string; place: string; cost: number;
  stage: "soft" | "travel" | "actual"; done: string[]; reason: string[]; offer: Appointment; changes: number;
  commitment?: string; absent?: string[] };
export type Chain = {
  id: string; definition: string; version: number; status: Status;
  // Actual creation never moves. Only schedule-relative times follow a freeze.
  readonly origin: number; windowOrigin: number; deadline: number;
  node: string; entered: boolean; visits: Metrics; timer: Timer | null; latest: string | null;
  causes: string[]; slot: Slot | null; locks: Record<string, Lock>; started: boolean; frozenAt: number | null;
  decision: { reasons: string[]; score?: number; result?: string }; traitsSettled: boolean;
};
export type NarrativeFact = { id: string; order: number; at: number; chain: string | null; tag: string;
  kind: string; actors: string[]; place: string | null; causes: { id: string; reason: string }[]; related: string[];
  data: Json; importance: number };
export type Observation = { id: string; order: number; at: number; observer: string; channel: ObservationRule["channel"] | "told";
  tag: string; chain: string | null; source: string | null; from: string | null; fact: string | null };
export type Candidate = { version: number; pattern: string; anchor: string; evidence: string[]; score: number; reason: string; unresolved: boolean };
export type Daily = { day: number; lastOrder: number; world: Candidate[]; characters: Record<string, Candidate[]>;
  hooks: string[]; generated: string[] } & { version: 2; characterLimit: number };
export type StoryState = {
  limits: Limit; nextFact: number; nextObservation: number; active: Record<string, Chain>; archive: Record<string, Chain>;
  definitions: Record<string, Definition>; relationships: Record<string, Metrics>; facts: NarrativeFact[]; observations: Observation[];
  reports: Daily[]; day: Timer | null; lastDay: number | null; generated: number; inputs: string[];
};
export const terminal = new Set(["completed", "failed", "expired", "canceled"]);
export const defaultLimits: Limit = { active: 15, newPerDay: 2, importantPerDay: 3, nodes: 20, branches: 4,
  visits: 12, rolls: 4, maxMinutes: 90 * 1440, dailyPicks: 3, bytes: 48_000, traceDepth: 3 };
