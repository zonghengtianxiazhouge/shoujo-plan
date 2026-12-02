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
};
export type Edge = { from: string; to: string; minutes: number; opens?: Interval };
export type Requirement = { place?: string; exact?: boolean; facility?: string; present?: string };

export type Effects = { resources?: Metrics; attributes?: Metrics; mood?: Metrics };
export type Phase = Effects & { at: number };
export type Action = Requirement & {
  label: string; minutes: number; channels: string[]; tags?: string[]; excludes?: string[];
  intensity?: number; rates?: Metrics; phases?: Phase[];
  interrupt?: false | { resume?: boolean; cost?: Metrics; minMinutes?: number; expiresMin?: number; commitment?: number };
  auto?: {
    window?: Interval; state?: string; minimumResource?: { key: string; minimum: number }; need?: string; base?: number; trait?: string; resourceBelow?: { key: string; value: number; weight: number };
    minimum?: number; localOnly?: boolean; restTime?: { dayStartMinute: number; nightStartMinute: number; dayPenalty: number };
  };
};

export type Weekly = {
  id: string; days: number[]; start: number; window: number; lead?: number; action: string;
  place: string; weight: number; important?: boolean; misses?: Effects; context?: string;
};
export type StateRule = { label: string; minutes?: number; excludes?: string[] };
export type Actor = {
  label: string; role: "protagonist" | "core"; place: string; attributes: Metrics; traits: Metrics;
  resources: Metrics; mood: Mood; weekly: Weekly[]; income?: Metrics;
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
  actions: Record<string, Action>; states: Record<string, StateRule>; places: Record<string, Place>; edges: Edge[];
  opportunities: Record<string, Opportunity>; travelAction: string; waitAction: string; fallbackMin: number;
  encounters?: { minute: number; chance: number; actor: string; opportunity: string }[];
  comfortWeights: Metrics;
  inventoryCaps: Metrics; inertia: { base: number; recent: number; progress: number; resume: number; npcYield: number; travelPerMinute: number };
  experience: Record<string, Partial<Record<string, number>>>;
};

export type Status = { from: number; until: number | null; source: string };
export type Route = { nodes: string[]; travelMinutes: number };
export type Plan = { key: string; id: string; start: number; end: number; lead: number };
export type Override = { start: number; window: number; place: string } | null;
export type Run = {
  serial: number; id: string; start: number; segmentStart: number; elapsed: number; duration: number;
  phase: number; reserved: Metrics; route?: Route; plan?: string; counterpart?: string; suspendedUntil?: number; origin?: string;
};
export type CandidateLog = { action: string; source: string; score: number | null; reason: string };
export type Decision = { at: number; triggers: string[]; candidates: CandidateLog[]; chosen: string[] };
export type Person = {
  lastMs: number; place: string; attributes: Metrics; traits: Metrics; mood: Mood; resources: Metrics;
  statuses: Record<string, Status>; active: Run[]; suspended: Run[]; nextRun: number;
  retries: Metrics; timer: { at: number; sequence: number } | null; triggers: string[];
  opportunities: string[]; plans: Record<string, "on-time" | "late" | "missed" | "canceled">;
  overrides: Record<string, Override>; decision: Decision | null; incomeDay: number;
};
export const weatherKinds = ["clear", "rain", "cloudy"] as const;
export type Weather = typeof weatherKinds[number];
export type Environment = { closed: string[]; weather?: Record<string, Weather> };
export type Command =
  | { type: "opportunity"; actor: string; id: string }
  | { type: "environment"; place: string; closed: boolean }
  | { type: "schedule"; actor: string; day: number; id: string; override: Override };
export type Fact = {
  actor: string; action: string; serial: number; phase: "start" | "progress" | "complete" | "interrupt" | "resume" | "abandon" | "fail";
  progress: number; place: string; reason?: string; destination?: string; counterpart?: string; route?: Route; origin?: string;
};
