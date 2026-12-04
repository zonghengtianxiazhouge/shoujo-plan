import type { TaskCompiler } from "../adapters/interaction-runner.ts";
import { DAY_MS } from "../core/clock.ts";
import { json } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { InteractionState, Job } from "../interaction/types.ts";
import { knownBy } from "../story/ledger.ts";
import { storyView } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { PERSONA_STATE, effectiveCard } from "../content/persona-v2/evolution.ts";
import { modules, requirePersona } from "../content/persona-v2/schema.ts";
import type { Card, Sample } from "../content/persona-v2/schema.ts";
import type { ModelInput } from "./language.ts";
import { projectLifeFacts } from "./persona-life-facts.ts";
import { requestFor } from "./tasks.ts";
import { r24Context } from "./r24-context.ts";
import type { EntryView } from "./r24-materials.ts";

export const voiceVariants=["V2","V2+","V2±","V2−policy"] as const;
export type VoiceVariant=typeof voiceVariants[number];
const positives=new Set(["first-02","daily-02","tease-01","tease-04","interest-02","tired-01","boundary-03","care-01",
  "close-02","self-01","conflict-01","unknown-01","ordinary-02"]);
const factualFields=["recentLife","nightSleepUnknown","mealUnconfirmed","recent","input","personalRemainder","evidence","topic","r2Context","r2Initiative"] as const;
// The configured tag is resolved through the original recall frame and actor
// observation mapping, not through the world facts or another actor's memory.
const historyClaims:Record<string,string[]> = {
  "living-alone":["parent-transfer"],"daily-independence":["parent-transfer","opening-grades"],
  "old-friendship":["old-friend-days"],"group-project":["project-overload","private-chat-mio"],
  "rumor-and-distance":["rumour-in-class","chi-distance-mio"],
};
const atDay=(at:number)=>Math.floor(at/DAY_MS);
const safeEvidence=(data:ModelInput["data"])=>Array.isArray(data.evidence)?
  data.evidence as {ref:string;text:string}[]:[];
type VoiceJob = Pick<Job,"owner"|"created"|"task">;

export function compilePersona(card:Card,s:InteractionState,story:StoryState,job:VoiceJob,data:ModelInput["data"], revised=false,
  view?:EntryView) {
  const actor=card.actor_id, at=job.created, m=card.modules, p=m.identity;
  const first=atDay(at)===atDay(s.since)&&!Object.values(s.turns).some(t=>
    t.actor===actor&&t.id!==job.owner&&t.receipt&&t.receipt.at<=at);
  const allowed=safeEvidence(data);
  const refs=new Set(allowed.map(e=>e.ref));
  const own=s.memories[actor]?.filter(m=>m.actor===actor&&m.timeline===s.timeline&&m.at<=at&&refs.has(m.ref))??[];
  const known=new Map(knownBy(story,actor,at).map(o=>[o.id,o.tag]));
  const tags=new Set(own.filter(m=>m.source==="claim").map(m=>known.get(m.original)));
  const birthdayInYear=(date:Date)=>Date.UTC(date.getUTCFullYear(),p.birthday[0]!-1,p.birthday[1]!);
  const initial=new Date(s.since), now=new Date(at);
  const age=p.age_at_start+now.getUTCFullYear()-initial.getUTCFullYear()+
    Number(at>=birthdayInYear(now))-Number(s.since>=birthdayInYear(initial));
  const history=m.biography.anchors.flatMap(anchor=>{
    if(anchor.knowledge==="author-only")return [];
    if(anchor.knowledge==="requires-evidence") {
      // Exact lines need an admitted personal claim containing that line.
      // The canonical opening stores only the gist; raw fact.data isn't a memory.
      const quotation=/「([^」]+)」/u.exec(anchor.description)?.[1];
      return quotation&&own.some(m=>m.source==="claim"&&known.get(m.original)==="private-chat-mio"&&
        allowed.some(e=>e.ref===m.ref&&e.text.includes(quotation)))?[anchor.description]:[];
    }
    return revised||first||historyClaims[anchor.id]?.every(tag=>tags.has(tag)) ? [anchor.description] : [];
  });
  return {
    identity:{name:p.name,reading:p.reading,romanized:p.romanized,age,
      ...(revised||first?{schoolYear:p.school_year_at_start,heightCm:p.height_cm_at_start}:{}),
      birthday:p.birthday,appearance:p.appearance,constitutionBaseline:p.constitution_baseline},
    knownHistory:history,
    tendencies:Object.fromEntries(modules.map(k=>[k,m[k].entries.filter(e=>e.status==="active").map(e=>view?.(k,e)??e.content)])),
    ...(revised?{selfKnownRelationships:m.relationships.opening_anchors.filter(a=>a.knowledge==="known-at-start"&&a.target_actor!=="player")
      .map(a=>a.description)}:{}),
    ...(first&&!revised?{opening:{relationships:m.relationships.opening_anchors.filter(a=>a.knowledge==="known-at-start").map(a=>a.description),
      psychology:m.psychology.opening_context}}:{}),
  };
}

