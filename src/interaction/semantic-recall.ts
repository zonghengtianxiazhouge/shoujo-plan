import { identifier,integer,materialFingerprint } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { row } from "../story/schema.ts";
import type { MemoryScope,RememberedSource,authorizedSources } from "./memory-sources.ts";
import { recentDialogue } from "./recent-dialogue.ts";
import type { InteractionOptions,InteractionState,Turn } from "./types.ts";

export const semanticRecallEdition="r4-player-semantic-bge-75c43b0-int8.v1";
export type SemanticMatch=Readonly<{ref:string;cosine:number}>;
export type SemanticPool=Readonly<{cue:string;entries:readonly {ref:string;text:string}[]}>;
export type SemanticHint=Readonly<{actor:string;branch:string;turn:string;at:number;input:string;matches:readonly SemanticMatch[]}>;
export type SemanticUse=Readonly<
  {status:"no_local_result"|"pool_changed"|"no_new_root"}|
  {status:"selected";ref:string;position:number;cosine:number;probeAt:number;input:string}>;

type MemoryIndex=ReturnType<typeof authorizedSources>;
export function dialogueOmit(config:InteractionOptions,s:InteractionState,t:Turn,at:number) {
  const recent=config.rSeriesContext?recentDialogue(s,t.id,at,config.rSeriesContext.recentTurns).exchanges.map(x=>x.turnId):[];
  const occupied=new Set([t.id,...recent]);
  return s.memories[t.actor]!.filter(m=>(m.source==="heard"||m.source==="reply")&&occupied.has(m.original)).map(m=>m.ref);
}

export function semanticInput(index:MemoryIndex,omit:readonly string[],scope:MemoryScope,turn:string,cue:string) {
  const sources=index.items.filter(m=>!omit.includes(m.ref.memory)&&!index.retired(m.ref.memory));
  const entries=sources.map(m=>({ref:m.ref.memory,text:m.utterance ? m.gist ?? "" : m.text})).filter(x=>x.text);
  const refs=new Set(entries.map(x=>x.ref));
  const input=materialFingerprint([semanticRecallEdition,scope.branch,scope.actor,turn,cue,
    entries,sources.filter(m=>refs.has(m.ref.memory)).map(m=>m.roots)]);
  return {input,entries,sources:sources.filter(m=>refs.has(m.ref.memory))};
}

export function readSemanticHint(raw:Json):SemanticHint {
  const o=row(raw,"actor branch turn at input matches","本地语义检索回执");
  if(typeof o.input!=="string"||!/^([a-f0-9]{16})$/u.test(o.input)||!Array.isArray(o.matches)||o.matches.length>3)
    throw Error("本地语义检索回执格式错误");
  const matches=o.matches.map(v=>{
    const m=row(v,"ref cosine","本地语义候选");
    if(typeof m.ref!=="string"||!/^m-\d+$/u.test(m.ref)||typeof m.cosine!=="number"||!Number.isFinite(m.cosine)||
      m.cosine< -1||m.cosine>1)throw Error("本地语义候选或相似度无效");
    return {ref:m.ref,cosine:m.cosine};
  });
  if(new Set(matches.map(m=>m.ref)).size!==matches.length||matches.some((m,i)=>i>0&&m.cosine>matches[i-1]!.cosine))
    throw Error("本地语义候选重复或顺序无效");
  return {actor:identifier(o.actor),branch:identifier(o.branch),turn:identifier(o.turn),at:integer(o.at,"检索取样时点"),input:o.input,matches};
}

export function prepareTarget(raw:Json):{turn:string;hint?:SemanticHint} {
  if(typeof raw==="string")return {turn:identifier(raw)};
  const p=row(raw,"turn hint","表达准备");
  return {turn:identifier(p.turn),hint:readSemanticHint(p.hint!)};
}

// Apply after authorization and the B prefix's root deduplication. The
// encoder proposes ordering, not access, evidence text or a recall success.
export function semanticNeighbor(sources:readonly RememberedSource[],prefix:readonly RememberedSource[],hint:SemanticHint) {
  const roots=new Set(prefix.flatMap(p=>p.roots.map(r=>r.kind+"/"+r.id)));
  return hint.matches.flatMap(m=>{
    const source=sources.find(a=>a.ref.memory===m.ref);
    return source && m.cosine>0 && !source.roots.some(r=>roots.has(r.kind+"/"+r.id))?[{source,cosine:m.cosine}]:[];
  })[0];
}
