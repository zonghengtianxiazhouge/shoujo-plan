import { validateCard, cardIdentity, practiceTrait } from "./persona.ts";
import { integer } from "../core/json.ts";
import type { LifeConfig } from "../life/types.ts";
import type { InteractionOptions } from "./types.ts";
import { validateStoryPlanner } from "./story-planner.ts";
import { experimentalAppraisal } from "./appraisal.ts";
import { expressionModes } from "./expression-context.ts";
import { recentDialogueWindow } from "./recent-dialogue.ts";
import { offerOptions } from "./intention.ts";
import { supportsLocalSocialRevisions } from "../story/runtime.ts";

export function validateOptions(life: LifeConfig, c: InteractionOptions) {
  if(c.rSeriesContext) integer(c.rSeriesContext.recentTurns,"最近的交流轮数",recentDialogueWindow.min,recentDialogueWindow.max);
  if(c.rSeriesNaturalBoundary&&(!c.personaDossiers||!c.rSeriesContext||c.rSeriesHearing!==true))
    throw Error("自然知情边界需要同版本的本人档案和已核验来话");
  if(c.personaDossiers && (!c.rSeriesContext || !c.actorClaimView || Object.keys(c.personaDossiers).length!==Object.keys(life.actors).length ||
      Object.keys(life.actors).some(actor=>!c.personaDossiers?.[actor]))) throw Error("人格档案需要全员的独立知情设定");
  if(c.rSeriesMemoryRevisions&&(!c.rSeriesRecall||!c.personaDossiers||!supportsLocalSocialRevisions(life)))
    throw Error("记忆更正需要本人档案、主动回想以及可核对的约定版本");
  if(c.rSeriesRecallBias&&(c.rSeriesRecall!=="active"||!["apply","observe","ordinary-apply","ordinary-observe"].includes(c.rSeriesRecallBias)))
    throw Error("注意力对照需要实际回想及其抽样记录");
  if(c.rSeriesRecallBudget&&(c.rSeriesRecall!=="active"||c.rSeriesRecallBudget!=="afternoon_slot"))
    throw Error("时段回想预算只适用于实际抽样的试验");
  if(c.rSeriesRecallRandom!==undefined&&(c.rSeriesRecall!=="active"||c.rSeriesRecallRandom!=="episode"))
    throw Error("独立回想随机流需要主动回想");
  if(c.rSeriesRecallSemantic&&(c.rSeriesRecall!=="active"||!c.recallVocabulary||!c.rSeriesContext||c.memory.candidates<3))
    throw Error("本地语义回想需要本人回想、词群和近期交流边界");
  if(c.rSeriesReplyGist&&(c.rSeriesRecall!=="active"||!c.rSeriesContext))
    throw Error("已送达旧对白的回想需启用近期交流和本人回想");
  if(c.rSeriesReflection&&(!c.personaDossiers||!c.actorClaimView||!c.rSeriesIntents||!life.personal))
    throw Error("独立反思需要冻结的本人档案、受限前台任务与登记的本地目标");
  if(c.rSeriesPlanning&&(!c.personaDossiers||!c.actorClaimView||!c.rSeriesIntents||!life.personal))
    throw Error("独立计划需要本人档案、前台任务和原有目标权限");
  if(c.rSeriesEvolution&&(!c.rSeriesPractice||!c.rSeriesRecall||!c.personaDossiers))
    throw Error("演化研究需要本人档案、分支记忆和已登记练习方法");
  if(c.rSeriesPracticeShadow&&!c.rSeriesEvolution)throw Error("影子预报必须记录在统一演化版本下");
  if(c.rSeriesPracticeLimits&&!c.rSeriesPracticeShadow)throw Error("收窄候选需要现有影子反例");
  if(c.rSeriesPracticeFamilies&&!c.rSeriesPracticeShadow)throw Error("多类练习共用影子预测和本人证据");
  if(c.rSeriesPracticeSequences&&(!c.rSeriesPracticeFamilies||!life.supplyProvenance))throw Error("两步练习需要四类亲历框架和实际批次结算");
  if(c.rSeriesPracticeTrial&&!c.rSeriesPracticeSequences)throw Error("限幅练习需要已登记的两步本人影子");
  if(c.personaGrowth&&(!c.rSeriesPracticeFamilies||Object.entries(c.personaGrowth).some(([actor,slots])=>
    !Object.hasOwn(life.actors,actor)||Object.entries(slots).some(([id,slot])=>!/^persona\.[a-z][a-z0-9-]+$/u.test(id)||
    !slot.text.trim()||slot.text.length>180||slot.domain==="relationship"&&(slot.peer===actor||!Object.hasOwn(life.actors,slot.peer))))))
    throw Error("参照本人亲历的局部人格条目配置无效");
  if(c.rSeriesHearing && (!c.personaDossiers || !c.rSeriesAppraisals)) throw Error("受限理解需要本人档案和评价规则");
  if(c.rSeriesIntents) {
    if(c.rSeriesHearing!==true || Object.keys(c.rSeriesIntents).some(id=>!Object.hasOwn(c.offers,id)))
      throw Error("自由意愿需要当前本人规则和已登记活动");
    offerOptions(life,c);
  }
  if (c.appraisalRules !== undefined && c.appraisalRules !== experimentalAppraisal) throw Error("事件评价规则集无效");
  if (c.rSeriesAppraisals && (c.appraisalRules!==experimentalAppraisal || !c.actorClaimView ||
      Object.values(c.rSeriesAppraisals).some(r=>!Number.isFinite(r.magnitude)||r.magnitude<0||r.magnitude>100||
        ![-1,0,1].includes(r.valence)))) throw Error("本人亲历评价配置无效");
  if (c.languageRules !== undefined && (!expressionModes.includes(c.languageRules) || !c.actorClaimView ||
      !c.languageEditions || Object.keys(c.languageEditions).length!==1 ||
      Object.entries(c.languageEditions).some(([who,e])=>c.cards?.[who]!==e.dossier.identity || ![1,2].includes(e.contextVersion) ||
        !/^[a-z0-9-]+\.v[1-9]\d*$/u.test(e.version)))) throw Error("动态角色卡试验规则集无效");
  const m = c.memory;
  for (const x of [m.reinforcement,m.recentFraction,m.cueFloor,m.importanceWeight,m.strengthWeight,m.relevanceWeight,m.maxChance])
    if (!Number.isFinite(x) || x < 0 || x > 1) throw new Error("记忆概率配置越界");
  if (!(m.halfLifeDays > 0 && Number.isFinite(m.halfLifeDays) && m.lexicalScale > 0 && Number.isFinite(m.lexicalScale)))
    throw new Error("遗忘与检索尺度必须大于零");
  integer(m.candidates,"召回候选",1,32); integer(m.slots,"召回槽位",0,Math.min(m.candidates,8));
  integer(c.deferMin,"暂缓间隔",1,1440); integer(c.replyWindowMin,"交流时窗",1,7*1440);
  integer(c.initiativeMinute,"主动交流时刻",0,1439); integer(c.cooldownMin,"主动交流间隔",1,7*1440);
  for (const n of c.quiet) integer(n,"安静时刻",0,1439);
  const d = c.dependency;
  for (const n of [c.trustThreshold,c.adviceTrustAdjustment,...c.bands,c.moodScale,c.relationScale,d.initial,d.listenedGain,d.completedGain,d.needBelowEase,d.initiativeThreshold])
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error("交流配置越界");
  if (!Number.isFinite(d.temperamentWeight) || d.temperamentWeight < 0 || d.temperamentWeight > 1 ||
      d.descriptions.length !== 3 || new Set(d.descriptions).size !== 3 ||
      d.descriptions.some(x => typeof x !== "string" || !x.trim() || /[；\d]/u.test(x)) ||
      d.listeningReplies.some(x => typeof x !== "string" || !x.trim()) ||
      d.supportiveOffers.some(k => !Object.hasOwn(c.offers,k) || !c.offerCues[k]?.length)) throw new Error("神明依赖配置无效");
  if (c.bands[0] >= c.bands[1] || c.descriptions.some(d=>!d)) throw new Error("状态描述分档无效");
  for (const id of Object.keys(life.actors)) if (!c.personas[id]) throw new Error("缺少角色设定");
  for (const [actor,card] of Object.entries(c.cards ?? {})) {
    if (!Object.hasOwn(life.actors,actor) || c.personas[actor]?.identity!==cardIdentity(card)) throw Error("人物卡身份不符");
    validateCard(card,life,actor);
  }
  for (const [actor,rules] of Object.entries(life.personal ?? {})) {
    const card = c.cards?.[actor];
    if (!card || !life.economy || !rules.goals.length) throw Error("个人目标缺少人物卡、经济配置或候选");
    const keys = (items: {key:string}[]) => items.every(x => /^[a-z][a-z0-9-]*$/.test(x.key)) &&
      new Set(items.map(x => x.key)).size === items.length;
    const actions = (ids: string[]) => ids.length > 0 && ids.every(id => Object.hasOwn(life.actions,id));
    if (!keys(rules.goals) || !keys(rules.practices) || rules.practices.some(r => !actions(r.actions) ||
        r.interest !== undefined && !practiceTrait(card,r.interest))) throw Error("练习只能关联登记行动和本人兴趣或习惯");
    const practiced = rules.practices.flatMap(r => r.actions);
    const traits = rules.practices.flatMap(r => r.interest ? [r.interest] : []);
    if (new Set(practiced).size !== practiced.length || new Set(traits).size !== traits.length)
      throw Error("同一行动或倾向的练习应合并登记");
    for (const g of rules.goals) {
      integer(g.daysNeeded,"目标实践天数",1);
      integer(g.deadlineDays,"目标期限",g.daysNeeded,366);
      if (!actions(g.actions) || g.prepare && !actions(g.prepare) || !card.tendencies.some(t => t.key === g.trait) ||
          g.reserve !== undefined && (!Number.isFinite(g.reserve) || g.reserve < 0)) throw Error("个人目标的行动、倾向或开支要求不正确");
    }
  }
  for (const k of Object.keys(c.offerCues)) if (!Object.hasOwn(c.offers,k)) throw new Error("提议缺少对应安排");
  for (const a of Object.values(c.activities)) if (!Object.hasOwn(life.actors,a.actor) || !Object.hasOwn(life.actions,a.action) ||
    !Object.hasOwn(life.places,a.place)) throw new Error("候选活动引用无效");
  if (c.storyPlanner) validateStoryPlanner(c.storyPlanner,life);
}
