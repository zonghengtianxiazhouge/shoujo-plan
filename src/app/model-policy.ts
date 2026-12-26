import { efforts,type ModelEffort } from "../adapters/provider-api.ts";
import { hasPrivateText } from "../core/private-text.ts";
import type { ModelProfileTask } from "../adapters/model-profile.ts";
import type { TaskRequest } from "../model/tasks.ts";

export const people={lead:"澪",chinatsu:"千夏",rina:"莉奈",shiori:"诗织"};
export type Actor=keyof typeof people;
export const slots={root:"本组默认",understand:"理解",express:"表达",daily:"日记",story:"候选故事",plan:"神谕解析",verify:"神谕验证"};
type Definition={slot:ModelProfileTask;label:string;personal:boolean;note:string};
export const modules={
  understand:{slot:"understand",label:"理解",personal:true,note:"青庭联网：只在关键节点核对澪的心态。旧局沿用来话理解。"},
  express:{slot:"express",label:"表达",personal:true,note:"青庭联网：一次人物回应，可翻阅自己的记录。关闭时不生成这段回应。"},
  initiative:{slot:"express",label:"主动交流",personal:true,note:"人物主动向玩家开口。关闭时可保留本地发言或跳过新话题。已经答应的交流照常。"},
  autonomy:{slot:"express",label:"自主生活",personal:true,note:"管理独白、行动和提醒。关闭会一并停止社交与人格修订。同学生活需单独开启。"},
  social:{slot:"express",label:"同学社交",personal:true,note:"同学碰面时可以开口、倾听或回应。关闭后跳过这类交谈。"},
  growth:{slot:"express",label:"人格修订",personal:true,note:"青庭联网：独立周审，按此项选择模型，不与扮演合并。旧学校局仍可合并。关闭保留原稿。"},
  daily:{slot:"daily",label:"日记与整理",personal:true,note:"每晚一起整理日记、记忆摘要、目标和适用的私人回顾。关闭后仍有本机日记。"},
  director:{slot:"story",label:"学校导演",personal:false,note:"学校日结有新机会才判断。须先配置候选故事，否则用本地规则。"},
  story:{slot:"story",label:"故事候选与规划",personal:false,note:"世界日结，提出或调整支线。须先配置候选故事，否则用本地规则。"},
  plan:{slot:"plan",label:"许愿规划",personal:false,note:"按需查证并提案。关闭后仅剩程序可判定的愿望。"},
  verify:{slot:"verify",label:"许愿复核",personal:false,note:"只在需要时核对。关闭后无法由程序确认的方案不执行。"},
} as const satisfies Record<string,Definition>;
export type JobKind=keyof typeof modules;
export const afterOff={
  initiative:"跳过主动开口",director:"不挑选新候选",daily:"只写日记，不另存摘要",
};
export const fixedOff={
  understand:"由程序理解，玩家来话仍须处理。",
  express:"青庭联网时，澪听不到你的话。旧版交流使用本地表达。",
  autonomy:"继续程序生活，不虚构独白；日程和已约事项照常。",
  social:"跳过新的模型互动，没有本地代演；已发生的见闻保留。",
  growth:"不提修订，保留已经取得的人格和记忆；程序不代写。",
  story:"本地日结不追加故事提案，原有事件照常推进。",
  plan:"仅处理本地能解析的愿望，必须检查权限。",
  verify:"只允许程序可确认的方案，不能免除核对。",
};
export const standards:Record<JobKind,string>={
  understand:"只根据实际听见的内容判断意思，区分原话和推测。",
  express:"从本人处境回应玩家，不把猜测当成共同经历。",
  initiative:"想开口时从自己在意的事说起，不替玩家作答。",
  autonomy:"按本人需要、兴趣和眼前状况选择，允许不行动。",
  social:"只扮演本人，按亲耳听到的内容决定回应、旁听或离开。",
  growth:"只在亲历真正改变了日后倾向时提出一处修订，允许不改。",
  daily:"按当天亲历写日记，选有依据的经历整理成摘要。",
  director:"有新依据才考虑跟进，优先延续已发生的事，允许留白。",
  story:"从已有事实和可用规则中选择自然支线，不合适则留白。",
  plan:"核对愿望的对象、数量和条件，按需查证再提案。",
  verify:"逐项独立核对愿望与方案，无法确定时不通过。",
};
export function taskSystem(kind:JobKind,system:string,requirement?:string){
  if(!requirement)return system;
  return "【"+modules[kind].label+" · 系统工作要求】\n"+requirement+
    "\n仅用于本项的取舍、判断标准与表达。不得扩大知情范围、改变事实或授权。以下固定规则、证据和输出协议优先。\n\n"+system;
}
export const kinds=Object.keys(modules) as JobKind[];
export const isWish=(kind:JobKind)=>kind==="plan"||kind==="verify";
export const connectionSlots=(kind:JobKind)=>isWish(kind)?["root","plan","verify"]:["root","understand","express","daily","story"];
export function classify(r:TaskRequest):JobKind{
  if(r.data.mind==="growth")return "growth";
  if(r.data.mind==="peer"||r.data.mind==="notice")return "social";
  if(r.data.mind==="solo")return r.actor==="lead"?"initiative":"autonomy";
  switch(r.task){
    case "daily":case "understand":return r.task;
    case "story":return r.data.director?"director":"story";
    case "express":return r.data.pair?r.social?"social":"autonomy":r.initiative?"initiative":"express";
  }
}
export type Rule={
  enabled:boolean; fallback:"local"|"skip"; slot:keyof typeof slots; model:string; effort:ModelEffort; prompt:string;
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
  add("程序",{enabled:true,fallback:"local",cache:true,merge:true,relay:true,observe:true,slot:modules[kind].slot,effort:"default",prompt:""});
  add("全局",policy.rules.all);
  add("旧任务",legacy);
  if(parent){
    const {slot,model,effort,prompt,input,output,cache,prices}=parent;
    add("随当次选择",Object.fromEntries(Object.entries({slot,model,effort,prompt,input,output,cache,prices}).filter(([,v])=>v!==undefined)));
  }
  add("模块",policy.rules[kind]);
  if(actor&&modules[kind].personal)add("个人",policy.rules[keyOf(kind,actor)]);
  if(!Object.hasOwn(afterOff,kind)){delete value.fallback;delete sources.fallback;}
  return {value,sources};
}
export const bounds={input:[256,1050000],output:[16,32768],start:[0,23],end:[1,24],times:[1,10000],cap:[0,1000000]} as const;
export function rates(text:string){
  const fields=text.trim().split(/[,，\s]+/),prices=fields.map(Number);
  // A nonzero rate must remain nonzero even for one token.
  if(prices.length!==4||prices.some((x,i)=>!Number.isFinite(x)||x<0||x>1e6||
    x/1e6===0&&/[1-9]/.test(fields[i]!.split(/[eE]/,1)[0]!))||/^[,，]|[,，]$|[,，]\s*[,，]/.test(text.trim()))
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
        case "fallback":valid((module==="all"||Object.hasOwn(afterOff,kind))&&(v==="local"||v==="skip"));break;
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
