import { kinds, shortText } from "../model/language.ts";
import type { Meaning } from "../model/language.ts";
import { row } from "../story/schema.ts";
import { identifier, json } from "../core/json.ts";

export const motives = ["回应","分享","探询","掩饰","回避","沉默"] as const;
export type Motive = typeof motives[number];
export type Emotion = "低落" | "平静" | "轻松";
export type Relation = "戒备" | "试探" | "熟悉";
export type Situation = "闲聊" | "好意" | "分歧" | "主动";
type Status = "draft" | "rejected" | "frozen";
export type LanguageSample = Readonly<{
  id:string; actor:string | null; scene:string; situation:Situation;
  relation:Relation | "任意"; emotion:Emotion | "任意"; motives:readonly Motive[];
  dialogue:string; source:string; status:Status;
  match?:Readonly<{kinds:readonly Meaning["kind"][]; anchors:readonly string[]}>;
}>;
export type CorpusCue = {actor:string; situation:Situation; relation:Relation; emotion:Emotion; motives:readonly Motive[]};

function member<T extends string>(value:unknown, allowed:readonly T[]): T {
  if (!(allowed as readonly unknown[]).includes(value)) throw Error("语料标签无效");
  return value as T;
}

export function readLanguageSamples(input:unknown): LanguageSample[] {
  if (!Array.isArray(input)) throw Error("语言语料应为列表");
  const ids = new Set<string>();
  return input.map(raw=>{
    const x = row(json(raw),"id actor scene situation relation emotion motives dialogue source status match","语言语料");
    const id = identifier(x.id);
    if (ids.has(id)) throw Error("语料编号重复：" + id);
    ids.add(id);
    if (!Array.isArray(x.motives) || !x.motives.length || new Set(x.motives).size !== x.motives.length)
      throw Error("语料意图为空或重复");
    const match = x.match===undefined ? undefined : row(x.match,"kinds anchors","语料场景匹配");
    if (match && (!Array.isArray(match.kinds) || !match.kinds.length || !Array.isArray(match.anchors)))
      throw Error("语料匹配缺少类型或词锚列表");
    const rule = match ? Object.freeze({kinds:Object.freeze((match.kinds as unknown[]).map(k=>member(k,kinds))),
      anchors:Object.freeze((match.anchors as unknown[]).map(a=>shortText(a,32)))}) : undefined;
    return Object.freeze({id,actor:x.actor===null ? null : identifier(x.actor),scene:shortText(x.scene,160),
      situation:member(x.situation,["闲聊","好意","分歧","主动"]),
      relation:member(x.relation,["戒备","试探","熟悉","任意"]),
      emotion:member(x.emotion,["低落","平静","轻松","任意"]),
      motives:Object.freeze(x.motives.map(m=>member(m,motives))), dialogue:shortText(x.dialogue,160),
      source:shortText(x.source,160),status:member(x.status,["draft","rejected","frozen"]),...(rule ? {match:rule} : {})});
  });
}

// Only the manual editor uses this interface. Runtime replies never enter it.
export function editLanguageSamples(samples:readonly LanguageSample[], id:string, action:"draft"|"reject"|"freeze", raw?:unknown) {
  const old = samples.find(s=>s.id===id);
  if (old?.status==="frozen") throw Error("冻结样本不能覆盖；请用新编号另立草稿");
  if (action==="draft") {
    const draft = row(json(raw),"id actor scene situation relation emotion motives dialogue source status match","语言语料草稿");
    return readLanguageSamples([...samples.filter(s=>s.id!==id),{...draft,id,status:"draft"}]);
  }
  if (old?.status!=="draft") throw Error("只可审核草稿");
  return readLanguageSamples(samples.map(s=>s.id===id ? {...s,status:action==="freeze" ? "frozen" : "rejected"} : s));
}

// v1 used soft scene scoring. v2 requires an independently grounded scenario
// before the same ranking may choose any examples.
export function retrieveLanguageSamples(samples:readonly LanguageSample[], cue:CorpusCue, signals?:readonly Meaning[]) {
  return samples.filter(s=>s.status==="frozen" && (s.actor===cue.actor || s.actor===null) &&
      (s.relation==="任意" || s.relation===cue.relation) && (s.emotion==="任意" || s.emotion===cue.emotion) &&
      (signals===undefined || s.situation===cue.situation && s.match && signals.some(m=>
        s.match!.kinds.includes(m.kind) && (!s.match!.anchors.length || s.match!.anchors.some(a=>m.quote.includes(a))))))
    .map(s=>({s, score:(s.actor===cue.actor?2:0) + (s.situation===cue.situation?3:0) +
      (s.relation===cue.relation?2:0)+(s.emotion===cue.emotion?2:0) + 3*s.motives.filter(m=>cue.motives.includes(m)).length}))
    .filter(x=>x.score>2 && x.s.motives.some(m=>cue.motives.includes(m)))
    .sort((a,b)=>b.score-a.score || (a.s.id<b.s.id ? -1 : a.s.id>b.s.id ? 1 : 0))
    .filter(({s},i,all)=>all.findIndex(x=>x.s.dialogue===s.dialogue)===i)
    .slice(0,2).map(x=>x.s);
}
