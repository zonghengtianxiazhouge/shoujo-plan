import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import { meanings, shortText } from "./language.ts";
import type { Meaning, ModelInput } from "./language.ts";

export type SpeechScope = "personal" | "outside" | "past" | { personal: string[]; past?: string[]; outside?: string[] };
export const scopeInstructions =
  '另加 scope。先找可独立接话的日常分句，再判断代办，无论两者谁在前。混合用 {"personal":["原句"],"past":["原句"],"outside":["原句"]}，逐字摘取、省略空类。' +
  '分享、当下感受、观点、偏好、玩笑、回顾对话或共同邀约属 personal。明确问本人过去的行为或感官属 past。' +
  '只有整句都在委托代写、代办或求无关知识时才选 outside。委托的客气话和办事缘由不单算分享。单类可直接写字符串。scope 不代替 items。';

export const hearingPacket = (original: string): ModelInput =>
  ({task:"understand", data:{original, scopeVersion:1}});

export const revisedScopeInstructions =
  '另加 scope：单类写字符串 personal、past 或 outside；混合必须同时输出 personal、past、outside 三个数组，空类用 []，不省略。' +
  '逐字摘出各分句；不要换词。问候、谈彼此关系、邀她继续聊、请她说自己的想法、给她生活建议、询问兴趣、一般习惯、假设取舍、转述、猜玩家的事和普通道别都是 personal。' +
  '只有问澪某次已经发生的具体经历、记忆或感官细节才是 past；问她今天总体过得怎么样是闲聊。自己写这一页、自己去收东西，不标记为 request。' +
  '只有要求替对方完成与角色交流无关的事务或索要非人物视角的客观知识才是 outside；办事缘由和客气话不单算另一类。scope 只用于接话，不赋予执行权限。';

export function readScope(value: Json | undefined, original: string, retainOutside = false): SpeechScope {
  if (value === "personal" || value === "outside" || value === "past") return value;
  const groups = row(value, "personal past outside", "交流意图分句");
  const spans: {start:number; end:number}[] = [];
  function quotes(key: "personal" | "past" | "outside") {
    if (!Object.hasOwn(groups, key)) return [];
    const parts = groups[key];
    if (!Array.isArray(parts) || parts.length > 6) throw Error("意图分句数量无效");
    let next = 0;
    return parts.map(part => {
      const text = shortText(part, 480);
      if (text !== part) throw Error("意图分句不是逐字原话");
      const start = original.indexOf(text, next), end = start + text.length;
      if (start < 0 || spans.some(span => start < span.end && span.start < end))
        throw Error("意图分句越界、重叠或顺序错误");
      next = end;
      spans.push({start,end});
      return text;
    });
  }
  const personal = quotes("personal"), past = quotes("past"), outside = quotes("outside");
  if (!spans.length || spans.length > 6) throw Error("意图分句数量无效");
  if (past.length) {
    if (!personal.length && !outside.length && past.length === 1 && past[0] === original) return "past";
    return {personal,past,...(retainOutside && outside.length ? {outside} : {})};
  }
  if (!personal.length) return "outside";
  if (!outside.length && personal.length === 1 && personal[0] === original) return "personal";
  return {personal,...(retainOutside && outside.length ? {outside} : {})};
}

// Resolve a disagreement between two outputs of the same hearing call. An
// isolated share clause can survive a blanket "outside"; a task preamble,
// greeting, or merely informative excuse is never enough on its own.
function independentPersonal(items: Meaning[], original: string): string[] {
  const sentences = original.match(/[^。！？!?；;\n]+[。！？!?；;]*/gu)?.map(s => s.trim()).filter(Boolean) ?? [];
  if (sentences.length < 2) return [];
  const bare = (s: string) => s.trim().replace(/[。！？!?；;]+$/u,"").trim();
  const requests = items.filter(item => item.kind === "request" || item.kind === "arrange" || item.kind === "suggest");
  const taskSentences = sentences.filter(s => requests.some(item => s.includes(bare(item.quote))));
  if (!taskSentences.length) return [];
  const shares = sentences.filter(s => !taskSentences.includes(s) && items.some(item =>
    item.kind === "share" && bare(item.quote) === bare(s)));
  return [...new Set(shares)].slice(0,6);
}

