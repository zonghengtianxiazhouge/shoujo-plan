import type { SpeechScope } from "../model/speech-scope.ts";
import type { CharacterCard } from "./persona.ts";
import type { StoryFrame, StoryPlanner } from "./story-planner.ts";
import type { Diary, Evidence, Meaning, Task, Voice } from "../model/language.ts";
import type { Json } from "../core/json.ts";
import type { EnhancedAppraisal, experimentalAppraisal } from "./appraisal.ts";
import type { ExpressionMode, LanguageEdition } from "./expression-context.ts";
import type { FrozenDossier, PersonaCatalog } from "./actor-dossier.ts";

export type Memory = { ref: string; actor: string; timeline: string; at: number; source: "claim" | "activity" | "heard" | "reply" | "summary";
  original: string; text: string; importance: number; strength: number; lastRecall: number | null };
export type Roll = { ref: string; chance: number; draw: number };
export type Frame = { profile: string[]; recent: { player: string; reply: string }[]; evidence: Evidence[]; dossier?:FrozenDossier };
export type Choice = { type: "offer"; key: string } | { type: "relay"; to: string; observation: string };
export type Receipt = { scope?: SpeechScope; appraisal?: EnhancedAppraisal; at: number; meanings: Meaning[]; disposition: string; moodChange: number; trustChange: number;
  dependencyChange?: number; chain: string | null };
export type Turn = { id: string; actor: string; at: number; input: string | null; choice: Choice | null;
  listeningTo?: string; completedSupport?: { at: number; actionRef: string; dependencyChange: number };
  silence?: { at:number; mode:Mode };
  topic: string; receipt: Receipt | null; rolls: Roll[]; frame: Frame | null; reply: (Voice & { at: number; mode: Mode; perspective?: "self-impression" }) | null };
export type Page = { goalMenu?: {key:string;label:string}[]; day: number; actor: string; frame: Frame; result: (Diary & { mode: Mode }) | null };
export type Mode = "mock" | "model";
export type Job = { id: string; owner: string; actor: string | null; task: Task; created: number; until: number | null;
  status: "waiting" | "ready" | "running" | "failed" | "done" | "expired"; attempt: number; refs: string[];
  error: "invalid" | "unavailable" | "timeout" | "interrupted" | "context_insufficient" | null };
export type Intent = { at: number; topic: string };
export type InteractionState = { version: 2; timeline: string; since: number; memories: Record<string, Memory[]>;
  turns: Record<string, Turn>; pages: Record<string, Page>; jobs: Record<string, Job>;
  lastInitiated: Record<string, number>; intents: Record<string, Intent>; trust: Record<string, number>; dependency: Record<string, number>;
  dayProfiles: Record<string, string[]>; dayDossiers?:Record<string,FrozenDossier>; closedAt: number | null;
  storyBriefs: Record<string, string[]>; storyFrames?: Record<string, StoryFrame> };
export type Persona = { identity: string; interests: string; habits: string; values: string };
export type MemoryPolicy = { halfLifeDays: number; reinforcement: number; candidates: number; slots: number;
  aliases: string[][]; stopTerms: string[]; recentFraction: number; cueFloor: number; importanceWeight: number; lexicalScale: number;
  strengthWeight: number; relevanceWeight: number; maxChance: number };
export type InteractionOptions = {
  readonly rSeriesContext?: { recentTurns: number };
  personaDossiers?: PersonaCatalog;
  readonly appraisalRules?: typeof experimentalAppraisal;
  readonly languageRules?: ExpressionMode;
  languageEditions?: Readonly<Record<string,LanguageEdition>>;
  storyPlanner?: StoryPlanner;
  // Actor-only labels keyed by stable, engine-authored persisted claim wording.
  actorClaimView?: Readonly<Record<string,{text:string; witness?:true}>>;
  dependency: { initial: number; listenedGain: number; completedGain: number; needBelowEase: number; initiativeThreshold: number;
    temperamentWeight: number; listeningReplies: string[]; supportiveOffers: string[]; descriptions: [string, string, string] };
  cards?: Record<string, CharacterCard>;
  personas: Record<string, Persona>; claims: Record<string, string>; offers: Record<string, Json>; offerCues: Record<string, string[]>;
  activities: Record<string, {actor: string; action: string; place: string}>;
  stories: Record<string, Json>; memory: MemoryPolicy;
  trustThreshold: number; adviceTrustAdjustment: number; replyWindowMin: number; deferMin: number; initiativeMinute: number;
  cooldownMin: number; quiet: [number, number]; moodScale: number; relationScale: number;
  bands: [number, number]; descriptions: [string, string, string];
};
export const newJob = (id: string, owner: string, actor: string | null, task: Task, created: number,
  until: number | null): Job => ({ id, owner, actor, task, created, until, status: "ready", attempt: 0, refs: [], error: null });
export const emptyState = (): InteractionState => ({ version: 2, timeline: "", since: 0, memories: {}, turns: {}, pages: {},
  jobs: {}, lastInitiated: {}, intents: {}, trust: {}, dependency: {}, dayProfiles: {}, closedAt: null, storyBriefs: {} });
