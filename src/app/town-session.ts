import { beginMeeting } from "../adapters/first-meeting.ts";
import { firstEvening } from "../content/town/first-contact.ts";
import { consent,registerMind,verifyMind } from "../interaction/mind/runtime.ts";
import { schoolConsent } from "../interaction/school-consent.ts";
import { schoolPair } from "../content/town/school-pair.ts";
import { registerPair,checkPairSave } from "../interaction/pair-life.ts";
import { townVoiceBook } from "../content/town/voice-book.ts";
import { circulation, survey } from "../content/town/map.ts";
import { withTownDay } from "../content/town/daily-rhythm.ts";
import { ownTimePlanning } from "../interaction/voice-plans.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { createDivineInteraction } from "../adapters/divine-p4-session.ts";
import { STATE } from "../divine/protocol.ts";
import type { DivineState } from "../divine/protocol.ts";
import { powerEdition, publicPassage, townPolicy } from "../content/town/power-rules.ts";
import { interactionOptions } from "../content/interaction-lab.ts";
import { cardIdentity } from "../interaction/persona.ts";
import { startInteractionWorld } from "../interaction/runtime.ts";
import { sameJson } from "../core/json.ts";
import { townCards, castIds } from "../content/town/cast.ts";
import { crisisInputGuards } from "../content/town/crises.ts";
import { townLife } from "../content/town/life.ts";
import { assertTownRestore, bootTown, contextualGrant, installTown, observeTown, townEnding, townStart, TownSaveError } from "../content/town/simulation.ts";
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
import type { InteractionOptions } from "../interaction/types.ts";
import { mioCorpusV1, mioCorpusV2, mioDossierV1 } from "../content/town/mio-language.ts";
import { townDossiers } from "../content/town/actor-dossiers.ts";
import { townPersonaGrowth } from "../content/town/persona-growth.ts";
import { registerMioNarrativeReview, withMioReviewSnapshot } from "../interaction/mio-narrative-review.ts";
import { townExperienceAppraisals } from "../content/town/experience-appraisals.ts";
import { experimentalAppraisal } from "../interaction/appraisal.ts";
import { registerRSeriesReceipts } from "../adapters/r-series-commit.ts";
import { assertDurableIntention } from "../adapters/r-series-intention.ts";
import { assertLocalLife,localLifeMechanisms,localPlanning,prepareLocalLife,registerLocalLife } from "../r3/local-life.ts";
import type { LocalLifeMechanism } from "../r3/local-life.ts";
import { assertLocalSocial,enableLocalSocial,registerLocalSocial,socialTags,withLocalSocial } from "../r3/local-social.ts";
import type { LocalSocialMode } from "../r3/local-social.ts";
import { addTownSocialActivities,townAutonomy,townSocial,townSocialRevisionWords } from "../content/town/autonomy.ts";
import { settleAssociation } from "../interaction/recollection.ts";
import { townRecallDomains } from "../content/town/recall-domains.ts";
import { sampleTownPractice,townEvolutionTargets,townPracticeFamilies } from "../content/town/practice-methods.ts";
import { assertEvolutionRestore,practiceEvolutionPolicy,registerEvolution } from "../interaction/evolution.ts";
import { annotatePracticeStart,readPracticeShadows } from "../interaction/practice-shadow.ts";
import { withPracticeChoice } from "../interaction/practice-choice.ts";
import { settleTrialOutcome } from "../interaction/practice-isolation.ts";

