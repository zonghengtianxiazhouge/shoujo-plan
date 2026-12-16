import { efforts,type ModelEffort } from "../adapters/provider-api.ts";
import { hasPrivateText } from "../core/private-text.ts";
import type { ModelProfileTask } from "../adapters/model-profile.ts";
import type { TaskRequest } from "../model/tasks.ts";

export const people={lead:"澪",chinatsu:"千夏",rina:"莉奈",shiori:"诗织"};
export type Actor=keyof typeof people;
export const slots={root:"本组默认",understand:"理解",express:"表达",daily:"日记",story:"候选故事",plan:"神谕解析",verify:"神谕验证"};
type Definition={slot:ModelProfileTask;label:string;personal:boolean;note:string};
export const modules={
  understand:{slot:"understand",label:"理解",personal:true,note:"听懂来话与可选旧事联想同调。关闭用本地理解。"},
  express:{slot:"express",label:"表达",personal:true,note:"向玩家回应，含同次内心判断。关闭用离线表达。"},
  initiative:{slot:"express",label:"主动交流",personal:true,note:"人物主动向玩家开口。关闭用程序表达。"},
  autonomy:{slot:"express",label:"自主生活",personal:true,note:"独白、行动、提醒同调。也是社交和修订的总开关；关闭继续程序生活。须另勾同学生活。"},
  social:{slot:"express",label:"同学社交",personal:true,note:"碰面、多人旁听、回答、结构化转述与当下选择同调。关闭跳过这类机会。"},
  growth:{slot:"express",label:"人格修订",personal:true,note:"仅在自主或社交有可改段时。默认随当次选择，冲突时分开发送。关闭保留既有人格和记忆。"},
  daily:{slot:"daily",label:"日记与整理",personal:true,note:"日结时日记、记忆摘要、个人目标及适用的私人回顾同调。关闭用程序日记。"},
  director:{slot:"story",label:"学校导演",personal:false,note:"学校日结有新机会才判断。须先配置候选故事，否则用本地规则。"},
  story:{slot:"story",label:"故事候选与规划",personal:false,note:"世界日结，提出或调整支线。须先配置候选故事，否则用本地规则。"},
  plan:{slot:"plan",label:"许愿规划",personal:false,note:"按需查证并提案。关闭后仅剩程序可判定的愿望。"},
  verify:{slot:"verify",label:"许愿复核",personal:false,note:"只在需要时核对。关闭后无法由程序确认的方案不执行。"},
} as const satisfies Record<string,Definition>;
export type JobKind=keyof typeof modules;
export const kinds=Object.keys(modules) as JobKind[];
export const isWish=(kind:JobKind)=>kind==="plan"||kind==="verify";
export const connectionSlots=(kind:JobKind)=>isWish(kind)?["root","plan","verify"]:["root","understand","express","daily","story"];
export function classify(r:TaskRequest):JobKind{
  switch(r.task){
    case "daily":case "understand":return r.task;
    case "story":return r.data.director?"director":"story";
    case "express":return r.data.pair?r.social?"social":"autonomy":r.initiative?"initiative":"express";
  }
}
export type Rule={
  enabled:boolean; slot:keyof typeof slots; model:string; effort:ModelEffort; prompt:string;
  input:number; output:number; cache:boolean; merge:boolean; relay:boolean; observe:boolean;
  start:number;end:number;times:number;cap:number; prices:string;
};
export type Layer=Partial<Rule>;
export type Policy={version:1;rules:Record<string,Layer>};
export const keyOf=(kind:JobKind,actor?:string)=>actor&&modules[kind].personal?kind+":"+actor:kind;
export function resolve(policy:Policy,kind:JobKind,actor?:string,legacy:Layer={},parent?:Layer){
  const sources:Partial<Record<keyof Rule,string>>={},value:Layer={};
  function add(name:string,layer?:Layer){
    if(!layer)return;
    Object.assign(value,layer);
    for(const k of Object.keys(layer) as (keyof Rule)[])sources[k]=name;
  }
  add("程序",{enabled:true,cache:true,merge:true,relay:true,observe:true,slot:modules[kind].slot,effort:"default",prompt:""});
  add("全局",policy.rules.all);
  add("旧任务",legacy);
  if(parent){
    const {slot,model,effort,prompt,input,output,cache,prices}=parent;
    add("随当次选择",Object.fromEntries(Object.entries({slot,model,effort,prompt,input,output,cache,prices}).filter(([,v])=>v!==undefined)));
  }
  add("模块",policy.rules[kind]);
  if(actor&&modules[kind].personal)add("个人",policy.rules[keyOf(kind,actor)]);
  return {value,sources};
}
export const bounds={input:[256,1050000],output:[16,32768],start:[0,23],end:[1,24],times:[1,10000],cap:[0,1000000]} as const;
export function rates(text:string){
  const prices=text.trim().split(/[,，\s]+/).map(Number);
  if(prices.length!==4||prices.some(x=>!Number.isFinite(x)||x<0||x>1e6)||/^[,，]|[,，]$|[,，]\s*[,，]/.test(text.trim()))
    throw Error("请填普通输入、读取、写入、输出四项单价，用空格分隔。");
  return prices as [number,number,number,number];
}
export function parsePolicy(text:string,secrets:string[]=[]):Policy{
  function valid(ok:unknown):asserts ok{if(!ok)throw Error("预设无效，请检查任务、字段和数值范围。");}
  const plain=(v:unknown)=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  valid(text.length<200000);
  let p:Policy;
  try{p=JSON.parse(text);}catch{throw Error("需要 JSON 模型预设。");}
  valid(plain(p)&&p.version===1&&plain(p.rules)&&Object.keys(p).length===2);
  for(const [key,row] of Object.entries(p.rules)){
    const [module,actor,...rest]=key.split(":"),kind=module as JobKind;
    valid(plain(row)&&!rest.length&&(module==="all"||kinds.includes(kind))&&
      (actor===undefined||module!=="all"&&modules[kind].personal&&Object.hasOwn(people,actor)));
    for(const [k,v] of Object.entries(row)){
      if(typeof v==="string"&&(hasPrivateText(v)||secrets.some(s=>s&&v.includes(s))))throw Error("设置里疑似有密钥或私人信息，已拒绝。");
      if(Object.hasOwn(bounds,k)){
        const [min,max]=bounds[k as keyof typeof bounds];
        valid(typeof v==="number"&&v>=min&&v<=max&&(k==="cap"||Number.isInteger(v)));
        if(k==="start"||k==="end")valid(["autonomy","social","growth","initiative"].includes(kind));
      }else switch(k){
        case "model":valid(typeof v==="string"&&/^[a-z\d][a-z\d._:/@+\-]{0,191}$/i.test(v));break;
        case "prompt":valid(typeof v==="string"&&v.length<=1600&&!/[\x00-\x08\x0b-\x1f]/.test(v.replace(/[\r\n]/g,"")));break;
        case "prices":valid(typeof v==="string"&&v.length<100);rates(v);break;
        case "slot":valid(typeof v==="string"&&(module==="all"?v==="root":connectionSlots(kind).includes(v)));break;
        case "effort":valid(efforts.includes(v as ModelEffort));break;
        case "merge":valid(kind==="growth"&&typeof v==="boolean");break;
        case "observe":case "relay":valid(kind==="social"&&typeof v==="boolean");break;
        default:valid(["cache","enabled"].includes(k)&&typeof v==="boolean");
      }
    }
  }
  for(const kind of kinds)for(const actor of ["",...Object.keys(people)]){
    const {start=0,end=24}=resolve(p,kind,actor).value;
    valid(start<end);
  }
  return p;
}
export const policyKey="shoujo.model.policy.v1";
export function loadPolicy():Policy{
  const text=typeof window==="undefined"?null:window.localStorage.getItem(policyKey);
  return text===null?{version:1,rules:{}}:parsePolicy(text);
}
