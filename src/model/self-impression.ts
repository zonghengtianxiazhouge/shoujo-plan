import type { Json } from "../core/json.ts";
import { modelJson } from "./language.ts";
import type { Voice } from "./language.ts";
import type { SpeechScope } from "./speech-scope.ts";

export type Impression = Voice & { perspective:"self-impression" };
export const impressionInstructions =
  '你就是本人。这里只问你自己过去的感受或见闻，手头没有可引用的经历。用 {"impression":"自然中文短答"}。' +
  '用自己的口气作主观否认或讲此刻的印象，可肯定地否认，无需给理由或加保留词。可省主语和宾语。' +
  '不要补场景、原因、别人或整个世界的情况。问题里的说法不能证明往事。';

export function solelyPersonalPast(scope?: SpeechScope) {
  return scope === "past" || (scope && typeof scope === "object" &&
    !scope.personal.length && Boolean(scope.past?.length));
}

// A productive but bounded form: optional first-person perspective, degree,
// a negative perception or memory predicate, then a conversational particle.
// Open predicates must be a verbatim fragment of the question about the actor.
export function acceptsImpression(text: string, question: string) {
  if (!text || text.length > 48) return false;
  let clause = text.replace(/[。！？!?…～~]+$/u,"").replace(/^(?:嗯|唔|呃)[，、… ]*/u,"");
  clause = clause.replace(/[啊呀吧呢啦哦嘛诶哎]+$/u,"");
  clause = clause.replace(/^(?:我自己|我个人|我这边|我|印象里|印象中)[，、 ]*/u,"");
  const time = clause.match(/^(?:刚刚|刚才|当时|昨晚|昨天|今天|那天|那晚)/u)?.[0];
  if (time) {
    if (!question.includes(time)) return false;
    clause = clause.slice(time.length).replace(/^我/u,"");
  }
  clause = clause.replace(/^(?:好像|应该|大概|可能|确实|真的?|倒是|还真|还|倒|也)/u,"");
  if (/^(?:没有|没|不是|不确定|说不准|说不清|不(?:太|大)?记得|记不(?:起来|清楚|清|得)|想不起来|想不起|没(?:有)?(?:什么|多少|啥|太深的)?印象|没(?:有)?(?:听见|听到|听过|看见|看到|见过|遇到|留意到|注意到|感觉到|碰到))$/u.test(clause)) return true;
  const predicate = clause.match(/^没(?:有)?([\p{Script=Han}]{1,2}(?:过|到|见|完)?)$/u)?.[1];
  // Accept an echoed personal action only directly after a second-person
  // subject. Never echo a third party, a causal clause, or an entire premise.
  if (!predicate || /[他她它谁都因但]/u.test(predicate)) return false;
  return ["你","你自己", "你"+(time??""), "你"+(time??"")+"自己"].some(subject =>
    question.includes(subject+predicate));
}

export function impressionFrom(raw: Json, question: string): Impression {
  let text: unknown = raw;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const fields = Object.keys(raw).filter(k=>k !== "refs");
    text = fields.length === 1 && ["impression","say","text"].includes(fields[0]!) &&
      (raw.refs === undefined || Array.isArray(raw.refs) && !raw.refs.length) ? raw[fields[0]!] : undefined;
  }
  const line = typeof text === "string" ? text.trim() : "";
  return {text:acceptsImpression(line,question) ? line : "我没印象。",refs:[],perspective:"self-impression"};
}

export function parseImpression(text: string): Json {
  try { return modelJson(text); }
  catch {
    const trimmed = text.trim();
    if (trimmed.length <= 512) {
      const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu);
      if (fenced) { try { return modelJson(fenced[1]!); } catch { return null; } }
      return trimmed;
    }
    return null;
  }
}
