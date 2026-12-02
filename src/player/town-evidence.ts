import { crisisFactTitles, crisisTitles } from "../content/town/crises.ts";
import { townCards, castIds } from "../content/town/cast.ts";
import { claims, opening } from "../content/town/stories.ts";
import type { NarrativeFact, StoryState } from "../story/types.ts";
import { archiveText } from "../storage/timeline.ts";

const named:Record<string,string>={
  "private-message-history":"一段私下的聊天","book-gift":"同学把一本小说送给了澪",
  "friendship-choice":"澪和千夏对眼下的关系作出了选择","group-project-history":"上一次小组作业的分工",
};
const localGoals=Object.fromEntries(castIds.flatMap(id=>townCards[id].goals.map(g=>[g.id,g.label])));
const personal=new Set(["intention-adopted","intention-step","intention-target","intention-put-aside","intention-changed","practice-change"]);
for (const f of opening.history) {
  const d=f.data;
  if (!named[f.tag] && d && typeof d==="object" && !Array.isArray(d) && typeof d.description==="string")
    named[f.tag]=d.description;
}
export function factTitle(f:NarrativeFact):string|undefined {
  if (Object.hasOwn(crisisFactTitles,f.tag)) return crisisFactTitles[f.tag];
  if (Object.hasOwn(named,f.tag)) return named[f.tag];
  if (personal.has(f.tag) && f.data && typeof f.data==="object" && !Array.isArray(f.data) && typeof f.data.description==="string")
    return archiveText(f.data.description.slice(0,240));
  if (f.tag==="intention-unfinished") return "本次个人目标到期";
  if (f.chain && Object.hasOwn(localGoals,f.chain) && /-(?:achieved|reconsidered)$/.test(f.tag))
    return localGoals[f.chain]+(f.tag.endsWith("-achieved")?"已达成":"进入重新考虑的阶段");
  return Object.hasOwn(claims,f.tag) ? claims[f.tag] : undefined;
}
export const crisisName = (id:string):string|undefined => Object.hasOwn(crisisTitles,id) ? (crisisTitles as Readonly<Record<string,string>>)[id] : undefined;
export function evidenceWords(s:StoryState, id:string):string {
  const f=s.facts[Number(id.slice(2))];
  if (!f || f.id!==id) return "对应的经历未收录";
  const label=factTitle(f) ?? (f.chain && crisisName(f.chain) || "一次已发生的生活事件");
  return new Date(f.at).toISOString().slice(5,16).replace("T"," ")+"　"+label;
}