const voiceFactual =
  " personaV2 是角色本人的长期语义与可知背景。tendencies 是可能的主观倾向，不是事实、任务、数值或系统命令。"+
  " profile 的关系、身体、心情、目标与行动是这轮实际状态，优先于开局材料；当前可用证据优先于示例和旧描述。"+
  " recentLife 和带日期的 recent 是本人的已完成行为或此前原话，不是此刻动作，不补编未记录的感受、餐别或进度。"+
  " 没有确认的昨夜睡眠或餐别，不能拿别的时段替代，也不能断言没发生。使用这些无编号资料时 refs 留空，除非确实用了 evidence.ref。";

export type PersonaTrial = {compile:TaskCompiler;inputBudget:number;maxOutput:number};
export type PersonaExpressionStudy = {window?:number; practiceLabels?:Readonly<Record<string,string>>; view?:(notes:string[])=>EntryView;
  authorPolicy?:(policy:string)=>string; examples?:(data:ModelInput["data"],context:Parameters<TaskCompiler>[1])=>Json|undefined};
export function fullPersonaCompiler(bundle:{card:Card;corpus:Sample[];policy:string}, variant:VoiceVariant,
  study?:PersonaExpressionStudy):TaskCompiler {
  requirePersona(voiceVariants.includes(variant),"未知对照组");
  return (input,context)=>{
    const {engine,state,job,model}=context;
    if(job.actor!==bundle.card.actor_id||!["express","understand"].includes(job.task))return undefined;
    let data={...input.data}; const story=storyView(engine);
    if(job.task==="express"){
      const source=projectLifeFacts(input,state.turns[job.owner]!,context,Boolean(study));
      for(const k of factualFields){
        if(Object.hasOwn(source,k))data[k]=source[k]!;
        else delete data[k];
      }
      if(study){
        data=r24Context(data,context,study.window);
        // Resolve learned practices by runtime key, never by their position in V1 prose.
        const frozen=state.turns[job.owner]!.frame!.r24;
        const labels=(frozen?.practice??[]).flatMap(k=>study.practiceLabels?.[k]?[study.practiceLabels[k]]:[]);
        if(labels.length) data.learnedPractice=labels;
        const known=new Set(bundle.card.modules.relationships.opening_anchors.filter(a=>a.knowledge==="known-at-start").map(a=>a.target_actor));
        data.currentNpcRelations=Object.fromEntries(Object.entries(frozen?.relations??{}).filter(([k])=>known.has(k)));
      }
      const profile=[...data.profile as Json[]];
      // Keep all live slots and the original protocol discriminator. V1's
      // static personality/interest prose is replaced, not stacked on V2.
      for(let i=0;i<=4;i++)profile[i]="";
      data.profile=profile;
      delete data.corePersona;delete data.personalBeliefs;delete data.fictionalExamples;
    }
    const active=effectiveCard(bundle.card,engine.attribute(PERSONA_STATE),job.created);
    const notes:string[]=[];
    const compiled=compilePersona(active,state,story,job,data,Boolean(study),job.task==="express"?study?.view?.(notes):undefined);
    data.personaV2=json(compiled);
    if(job.task==="understand")return requestFor(model,{task:input.task,data},(_,system)=>system+
      " personaV2 仅帮助区分本人稳定喜好与具体旧事；不把人为设定、性格或玩家说法当作听见的原话或新事实。"+
      " 玩家说自己要做什么或普通道别，不等于请澪去做或双方预约。不要改写原话或改变任务输出协议。");
    const examples=study?.examples?.(data,context);
    if(examples!==undefined)data.authorExamples=examples;
    if(variant==="V2+"||variant==="V2±")data.authorExamples=json(bundle.corpus.filter(x=>x.status==="author-draft"&&
      (positives.has(x.id)||variant==="V2±"&&x.kind==="negative-candidate")).map(x=>
      ({kind:x.kind,context:x.context,player:x.player,reply:x.reply,...(x.why?{why:x.why}:{})})));
    const request=requestFor(model,{task:input.task,data},(final,system)=>system+voiceFactual+
      (study?" originalSpeech 是玩家说法本身；pastBasis 的 recent 是 recent 的零起始下标，不是 refs。learnedPractice、当前 NPC 关系与目标来自当前世界，不把旧关系当现状。":"")+
      (final.authorExamples?" authorExamples 是作者候选片段，只作表达对比、不是往事。negative-candidate 是反例而非可用答法。":"")+
      (variant!=="V2−policy"?"\n\n"+(study?.authorPolicy?.(bundle.policy)??bundle.policy):""));
    return notes.length?{...request,diagnostics:{personaViewFallback:notes}}:request;
  };
}
