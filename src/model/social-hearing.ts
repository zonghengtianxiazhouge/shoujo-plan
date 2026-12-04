import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import { shortText } from "./language.ts";
import { recordedHearing, scopedMeanings } from "./speech-scope.ts";

export const socialVersion = 1;
export const signals = ["care","pity","praise","advice","order","pressure","criticize","dismiss","tease","mock","respect","help","promise"] as const;
export type SocialSignal = typeof signals[number];
export const links = ["touches","supports","conflicts"] as const;
export type SocialHearing = {
  signals: {kind:SocialSignal; quote:string}[];
  links: {id:string; relation:typeof links[number]; quote:string}[];
};
export type SocialCandidate = {id:string; label:string};
export type AppraisalOffer = {beliefs:SocialCandidate[]; goals:SocialCandidate[]; relation:"戒备"|"相处过"|"信任"; mood:"紧绷"|"平静"|"放松"};
export const offered = (offer:AppraisalOffer) => [...offer.beliefs,...offer.goals];

export const socialInstructions =
  '另加 social: {"signals":[{"kind":"care","quote":"逐字原话"}],"links":[{"id":"菜单 ID","relation":"touches","quote":"逐字原话"}]}。各最多四项，不确定留空。' +
  'signals：care关心、pity怜悯/把人当弱者、praise称赞、advice可拒绝的建议、order命令、pressure逼迫、criticize批评、dismiss轻视感受、tease可能是打趣、mock明确嘲弄、respect尊重选择、help提出帮忙、promise口头许诺。' +
  '区分指出问题、轻视感受和打趣；关系或笑字不能单独证明善恶。混合信号并列；反讽按在这段交流中更可能表达的态度，不把假意称赞当真，难断定就少标。' +
  '只分析对本人当下的表达，不分析转述、引用、假设、询问过去或委托代办。关于角色自己的生活、选择或边界的直接命令算日常交流。' +
  '只关联 socialContext 菜单：信念用 touches，目标受支持用 supports、受妨碍用 conflicts。可依据含义关联，不要求说出目标名字；没有方向不标。' +
  'recent 是亲历对话，不是已证明的事实。quote 只取本轮原话，不取历史或猜测动机。不要给心理结论、强度、效果或进度。';

function readSocial(value: Json | undefined, original: string, menu: readonly SocialCandidate[]): SocialHearing {
  const raw = row(value,"signals links","主观评价语义");
  const quote = (v: Json | undefined) => {
    const q = shortText(v,480);
    if (q !== v || !original.includes(q)) throw Error("主观评价不含逐字原话");
    return q;
  };
  if (!Array.isArray(raw.signals) || raw.signals.length > 4 || !Array.isArray(raw.links) || raw.links.length > 4)
    throw Error("主观评价语义列表无效");
  const found = raw.signals.map(v => {
    const item = row(v,"kind quote","社交信号"), kind = item.kind as SocialSignal;
    if (!signals.includes(kind)) throw Error("未知社交信号");
    return {kind,quote:quote(item.quote)};
  });
  const matched = raw.links.map(v => {
    const item = row(v,"id relation quote","认知关联"), id = item.id, relation = item.relation as typeof links[number];
    if (typeof id !== "string" || !menu.some(c=>c.id===id) || !links.includes(relation) ||
        (id.startsWith("belief:") !== (relation === "touches"))) throw Error("认知关联不在本人候选范围");
    return {id,relation,quote:quote(item.quote)};
  });
  return {signals:found, links:matched};
}

export function readSubjectiveHearing(raw:Json, original:string, offer:AppraisalOffer, recorded=false) {
  const value = row(raw,"items scope social","主观来话理解");
  const common = {items:value.items!,scope:value.scope!};
  const hearing = recorded ? recordedHearing(common,original) : scopedMeanings(common,original);
  return {...hearing,social:readSocial(value.social,original,offered(offer))};
}
