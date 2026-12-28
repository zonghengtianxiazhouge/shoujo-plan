import type { TaskRequest } from "../model/tasks.ts";

export const tasks=[
  ["express","澪的交流"],["understand","心态判断"],["autonomy","自主生活"],["social","同学社交"],
  ["daily","日记与记忆整理"],["growth","人格成长"],["oracle","神谕"],
] as const;
export type TaskName=typeof tasks[number][0];
export const kinds=["understand","express","initiative","autonomy","social","growth","daily","story","plan","verify"] as const;
export type JobKind=typeof kinds[number];
export const isWish=(kind:JobKind)=>kind==="plan"||kind==="verify";
export const personal=(kind:JobKind)=>kind!=="story"&&!isWish(kind);
// The town only accepts requests from the mind runner. Reject an unknown
// envelope instead of letting it spend the default voice authorization.
export function classify(r:TaskRequest,aoniwa:boolean):JobKind{
  if(!aoniwa)return r.task==="express"&&r.initiative?"initiative":r.task;
  switch(r.data.mind){
    case "voice":if(r.actor==="lead"&&r.task==="express")return "express";break;
    case "judge":if(r.actor==="lead"&&r.task==="understand")return "understand";break;
    case "peer":case "notice":if(r.task==="express")return "social";break;
    case "solo":if(r.task==="express")return "autonomy";break;
    case "growth":if(r.task==="express")return "growth";break;
    case "review":case "supplement":if(r.task==="daily")return "daily";break;
  }
  throw Error("无法确认青庭任务，未发送请求。");
}

// Public form fields are the single source of transport settings. Preferences
// contain only off switches, never a credential, address, model name or prompt.
export const policyKey="shoujo.model.tasks.v2";
export type Policy={version:2;rules:Partial<Record<TaskName,{enabled:boolean}>>};
export function taskName(kind:JobKind):TaskName|"story" {
  if(kind==="plan"||kind==="verify")return "oracle";
  if(kind==="initiative")return "autonomy";
  return kind;
}

export function taskEnabled(policy:Policy,kind:JobKind):boolean {
  const slot=taskName(kind);
  return slot==="story"||policy.rules[slot]?.enabled!==false;
}

export function parsePolicy(text:string):Policy{
  function valid(ok:unknown):asserts ok{if(!ok)throw Error("任务设置无效，请重新确认。");}
  const plain=(v:unknown)=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  valid(text.length<200000);
  const p:Policy=JSON.parse(text);
  valid(plain(p)&&p.version===2&&plain(p.rules)&&Object.keys(p).length===2);
  for(const [key,row] of Object.entries(p.rules))
    valid(plain(row)&&tasks.some(([name])=>name===key)&&Object.keys(row).length===1&&typeof row.enabled==="boolean");
  return p;
}
export function loadPolicy():Policy{
  const text=typeof window==="undefined"?null:window.localStorage.getItem(policyKey);
  return text===null?{version:2,rules:{}}:parsePolicy(text);
}
