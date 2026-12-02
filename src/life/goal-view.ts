import { DAY_MS } from "../core/clock.ts";
import type { Json } from "../core/json.ts";
import type { Chain, NarrativeFact, StoryState } from "../story/types.ts";
import { goalDefinition, growthTuning } from "./goals.ts";
import type { LifeConfig, Person } from "./types.ts";

const object = (v: Json): Record<string,Json> => v && typeof v === "object" && !Array.isArray(v) ? v : {};
export type PersonalView = {
  goals: {id:string;label:string;status:string;motive:string;progress:string;evidence:string[]}[];
  habits: {label:string;strength:number;days:number}[];
  changes: {label:string;at:number;delta:number;evidence:string[]}[];
};
const status = (c: Chain) => ({pending:"进行中",active:"进行中",paused:"暂缓",completed:"达成",failed:"未能完成",expired:"到期",canceled:"放下"})[c.status];

/** Omniscient player/archival read model. Character prompts use their own narrower projection. */
export function personalLifeView(life: LifeConfig, actor: string, person: Person, story: StoryState): PersonalView {
  const view: PersonalView = {goals:[],habits:[],changes:[]};
  const rules = life.personal?.[actor];
  if (!rules) return view;
  const own = new Set([...rules.opening.map(g => g.id),...rules.goals.map(g => goalDefinition(actor,g.key))]);
  const grouped = new Map<string,NarrativeFact[]>();
  const d = person.development;
  for (const f of story.facts) {
    if (f.chain) {
      const list = grouped.get(f.chain);
      if (list) list.push(f); else grouped.set(f.chain,[f]);
    }
    if (!f.actors.includes(actor)) continue;
    const data = object(f.data);
    if (f.tag === "practice-change" && Array.isArray(data.changes)) {
      for (const change of data.changes.map(object)) {
        if (typeof change.key !== "string" || typeof change.delta !== "number") continue;
        const label = rules.traitLabels[change.key] ?? rules.practices.find(r => r.key === change.key)?.label;
        if (label) view.changes.push({label,at:f.at,delta:change.delta,evidence:[f.id]});
      }
    }
    if (f.tag === "traits-settled" && Array.isArray(data.changes)) {
      for (const change of data.changes.map(object)) if (change.actor === actor && typeof change.key === "string" &&
        typeof change.delta === "number" && rules.traitLabels[change.key]) view.changes.push({
        label:rules.traitLabels[change.key]!,at:f.at,delta:change.delta,evidence:[f.id,...f.causes.map(c => c.id)],
      });
    }
  }
  const active = Object.values(story.active).filter(c => own.has(c.definition));
  const archive = Object.values(story.archive).filter(c => own.has(c.definition)).reverse().slice(0,6);
  for (const c of [...active,...archive]) {
    const records = grouped.get(c.id) ?? [], adoption = records.find(f => f.tag === "intention-adopted");
    const template = rules.goals.find(g => c.definition === goalDefinition(actor,g.key));
    const label = template?.label ?? rules.opening.find(g => g.id === c.id)?.label;
    if (!label) continue;
    const steps = records.filter(f => f.tag === "intention-step" || f.tag === "intention-target");
    const evidence = [...new Set([adoption?.id,...steps.map(f => f.id),c.latest].filter((x):x is string => Boolean(x)))];
    const changed = records.some(f => f.tag === "intention-changed");
    view.goals.push({id:c.id,label,status:changed ? "换了打算" : status(c),motive:String(adoption ? object(adoption.data).motive : "开局已有的心愿"),
      progress:template ? `${steps.length} / ${template.daysNeeded} 个不同的日子` : c.status === "completed" ? "已满足生活条件" : "按生活条件结算",evidence});
  }
  if (d) for (const r of rules.practices) {
    const p = d.practice[r.key];
    if (p?.strength) view.habits.push({label:r.label,strength:p.strength,days:p.days.filter(x =>
      Math.floor(x.at/DAY_MS) > d.reviewed - growthTuning.windowDays).length});
  }
  view.changes = view.changes.reverse().slice(0,8);
  return view;
}