export function officialTown({languageRevision,rSeriesPersona=false,rSeriesAppraisal=false,rSeriesHearing=false,rSeriesIntents=false,rSeriesLife,
  rSeriesSocial=false,rSeriesLifeIntentions,rSeriesRecallDomains=false,rSeriesPersonaGrowth=false,...experiment}:
  Pick<InteractionOptions,"appraisalRules"|"languageRules"|"rSeriesContext"|"rSeriesNaturalBoundary"|"rSeriesRecall"|"rSeriesMemoryRevisions"|"rSeriesRecallBias"|"rSeriesRecallBudget"|"rSeriesRecallSemantic"|"rSeriesRecallRandom"|"rSeriesReplyGist"|"rSeriesReflection"|"rSeriesPlanning"|
    "rSeriesPractice"|"rSeriesEvolution"|"rSeriesPracticeShadow"|"rSeriesPracticeLimits"|"rSeriesPracticeFamilies"|"rSeriesPracticeSequences"|"rSeriesPracticeTrial"> &
  {languageRevision?:1|2;rSeriesPersona?:boolean;rSeriesAppraisal?:boolean;rSeriesHearing?:boolean|"admission";rSeriesIntents?:boolean;
    rSeriesLife?:readonly LocalLifeMechanism[];rSeriesLifeIntentions?:"observe";
    rSeriesSocial?:false|LocalSocialMode;rSeriesRecallDomains?:boolean;rSeriesPersonaGrowth?:boolean} = {}) {
  const life = townLife();
  const local=rSeriesLife?prepareLocalLife(life,rSeriesLife,townAutonomy):undefined;
  if(rSeriesLifeIntentions!==undefined){
    if(rSeriesLifeIntentions!=="observe"||!local?.has("intentions"))throw Error("观察意愿候选需要本人的意愿机制");
    life.id+=".r3-intentions-observe.v1";
  }
  if(rSeriesSocial){
    if(!localLifeMechanisms.every(f=>local?.has(f)))throw Error("同学社交需要启用本人的需求、注意和意愿");
    addTownSocialActivities(life);
    enableLocalSocial(life,townSocial,rSeriesSocial);
  }
  const options:InteractionOptions = {...interactionOptions(),...experiment,
    ...(rSeriesAppraisal ? { appraisalRules:experimentalAppraisal,rSeriesAppraisals:townExperienceAppraisals } : {})};
  if(options.rSeriesPracticeShadow)life.auditActionStart=annotatePracticeStart;
  if(options.rSeriesPracticeTrial)life.settleActionResult=settleTrialOutcome;
  if(options.rSeriesPracticeFamilies){
    if(!rSeriesSocial)throw Error("四类练习须使用真实同学邀约，不以单人聊天代替");
    sampleTownPractice(life,options.rSeriesPracticeSequences);
  }
  if(options.rSeriesRecall&&!localLifeMechanisms.every(f=>local?.has(f)))throw Error("主动联想需要本人的既有生活决策");
  if(options.rSeriesPlanning&&(!localLifeMechanisms.every(f=>local?.has(f))||rSeriesLifeIntentions==="observe"))
    throw Error("独立计划只在现有本人行动选择中可用");
  if(rSeriesRecallDomains)options.recallVocabulary=townRecallDomains;
  options.cards = townCards;
  if(!options.rSeriesContext)options.scenes=townScenes;
  // The expression comparison also supplies a revision to its control arm,
  // which has no language rules. Keep both on their original observation pool.
  const languageTrial=languageRevision!==undefined||options.languageRules!==undefined;
  if(!options.rSeriesContext&&!languageTrial)options.voiceBook=townVoiceBook;
  if(options.voiceBook&&!rSeriesPersona&&!local&&!rSeriesAppraisal)options.schoolPair={...schoolPair,life};
  const storyEdition=options.rSeriesContext?undefined:languageTrial?1:2;
  if (rSeriesPersona) options.personaDossiers=townDossiers;
  if(rSeriesPersonaGrowth)options.personaGrowth=townPersonaGrowth;
  if (rSeriesHearing) options.rSeriesHearing=rSeriesHearing;
  if (options.languageRules) {
    const contextVersion = options.languageRules==="profile" ? 1 : languageRevision??2;
    options.languageEditions = Object.freeze({lead:Object.freeze({version:`mio-language.v${contextVersion}`,contextVersion,
      dossier:mioDossierV1,samples:contextVersion===1 ? mioCorpusV1 : mioCorpusV2})});
  }
  options.personas = Object.fromEntries(castIds.map(id => [id,{identity:cardIdentity(townCards[id]),interests:"",habits:"",values:""}]));
  options.claims = {...claims,...readingWords,...(options.scenes?eventWords:{}),...schoolWords};
  if(rSeriesSocial)Object.assign(options.claims,{
    [socialTags.heard]:"当面提到一起活动，还没有约好",
    [socialTags.yes]:"当面应下这次邀请，还要看时段是否合适",
    [socialTags.no]:"这一次邀请没有答应",
    [socialTags.arranged]:"双方约好了一次活动",
    [socialTags.done]:"确认这次一起活动做完了",
    [socialTags.unavailable]:"这次虽然都愿意，但排不开",
    [socialTags.withdrawn]:"当事人撤回了这一次约定",
    [socialTags.lived]:"实际参加并完成了这次同学间的活动",
  });
  if(typeof rSeriesSocial==="string")Object.assign(options.claims,townSocialRevisionWords);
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
  if(rSeriesIntents) options.rSeriesIntents={read:{
    label:"本人找空到学校图书馆看一会儿书。声音没有实体，也不替同学安排。",
    request:/图书馆(?:里)?(?:坐(?:坐|会儿|一会儿)|[看读](?:会儿|一会儿|点|点儿|一阵)?书|看看书|读读书|翻几页|读几页|看几页)/u,
  }};
  let observed:NonNullable<StoryHooks["claims"]>;
  const localPlan=local?localPlanning(townAutonomy,local,options.rSeriesRecall?
    (ctx,w,m,facts,story)=>settleAssociation(ctx,w,m,facts,story,options):undefined,rSeriesLifeIntentions,options):undefined;
  const socialPlan=localPlan&&rSeriesSocial?withLocalSocial(localPlan,townSocial,townAutonomy,(ctx,s,first)=>observed(ctx,s,first)):localPlan;
  const planning=socialPlan&&options.rSeriesPracticeTrial?withPracticeChoice(socialPlan):socialPlan;
  const schoolGate=options.schoolPair?.director?schoolConsent(options.schoolPair):undefined;
  const def = createDivineInteraction({life,options,stories:{opening,initial,daily,review:reviewPersonalGoals,
    ...(planning?{planning}:options.voiceBook?{planning:withTownDay(ownTimePlanning(options.voiceBook))}:{}),alternatives:lessonChoices,
    ...(schoolGate?{voluntary:(world,slot)=>consent(world,slot)??schoolGate(world,slot)}:{}),
    afterStep(...args){
      afterEpisodeStep(...args);
      observeMeetings(...args);
    },
    activity(ctx,life,change,publish) {
      observeTown(ctx,life,change,publish);
      schoolActivity(ctx,life,change,publish);
      observeEpisodes(ctx,life,change,publish);
      observeLifeEvents(ctx,life,change,publish);
      observePersonalAction(ctx,life,change,publish);
      afterReading(ctx,life,change,publish);
    },
    externalDefinition(d) { guardPersonalDefinition(d); crisisInputGuards.externalDefinition?.(d); },
    externalInput(raw) { guardPersonalInput(raw); crisisInputGuards.externalInput?.(raw); },
    limits:{active:22,maxMinutes:366*1440,importantPerDay:6}}},{
    policy:townPolicy(),scheduledStages:["environment","resources","opportunities","final",...contextualGrant.stages],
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
  observed=(ctx,s,first)=>def.bridge.observed(ctx,life,s,first);
  installTown(def.registry,life,observed);
  if(options.schoolPair){registerPair(def.registry,life,options);registerMind(def.registry,life,options);}
  if (rSeriesPersona) registerMioNarrativeReview(def.registry);
  if (rSeriesIntents||options.rSeriesPractice) registerRSeriesReceipts(def.registry);
  const evolution=options.rSeriesEvolution?practiceEvolutionPolicy(life,options,options.rSeriesPracticeFamilies?townPracticeFamilies:townEvolutionTargets,def.registry.id):undefined;
  if(evolution)registerEvolution(def.registry,evolution);
  if (local) registerLocalLife(def.registry,life);
  if (rSeriesSocial) registerLocalSocial(def.registry,life);
  return { ...def, start(seed=townStart.seed, mode:boolean|"school"|"aoniwa"|"aoniwa-opening"=false) {
    const modern=mode==="aoniwa-opening"?"aoniwa":mode;
    const physical=modern==="aoniwa"&&storyEdition===2;
    const engine = startInteractionWorld(def.registry,{...townStart,seed,...(physical?{circulation,survey}:{}),
      ...mode==="aoniwa-opening"?{startMs:firstEvening}:{}});
    bootTown(engine,modern,storyEdition);
    if(mode==="aoniwa-opening")beginMeeting(engine);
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
      assertTownRestore(snapshot,life);
      if (rSeriesPersona) snapshot=withMioReviewSnapshot(snapshot);
    }
    const engine=def.restore(snapshot);
    if(options.schoolPair){checkPairSave(snapshot,options.schoolPair,life);verifyMind(snapshot,life);}
    if(local)assertLocalLife(snapshot,life,townAutonomy);
    if(rSeriesSocial)assertLocalSocial(snapshot,life,townSocial);
    if(rSeriesIntents) assertDurableIntention(snapshot,options,life);
    if(evolution)assertEvolutionRestore(snapshot,evolution);
    if(options.rSeriesPracticeShadow)readPracticeShadows(snapshot);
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
