import type { Turn } from "../interaction/types.ts";

// All player readers use the delivery's original source, even after reconnect
// or reload. The label belongs beside the speaker, never inside her words.
export function playerReply(input:Turn["input"],reply:NonNullable<Turn["reply"]>){
  const source=reply.programVoice?"程序短答":reply.mode==="model"?"真实模型":"离线示例";
  return {at:reply.at,text:offlineDisplayLine(input,reply),source,
    speaker:source==="离线示例"?"澪（离线示例）":"澪"};
}

// V5 display copy, not a replacement dialogue engine. Canonical replies are
// used by memory, imports, and the simulation seed, so never write these lines
// back into a turn. Unknown or evidence-bearing replies stay verbatim.
const accepted = new Map([
  ["嗯……给自己留一会儿，坐下来缓口气也好。","好。我等会儿找个空歇一下。"],
  ["我把本子翻回去，先看看是从哪儿开始跟不上的。","好，我先翻翻本子，从跟不上的地方补吧。"],
]);

export function offlineDisplayLine(input: Turn["input"], reply: NonNullable<Turn["reply"]>): string {
  const line = reply.text;
  if (!input || reply.mode!=="mock" || reply.refs.length || reply.perspective || reply.programVoice) return line;
  if (reply.takeIdea===true) return accepted.get(line)??line;
  if (reply.takeIdea===false) {
    // A conflict can carry precise scheduling information; this exact line
    // is the coercion refusal, not the time-conflict answer.
    if (line!=="等一下。怎么就替我定好了？") return line;
    const rest=/歇|休息|缓一缓/.test(input), study=/笔记|功课|作业|复习|课本|练习册/.test(input);
    return rest&&!study?"先别替我定。想歇的时候，我自己会停。":
      study&&!rest?"别替我做主。作业我会自己安排。":line;
  }
  if (line==="嗯，我听见了。"||line==="嗯，我在听。") {
    if (/[？?]|[吗么呢][。！!… ]*$|怎么|什么|为何|几[点时]|谁|哪儿|哪里/.test(input))
      return "这句我没接上。你换个说法？";
    if (/^(?:[嗯哦唔啊好]+|好吧|知道了|行吧)[。！!… ]*$/u.test(input.trim())) return "嗯。";
    return "我在听，你接着说。";
  }
  if (line==="嗯，你好。你想说什么？")
    return /早安/.test(input)?"早。":/晚上好/.test(input)?"晚上好。":"你好。怎么了？";
  if (line==="好，你说。我在听。") return "说吧，我听着。";
  if (line==="没忙什么。") return "这会儿没什么事。";
  return line;
}
