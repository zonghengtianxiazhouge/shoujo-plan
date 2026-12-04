import { json, sameJson } from "../core/json.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { bound } from "../life/attributes.ts";
import { lifeActor } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import type { Evidence } from "../model/language.ts";
import type { Observation, StoryState } from "../story/types.ts";
import { row } from "../story/schema.ts";
import { activeGoalLabels } from "./context.ts";
import type { InteractionOptions, InteractionState } from "./types.ts";

export const rSeriesAppraisalEdition="r-series-appraisal.v1";
export const assessedEvent="r-series.event-assessed";
type Experience = Readonly<{ magnitude:number;valence:-1|0|1 }>;
export type ExperienceRules = Readonly<Record<string,Experience>>;

export function appraisalIdentity(lineage:string,actor:string,sourceId:string,stream:"inbound"|"experience") {
  return JSON.stringify([lineage,actor,sourceId,stream]);
}

// From #59 evaluateLived: all values are on the game's 0–100 scale.
// A subjective evaluation is not a second copy of the activity's effects.
export function evaluateExperience(observed:Experience, subject:{sensitive:number;selfReliant:number;goalRelevance:number}) {
  const importance=bound(observed.magnitude+(subject.sensitive-50)*.18-(subject.selfReliant-50)*.14+subject.goalRelevance);
  return {importance,desirability:importance*observed.valence};
}

export function appraiseExperiences(s:InteractionState,life:LifeConfig,config:InteractionOptions,
  ctx:SimulationContext,story:StoryState,first:number) {
  const rules=config.rSeriesAppraisals;
  if (!rules) return;
  const eligible=(o:Observation)=>o.channel==="experienced" && o.fact && o.at>=s.since && Object.hasOwn(rules,o.tag) &&
    story.facts[Number(o.fact.slice(2))]?.actors.includes(o.observer);
  const key=(o:Observation)=>appraisalIdentity(s.timeline,o.observer,o.fact!,"experience");
  const done=new Set(story.observations.slice(0,first).filter(eligible).map(key));
  const counts=new Map<string,number>();
  for (const o of story.observations.slice(0,first)) counts.set(o.observer,(counts.get(o.observer)??0)+1);
  for (const o of story.observations.slice(first)) {
    const index=counts.get(o.observer)??0;
    counts.set(o.observer,index+1);
    if (!eligible(o) || o.at>ctx.nowMs || done.has(key(o))) continue;
    done.add(key(o));
    const p=lifeActor(ctx,o.observer);
    const goals=activeGoalLabels(life,config,ctx,o.observer);
    const related=life.personal?.[o.observer]?.goals.find(g=>goals.includes(g.label)&&g.claims?.includes(o.tag));
    const subject={sensitive:p.traits.approval??48,selfReliant:p.traits.resolve??50,
      goalRelevance:related?((p.traits.responsible??50)-50)*.26:0};
    ctx.note(assessedEvent,json({version:1,key:key(o),stream:"experience",actor:o.observer,learnedAt:o.at,appliedAt:ctx.nowMs,
      source:"experienced",ref:`k-${index}`,goal:related?.key??null,subject,...evaluateExperience(rules[o.tag]!,subject)}));
  }
}

/** Only annotate an observation which this very task has already recalled.
 * Neither the narration of a hidden event nor a second appraisal is allowed. */
export function experienceCues(s:InteractionState, actor:string, evidence:readonly Evidence[],
  engine:SimulationEngine|undefined, at:number) {
  if (!engine) return [];
  const refs=new Set(evidence.map(e=>e.ref));
  const claims=s.memories[actor]!.filter(m=>m.source==="claim" && refs.has(m.ref) && m.at<=at);
  if (!claims.length) return [];
  const notes=engine.historyBetween(Math.min(...claims.map(m=>m.at)),at,new Set([assessedEvent]));
  const feelings=new Map(notes.flatMap(row=>{
    const n=row.payload as {stream:string;actor:string;ref:string;desirability:number};
    return n.stream==="experience" && n.actor===actor ? [[n.ref,n.desirability] as const] : [];
  }));
  return claims.flatMap(m=>{
    const felt=feelings.get(m.original);
    if (felt===undefined) return [];
    return [{ref:m.ref,feeling:felt>0 ? "自己回想起来有一点高兴" : felt<0 ? "回想起来仍有一点在意" : "当时没有明显好恶"}];
  });
}

export function assertAssessmentNotes(s:InteractionState, story:StoryState, rules:ExperienceRules,
  journal:EngineSnapshot["journal"]) {
  const known:Record<string,Observation[]>=Object.fromEntries(Object.keys(s.memories).map(actor=>[actor,[]]));
  for (const o of story.observations) known[o.observer]?.push(o);
  const used=new Set<string>(), heard=new Set<string>();
  const fail=()=>{throw Error("本人评价与已入账证据不一致");};
  for (const h of journal) {
    if(h.kind!=="note"||h.id!==assessedEvent)continue;
    const n=row(h.payload,"version key stream actor learnedAt appliedAt source ref goal subject importance desirability appraisal moodChange trustChange","本人评价");
    if(n.version!==1 || typeof n.actor!=="string" || typeof n.ref!=="string" || typeof n.key!=="string" ||
      typeof n.learnedAt!=="number" || n.learnedAt>h.atMs || n.appliedAt!==h.atMs || used.has(n.key)) {fail();continue;}
    used.add(n.key);
    if(n.stream==="inbound") {
      const t=s.turns[n.ref], a=t?.receipt?.appraisal;
      if (!a || t.actor!==n.actor || n.key!==appraisalIdentity(s.timeline,n.actor,t.id,"inbound") || a.at!==n.learnedAt ||
        a.at!==h.atMs || a.source!==n.source || t.receipt!.moodChange!==n.moodChange || t.receipt!.trustChange!==n.trustChange ||
        !sameJson(n.appraisal,json(a))) fail();
      heard.add(n.ref);
    } else if(n.stream==="experience") {
      const o=/^k-\d+$/u.test(n.ref) ? known[n.actor]?.[Number(n.ref.slice(2))] : undefined;
      const p=row(n.subject,"sensitive selfReliant goalRelevance","评价时本人状态");
      if (!o?.fact || n.source!=="experienced" || o.channel!=="experienced" || o.at!==n.learnedAt || o.at<s.since ||
        !Object.hasOwn(rules,o.tag) || !story.facts[Number(o.fact.slice(2))]?.actors.includes(n.actor) ||
        n.key!==appraisalIdentity(s.timeline,n.actor,o.fact,"experience") ||
        ![p.sensitive,p.selfReliant,p.goalRelevance].every(Number.isFinite)) {fail();continue;}
      const v=evaluateExperience(rules[o.tag]!,{sensitive:Number(p.sensitive),selfReliant:Number(p.selfReliant),goalRelevance:Number(p.goalRelevance)});
      if (v.desirability!==n.desirability || v.importance!==n.importance) fail();
    } else fail();
  }
  if (Object.values(s.turns).some(t=>t.receipt && !heard.has(t.id))) fail();
}
