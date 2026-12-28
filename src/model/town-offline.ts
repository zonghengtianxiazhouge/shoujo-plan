import { townDiary } from "../content/town/diary.ts";
import type { Evidence } from "./language.ts";
import type { TaskPort } from "./tasks.ts";

// A local page records only what the program observed. It cannot invent a
// memory summary or take a decision on behalf of the speaker.
export const townProgramDiary:TaskPort={async respond({task,data}){
  if(task!=="daily")throw Error("此离线处理仅供日记使用");
  const page=townDiary(String(data.day),(data.profile??[]) as string[],(data.evidence??[]) as Evidence[]);
  return {text:JSON.stringify(page)};
}};

// Local replies read only a new line, never an offer or memory to act on.
export const townOffline:TaskPort={async respond(r){
  if(r.task==="daily")return townProgramDiary.respond(r);
  if(r.task==="understand")return {text:JSON.stringify({items:[],scope:"personal"})};
  if(r.task!=="express"||typeof r.data.input!=="string")throw Error("离线示例只回应玩家新发来的话。");
  const text=/你好|早安|晚上好/.test(r.data.input)?"嗯，你好。你想说什么？":
    /分享|说件/.test(r.data.input)?"好，你说。我在听。":"嗯，我听见了。";
  return {text:JSON.stringify({text,refs:[]})};
}};
