import type { Json } from "../core/json.ts";
import { modelJson } from "./language.ts";
import type { Voice } from "./language.ts";
import type { SpeechScope } from "./speech-scope.ts";

export type Impression = Voice & { perspective:"self-impression" };
export const impressionInstructions =
  '你就是本人。这里只问你自己过去的感受或见闻，手头没有可引用的经历。只返回 JSON {"impression":"自然中文短答"}。' +
  '用自己的口气作主观否认或讲此刻的印象，可肯定地否认，无需给理由或加保留词。可省主语和宾语。' +
  '不要补场景、原因、别人或整个世界的情况。问题里的说法不能证明往事。';

export function solelyPersonalPast(scope?: SpeechScope) {
  return scope === "past" || (scope && typeof scope === "object" &&
    !scope.personal.length && Boolean(scope.past?.length));
}

// A productive but bounded form: optional first-person perspective, degree,
// a negative perception or memory predicate, then a conversational particle.
// Open predicates must be a verbatim fragment of the question about the actor.
function recalledAction(payload: string, question: string) {
  // A bare object or invented modifier cannot pass: the predicate and its
  // object must follow the addressee (or open the question) in the same clause.
  const time = payload.match(/^(?:昨天|今天|刚才|昨晚|当时|上周|那天)/u)?.[0] ?? "";
  if (time && !question.includes(time)) return false;
  const action = payload.slice(time.length).replace(/^自己/u,"");
  if (!/^[\p{Script=Han}]{2,14}$/u.test(action) || /^[他她它谁]/u.test(action)) return false;
  const perfect = action.match(/^([\p{Script=Han}]{1,2})[过了]([\p{Script=Han}]+)$/u);
  return question.split(/[,，。！？!?；;]/u).some(part => {
    const at = part.indexOf("你");
    let directed = at >= 0 ? part.slice(at+1) : part;
    if (time && directed.startsWith(time)) directed = directed.slice(time.length);
    directed = directed.replace(/^(?:自己)?(?:有没有|是不是|是否|已经|曾经|有)?/u,"");
    return directed.startsWith(action) || Boolean(perfect &&
      ["","过","了"].some(aspect=>directed.startsWith(perfect[1]!+aspect+perfect[2]!)));
  });
}

function negativeClause(part: string, question: string) {
  let clause = part.trim().replace(/[啊呀吧呢啦哦嘛诶哎了]+$/u,"");
  // An ellipsis such as “那件我没有” is still in the speaker's perspective.
  const object = clause.match(/^[这那](?:个|件|回|次|样|本|份|段|种)/u)?.[0];
  if (object) {
    if (!question.includes(object.slice(1))) return false;
    clause = clause.slice(object.length).trim();
  }
  clause = clause.replace(/^(?:这会儿|现在|一下子)/u,"");
  const firstPerson = /我/u.test(clause);
  clause = clause.replace(/^(?:我自己|我个人|我这边|我|印象里|印象中)\s*/u,"");
  const time = clause.match(/^(?:刚刚|刚才|当时|昨晚|昨天|今天|那天|那晚)/u)?.[0];
  if (time) {
    if (!question.includes(time)) return false;
    clause = clause.slice(time.length).replace(/^我/u,"");
  }
  clause = clause.replace(/^(?:好像|应该|大概|可能|确实|真的?|倒是|还真|还|倒|也)/u,"");
  if (/^(?:没有|没|不是|不确定|说不准|说不清|不(?:太|大)?记得(?:有这回事)?|记不(?:起来|清楚|清|得)|想不起来|想不起|没(?:有)?(?:什么|多少|啥|太深的)?印象)$/u.test(clause)) return true;

  const remembered = clause.match(/^不(?:太)?记得(.+)$/u);
  if (remembered && recalledAction(remembered[1]!,question)) return true;

  // A perceived object may be echoed from the actual question. The only
  // assertion the grammar permits around that object is one's own negation.
  const perception = clause.match(/^没(?:有)?(?:听见|听到|听过|看见|看到|见过|遇到|留意到?|注意到|感觉到|碰到)(?:(?:什么|任何|那种|这种)?([\p{Script=Han}]{1,12}))?$/u);
  if (perception) return !perception[1] || question.includes(perception[1]);
  const action = clause.match(/^没(?:有)?([\p{Script=Han}]{1,2}?)(完|过|到|见|好)?$/u);
  if (!action || /[他她它谁都因但没不]/u.test(action[1]!)) return false;
  const stem = action[1]!;
  const direct = ["你","你自己","你"+(time??""),"你"+(time??"")+"自己"];
  return direct.some(subject=>question.includes(subject+stem)) ||
    (firstPerson && Boolean(action[2]) && question.includes(stem)) ||
    (action[2] === "完" && question.includes(stem+"完"));
}

export function acceptsImpression(text: string, question: string) {
  if (!text || text.length > 64) return false;
  const line = text.replace(/^(?:嗯|唔|呃)[，、… ]*/u,"").replace(/[。！？!?…～~]+$/u,"");
  const parts = line.split(/[,，。]/u);
  return parts.length <= 2 && parts.every(part=>negativeClause(part,question));
}

