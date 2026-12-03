import { validateCard, cardIdentity } from "./persona.ts";
import { integer } from "../core/json.ts";
import type { LifeConfig } from "../life/types.ts";
import type { InteractionOptions } from "./types.ts";
import { validateStoryPlanner } from "./story-planner.ts";
import { experimentalAppraisal } from "./appraisal.ts";
import { beliefLenses, subjectiveAppraisal } from "./subjective-appraisal.ts";
import { expressionModes } from "./expression-context.ts";

export function validateOptions(life: LifeConfig, c: InteractionOptions) {
  if (c.appraisalRules !== undefined && c.appraisalRules !== experimentalAppraisal &&
      c.appraisalRules !== subjectiveAppraisal) throw Error("事件评价规则集无效");
  for (const [actor,beliefs] of Object.entries(c.appraisalBeliefs ?? {})) {
    if (!c.cards?.[actor] || beliefs.length>6 || new Set(beliefs.map(b=>b.id)).size!==beliefs.length ||
        beliefs.some(b=>!/^[a-z][a-z0-9-]{0,47}$/u.test(b.id) || !b.label.trim() || b.label.length>80 ||
          !b.source.trim() || !beliefLenses.includes(b.lens) || !Number.isFinite(b.strength) || b.strength<0 || b.strength>1 ||
          b.belowTrust!==undefined && (!Number.isFinite(b.belowTrust) || b.belowTrust<0 || b.belowTrust>100)))
      throw Error("试验信念配置无效");
  }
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
        r.interest && !card.tendencies.some(t => t.key === r.interest && t.group === "兴趣"))) throw Error("练习只能关联登记行动和本人兴趣");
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
