import type { SpeechScope } from "../model/speech-scope.ts";
import type { AttributeReader, SimulationContext } from "../core/registry.ts";
import type { LifeConfig } from "../life/types.ts";
import type { StoryState } from "../story/types.ts";
import type { CharacterCard } from "./persona.ts";
import type { StoryFrame, StoryPlanner } from "./story-planner.ts";
import type { Diary, Evidence, Meaning, Task, Voice } from "../model/language.ts";
import type { Json } from "../core/json.ts";
import type { EnhancedAppraisal, experimentalAppraisal } from "./appraisal.ts";
import type { ExpressionMode, LanguageEdition } from "./expression-context.ts";
import type { FrozenDossier, PersonaCatalog } from "./actor-dossier.ts";
import type { PersonaGrowthCatalog } from "./persona-evolution.ts";
import type { ExperienceRules } from "./lived-appraisal.ts";
import type { HearingFrame } from "./hearing-frame.ts";
import type { SocialHearing } from "../model/social-hearing.ts";
import type { SubjectiveAppraisal } from "./subjective-appraisal.ts";
import type { IntentDelivery } from "./intention.ts";
import type { VoiceBook, Encounter, Reaction } from "./voice-book.ts";

export type Memory = { ref: string; actor: string; timeline: string; at: number; source: "claim" | "activity" | "heard" | "reply" | "summary";
  original: string; text: string; importance: number; strength: number; lastRecall: number | null };
export type Roll = { ref: string; chance: number; draw: number };
export type Frame = { profile: string[]; recent: { player: string; reply: string }[]; evidence: Evidence[]; dossier?:FrozenDossier;
  recalled?: { episodes:string[]; refs:string[] }; memoryRevisionRefs?:string[] };
export type Choice = { type: "offer"; key: string } | { type: "relay"; to: string; observation: string };
export type SceneLink = { fact:string; idea?:string };
export type Receipt = { scene?:SceneLink; scope?: SpeechScope; appraisal?: EnhancedAppraisal | SubjectiveAppraisal; social?:SocialHearing; at: number; meanings: Meaning[]; disposition: string; moodChange: number; trustChange: number;
  // null: current literal listener; absent: historical unassisted receipt.
  association?:import("../model/voice-hearing.ts").Association|null;
  dependencyChange?: number; chain: string | null };
// Submitted composition only. Draft text and connection settings never enter the world.
export type Sent = { replaces?:string; paper?:boolean; service?:true };
export type Turn = { id: string; actor: string; at: number; input: string | null; choice: Choice | null;
  encounter?:Encounter; reaction?:Reaction; hand?:import("./voice-scenes.ts").Hand;
  opening?:string; pointedAt?:string; sent?:Sent;
  hearing?:HearingFrame;
  intentDelivery?:IntentDelivery;
  listeningTo?: string; completedSupport?: { at: number; actionRef: string; dependencyChange: number };
  silence?: { at:number; mode:Mode };
  topic: string; receipt: Receipt | null; rolls: Roll[]; frame: Frame | null; reply: (Voice & { at: number; mode: Mode; perspective?: "self-impression"; takeIdea?:boolean }) | null };
export type Page = { goalMenu?: {key:string;label:string}[]; day: number; actor: string; frame: Frame;
  review?:import("./voice-review.ts").ReviewPage; result: (Diary & { mode: Mode }) | null };
export type Mode = "mock" | "model";
export type Job = { id: string; owner: string; actor: string | null; task: Task|"reflection"|"planning"; created: number; until: number | null;
  mindLines?:string[]; // Original message boundaries for a deferred, unified voice turn.
  status: "waiting" | "ready" | "running" | "failed" | "done" | "expired"; attempt: number; refs: string[];
  error: "invalid" | "unavailable" | "timeout" | "interrupted" | "context_insufficient" | "semantic_conflict" | "semantic_unknown" |
    "intention_infeasible" | "intention_unwilling" | "intention_stale" | "intention_limit" | "intention_budget" | "intention_storage" | null };
export type Intent = { at: number; topic: string; opening?:string };
export type InteractionState = { version: 2; timeline: string; since: number; memories: Record<string, Memory[]>;
  turns: Record<string, Turn>; pages: Record<string, Page>; jobs: Record<string, Job>;
  lastInitiated: Record<string, number>; intents: Record<string, Intent>; trust: Record<string, number>; dependency: Record<string, number>;
  dayProfiles: Record<string, string[]>; dayDossiers?:Record<string,FrozenDossier>; closedAt: number | null;
  storyBriefs: Record<string, string[]>; storyFrames?: Record<string, StoryFrame>;
  plans?:Record<string,import("../r3/local-plan.ts").PlanFrame> };
