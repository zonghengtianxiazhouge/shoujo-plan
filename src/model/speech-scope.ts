import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import { meanings, shortText } from "./language.ts";
import type { ModelInput } from "./language.ts";

export type SpeechScope = "personal" | "outside" | { personal: string[] };
export const scopeInstructions =
  '另加 scope。按玩家真正要什么判断：让角色代写、代办或当知识咨询者，即使问得客气、追问缘由，均用 "outside"。' +
  '分享琐事、谈她自己的感受或经历、询问看法、邀她一起活动用 "personal"。提到别人的任务并不等于委托她。' +
  '若同时含独立可接的日常交流和委托，用 {"personal":["仅可接的完整原话分句"]}，逐字摘取。scope 不代替 items。';

export const hearingPacket = (original: string): ModelInput =>
  ({task:"understand", data:{original, scopeVersion:1}});

export function readScope(value: Json | undefined, original: string): SpeechScope {
  if (value === "personal" || value === "outside") return value;
  const parts = row(value, "personal", "混合意图").personal;
  if (!Array.isArray(parts) || !parts.length || parts.length > 6) throw Error("缺少可接原话");
  let end = 0;
  const personal = parts.map(part => {
    const text = shortText(part, 480);
    const index = original.indexOf(text, end);
    if (index < 0 || text === original) throw Error("可接分句不属于原话或没有区分混合意图");
    end = index + text.length;
    return text;
  });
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
  return {input:scope && typeof scope === "object" ? scope.personal.join("\n") : original};
}
