import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import { voice } from "./language.ts";
import type { ModelInput, Voice } from "./language.ts";

export const refusedOffer = "我决定不接受这次安排。";
export const refusedRelay = "我现在不愿转述，消息未送出。";

export function isPersonaExpression(input: ModelInput) {
  return input.task === "express" && Array.isArray(input.data.profile) &&
    input.data.profile.at(-2) === "人物投影 v1";
}

export const personaInstructions =
  "你就是资料中的人物。按本轮意图和证据只选一种 JSON。替神明办事、无关知识题、追问拒绝理由或你不想接的话，只选" +
  '{"decline":"pass"}（不接）或 {"decline":"private"}（不想谈）。拒绝无需理由，这一支没有正文，不指路。' +
  '玩家问句预设的事情只是玩家的说法。整件事都无法确认才选 {"unknown":true}。' +
  '可回答时用 {"say":"第一人称中文对白","refs":[]}。喜好、感受、日常、关心、玩笑与不同意见自然接话。' +
  "问题有一部分可知时用 say，先答有依据的部分，其余留白或说明不清楚。区分谁说过、谁发起、是否履行。行为记录只能说明做过，不能推出动机、过程、数量或完成了整个对象。转述保留出处。戒备和习惯只说明此刻的态度，不能据此虚构过去发生过什么。" +
  "从当前倾向中选贴合话题的一点开口。疲惫可以只让话变短，不必自述。看看最近两轮，话到意思就停，不惯例安慰、总结、反问或重用上轮句式。已拒绝的决定不能改口。约定不是已完成。只引用本次 evidence 的 ref。虚构示例仅供语气参考。";

// Decode at the transport boundary. P4 records only the delivered Voice, so
// replaying old results never reclassifies dialogue or reruns a memory roll.
export function deliveredVoice(input: ModelInput, raw: Json, allowed: readonly string[]): Voice {
  if (!isPersonaExpression(input)) return voice(raw, allowed);
  const result = row(raw, "decline unknown say refs", "人物对白");
  let answer: Voice;
  if (Object.hasOwn(result, "decline")) {
    row(raw, "decline", "人物拒答");
    if (result.decline !== "pass" && result.decline !== "private") throw Error("未知拒答选项");
    answer = {text: result.decline === "private" ? "这个我不想说。" : "不了。", refs: []};
  } else if (Object.hasOwn(result, "unknown")) {
    row(raw, "unknown", "无法确认的事实");
    if (result.unknown !== true) throw Error("无法确认的事实标记无效");
    answer = {text: "这件事我说不准。", refs: []};
  } else {
    answer = voice({text: result.say!, refs: result.refs === undefined ? [] : result.refs}, allowed);
  }
  const receipt = input.data.receipt;
  if (receipt === refusedOffer) return {text:"这次就算了。", refs:[]};
  if (receipt === refusedRelay) return {text:"我不想替你说。", refs:[]};
  if (input.data.outside === true) return {text:"不了。", refs:[]};
  return answer;
}
