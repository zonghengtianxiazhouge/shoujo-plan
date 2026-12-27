import type { SimulationContext } from "../core/registry.ts";
import type { Development, PersonalRules } from "./goals.ts";

export const MINUTE = 60_000;
export const HOUR = MINUTE * 60;

export type Metrics = Record<string, number>;
export type Mood = { lasting: Metrics; immediate: Metrics };
export type Interval = readonly [startMinute: number, endMinute: number];
export type Curve = readonly (readonly [value: number, utility: number])[];
export type Need = {
  attribute: string; threshold: number; urgent: number; retryMin: number; curve: Curve;
};
export type Attributes = {
  conditioning?: { reserve: string; energy: string; nutrition: string; mealEnergy: number; minimumCapacity: number };
  rates: Record<string, { perHour: number; perIntensity: number; enabled?: boolean; visible?: boolean }>;
  needs: Record<string, Need>;
  mood: Record<string, { base: number; lastingWeight: number; traitWeight: number; halfLifeHours: number }>;
};
export type Place = {
  label: string; parent?: string; opens?: Interval; facilities?: string[]; actions?: string[];
  category?: string; access?: string[]; areaSqm?: number; seats?:string[];
};
export type Edge = { from: string; to: string; minutes: number; opens?: Interval };
/** Surveyed legs in each direction. The interchange is the only boundary
 * between two compounds; interiors are not shortcuts between public roads. */
export type CrossingSignal = {
  progress:number; // Fraction of the walking time to a safe waiting point.
  windows: readonly (readonly [startMs:number, endMs:number])[]; // Local day
};
export type RoadSurvey = {
  signals?: Record<string,CrossingSignal>;
  paths: [from:string, to:string, dryMinutes:number, wetMinutes:number, metres:number][];
};
export type Network = RoadSurvey & {
  edition:string; interchange:string;
  // Saves predating a revised survey keep their original travel times.
  survey?:string; original?:RoadSurvey;
};
export type Requirement = {
  place?: string; exact?: boolean; facility?: string; present?: string;
  /** In the surveyed world some uses need permission, not just any table. */
  settings?: Record<string,string>;
};

export type Effects = { resources?: Metrics; attributes?: Metrics; mood?: Metrics };
export type Phase = Effects & { at: number };
export type Action = Requirement & {
  label: string; minutes: number; channels: string[]; tags?: string[]; excludes?: string[];
  intensity?: number; rates?: Metrics; phases?: Phase[];
  requires?: Metrics; purchase?: string;
  transfer?: { item: string; direction: "store" | "retrieve" };
  interrupt?: false | { resume?: boolean; cost?: Metrics; minMinutes?: number; expiresMin?: number; commitment?: number };
  auto?: {
    window?: Interval; state?: string; minimumResource?: { key: string; minimum: number }; need?: string; base?: number; trait?: string; resourceBelow?: { key: string; value: number; weight: number };
    keepAfterPurchase?: { state:string; amount:number };
    minimum?: number; localOnly?: boolean; restTime?: { dayStartMinute: number; nightStartMinute: number; dayPenalty: number };
    cooldown?: number; goal?: { id: string; bonus: number }; minimumEnergy?: number; weather?: Weather;
    stateBias?: { state: string; delta: number };
  };
};

export type Weekly = {
  id: string; days: number[]; start: number; window: number; lead?: number; action: string;
  place: string; weight: number; important?: boolean; misses?: Effects; context?: string;
  untilEnd?: boolean; minimumEnergy?: number;
  /** Fixed breaks within a single attendance, in local minutes of the day. */
  intervals?: {edition:string; breaks:readonly Interval[]};
  /** A contingent period exists only after the host posts that day's timetable. */
  onNotice?: boolean;
};
export type StateRule = { label: string; minutes?: number; excludes?: string[] };
export type Actor = {
  label: string; role: "protagonist" | "core"; place: string; attributes: Metrics; traits: Metrics;
  resources: Metrics; mood: Mood; weekly: Weekly[]; income?: Metrics;
  monthlyIncome?: number;
};
export type Ordinary = {
  label: string; defaultPlace?: string; shifts: { days: number[]; opens: Interval; place: string }[];
};
export type Opportunity = Requirement & {
  label: string; action?: string; bonus: number; urgency?: number; mood?: Metrics; resource?: Metrics;
  state?: string; proposer?: string; trait?: string;
};
export type LifeConfig = {
  id: string; attributes: Attributes; actors: Record<string, Actor>; ordinary: Record<string, Ordinary>;
  actions: Record<string, Action>; states: Record<string, StateRule>; places: Record<string, Place>; edges: Edge[]; network?: Network;
  opportunities: Record<string, Opportunity>; travelAction: string; waitAction: string; fallbackMin: number;
  encounters?: { minute: number; chance: number; actor: string; opportunity: string }[];
  comfortWeights: Metrics;
  inventoryCaps: Metrics; inertia: { base: number; recent: number; progress: number; resume: number; npcYield: number; travelPerMinute: number };
  experience: Record<string, Partial<Record<string, number>>>;
  economy?: Economy;
  appointmentArrivalHold?: boolean; personal?: Record<string, PersonalRules>;
  auditActionStart?: (view:ActionAuditView,fact:Readonly<Fact>)=>void;
  settleActionResult?: (view:ActionResultView,fact:Readonly<Fact>)=>void;
  /** Optional provenance for perishable stock. Keys are items; values are allowed producing actions. */
  supplyProvenance?: Readonly<Record<string,readonly string[]>>;
  practiceSample?: (view:Pick<SimulationContext,"nowMs"|"getAttribute">,fact:Readonly<Fact>,
    owner:Readonly<Pick<Person,"attributes"|"resources">&{nextLot?:(item:string)=>Readonly<Lot>|undefined}>)=>PracticeSample|undefined;
};
export type ActionAuditView=Pick<SimulationContext,"nowMs"|"journalCursor"|"getAttribute"|"note"|"historyBetween">;
export type ActionResultView=ActionAuditView&Pick<SimulationContext,"setAttribute">;

