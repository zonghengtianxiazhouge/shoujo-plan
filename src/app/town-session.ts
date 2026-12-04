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
import { assertTownRestore, bootTown, contextualGrant, installTown, observeTown, townEnding, townStart } from "../content/town/simulation.ts";
import { claims, daily, initial, invite, opening } from "../content/town/stories.ts";
import { townStoryPlanner } from "../content/town/story-planner.ts";
import { plannerClaims } from "../interaction/story-planner.ts";
import { guardPersonalDefinition, guardPersonalInput, observePersonalAction, reviewPersonalGoals } from "../story/personal-goals.ts";
import { assertGoalRestore } from "../story/goal-restore.ts";
import { storyView } from "../story/runtime.ts";
import type { InteractionOptions } from "../interaction/types.ts";
import { mioCorpusV1, mioCorpusV2, mioDossierV1 } from "../content/town/mio-language.ts";
import { configure, setup } from "../r3/config.ts";
import { assertR3Restore, installR3, makePlanning, playerIntent } from "../r3/runtime.ts";
import { r3ChoiceRating } from "../r3/social.ts";
import { observeSchoolFeedback } from "../r3/education.ts";
import type { Mechanism } from "../r3/types.ts";

export function officialTown({languageRevision=2,r3,...experiment}:
  Pick<InteractionOptions,"appraisalRules"|"languageRules"> & {languageRevision?:1|2;r3?:readonly Mechanism[]} = {}) {
  const life = townLife();
  const options = {...interactionOptions(),...experiment};
  const rules=r3?configure(r3):null;
  if(rules){
    setup(life,rules);
    options.initiativeSource=(live,ctx,s,actor)=>rules.has("social")&&rules.has("intentions")&&
      life.actors[actor]?.role==="protagonist" ? playerIntent(live,ctx,s,actor) : null;
  }
  options.cards = townCards;
  if (options.languageRules) {
    const contextVersion = options.languageRules==="profile" ? 1 : languageRevision;
    options.languageEditions = Object.freeze({lead:Object.freeze({version:`mio-language.v${contextVersion}`,contextVersion,
      dossier:mioDossierV1,samples:contextVersion===1 ? mioCorpusV1 : mioCorpusV2})});
  }
  options.personas = Object.fromEntries(castIds.map(id => [id,{identity:cardIdentity(townCards[id]),interests:"",habits:"",values:""}]));
  options.claims = {...claims,"reading-promised":"和神明约好读一会儿书","reading-declined":"这次没有应下读书的建议",
    "reading-done":"读了一会儿书","reading-blocked":"想读书但当时没能展开","reading-missed":"错过了之前的读书时间"};
  options.memory.aliases.push(["千夏","旧朋友","疏远"],["伙食","生活费","周转"],["莉奈","聊天记录","传言","流言","截取"],["诗织","阅读笔记","借书"]);
  options.activities = {reading:{actor:"lead",action:"library-read",place:"library"},
    shelf:{actor:"shiori",action:"shop-display",place:"bookstore"}, park:{actor:"chinatsu",action:"park-run",place:"park"}};
  options.storyPlanner = townStoryPlanner(life);
  Object.assign(options.claims,plannerClaims(options.storyPlanner));
  if(rules) Object.assign(options.claims,{"r3-invite-heard":"碰面时听到了邀约","r3-invite-accepted":"双方都同意了",
    "r3-invite-withdrawn":"得知约定已经取消","r3-invite-declined":"这次邀约没有应下",
    "r3-social-completed":"与对方一起完成了约好的活动","study-setback":"练习反馈有几道题没有掌握"});
  options.stories = {
    "check-groceries":invite({id:"plan-groceries",action:"staples",place:"supermarket",actors:["lead"],
      start:965,latest:1200,interest:"budget",base:14}),
    "saturday-books":invite({id:"plan-bookshop",action:"shop-display",place:"bookstore",actors:["shiori"],
      start:995,latest:1140,interest:"detective",base:14}),
  };
  options.offers.read = invite({id:"read-with-player",action:"library-read",place:"library",actors:["lead"],
    start:0,latest:1350,interest:"detective",base:33});
  const def = createDivineInteraction({life,options,stories:{opening,initial,daily,review:reviewPersonalGoals,
    ...(rules?{planning:observer=>makePlanning(rules,observer)}:{}),
    ...(rules?.has("social")?{choiceRating:r3ChoiceRating}:{}),
    activity(ctx,life,change,publish) {
      observeTown(ctx,life,change,publish);
      observePersonalAction(ctx,life,change,publish);
      if(rules?.has("attention")) observeSchoolFeedback(change,publish);
    },
    externalDefinition(d) { guardPersonalDefinition(d); crisisInputGuards.externalDefinition?.(d); },
    externalInput(raw) {
      if (rules && typeof raw==="object" && raw && !Array.isArray(raw) &&
        [raw.id,raw.request,...(Array.isArray(raw.replaces)?raw.replaces:[])].some(v=>typeof v==="string"&&v.startsWith("r3-social-")))
        throw Error("R3 自主邀约只接受本人意愿入口");
      guardPersonalInput(raw); crisisInputGuards.externalInput?.(raw);
    },
    limits:{active:22,maxMinutes:366*1440,importantPerDay:6}}},{
    policy:townPolicy(),scheduledStages:["environment","resources","opportunities","final",...contextualGrant.stages],
    contextualGrant,
    formalPowers:{active:powerEdition,protagonist:"lead",passage:publicPassage},
    wishAllowed: read=>!powerEdition(read)||(read(STATE) as DivineState).powers.includes("oracle"),
    opportunities:{
      willingness:Object.fromEntries(castIds.map(actor => [actor,{base:30,threshold:14,trait:"hobby",weight:.7}])),
      activities:["library-read","teacher-talk","tutoring","family-call","make-budget","shared-reading","talk-old-friend","riverside","track"],
      encounters:{recognition:{attribute:"knowledge",base:.25,weight:.5}},
    },
  });
  installTown(def.registry,life,(ctx,story,first)=>def.bridge.observed(ctx,life,story,first));
  if(rules) installR3(def.registry,life);
  return { ...def, start(seed=townStart.seed, modern=false) {
    const engine = startInteractionWorld(def.registry,{...townStart,seed});
    bootTown(engine,modern);
    return engine;
  }, restore(snapshot:EngineSnapshot) {
    if (snapshot.world.ruleset===def.registry.id) assertTownRestore(snapshot,life);
    const engine=def.restore(snapshot);
    if(rules) assertR3Restore(snapshot,life);
    const ending=townEnding(engine);
    const story=storyView(engine);
    assertGoalRestore(snapshot,life,story);
    const mark=story.facts.filter(f=>f.tag==="mio-good" || f.tag==="mio-bad").at(-1);
    if (ending && (mark?.tag!=="mio-"+ending.kind || ending.at!==mark.at ||
        !sameJson(ending.causeIds,mark.causes.map(e=>e.id)) || engine.ended && ending.at!==engine.nowMs) || !ending && mark)
      throw new Error("人生档案的终局证据与正式世界不一致");
    return engine;
  } };
}
