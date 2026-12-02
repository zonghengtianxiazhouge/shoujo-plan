import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import { meanings, shortText } from "./language.ts";
import type { ModelInput } from "./language.ts";

export type SpeechScope = "personal" | "outside" | "past" | { personal: string[]; past?: string[] };
export const scopeInstructions =
  '另加 scope。代写、代办、无关知识服务选 "outside"，客气或追问缘由也一样。' +
  '明确问本人过去实际做过、经历或感知过什么选 "past"。喜好、观点、感受、分享、假设玩笑、回顾对话或共同邀约选 "personal"。' +
  '混合时按意图逐字截取独立分句，用 {"personal":["原句"],"past":["原句"],"outside":["原句"]}，省略空类。讨论或引用委托不等于请她代做。scope 不代替 items。';

export const hearingPacket = (original: string): ModelInput =>
  ({task:"understand", data:{original, scopeVersion:1}});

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

export function scopedMeanings(raw: Json, original: string) {
  const result = row(raw, "items scope", "正式人物理解");
  return {items:meanings({items:result.items!},original), scope:readScope(result.scope,original)};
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
