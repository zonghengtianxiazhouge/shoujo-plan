import type { TaskRequest } from "../model/tasks.ts";

export const tasks=[
  ["express","澪的交流"],["understand","心态判断"],["autonomy","自主生活"],["social","同学社交"],
  ["daily","日记与记忆整理"],["growth","人格成长"],["oracle","神谕"],
] as const;
export type TaskName=typeof tasks[number][0];
export const modules={
  understand:{slot:"understand",label:"心态判断",personal:true},
  express:{slot:"express",label:"澪的交流",personal:true},
  initiative:{slot:"express",label:"主动交流",personal:true},
  autonomy:{slot:"express",label:"自主生活",personal:true},
  social:{slot:"express",label:"同学社交",personal:true},
  growth:{slot:"express",label:"人格成长",personal:true},
  daily:{slot:"daily",label:"日记与记忆整理",personal:true},
  director:{slot:"story",label:"学校导演",personal:false},
  story:{slot:"story",label:"故事候选与规划",personal:false},
  plan:{slot:"plan",label:"神谕规划",personal:false},
  verify:{slot:"verify",label:"神谕复核",personal:false},
} as const;
export type JobKind=keyof typeof modules;
export const kinds=Object.keys(modules) as JobKind[];
export const isWish=(kind:JobKind)=>kind==="plan"||kind==="verify";
export function classify(r:TaskRequest):JobKind{
  if(r.data.mind==="growth")return "growth";
  if(r.data.mind==="peer"||r.data.mind==="notice")return "social";
  if(r.data.mind==="solo")return "autonomy";
  switch(r.task){
    case "daily":case "understand":return r.task;
    case "story":return r.data.director?"director":"story";
    case "express":return r.data.pair?r.social?"social":"autonomy":r.initiative?"initiative":"express";
  }
}

// Public form fields are the single source of transport settings. Preferences
// contain only off switches, never a credential, address, model name or prompt.
export const policyKey="shoujo.model.tasks.v2";
export type Policy={version:2;rules:Partial<Record<TaskName,{enabled:boolean}>>};
export function taskName(kind:JobKind):TaskName|"story" {
  if(kind==="plan"||kind==="verify")return "oracle";
  if(kind==="initiative")return "autonomy";
  return kind==="director"?"story":kind;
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
  // A pre-release preferences key may represent a disabled paid feature.
  // Require new explicit settings, without parsing or importing old routes.
  if(text===null&&typeof window!=="undefined"&&window.localStorage.getItem("shoujo.model.policy.v1")!==null)
    throw Error("请先确认并应用当前任务开关。");
  return text===null?{version:2,rules:{}}:parsePolicy(text);
}
