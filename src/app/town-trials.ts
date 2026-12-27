// Explicit research and historical replay configurations. Never registered by the desktop entry.
import type { SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import type { LifeConfig } from "../life/types.ts";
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

export type TownTrial =
  Pick<InteractionOptions,"appraisalRules"|"languageRules"|"rSeriesContext"|"rSeriesNaturalBoundary"|"rSeriesRecall"|"rSeriesMemoryRevisions"|"rSeriesRecallBias"|"rSeriesRecallBudget"|"rSeriesRecallSemantic"|"rSeriesRecallRandom"|"rSeriesReplyGist"|"rSeriesReflection"|"rSeriesPlanning"|
    "rSeriesPractice"|"rSeriesEvolution"|"rSeriesPracticeShadow"|"rSeriesPracticeLimits"|"rSeriesPracticeFamilies"|"rSeriesPracticeSequences"|"rSeriesPracticeTrial"> &
  {languageRevision?:1|2;rSeriesPersona?:boolean;rSeriesAppraisal?:boolean;rSeriesHearing?:boolean|"admission";rSeriesIntents?:boolean;
    rSeriesLife?:readonly LocalLifeMechanism[];rSeriesLifeIntentions?:"observe";
    rSeriesSocial?:false|LocalSocialMode;rSeriesRecallDomains?:boolean;rSeriesPersonaGrowth?:boolean};

export function prepareTownTrial(life:LifeConfig,options:InteractionOptions,observed:NonNullable<StoryHooks["claims"]>,
  {languageRevision,rSeriesPersona=false,rSeriesAppraisal=false,rSeriesHearing=false,rSeriesIntents=false,rSeriesLife,
  rSeriesSocial=false,rSeriesLifeIntentions,rSeriesRecallDomains=false,rSeriesPersonaGrowth=false,...experiment}:TownTrial) {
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
  Object.assign(options,experiment);
  if(rSeriesAppraisal)Object.assign(options,{appraisalRules:experimentalAppraisal,rSeriesAppraisals:townExperienceAppraisals});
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
  if (rSeriesPersona) options.personaDossiers=townDossiers;
  if(rSeriesPersonaGrowth)options.personaGrowth=townPersonaGrowth;
  if (rSeriesHearing) options.rSeriesHearing=rSeriesHearing;
  if (options.languageRules) {
    const contextVersion = options.languageRules==="profile" ? 1 : languageRevision??2;
    options.languageEditions = Object.freeze({lead:Object.freeze({version:`mio-language.v${contextVersion}`,contextVersion,
      dossier:mioDossierV1,samples:contextVersion===1 ? mioCorpusV1 : mioCorpusV2})});
  }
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
  if(rSeriesIntents) options.rSeriesIntents={read:{
    label:"本人找空到学校图书馆看一会儿书。声音没有实体，也不替同学安排。",
    request:/图书馆(?:里)?(?:坐(?:坐|会儿|一会儿)|[看读](?:会儿|一会儿|点|点儿|一阵)?书|看看书|读读书|翻几页|读几页|看几页)/u,
  }};
  const localPlan=local?localPlanning(townAutonomy,local,options.rSeriesRecall?
    (ctx,w,m,facts,story)=>settleAssociation(ctx,w,m,facts,story,options):undefined,rSeriesLifeIntentions,options):undefined;
  const socialPlan=localPlan&&rSeriesSocial?withLocalSocial(localPlan,townSocial,townAutonomy,(ctx,s,first)=>observed(ctx,s,first)):localPlan;
  const planning=socialPlan&&options.rSeriesPracticeTrial?withPracticeChoice(socialPlan):socialPlan;
  return {planning,languageTrial:languageRevision!==undefined||options.languageRules!==undefined,
    allowPair:!rSeriesPersona&&!local&&!rSeriesAppraisal,
    install(registry:SimulationRegistry) {
      if (rSeriesPersona) registerMioNarrativeReview(registry);
      if (rSeriesIntents||options.rSeriesPractice) registerRSeriesReceipts(registry);
      const evolution=options.rSeriesEvolution?practiceEvolutionPolicy(life,options,options.rSeriesPracticeFamilies?townPracticeFamilies:townEvolutionTargets,registry.id):undefined;
      if(evolution)registerEvolution(registry,evolution);
      if (local) registerLocalLife(registry,life);
      if (rSeriesSocial) registerLocalSocial(registry,life);
      return {
        migrate:(snapshot:EngineSnapshot)=>rSeriesPersona?withMioReviewSnapshot(snapshot):snapshot,
        verify(snapshot:EngineSnapshot) {
          if(local)assertLocalLife(snapshot,life,townAutonomy);
          if(rSeriesSocial)assertLocalSocial(snapshot,life,townSocial);
          if(rSeriesIntents) assertDurableIntention(snapshot,options,life);
          if(evolution)assertEvolutionRestore(snapshot,evolution);
          if(options.rSeriesPracticeShadow)readPracticeShadows(snapshot);
        },
      };
    },
  };
}
