import { SimulationEngine } from "../core/engine.ts";
import type { WorldStart } from "../core/engine.ts";
import { identifier } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import type { LifeConfig } from "../life/types.ts";
import { createStoryRegistry, restoreStoryWorld, startStoryWorld, STORY } from "../story/runtime.ts";
import type { StoryOptions } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { begin, prepare, wakeTurn } from "./conversation.ts";
import { voiceTopic } from "./voice-book.ts";
import { calendar, closeDay, initiative, recordClaims, startCalendar } from "./daily.ts";
import { BEGIN, CALENDAR, INIT, interactionView, PREPARE, STATE, stateOf, storeState, WAKE, WORK } from "./state.ts";
import { emptyState } from "./types.ts";
import type { InteractionOptions } from "./types.ts";
import { changeWork } from "./work.ts";
import { assertInteractionRestore, migrateInteractionSnapshot } from "./restore.ts";
import { remember } from "./memory.ts";
import { validateOptions } from "./config.ts";
import { initialDependency, settleCompletedSupport, shareTopic } from "./relationship.ts";
import { experimentalAppraisal } from "./appraisal.ts";
import { rSeriesContextEdition } from "./recent-dialogue.ts";
import { dossierEdition } from "./actor-dossier.ts";
import { appraisalStart, rSeriesAppraisalEdition } from "./lived-appraisal.ts";
import { hearingEdition } from "./hearing-frame.ts";
import { intentionEdition } from "./intention.ts";
import { registerIntentionWork } from "./intention-work.ts";
import { attentionEdition,recallBudgetEdition,recallEdition,recallRandomEdition,registerRecollection } from "./recollection.ts";
import { memoryRevisionEdition } from "./memory-revisions.ts";
import { practiceCandidateEdition } from "./practice-candidate.ts";
import { evolutionEdition,personaGrowthEdition,practiceTrialEdition } from "./evolution-ledger.ts";
import { practiceShadowEdition } from "./practice-shadow.ts";
import { practiceFamiliesEdition,practiceLimitsEdition } from "./practice-prediction.ts";
import { practiceSequencesEdition } from "./practice-sequence.ts";
import { prepareTarget,semanticRecallEdition } from "./semantic-recall.ts";
import { ordinaryRecall,recallActionEdition } from "./recollection-action.ts";
import { knowledgeBoundaryEdition } from "../model/knowledge-boundary.ts";
import { replyGistEdition } from "./memory-sources.ts";
import { reflectionEdition } from "./reflection.ts";
import { planningEdition } from "../r3/local-plan.ts";
import { notifySpokenAdjustment } from "./appointment-notice.ts";

