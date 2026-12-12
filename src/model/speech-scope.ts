import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import { meanings, shortText } from "./language.ts";
import type { Meaning, ModelInput } from "./language.ts";

export type SpeechScope = "personal" | "outside" | "past" | { personal: string[]; past?: string[] };
export const scopeInstructions =
  '另加 scope。先找可独立接话的日常分句，再判断代办，无论两者谁在前。混合用 {"personal":["原句"],"past":["原句"],"outside":["原句"]}，逐字摘取、省略空类。' +
  '分享、当下感受、观点、偏好、玩笑、回顾对话或共同邀约属 personal。明确问本人过去的行为或感官属 past。' +
  '只有整句都在委托代写、代办或求无关知识时才选 outside。委托的客气话和办事缘由不单算分享。单类可直接写字符串。scope 不代替 items。';

export const everydayHearingInstructions=' 问小镇生活里的街坊、商店、失物或日常传闻，即使省略「你知道吗」、本人很可能没见过，也是在跟本人闲聊：用 personal；如果问本人亲眼见到或当时听到了什么，用 past。分类只看交流意图，不把传闻当事实。不要把本人不知道的生活话题误判成委托查资料。';
export const outsideConversationNotice="这条没有进入角色对话。";

export const hearingPacket = (original: string): ModelInput =>
  ({task:"understand", data:{original, scopeVersion:1}});

// A complete conventional phrase is enough for program understanding. A
// compound, quoted, or ambiguous utterance stays on the normal model path.
export function routineHearing(original:string) {
  const kind = /^(?:早安|早上好|晚上好|你好(?:呀|啊)?)[。！!～~]?$/.test(original) ? "greeting" :
    /^(?:今天)?(?:你)?辛苦了[。！!～~]?$/.test(original) ? "care" : undefined;
  return kind ? {items:[{kind,quote:original}],scope:"personal",social:{signals:[],links:[]}} : undefined;
}

export function readScope(value: Json | undefined, original: string): SpeechScope {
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
    return {personal,past};
  }
  if (!personal.length) return "outside";
  if (!outside.length && personal.length === 1 && personal[0] === original) return "personal";
  return {personal};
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
type HeardReference={key:string;quote:string};
export function recordedHearing(raw: Json, original: string):{
  items:Meaning[];scope:SpeechScope;idea?:HeardReference;about?:HeardReference;
} {
  const result = row(raw, "items scope idea about", "正式人物理解");
  const items=meanings({items:result.items!},original), scope=readScope(result.scope,original);
  let about:HeardReference|undefined;
  if(result.about!=null){
    const ref=row(result.about,"key quote","经历指代");
    const quote=shortText(ref.quote,480);
    if(!items.some(m=>m.quote===quote)||scope==="outside"||
      typeof scope==="object"&&![...scope.personal,...(scope.past??[])].some(p=>p.includes(quote)))
      throw Error("指代经历缺少对应原话");
    about={key:shortText(ref.key,32),quote};
  }
  const heard={items,scope,...(about?{about}:{})};
  if(result.idea==null)return heard;
  const candidate=row(result.idea,"key quote","事件提议");
  const key=shortText(candidate.key,40),quote=shortText(candidate.quote,480);
  if(!items.some(m=>["suggest","request","arrange"].includes(m.kind)&&m.quote===quote)||
    !(scope==="personal"||typeof scope==="object"&&scope.personal.some(p=>p.includes(quote))))
    throw Error("事件提议缺少对应的本人原话");
  return {...heard,idea:{key,quote}};
}

export function scopedMeanings(raw: Json, original: string) {
  const heard = recordedHearing(raw,original);
  const items = heard.items;
  let scope = heard.scope;
  if (scope === "outside") {
    const personal = independentPersonal(items,original);
    if (personal.length) scope = {personal};
  }
  return {...heard,scope};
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
export function visibleSpeechInput(data: ModelInput["data"], preserveCompleteHearing = false): ModelInput["data"] {
  if (!Object.hasOwn(data, "personalRemainder")) return data;
  const {personalRemainder, ...visible} = data;
  if (!visible.episode && Array.isArray(visible.evidence) && visible.evidence.length === 0) {
    if (personalRemainder) {
      if (preserveCompleteHearing) visible.unconfirmedMixedPast = true;
      else visible.input = personalRemainder;
    }
    else visible.unconfirmedPast = true;
  }
  return visible;
}
