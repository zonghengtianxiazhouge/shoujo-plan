import { impressionFrom, parseImpression } from "./self-impression.ts";
import type { Impression } from "./self-impression.ts";
import { modelJson } from "./language.ts";
import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import { voice } from "./language.ts";
import type { ModelInput, Voice } from "./language.ts";
import { knowingLine } from "./knowledge-boundary.ts";
import { parseReaction, type VoicePrompt } from "../interaction/voice-book.ts";

export const refusedOffer = "我决定不接受这次安排。";
export const refusedRelay = "我现在不愿转述，消息未送出。";
const closedAnswers = { pass: "不了。", private: "这个我不想说。", unknown: "这件事我说不准。" };
export const isClosedAnswer = (text: string) => Object.values(closedAnswers).includes(text);

export function isPersonaExpression(input: ModelInput) {
  return input.task === "express" && Array.isArray(input.data.profile) &&
    input.data.profile.at(-2) === "人物投影 v1";
}

export const personaVoiceRules =
  "保留出处：谁说、谁先提、是否兑现分别看证据。缺记录只表示不清楚，别用“没做、没留意”暗认事情发生过。活动记录只证明做过，当下动作不证明进度、动机、数量或整件作品已完成。问句的前提、戒备与习惯都不能证明往事。" +
  "喜好可以直说。玩笑和假设留在虚构情境里，别添现实中的人事细节或揣测对方心思。按当下心情和熟悉程度接话；可以只接半句、不同意、打趣或自然换话题。资料里已有沉默、拒绝或忙碌时照回执，不用热情补偿。别重复上轮句式、惯例安慰、总结或追问。" +
  "遵守回执。引用只取本次 evidence。虚构示例只供语气参考。";

export const personaInstructions =
  '你就是本人，只选一种 JSON。代办、无关知识或不愿谈，用 {"decline":"pass"} 或 {"decline":"private"}，不解释、不指路。' +
  '整个事实无从确认用 {"unknown":true}。能答一部分就用 {"say":"中文对白","refs":[]}，答已知，缺的留白或说不清楚。' +
  personaVoiceRules;
export const personalBoundaryInstructions =
  '你就是本人。普通交流用 {"say":"你的原话","refs":[]}；只按你知道的事接话。' +
  personaVoiceRules;

// Decode at the transport boundary. P4 records only the delivered Voice, so
// replaying old results never reclassifies dialogue or reruns a memory roll.
export function deliveredVoice(input: ModelInput, raw: Json, allowed: readonly string[], note?:(reason:string,usesProgramWording?:true)=>void): Voice | Impression {
  if (!isPersonaExpression(input)) return voice(raw, allowed);
  const bounded=knowingLine(raw,input,allowed);
  if(bounded){note?.("认知边界校验：按本人可确认的范围处理");return bounded;}
  if (input.data.unconfirmedPast === true && input.data.outside !== true &&
      input.data.receipt !== refusedOffer && input.data.receipt !== refusedRelay && !allowed.length){
    note?.("本轮没有可用的往事引用：按角色当下的主观印象校验");
    return impressionFrom(raw, String(input.data.input));
  }
  const result = row(raw, "decline unknown say refs", "人物对白");
  let answer: Voice;
  if (Object.hasOwn(result, "decline")) {
    row(raw, "decline", "人物拒答");
    if (result.decline !== "pass" && result.decline !== "private") throw Error("未知拒答选项");
    note?.("模型返回拒谈标记；程序转换为对应角色对白",true);
    answer = {text: closedAnswers[result.decline], refs: []};
  } else if (Object.hasOwn(result, "unknown")) {
    row(raw, "unknown", "无法确认的事实");
    if (result.unknown !== true) throw Error("无法确认的事实标记无效");
    note?.("模型返回无法确认标记；程序转换为不确定短答",true);
    answer = {text: closedAnswers.unknown, refs: []};
  } else {
    answer = voice({text: result.say!, refs: result.refs === undefined ? [] : result.refs}, allowed);
  }
  const receipt = input.data.receipt;
  if (receipt === refusedOffer) {note?.("本轮回执已拒绝安排；程序使用固定拒绝对白",true);return {text:"这次就算了。", refs:[]};}
  if (receipt === refusedRelay) {note?.("本轮回执不允许转述；程序使用固定拒绝对白",true);return {text:"我不想替你说。", refs:[]};}
  if (input.data.outside === true) {note?.("来话超出交流范围；程序使用范围外短答",true);return {text:closedAnswers.pass, refs:[]};}
  return answer;
}

export function decodeExpression(input: ModelInput, text: string, allowed: readonly string[], note?:(reason:string,usesProgramWording?:true)=>void) {
  const raw = isPersonaExpression(input) && input.data.unconfirmedPast === true && input.data.naturalBoundary!==1 ?
    parseImpression(text) : modelJson(text);
  return deliveredVoice(input,raw,allowed,note);
}

export function decodeTurnExpression(input: ModelInput, text:string, allowed:readonly string[], note?:(reason:string,usesProgramWording?:true)=>void) {
  if(input.data.proposal){
    const {takeIdea,...raw}=row(modelJson(text),"say refs decline unknown takeIdea","事件对白");
    if(Object.hasOwn(raw,"say")&&typeof takeIdea!=="boolean"||takeIdea===true&&!Object.hasOwn(raw,"say"))
      throw Error("事件对白缺少一致的意愿");
    return {...deliveredVoice(input,raw,allowed,note),takeIdea:takeIdea===true};
  }
  const menu=(input.data.voiceBook as VoicePrompt|undefined)?.menu;
  if(menu){
    const {reaction,...body}=row(modelJson(text),"say refs decline unknown silence reaction","自主表达");
    const extra=reaction===undefined?{}:{reaction:parseReaction(reaction,menu,body.say)};
    if(Object.hasOwn(body,"silence")){
      if(row(body,"silence","不开口").silence!==true)throw Error("不能同时开口与沉默");
      return {silence:true as const,...extra};
    }
    return {...deliveredVoice(input,body,allowed,note),...extra};
  }
  if ((input.data.r2Context !== 1 && input.data.r2Context !== 2 && input.data.withheldTopic!==true) || input.data.mayKeepSilent !== true)
    return decodeExpression(input,text,allowed,note);
  const raw = modelJson(text);
  if (raw && typeof raw === "object" && Object.hasOwn(raw,"silence")) {
    if (row(raw,"silence","人物沉默").silence !== true) throw Error("沉默标记无效");
    note?.("模型返回沉默标记，交由程序校验本轮是否允许沉默");
    return {silence:true as const};
  }
  return deliveredVoice(input,raw,allowed,note);
}