// Settlement and restore validate the recorded interpretation without applying
// today's provider-side disagreement policy to an older in-flight turn.
export function recordedHearing(raw: Json, original: string, revised = false) {
  const result = row(raw, "items scope", "正式人物理解");
  return {items:meanings({items:result.items!},original),scope:readScope(result.scope,original,revised)};
}

export function scopedMeanings(raw: Json, original: string) {
  const heard = recordedHearing(raw,original);
  const items = heard.items;
  let scope = heard.scope;
  if (scope === "outside") {
    const personal = independentPersonal(items,original);
    if (personal.length) scope = {personal};
  }
  return {items,scope};
}

// Repair only clear subject / time cues. Ambiguous real requests still go
// through the unchanged transaction and actor decision gates.
const selfAction = (quote: string) => /^(?:算了[，,])?(?:(?:那)?我(?:自己)?先(?:去|把|做|写|收)|先把我(?:自己)?这页写完)/u.test(quote);
const habitual = (quote: string) => /(?:你.{0,5}(?:平时|平常|通常|一般)|平时|平常|通常|一般).{0,22}(?:[吗呢？?]|$)/u.test(quote) &&
  !/记不?记得|昨天|前天|那天|那次|上次|上周|去年|当时|刚才|说过|有一次/u.test(quote);
const personalTalk=(quote:string)=>/^(?:你)?(?:猜猜我|自己决定)|^(?:好吧|行|嗯)[，,](?:那)?你自己决定|^(?:你)?今天过得(?:怎么样|咋样|如何)[？?]?$/u.test(quote) ||
  /^(?:你|我觉得你|听我的[，,])[^。！？!?；;]{0,18}(?:先去歇|早点睡|别写作业|自己决定|找老师|陪我(?:聊|说话|一会儿))[^。！？!?；;]*[。！？!?]?$/u.test(quote);
export function revisedHearing(raw: Json, original: string) {
  const heard = recordedHearing(raw,original,true);
  const items = heard.items.map(item => ["request","suggest","arrange"].includes(item.kind) && selfAction(item.quote) ?
    {...item,kind:"inform" as const} : item);
  let scope = heard.scope;
  if (scope==="outside" && /^(?:(?:喂|你好|嗨)[，,、 ]*)?(?:你)?(?:能|可以)?听(?:得?[见到])(?:我(?:说话|的声音)?)?吗[？?]?$/u.test(original))
    scope="personal";
  if ((scope==="outside"||scope==="past")&&personalTalk(original)) scope="personal";
  if (scope === "past" && habitual(original)) scope = "personal";
  else if (scope === "outside" && (selfAction(original) || items.some((item,i)=>item.kind==="inform"&&heard.items[i]!.kind!=="inform")) &&
      items.every(item=>!["request","suggest","arrange"].includes(item.kind))) scope = "personal";
  else if (typeof scope==="object") {
    const personal=[...scope.personal,...(scope.past??[]).filter(habitual),...(scope.outside??[]).filter(selfAction)];
    const past=(scope.past??[]).filter(q=>!habitual(q)), outside=(scope.outside??[]).filter(q=>!selfAction(q));
    scope=!past.length&&!outside.length ? "personal" : {personal,...(past.length?{past}:{}),...(outside.length?{outside}:{})};
  }
  return {items,scope};
}

// The settlement and frozen frame retain the whole utterance. A mixed turn's
// expression sees only the personal clauses the understanding step identified.
export function speechInput(original: string | null, scope?: SpeechScope): Record<string,Json> {
  if (scope === "outside") return {input:original, outside:true};
  if (scope === "past") return {input:original, personalRemainder:""};
  if (!scope || typeof scope === "string") return {input:original};
  const personal = scope.personal.join("\n");
  if (!scope.past?.length) return {input:personal};
  // Keep source order in the prompt even when clause categories are interleaved.
  const clauses = [...scope.personal,...scope.past].sort((a,b) => original!.indexOf(a) - original!.indexOf(b));
  return {input:clauses.join("\n"), personalRemainder:personal};
}

// Only the final outgoing evidence counts. The budget fitter may have removed
// an item, and the full frozen frame must not become an alternate source.
export function visibleSpeechInput(data: ModelInput["data"]): ModelInput["data"] {
  if (!Object.hasOwn(data, "personalRemainder")) return data;
  const {personalRemainder, ...visible} = data;
  if (Array.isArray(visible.evidence) && visible.evidence.length === 0) {
    if (personalRemainder) visible.input = personalRemainder;
    else visible.unconfirmedPast = true;
  }
  return visible;
}
