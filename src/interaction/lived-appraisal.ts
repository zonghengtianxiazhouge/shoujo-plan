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

export const rSeriesAppraisalEdition="r-series-appraisal.v2";
export const assessedEvent="r-series.event-assessed";
export const appraisalStart="r-series.appraisal-start";
type Experience = Readonly<{ magnitude:number;valence:-1|0|1 }>;
export type ExperienceRules = Readonly<Record<string,Experience>>;

export function appraisalIdentity(lineage:string,actor:string,sourceId:string,stream:"inbound"|"experience") {
  return JSON.stringify([lineage,actor,sourceId,stream]);
}

function experienceKey(s:InteractionState,story:StoryState,rules:ExperienceRules,o:Observation) {
  return o.channel==="experienced" && o.fact && o.at>=s.since && Object.hasOwn(rules,o.tag) &&
    story.facts[Number(o.fact.slice(2))]?.actors.includes(o.observer) ? appraisalIdentity(s.timeline,o.observer,o.fact,"experience") : null;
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
  const done=new Set(story.observations.slice(0,first).map(o=>experienceKey(s,story,rules,o)).filter(Boolean));
  const counts=new Map<string,number>();
  for (const o of story.observations.slice(0,first)) counts.set(o.observer,(counts.get(o.observer)??0)+1);
  for (const o of story.observations.slice(first)) {
    const index=counts.get(o.observer)??0;
    counts.set(o.observer,index+1);
    const key=experienceKey(s,story,rules,o);
    if (!key || o.at>ctx.nowMs || done.has(key)) continue;
    done.add(key);
    const p=lifeActor(ctx,o.observer);
    const goals=activeGoalLabels(life,config,ctx,o.observer);
    const related=life.personal?.[o.observer]?.goals.find(g=>goals.includes(g.label)&&g.claims?.includes(o.tag));
    const subject={sensitive:p.traits.approval??48,selfReliant:p.traits.resolve??50,
      goalRelevance:related?((p.traits.responsible??50)-50)*.26:0};
    ctx.note(assessedEvent,json({version:1,key,stream:"experience",actor:o.observer,learnedAt:o.at,appliedAt:ctx.nowMs,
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
    return [{ref:m.ref,feeling:felt>0 ? "当时觉得这件事不错" : felt<0 ? "当时觉得这件事不顺心" : "当时没有明显好恶"}];
  });
}

export function assertAssessmentNotes(s:InteractionState, story:StoryState, rules:ExperienceRules,
  journal:EngineSnapshot["journal"]) {
  const fail=():never=>{throw Error("本人评价与已入账证据不一致");};
  const starts=journal.filter(h=>h.kind==="note" && h.id===appraisalStart);
  const start=starts[0];
  if (starts.length!==1 || start?.atMs!==s.since) fail();
  const cursor=row(start!.payload,"observationCursor","本人评价开始位置").observationCursor;
  if (typeof cursor!=="number" || !Number.isInteger(cursor) || cursor<0 || cursor>story.nextObservation ||
      story.observations.slice(0,cursor).some(o=>o.at>s.since)) return fail();
  const roots=new Set<string>(), expected=new Map<string,Observation>();
  for (const o of story.observations) {
    const key=experienceKey(s,story,rules,o);
    if(!key || roots.has(key)) continue;
    roots.add(key);
    if(o.order>=cursor) expected.set(key,o);
  }
  const known:Record<string,Observation[]>=Object.fromEntries(Object.keys(s.memories).map(actor=>[actor,[]]));
  for (const o of story.observations) known[o.observer]?.push(o);
  const used=new Set<string>(), heard=new Set<string>();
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
      if (!o || expected.get(n.key)!==o || n.source!=="experienced" || o.at!==n.learnedAt ||
        ![p.sensitive,p.selfReliant,p.goalRelevance].every(Number.isFinite)) {fail();continue;}
      const v=evaluateExperience(rules[o.tag]!,{sensitive:Number(p.sensitive),selfReliant:Number(p.selfReliant),goalRelevance:Number(p.goalRelevance)});
      if (v.desirability!==n.desirability || v.importance!==n.importance) fail();
      expected.delete(n.key);
    } else fail();
  }
  if (expected.size || Object.values(s.turns).some(t=>t.receipt && !heard.has(t.id))) fail();
}
