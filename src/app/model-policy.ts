import { efforts,type ModelEffort } from "../adapters/provider-api.ts";
import { hasPrivateText } from "../core/private-text.ts";
import type { ModelProfileTask } from "../adapters/model-profile.ts";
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
export const afterOff={initiative:true,director:true,daily:true};
export function taskSystem(kind:JobKind,system:string,requirement?:string){
  if(!requirement)return system;
  return "【"+modules[kind].label+" · 系统工作要求】\n"+requirement+
    "\n仅用于本项的取舍、判断标准与表达。不得扩大知情范围、改变事实或授权。以下固定规则、证据和输出协议优先。\n\n"+system;
}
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
export type Layer={
  enabled?:boolean;slot?:ModelProfileTask|"root";model?:string;effort?:ModelEffort;
  fallback?:"local"|"skip";prompt?:string;cache?:boolean;merge?:boolean;relay?:boolean;observe?:boolean;
};
export type Policy={version:1|2;rules:Record<string,Layer>};
export function taskName(kind:JobKind):TaskName|"story" {
  if(kind==="plan"||kind==="verify")return "oracle";
  if(kind==="initiative")return "autonomy";
  return kind==="director"?"story":kind;
}

export function resolve(policy:Policy,kind:JobKind,actor?:string,connection:Layer={},parent?:Layer) {
  if(policy.version===2){
    const slot=taskName(kind);
    const enabled=policy.rules[slot]?.enabled!==false;
    return {value:{...connection,slot,enabled} as Layer,sources:{} as Partial<Record<keyof Layer,string>>};
  }
  // The historical school and research fixtures have their own explicit bindings.
  // These are not read from the new client's preferences or offered by the form.
  const value:Layer={enabled:true,cache:true,merge:true,relay:true,observe:true,slot:modules[kind].slot};
  const sources:Partial<Record<keyof Layer,string>>={slot:"程序",effort:"程序"};
  function add(name:string,layer?:Layer){
    if(!layer)return;
    Object.assign(value,layer);
    for(const k of Object.keys(layer) as (keyof Layer)[])sources[k]=name;
  }
  add("全局",policy.rules.all);
  add("旧任务",connection);
  if(parent){
    const {slot,model,effort,prompt,cache}=parent;
    add("随当次选择",Object.fromEntries(Object.entries({slot,model,effort,prompt,cache}).filter(([,v])=>v!==undefined)));
  }
  add("模块",policy.rules[kind]);
  if(actor&&modules[kind].personal)add("个人",policy.rules[kind+":"+actor]);
  if(!Object.hasOwn(afterOff,kind))delete value.fallback;
  return {value,sources};
}

export function parsePolicy(text:string,secrets:string[]=[]):Policy{
  function valid(ok:unknown):asserts ok{if(!ok)throw Error("任务设置无效，请重新确认。");}
  const plain=(v:unknown)=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  valid(text.length<200000);
  const p:Policy=JSON.parse(text);
  valid(plain(p)&&(p.version===1||p.version===2)&&plain(p.rules)&&Object.keys(p).length===2);
  for(const [key,row] of Object.entries(p.rules)){
    valid(plain(row));
    if(p.version===2){
      valid(tasks.some(([name])=>name===key)&&Object.keys(row).length===1&&typeof row.enabled==="boolean");
      continue;
    }
    const [module,actor,...rest]=key.split(":"),kind=module as JobKind;
    valid(!rest.length&&(module==="all"||kinds.includes(kind))&&
      (actor===undefined||module!=="all"&&modules[kind].personal&&["lead","chinatsu","rina","shiori"].includes(actor)));
    for(const [k,v] of Object.entries(row)){
      if(typeof v==="string"&&(hasPrivateText(v)||secrets.some(s=>s&&v.includes(s))))throw Error("设置里疑似有密钥或私人信息，已拒绝。");
      switch(k){
        case "fallback":valid((module==="all"||Object.hasOwn(afterOff,kind))&&(v==="local"||v==="skip"));break;
        case "model":valid(typeof v==="string"&&/^[a-z\d][a-z\d._:/@+\-]{0,191}$/i.test(v));break;
        case "prompt":valid(typeof v==="string"&&v.length<=1600&&!/[\x00-\x08\x0b-\x1f]/.test(v.replace(/[\r\n]/g,"")));break;
        case "slot":valid(typeof v==="string"&&(module==="all"?v==="root":(isWish(kind)?["root","plan","verify"]:["root","understand","express","daily","story"]).includes(v)));break;
        case "effort":valid(efforts.includes(v as ModelEffort));break;
        case "merge":valid(kind==="growth"&&typeof v==="boolean");break;
        case "observe":case "relay":valid(kind==="social"&&typeof v==="boolean");break;
        default:valid(["cache","enabled"].includes(k)&&typeof v==="boolean");
      }
    }
  }
  return p;
}
export function loadPolicy():Policy{
  const text=typeof window==="undefined"?null:window.localStorage.getItem(policyKey);
  return text===null?{version:2,rules:{}}:parsePolicy(text);
}
