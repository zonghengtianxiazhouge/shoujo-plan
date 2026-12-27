import { beginMeeting } from "../adapters/first-meeting.ts";
import { firstEvening } from "../content/town/first-contact.ts";
import { consent,registerMind,verifyMind } from "../interaction/mind/runtime.ts";
import { schoolConsent } from "../interaction/school-consent.ts";
import { schoolPair } from "../content/town/school-pair.ts";
import { registerAppointments,checkAppointments } from "../interaction/pair-life.ts";
import { townVoiceBook } from "../content/town/voice-book.ts";
import { circulation, survey } from "../content/town/map.ts";
import { withTownDay } from "../content/town/daily-rhythm.ts";
import { ownTimePlanning } from "../interaction/voice-plans.ts";
import type { LifeConfig } from "../life/types.ts";
import type { InteractionOptions } from "../interaction/types.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { createTownInteraction } from "../adapters/divine-p4-session.ts";
import { STATE } from "../divine/protocol.ts";
import type { DivineState } from "../divine/protocol.ts";
import { powerEdition, publicPassage, townPolicy } from "../content/town/power-rules.ts";
import { interactionDefaults } from "../content/interaction-defaults.ts";
import { cardIdentity } from "../interaction/persona.ts";
import { startInteractionWorld } from "../interaction/runtime.ts";
import { sameJson } from "../core/json.ts";
import { townCards, castIds } from "../content/town/cast.ts";
import { crisisInputGuards } from "../content/town/crises.ts";
import { townLife } from "../content/town/life.ts";
import { assertTownRestore, bootTown, contextualGrant, installTown, observeTown, townEnding, townStart, townRules, TownSaveError } from "../content/town/simulation.ts";
import { lessonChoices, schoolActivity, schoolWords, weatherAtSchool } from "../content/town/school.ts";
import { rSeriesContextEdition } from "../interaction/recent-dialogue.ts";
import { claims, daily, initial, invite, opening } from "../content/town/stories.ts";
import { townStoryPlanner } from "../content/town/story-planner.ts";
import { afterEpisodeStep, linkedStories, observeEpisodes,storyEnabled } from "../content/town/episodes.ts";
import { observeMeetings, observeLifeEvents } from "../content/town/event-flow.ts";
import { afterReading } from "../content/town/next-step.ts";
import { eventWords, readingWords } from "../content/town/event-language.ts";
import { assertSceneReplies, townScenes } from "../content/town/scene-conversation.ts";
import { interactionView } from "../interaction/state.ts";
import { plannerClaims } from "../interaction/story-planner.ts";
import { guardPersonalDefinition, guardPersonalInput, observePersonalAction, reviewPersonalGoals } from "../story/personal-goals.ts";
import { assertGoalRestore } from "../story/goal-restore.ts";
import { storyView } from "../story/runtime.ts";
import type { StoryHooks } from "../story/runtime.ts";
import { prepareTownTrial, type TownTrial } from "./town-trials.ts";

declare const __SHOUJO_DESKTOP__:boolean;
export function officialTown(trial:TownTrial = {}) {
  const life=townLife(),options=interactionDefaults();
  if((typeof __SHOUJO_DESKTOP__!=="undefined" && __SHOUJO_DESKTOP__)||!Object.keys(trial).length){
    options.schoolPair={...schoolPair,life};
    return assembleTown(life,options);
  }
  return assembleTown(life,options,trial);
}

