import { sameJson, json } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { Card, Content, Module } from "../content/persona-v2/schema.ts";
import type { ModelInput } from "./language.ts";
import type { TaskCompiler } from "../adapters/interaction-runner.ts";
import { frozenAffect } from "../interaction/context.ts";
import type { PersonaExpressionStudy } from "./full-persona.ts";

type Entry = Card["modules"][Module]["entries"][number];
export type EntryView = (module:Module,entry:Entry)=>Content;
type View = {module:string;id:string;source_entry_revision:number;source_content:Content;A:string;B:string;C:string};
type Dialogue = {id:string;kind:string;relation:string;state:string;topic?:string;turns?:{player:string;reply:string}[]};
export type AuthorMaterials = {views:{entries:View[]};directions:string;corpus:Dialogue[]};
export const r24Variants=["L-A","L-B","L-C","L-D1","L-D2","L-E0","L-E1","L-E2","L-E3","L-E4-fixed","L-E4-match"] as const;
export type R24Variant=typeof r24Variants[number];
const singles=["s01","s04","s08","s10","s14","s19","s23","s25"];
const trajectories=["t01","t02"];
const negatives=["n01","n03","n06","n08","n09","n12"];
// Fixed pool and budget for E4; a match never uses answer text or holdout metadata.
const fixedE4=["s04","s10","s19"];
const topicTags:Record<string,RegExp>={
  问候:/你好|早安|晚安/u, 兴趣:/看书|小说|读书/u, 推理讨论:/推理|凶手|谜底/u, 兴趣深入:/推理|凶手|结局/u,
  玩家自己的动作:/我(?:先|去|要去)/u, 普通分享:/我今天|我刚/u, 共同烦恼:/作业|写题/u, 关心:/水洒|洒了|疼|受伤/u,
  互损:/真笨|笨蛋|好笨/u, 冒犯:/真笨|笨蛋|好笨|没用/u, 边界:/不想说|别这样/u, 自主选择:/听我的|替你决定/u,
};
export function authorStudy(material:AuthorMaterials, arm:R24Variant, window?:number, e3Base?:"L-E1"|"L-E2"):PersonaExpressionStudy {
  const choose=(ids:string[])=>ids.map(id=>{
    const item=material.corpus.find(x=>x.id===id);
    if (!item) throw Error("找不到作者语料："+id);
    return item;
  });
  const selection=arm==="L-E1"?singles:arm==="L-E2"?trajectories:arm==="L-E3"?
    [...(e3Base==="L-E1"?singles:e3Base==="L-E2"?trajectories:(()=>{throw Error("E3 必须登记已筛选基础组");})()),...negatives]:
    arm==="L-E4-fixed"?fixedE4:[];
  const d1=material.directions.split("## D1 正文（唯一允许注入的正文）")[1]?.split("## D2 备用实验")[0]?.trim();
  const d2=material.directions.split("D2 替换正文：")[1]?.split("## 给实现者")[0]?.trim();
  if(!d1||!d2)throw Error("作者规范不完整");
  const study:PersonaExpressionStudy=window===undefined?{}:{window};
  if(arm==="L-B"||arm==="L-C"){
    const entries=new Map(material.views.entries.map(x=>[x.module+"/"+x.id,x]));
    const key=arm==="L-B"?"B":"C";
    study.view=notes=>(module,entry)=>{
      const source=entries.get(module+"/"+entry.id);
      if(!source||source.source_entry_revision!==entry.evolution.revision||!sameJson(source.source_content,entry.content)||
          source.A!==entry.content.description){notes.push(module+"/"+entry.id);return entry.content;}
      return {...entry.content,description:source[key]};
    };
  }
  if(arm==="L-D1")study.authorPolicy=policy=>policy+"\n\n"+d1;
  if(arm==="L-D2")study.authorPolicy=policy=>{
    const lines=policy.split(/\r?\n/u), bullets=lines.flatMap((line,i)=>line.startsWith("- ")?[i]:[]);
    if(bullets.length!==6)throw Error("D2 所依赖的原规范版本不符");
    return [...lines.slice(0,bullets[0]),d2,"",...lines.slice(bullets[2])].join("\n");
  };
  const examples=(data:ModelInput["data"], context:Parameters<TaskCompiler>[1]):Json|undefined=>{
    if(data.outside===true||data.pastOnly===true||data.originalSpeech===null)return undefined;
    if(arm!=="L-E4-match"&&arm!=="L-E4-fixed")return selection.length?json(choose(selection)):undefined;
    const affect=frozenAffect(context.state.turns[context.job.owner]!.frame!.profile);
    const relation=affect.relation==="戒备"?"初识":affect.relation==="熟悉"?"相熟":undefined;
    const state=affect.emotion==="轻松"?"放松":affect.emotion==="低落"?"低落":"平静";
    const input=String(data.originalSpeech);
    const pool=material.corpus.filter(x=>x.kind==="positive-single"&&x.relation===relation);
    const hit=pool.filter(x=>x.topic&&topicTags[x.topic]?.test(input));
    if(!hit.length)return undefined;
    const fixed=choose(fixedE4), len=(x:Dialogue)=>x.turns!.reduce((n,t)=>n+t.player.length+t.reply.length,0);
    const target=fixed.reduce((n,x)=>n+len(x),0);
    const other=pool.filter(x=>!hit.includes(x));
    const candidates=hit.flatMap(x=>other.flatMap((y,i)=>other.slice(i+1).map(z=>[x,y,z])))
      .map(choices=>({choices,delta:Math.abs(choices.reduce((sum,x)=>sum+len(x),0)-target),
        mood:choices.filter(x=>x.state.includes(state)).length}))
      .filter(x=>x.delta<=target*.25)
      .sort((a,b)=>b.mood-a.mood||a.delta-b.delta);
    return candidates.length?json(arm==="L-E4-fixed"?fixed:candidates[0]!.choices):undefined;
  };
  if(selection.length||arm==="L-E4-match")study.examples=examples;
  return study;
}