export function createInteractionRegistry(life: LifeConfig, stories: StoryOptions, config: InteractionOptions) {
  validateOptions(life,config);
  const current = stories.presentationLife ?? stories.resolveLife ?? (() => life);
  const versions = [life.id,config.appraisalRules === experimentalAppraisal ? experimentalAppraisal : "",
    config.languageRules ? `r2.${Object.values(config.languageEditions!)[0]!.version}.${config.languageRules}` : "",
    config.rSeriesContext ? rSeriesContextEdition : "",config.personaDossiers ? dossierEdition : "",
    config.rSeriesAppraisals ? rSeriesAppraisalEdition : "",config.rSeriesHearing ? hearingEdition(config.rSeriesHearing) : "",
    config.rSeriesNaturalBoundary?knowledgeBoundaryEdition:"",
    config.rSeriesIntents ? intentionEdition : "",
    config.rSeriesRecall ? [recallEdition,config.rSeriesRecall,config.recallVocabulary?.id].filter(Boolean).join(".") : "",
    config.rSeriesMemoryRevisions?memoryRevisionEdition:"",
    config.rSeriesRecallBias?(ordinaryRecall(config.rSeriesRecallBias)?recallActionEdition:attentionEdition)+"."+config.rSeriesRecallBias:"",
    config.rSeriesRecallBudget?recallBudgetEdition:"",
    config.rSeriesRecallRandom?recallRandomEdition:"",
    config.rSeriesRecallSemantic?semanticRecallEdition:"",
    config.rSeriesReplyGist?replyGistEdition:"",
    config.rSeriesReflection?reflectionEdition:"",
    config.rSeriesPlanning?planningEdition:"",
    config.rSeriesPractice?practiceCandidateEdition:"",config.rSeriesEvolution?evolutionEdition:"",
    config.rSeriesPracticeShadow?practiceShadowEdition:"",config.rSeriesPracticeLimits?practiceLimitsEdition:"",
    config.rSeriesPracticeFamilies?practiceFamiliesEdition:"",config.rSeriesPracticeSequences?practiceSequencesEdition:"",
    config.rSeriesPracticeTrial?practiceTrialEdition:"",
    config.personaGrowth?personaGrowthEdition:""].filter(Boolean);
  const ruleset = versions.length > 1 ? {...life,id:versions.join(".")} : life;
  const reg = createStoryRegistry(ruleset, stories, {
    ...(config.rSeriesIntents?{appointmentAdjusted:(ctx,story,fact)=>notifySpokenAdjustment(stateOf(ctx),story,fact)}:{}),
    activity(ctx, change) {
      const life = current(ctx.getAttribute);
      const completed = change.facts.filter(f => f.phase === "complete" && (Object.hasOwn(life.experience,f.action) || f.origin?.startsWith("offer-")));
      const actor = change.id, book = config.voiceBook;
      const solo = book?.actor===actor && change.facts.some(f=>f.phase==="start"&&Object.hasOwn(book.actions,f.action));
      if (!completed.length && !solo) return;
      const s = stateOf(ctx);
      if (!s.timeline) return;
      // Offer once on an ordinary activity boundary, not on each clock tick.
      // Delivery uses the existing contact path. A pending request to confide
      // holds its place even when several hours are advanced in a single step.
      const pending=s.intents[actor];
      if(solo&&(!pending||pending.topic===shareTopic||pending.topic===voiceTopic&&pending.at<ctx.nowMs)){
        const intent=initiative(life,config,ctx,s,actor,true);
        if(intent)s.intents[actor]=intent;
        else if(s.intents[actor]?.topic===voiceTopic)delete s.intents[actor];
        else if(!completed.length)return;
      }else if(!completed.length)return;
      const impact = Math.abs((change.after.mood.immediate.ease ?? 0) - (change.before.mood.immediate.ease ?? 0));
      for (const f of completed) {
        if (Object.hasOwn(life.experience,f.action)) remember(s,actor,ctx.nowMs,"activity","a-"+f.serial,
          "亲历：完成了" + life.actions[f.action]!.label, .28 + Math.min(.35,impact*.025));
        if (f.origin?.startsWith("offer-")) {
          const slot = (ctx.getAttribute(STORY) as StoryState).active[f.origin]?.slot;
          if (slot?.stage === "actual" && slot.action === f.action && slot.actors.includes(actor))
            settleCompletedSupport(s,config,ctx,f);
        }
      }
      storeState(ctx,s);
    },
    claims(ctx, story, first) {
      const s = stateOf(ctx);
      if (!s.timeline) return;
      recordClaims(s, current(ctx.getAttribute), config, story, first,ctx);
      storeState(ctx,s);
    },
    day(ctx, story) { closeDay(current(ctx.getAttribute), config, ctx, story); },
  });
  reg.registerSystem({ id: "interaction", register(r) {
    if(config.rSeriesIntents) registerIntentionWork(r,current,config);
    if(config.rSeriesRecall)registerRecollection(reg,life);
    r.registerAttribute({ id: STATE, initial: emptyState(), accepts: v => Boolean(v && typeof v === "object" && !Array.isArray(v) && v.version === 2) });
    r.registerBehavior({ id: INIT, run(ctx, raw) {
      const s = stateOf(ctx);
      if (s.timeline) throw new Error("交流已初始化");
      s.timeline = identifier(raw); s.since = ctx.nowMs;
      for (const actor of Object.keys(life.actors)) s.memories[actor] = [];
      s.dependency = initialDependency(life,config);
      const story=ctx.getAttribute(STORY) as StoryState;
      recordClaims(s, current(ctx.getAttribute), config, story, 0);
      if (config.rSeriesAppraisals) ctx.note(appraisalStart,{observationCursor:story.nextObservation});
      startCalendar(config, ctx);
      storeState(ctx,s);
    } });
    r.registerBehavior({ id: BEGIN, run(ctx,raw) { const s = stateOf(ctx); begin(current(ctx.getAttribute),config,ctx,s,raw); storeState(ctx,s); } });
    r.registerBehavior({ id: WORK, run(ctx,raw) { const s = stateOf(ctx); changeWork(current(ctx.getAttribute),config,ctx,s,raw); storeState(ctx,s); } });
    r.registerEvent({ id: WAKE, handle(ctx,raw) { const s = stateOf(ctx); wakeTurn(current(ctx.getAttribute),config,ctx,s,identifier(raw)); storeState(ctx,s); } });
    r.registerEvent({ id: PREPARE, handle(ctx,raw) {
      const target=prepareTarget(raw), s = stateOf(ctx), turn = s.turns[target.turn];
      if (!turn?.receipt) throw new Error("表达缺少听取回执");
      if(target.hint&&!config.rSeriesRecallSemantic)throw Error("本轮不接受本地语义检索回执");
      prepare(current(ctx.getAttribute), config, ctx, s, turn,target.hint); storeState(ctx,s);
    } });
    r.registerEvent({ id: CALENDAR, handle(ctx, raw) { calendar(current(ctx.getAttribute), config, ctx, identifier(raw)); } });
  } });
  return reg;
}
export function startInteractionWorld(reg: SimulationRegistry, start: WorldStart, timeline = `line-${start.seed}-${start.startMs}`) {
  const engine = startStoryWorld(reg, start);
  engine.runBehavior(INIT, timeline);
  engine.advanceVirtual(0);
  return engine;
}
export function restoreInteractionWorld(reg: SimulationRegistry, life: LifeConfig, config: InteractionOptions, snap: EngineSnapshot) {
  const migrated = migrateInteractionSnapshot(snap,life,config);
  const engine = restoreStoryWorld(reg, life, migrated);
  assertInteractionRestore(migrated, interactionView(engine), life, config);
  return engine;
}
export function upgradeStoryWorld(reg: SimulationRegistry, life: LifeConfig, config: InteractionOptions, snap: EngineSnapshot) {
  if (snap.world.ruleset !== "story-lab.v1" || Object.hasOwn(snap.world.attributes,STATE)) throw new Error("只接受 P3 故事存档");
  const adapted = { ...snap, world: { ...snap.world, ruleset: reg.id,
    attributes: { ...snap.world.attributes, [STATE]: emptyState() } } };
  const engine = restoreStoryWorld(reg, life, adapted);
  engine.runBehavior(INIT, `line-${snap.world.random.seed}-${snap.world.nowMs}`);
  engine.advanceVirtual(0);
  assertInteractionRestore(engine.snapshot(), interactionView(engine), life, config);
  return engine;
}
export function command(engine: SimulationEngine, id: string, raw: Json) { engine.runBehavior(id,raw); engine.advanceVirtual(0); }
