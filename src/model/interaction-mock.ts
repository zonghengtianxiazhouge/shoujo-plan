import type { Evidence, Meaning } from "./language.ts";
import { isPersonaExpression } from "./persona-expression.ts";
import type { TaskPort } from "./tasks.ts";
import { confideTopic } from "../interaction/relationship.ts";

// Offline fixtures exercise the production protocol. Wording is intentionally predictable.
export const interactionMock: TaskPort = { async respond({ task, data }) {
  const evidence = (data.evidence ?? []) as Evidence[];
  if (task === "understand") {
    const text = String(data.original);
    const cues: [RegExp, Meaning["kind"]][] = [[/你好|早安|晚安/,"greeting"],[/辛苦|还好吗/,"care"],
      [/别担心|陪你/,"comfort"],[/真棒|做得好/,"praise"],[/太过分|很失望/,"criticize"],[/我保证|我答应/,"promise"],
      [/我们约|一起去|一起看/,"arrange"],[/建议|不妨/,"suggest"],[/请你|请帮我/,"request"],[/告诉你/,"inform"],
      [/我想分享/,"share"],[/为什么|什么|怎么|吗|？/,"ask"]];
    const items = cues.flatMap(([re,kind]) => { const quote = text.match(re)?.[0]; return quote ? [{kind, quote}] : []; }).slice(0,6);
    return { text: JSON.stringify(data.scopeVersion === 1 || data.scopeVersion === 2 ? {items, scope:"personal"} : {items}) };
  }
  if (task === "express" && data.unconfirmedPast === true) return {text:JSON.stringify({impression:"没有吧。"})};
  const item = evidence[0];
  if (task === "daily") return { text: JSON.stringify({ diary: item ? "今天我记下了这段经历。" + item.text : "今天想给自己留一会儿安静。",
    refs: item ? [item.ref] : [], summaries: item ? [{ text: item.text, refs: [item.ref] }] : [] }) };
  if (task === "story") return {text: JSON.stringify({candidate: null})};
  const receipt = String(data.receipt);
  if (task==="express" && data.expressionRevision==="r24" &&
      (data.outside===true || receipt==="我决定不接受这次安排。" || receipt==="我现在不愿转述，消息未送出。"))
    return {text:JSON.stringify({decline:"pass",say:data.outside===true?"不了。":receipt.includes("转述")?"我不想替你说。":"这次就算了。" })};
  const text = data.input === null ? (data.topic === confideTopic ? "我有件心事，能听我说一会儿吗？" : "有空陪我说会儿话吗？") : receipt !== "已听到这句话。" ? receipt :
    item ? "我记得的是这一点。" + item.text : "嗯，我在听。";
  const refs = item ? [item.ref] : [];
  return {text: JSON.stringify(isPersonaExpression({task, data}) ? {say:text, refs} : {text, refs})};
} };