export type Persona = { identity: string; interests: string; habits: string; values: string };
export type MemoryPolicy = { halfLifeDays: number; reinforcement: number; candidates: number; slots: number;
  aliases: string[][]; stopTerms: string[]; recentFraction: number; cueFloor: number; importanceWeight: number; lexicalScale: number;
  strengthWeight: number; relevanceWeight: number; maxChance: number };
export type InteractionOptions = {
  voiceBook?:VoiceBook;
  schoolPair?:import("./school-days.ts").SchoolPolicy & {life:LifeConfig};
  scenes?: {
    opening(read:AttributeReader,s:InteractionState,actor:string,at:number):string|false|undefined;
    menu(read:AttributeReader,t:Turn,at:number):Record<string,string>;
    topics(read:AttributeReader,s:InteractionState,t:Turn):Record<string,string>|undefined;
    diaryWeights(read:AttributeReader,story:StoryState,actor:string,start:number,end:number):ReadonlyMap<string,number>|undefined;
    dialogueCue?(read:AttributeReader,s:InteractionState,t:Turn,at:number):string|undefined;
    topicKey(story:StoryState,actor:string,fact:string,at:number):string|undefined;
    canPoint(read:AttributeReader,actor:string,fact:string,at:number):boolean;
    reportSource?(read:AttributeReader,opening:string,at:number):string|undefined;
    link(ctx:SimulationContext,s:InteractionState,t:Turn,idea?:{key:string;quote:string},about?:string):SceneLink|undefined;
    view(read:AttributeReader,t:Turn,at:number,evidence:readonly Evidence[],recent?:readonly Frame["recent"][number][],
      history?:SimulationContext["historyBetween"]):Record<string,Json>|undefined;
    adopt(ctx:SimulationContext,life:LifeConfig,t:Turn):void;
  };
  readonly rSeriesContext?: { recentTurns: number };
  readonly rSeriesNaturalBoundary?: true|"hybrid";
  readonly rSeriesRecall?: "active"|"same_wake";
  readonly rSeriesRecallRandom?: "episode";
  readonly rSeriesRecallSemantic?: true;
  readonly rSeriesReplyGist?: true;
  readonly rSeriesReflection?: true;
  readonly rSeriesPlanning?: true;
  readonly rSeriesMemoryRevisions?: true;
  readonly rSeriesRecallBias?: "apply"|"observe"|"ordinary-apply"|"ordinary-observe";
  readonly rSeriesRecallBudget?: "afternoon_slot";
  readonly rSeriesPractice?: true;
  readonly rSeriesEvolution?: true;
  readonly rSeriesPracticeShadow?: true;
  readonly rSeriesPracticeLimits?: true;
  readonly rSeriesPracticeFamilies?: true;
  readonly rSeriesPracticeSequences?: true;
  readonly rSeriesPracticeTrial?: true;
  recallVocabulary?: Readonly<{id:string;aliases:readonly (readonly string[])[]}>;
  personaDossiers?: PersonaCatalog;
  personaGrowth?: PersonaGrowthCatalog;
  readonly appraisalRules?: typeof experimentalAppraisal;
  rSeriesAppraisals?: ExperienceRules;
  rSeriesHearing?:true;
  rSeriesIntents?:Readonly<Record<string,{label:string;request:RegExp}>>;
  readonly languageRules?: ExpressionMode;
  languageEditions?: Readonly<Record<string,LanguageEdition>>;
  storyPlanner?: StoryPlanner;
  // Actor-only labels keyed by stable, engine-authored persisted claim wording.
  actorClaimView?: Readonly<Record<string,{text:string; witness?:true}>>;
  dependency: { initial: number; listenedGain: number; completedGain: number; needBelowEase: number; initiativeThreshold: number;
    temperamentWeight: number; listeningReplies: string[]; supportiveOffers: string[]; descriptions: [string, string, string] };
  cards?: Record<string, CharacterCard>;
  personas: Record<string, Persona>; claims: Record<string, string>; offers: Record<string, Json>; offerCues: Record<string, string[]>;
  memory: MemoryPolicy;
  trustThreshold: number; adviceTrustAdjustment: number; replyWindowMin: number; deferMin: number; initiativeMinute: number;
  cooldownMin: number; quiet: [number, number]; moodScale: number; relationScale: number;
  bands: [number, number]; descriptions: [string, string, string];
};
export const newJob = (id: string, owner: string, actor: string | null, task: Job["task"], created: number,
  until: number | null): Job => ({ id, owner, actor, task, created, until, status: "ready", attempt: 0, refs: [], error: null });
export const emptyState = (): InteractionState => ({ version: 2, timeline: "", since: 0, memories: {}, turns: {}, pages: {},
  jobs: {}, lastInitiated: {}, intents: {}, trust: {}, dependency: {}, dayProfiles: {}, closedAt: null, storyBriefs: {} });