export type Item = { label: string; category: "consumable" | "functional" | "interest" | "keepsake"; shelfMinutes?: number };
export type Offer = { place: string; item: string; price: number; delivery: number; target: number;
  /** A sellable package is one lot at the till; all its portions expire together. */
  pack?:{count:number;label:string;edition:string};
  /** Leave only today’s batch on display when a new delivery arrives. */
  freshDaily?:boolean;
  shelfMinutes?: number; markdown?: { within: number; price: number }; promo?: { days: number[]; price: number } };
export type Economy = { currency: string; items: Record<string, Item>; offers: Record<string, Offer> };
export type Maker = Readonly<{actor:string;serial:number}>;
export type Lot = { units: number; until: number | null; maker?:Maker };
export type Stock = Record<string, Lot[]>;

export type Status = { from: number; until: number | null; source: string };
export type Leg = { minutes:number; metres?:number; wait?:{atMs:number;ms:number} };
export type Route = { nodes: string[]; travelMinutes: number; passageChecked?: true; legs?: Leg[] };
export type Plan = { key: string; id: string; start: number; end: number; lead: number };
export type Override = { start: number; window: number; place: string } | null;
export type Run = {
  serial: number; id: string; start: number; segmentStart: number; elapsed: number; duration: number;
  phase: number; reserved: Metrics; route?: Route; plan?: string; counterpart?: string; suspendedUntil?: number; origin?: string; venueUntil?: number;
  intention?:string;
  /** Timetabled return, not an automatically resumable personal task. */
  returnAt?:number;
  toward?:string;
  seat?:string;
};
export type CandidateLog = { action: string; source: string; score: number | null; reason: string };
export type Decision = { at: number; triggers: string[]; candidates: CandidateLog[]; chosen: string[] };
export type Person = {
  lastMs: number; place: string; attributes: Metrics; traits: Metrics; mood: Mood; resources: Metrics;
  statuses: Record<string, Status>; active: Run[]; suspended: Run[]; nextRun: number;
  retries: Metrics; timer: { at: number; sequence: number } | null; triggers: string[];
  opportunities: string[]; plans: Record<string, "on-time" | "late" | "missed" | "canceled">;
  /** Declining to go does not cancel the timetable or erase a future absence. */
  skipping?: string[];
  overrides: Record<string, Override>; decision: Decision | null; incomeDay: number;
  supplies?: { held: Stock; stored: Stock }; recent?: Metrics;
  development?: Development;
  /** Seeded, small day-to-day changes in initiative, tempo and interest. */
  rhythm?:{day:number;tempo:number;outward:number;focus:number};
  venueHold?: { origin: string; until: number };
};
export const weatherKinds = ["clear", "rain", "cloudy"] as const;
export type Weather = typeof weatherKinds[number];
export type PassageOverride = { closed: boolean; start: number; until: number; sequence: number };
export type Environment = {
  circulation?:string;
  survey?:string;
  closed: string[];
  weather?: Record<string, Weather>;
  // Optional for byte-identical legacy state and replay.
  weatherOverrides?: Record<string, "rain" | "clear">;
  passages?: Record<string, PassageOverride>;
};
export type Command =
  | { type: "opportunity"; actor: string; id: string }
  | { type: "environment"; place: string; closed: boolean }
  | { type: "schedule"; actor: string; day: number; id: string; override: Override };
export type Fact = {
  actor: string; action: string; serial: number; phase: "start" | "progress" | "complete" | "interrupt" | "resume" | "abandon" | "fail";
  progress: number; place: string; reason?: string; destination?: string; counterpart?: string; route?: Route; origin?: string; intention?:string;
  practice?:PracticeSample;
};
export const terminalAction=(f:Readonly<Fact>)=>f.phase==="complete"||f.phase==="fail"||f.phase==="abandon";
export type PracticeSample=
  | Readonly<{kind:"energy";value:number;capacity:number}>
  | Readonly<{kind:"stock";item:string;free:number}>
  | Readonly<{kind:"batch";item:string;until:number|null;maker:Maker|null}>
  | Readonly<{kind:"joint";commitment:string;peer:string}>;
