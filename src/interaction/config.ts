import { validateCard, cardIdentity } from "./persona.ts";
import { integer } from "../core/json.ts";
import type { LifeConfig } from "../life/types.ts";
import type { InteractionOptions } from "./types.ts";

export function validateOptions(life: LifeConfig, c: InteractionOptions) {
  const m = c.memory;
  for (const x of [m.reinforcement,m.recentFraction,m.cueFloor,m.importanceWeight,m.strengthWeight,m.relevanceWeight,m.maxChance])
    if (!Number.isFinite(x) || x < 0 || x > 1) throw new Error("记忆概率配置越界");
  if (!(m.halfLifeDays > 0 && Number.isFinite(m.halfLifeDays) && m.lexicalScale > 0 && Number.isFinite(m.lexicalScale)))
    throw new Error("遗忘与检索尺度必须大于零");
  integer(m.candidates,"召回候选",1,32); integer(m.slots,"召回槽位",0,Math.min(m.candidates,8));
  integer(c.deferMin,"暂缓间隔",1,1440); integer(c.replyWindowMin,"交流时窗",1,7*1440);
  integer(c.initiativeMinute,"主动交流时刻",0,1439); integer(c.cooldownMin,"主动交流间隔",1,7*1440);
  for (const n of c.quiet) integer(n,"安静时刻",0,1439);
  for (const n of [c.trustThreshold,...c.bands,c.moodScale,c.relationScale])
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error("交流配置越界");
  if (c.bands[0] >= c.bands[1] || c.descriptions.some(d=>!d)) throw new Error("状态描述分档无效");
  for (const id of Object.keys(life.actors)) if (!c.personas[id]) throw new Error("缺少角色设定");
  for (const [actor,card] of Object.entries(c.cards ?? {})) {
    if (!Object.hasOwn(life.actors,actor) || c.personas[actor]?.identity!==cardIdentity(card)) throw Error("人物卡身份不符");
    validateCard(card,life,actor);
  }
  for (const k of Object.keys(c.offerCues)) if (!Object.hasOwn(c.offers,k)) throw new Error("提议缺少对应安排");
  for (const a of Object.values(c.activities)) if (!Object.hasOwn(life.actors,a.actor) || !Object.hasOwn(life.actions,a.action) ||
    !Object.hasOwn(life.places,a.place)) throw new Error("候选活动引用无效");
}