// Lower-level composition for independent experiments. The client always
// goes through officialTown and never selects its rules from a save or port.
export function assembleTown(life:LifeConfig,options:InteractionOptions,trial?:TownTrial){
  let observed:NonNullable<StoryHooks["claims"]>;
  const variant=(typeof __SHOUJO_DESKTOP__==="undefined"||!__SHOUJO_DESKTOP__)&&trial?prepareTownTrial(life,options,(...args)=>observed(...args),trial):undefined;
  const planning=variant?.planning;
  options.cards = townCards;
  if(!options.rSeriesContext)options.scenes=townScenes;
  // The expression comparison also supplies a revision to its control arm,
  // which has no language rules. Keep both on their original observation pool.
  const languageTrial=variant?.languageTrial;
  if(!options.rSeriesContext&&!languageTrial)options.voiceBook=townVoiceBook;
  const study=variant ? {storyEdition:options.rSeriesContext?undefined:languageTrial?1 as const:2 as const} : undefined;
  options.personas = Object.fromEntries(castIds.map(id => [id,{identity:cardIdentity(townCards[id]),interests:"",habits:"",values:""}]));
  options.claims = {...claims,...readingWords,...(options.scenes?eventWords:{}),...schoolWords,...options.claims};
  options.memory.aliases.push(["千夏","旧朋友","疏远"],["伙食","生活费","周转"],["莉奈","聊天记录","传言","流言","截取"],["诗织","阅读笔记","借书"]);
  options.activities = {reading:{actor:"lead",action:"library-read",place:"library"},
    shelf:{actor:"shiori",action:"shop-display",place:"bookstore"}, park:{actor:"chinatsu",action:"park-run",place:"park"}};
  options.storyPlanner = townStoryPlanner(life);
  Object.assign(options.claims,plannerClaims(options.storyPlanner));
  options.stories = {
    "check-groceries":invite({id:"plan-groceries",action:"staples",place:"supermarket",actors:["lead"],
      start:965,latest:1200,interest:"budget",base:14}),
    "saturday-books":invite({id:"plan-bookshop",action:"shop-display",place:"bookstore",actors:["shiori"],
      start:995,latest:1140,interest:"detective",base:14}),
  };
  options.offers.read = invite({id:"read-with-player",action:"library-read",place:"library",actors:["lead"],
    start:0,latest:1350,interest:"detective",base:33});
  const school=options.schoolPair,schoolGate=school&&schoolConsent(school);
  const episodes=observeEpisodes(!schoolGate);
  const def = createTownInteraction({life,options,stories:{opening,initial,daily,review:reviewPersonalGoals,
    ...(planning?{planning}:options.voiceBook?{planning:withTownDay(schoolGate?undefined:ownTimePlanning(options.voiceBook))}:{}),alternatives:lessonChoices,
    ...(schoolGate?{voluntary:(world,slot)=>consent(world,slot)??schoolGate(world,slot)}:{}),
    afterStep(...args){
      afterEpisodeStep(...args);
      observeMeetings(...args);
    },
    activity(ctx,life,change,publish) {
      observeTown(ctx,life,change,publish);
      schoolActivity(ctx,life,change,publish);
      episodes(ctx,life,change,publish);
      observeLifeEvents(ctx,life,change,publish);
      observePersonalAction(ctx,life,change,publish);
      afterReading(ctx,life,change,publish);
    },
    externalDefinition(d) { guardPersonalDefinition(d); crisisInputGuards.externalDefinition?.(d); },
    externalInput(raw) { guardPersonalInput(raw); crisisInputGuards.externalInput?.(raw); },
    limits:{active:22,maxMinutes:366*1440,importantPerDay:6}}},{
    policy:townPolicy(),scheduledStages:["final",...contextualGrant.stages],
    contextualGrant,
    guardStoryEdit(id,change) {
      crisisInputGuards.externalInput?.({id});
      // Only the timing compiler may move a future goal window; the character owns the goal.
      if(change==="cancel")guardPersonalInput({id});
    },
    formalPowers:{active:powerEdition,protagonist:"lead",passage:publicPassage,
      weatherChanged:(ctx,life)=>weatherAtSchool(ctx,life,observed)},
    wishAllowed: read=>!powerEdition(read)||(read(STATE) as DivineState).powers.includes("oracle"),
    opportunities:{
      willingness:Object.fromEntries(castIds.map(actor => [actor,{base:30,threshold:14,trait:"hobby",weight:.7}])),
      activities:["library-read","teacher-talk","tutoring","family-call","make-budget","shared-reading","talk-old-friend","riverside","track"],
      encounters:{recognition:{attribute:"knowledge",base:.25,weight:.5}},
    },
  });
  if(!school&&def.registry.id===townRules)throw Error("机制实验需要独立规则集。");
  observed=(ctx,s,first)=>def.bridge.observed(ctx,life,s,first);
  installTown(def.registry,life,observed,study);
  if(school){registerAppointments(def.registry,life,school);registerMind(def.registry,life,options);}
  const trialSave=variant?.install(def.registry);
  return { ...def, start(seed=townStart.seed, mode:"aoniwa"|"aoniwa-opening"="aoniwa") {
    if(mode!=="aoniwa"&&mode!=="aoniwa-opening")throw new TownSaveError("不支持此开局规则。");
    const opening=mode==="aoniwa-opening";
    if(study&&opening)throw Error("独立研究不使用青庭序幕。");
    const engine=startInteractionWorld(def.registry,{...townStart,seed,...(study?{}:{circulation,survey}),
      ...(opening?{startMs:firstEvening}:{})});
    bootTown(engine,!!study);
    if(opening)beginMeeting(engine);
    return engine;
  }, restore(snapshot:EngineSnapshot) {
    if (snapshot.world.ruleset.endsWith(".r-series-appraisal.v1"))
      throw new TownSaveError("这是旧 R1 试验档，请用原研究版本读取；不会自动补算往事。");
    if (snapshot.world.ruleset !== def.registry.id) {
      if (snapshot.world.ruleset.includes("."+rSeriesContextEdition))
        throw new TownSaveError("这是另一个版本的 R 系列长对话试验存档，请从相应试验入口打开。");
      if (options.rSeriesContext)
        throw new TownSaveError("长对话试验使用独立存档。已有的正式小镇存档请从正式入口打开。");
    }
    if (snapshot.world.ruleset===def.registry.id) {
      assertTownRestore(snapshot,life,study);
      if(trialSave)snapshot=trialSave.migrate(snapshot);
    }
    const engine=def.restore(snapshot, history => {
      if (school) {
        checkAppointments(snapshot, school, history);
        verifyMind(snapshot, life, history);
      }
    });
    trialSave?.verify(snapshot);
    const ending=townEnding(engine);
    const story=storyView(engine);
    if(options.scenes&&storyEnabled(engine.attribute.bind(engine)))assertSceneReplies(interactionView(engine),story,linkedStories(engine.attribute.bind(engine)));
    assertGoalRestore(snapshot,life,story);
    const mark=story.facts.filter(f=>f.tag==="mio-good" || f.tag==="mio-bad").at(-1);
    if (ending && (mark?.tag!=="mio-"+ending.kind || ending.at!==mark.at ||
        !sameJson(ending.causeIds,mark.causes.map(e=>e.id)) || engine.ended && ending.at!==engine.nowMs) || !ending && mark)
      throw new Error("人生档案的终局证据与正式世界不一致");
    return engine;
  } };
}