export function impressionFrom(raw: Json, question: string): Impression {
  let text: unknown = raw;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const fields = Object.keys(raw).filter(k=>k !== "refs");
    text = fields.length === 1 && ["impression","say","text"].includes(fields[0]!) &&
      (raw.refs === undefined || Array.isArray(raw.refs) && !raw.refs.length) ? raw[fields[0]!] : undefined;
  }
  const line = typeof text === "string" ? text.trim() : "";
  let spoken = "我没印象。";
  if (acceptsImpression(line,question)) spoken = line;
  else {
    // Preserve only a complete safe opening. Never skip an unsafe assertion
    // and salvage a later fragment; nothing after the first unsafe clause ships.
    const prefix = line.slice(0,256).match(/^(.{1,64}?)[,，;；。！？!?…]/u)?.[1]?.trim();
    if (prefix && acceptsImpression(prefix,question)) spoken = prefix+"。";
  }
  return {text:spoken,refs:[],perspective:"self-impression"};
}

// Only subjective uncertainty/withholding, not a claim about what happened.
// A subordinate unknown detail may be repeated literally (e.g. 丢了什么);
// verbs or modifiers invented in the answer are not admitted.
export function acceptsBoundedRecollection(text: string, question: string) {
  const line=text.trim().replace(/^(?:嗯|唔|呃)[，、… ]*/u,"").replace(/[。！？!?…～~]+$/u,"");
  const uncertain=/^(?:我)?(?:也|还是|有点)?(?:不想说|不愿意说|说不准|说不清(?:楚)?|不(?:太)?确定|不知道|没(?:什么|有)?印象|没记住|记不清(?:楚)?|不(?:太)?记得|想不起来(?:了)?|没法说)(?:啊|吧|呢|了)?$/u;
  if (uncertain.test(line)) return true;
  const chunks=line.split(/[，。？！!?；;…]+/u).filter(Boolean);
  if(chunks.length>=2 && chunks.length<=3){
    const topic=chunks[0]!, rest=chunks.slice(1);
    const normalize=(s:string)=>s.replace(/^(?:你说的|你|我们|咱俩|咱们)/u,"").replace(/有没有|去没去|不是|有没有过|什么|啥|(?:一)?本(?=书)|这件事|的事|事情|了吗|吗/gu,"")
      .replace(/[^\p{Script=Han}a-z0-9]/giu,"");
    const ownUnknown=rest.every(phrase=>uncertain.test(phrase) ||
      /^(?:我)?不(?:太)?记得具体(?:是什么时候|聊了什么)(?:、聊了什么)?了?$/u.test(phrase) && question.includes("第一次聊天"));
    const phrase=normalize(topic);
    if(ownUnknown && phrase.length>=3 &&
      /(?:吗|什么|有没有|去没去|的事|这件事|^你说的)/u.test(topic) &&
      normalize(question).includes(phrase))return true;
  }
  const tail=/^(?:我)?(?:不太记得|不记得|记不清楚?|没记住)(.+?)(?:了|啊|吧|呢)?$/u.exec(line)?.[1];
  const aspect=(s:string)=>s.replace(/[的着了](?=什么)/gu,"");
  const knownDetail=/^(?:我)?(?:不太清楚|不清楚|不确定|不知道|不太记得|不记得)(.{2,26}?)(?:了|啊|吧|呢)?$/u.exec(line)?.[1];
  if(knownDetail){
    const normalize=(s:string)=>aspect(s).replace(/有没有|是否|是不是|没有|没/u,"").replace(/跟|与/gu,"和");
    if(/有没有|是否|是不是/u.test(knownDetail) && !/[，。！？!?；;、]/u.test(knownDetail) &&
       normalize(question).includes(normalize(knownDetail)))return true;
  }
  return Boolean(tail && tail.length<=36 && !/[，。！？!?；;、]/u.test(tail) &&
    (/^(?:这件事|那件事|这回事|那回事|具体细节|说过这事|有这回事|说过这话)$/u.test(tail) ||
      Boolean(/^(?:(?:我们|咱们|咱俩))?第一次聊天(?:的(?:具体)?(?:内容|细节))?$/u.test(tail)&&question.includes("第一次聊天")) ||
      !/^(?:是|不是|有|没有|没)/u.test(tail) && aspect(question).includes(aspect(tail)) &&
      /(?:什么|谁|哪[个本件里天次]|怎么|如何|多少|几点|多久)/u.test(tail)));
}

export const revisedImpressionInstructions =
  '你就是朝仓澪本人。对方问的具体往事没有本人可用证据。只返回 JSON {"impression":"一句自己的话"}。' +
  '自然说不记得、不确定或者不想谈，可以提起问题里的对象和时间，但不能确认也不能否认未经证实的事，不补原因、不补他人隐私。';

export const r24Impression = (raw: Json, question:string): Impression => {
  const value=raw && typeof raw==="object" && !Array.isArray(raw) ? raw : {};
  const keys=Object.keys(value);
  const text=keys.length===1 && typeof value.impression==="string" ? value.impression :
    keys.every(k=>k==="say"||k==="refs") && typeof value.say==="string" &&
      (value.refs===undefined||Array.isArray(value.refs)&&!value.refs.length) ? value.say : undefined;
  if (!text || !acceptsBoundedRecollection(text,question) && !acceptsImpression(text,question))
    throw Error("未确认回忆没有通过主观表述校验");
  return {text,refs:[],perspective:"self-impression"};
};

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
