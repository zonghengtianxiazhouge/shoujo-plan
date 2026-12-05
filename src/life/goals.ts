import { DAY_MS } from "../core/clock.ts";
import type { Fact, Person } from "./types.ts";

export type PersonalGoal = {
  key: string; label: string; trait: string; actions: string[]; prepare?: string[];
  daysNeeded: number; deadlineDays: number; reserve?: number; whenShort?: boolean; claims?: string[];
};
export type PracticeRule = { key: string; label: string; actions: string[]; interest?: string };
export type PersonalRules = { opening: {id:string;label:string}[]; traitLabels: Record<string,string>; goals: PersonalGoal[]; practices: PracticeRule[] };
export type ActionProof = { at: number; action: string; serial: number; place: string };
export type Practice = { strength: number; days: ActionProof[] };
export type GoalFocus = { id: string; key: string; steps: string[]; lastDay: number | null };
export type Reflection = { key: string; day: number; ref: string; outlet?:"reflection" };
export type Development = { version: 1; reviewed: number; practice: Record<string, Practice>; focus: GoalFocus | null; reflection: Reflection | null };

export const growthTuning = {
  windowDays: 8, habitDays: 2, interestDays: 4, habitGain: 4, habitFade: 1, interestGain: .5, interestFade: .25,
  quietDays: 4, budgetPressure: 90, reviewAfterDays: 3, switchMargin: 12,
  goalBonus: 8, preparationBonus: 4, habitBonus: .045, reflectionBonus: 16, newGoalsPerDay: 2,
};
export const goalDefinition = (actor: string, key: string) => `intention-${actor}-${key}`;
export const emptyDevelopment = (day: number): Development => ({version:1, reviewed:day, practice:{}, focus:null, reflection:null});
export const proofOf = (f: Fact, at: number): ActionProof => ({at,action:f.action,serial:f.serial,place:f.place});
const dayOf = (at: number) => Math.floor(at / DAY_MS);

export function recordPractice(rules: PersonalRules, d: Development, action: ActionProof) {
  let changed = false;
  for (const rule of rules.practices) {
    if (!rule.actions.includes(action.action)) continue;
    const record = d.practice[rule.key] ??= {strength:0,days:[]};
    if (record.days.at(-1) && dayOf(record.days.at(-1)!.at) === dayOf(action.at)) continue;
    record.days = record.days.filter(p => dayOf(p.at) > dayOf(action.at) - growthTuning.windowDays);
    record.days.push(action);
    changed = true;
  }
  return changed;
}

export type GrowthChange = { key: string; kind: "habit" | "interest"; delta: number; basis: ActionProof[] };
export function reviewPractice(rules: PersonalRules, person: Person, day: number): GrowthChange[] {
  const d = person.development!, t = growthTuning;
  if (day <= d.reviewed) return [];
  const changes: GrowthChange[] = [];
  for (const rule of rules.practices) {
    const p = d.practice[rule.key];
    if (!p) continue;
    // Keep the most recent witness even after a long gap, to explain weakening.
    const last = p.days.at(-1)!;
    const recent = p.days.filter(x => dayOf(x.at) > day - t.windowDays && dayOf(x.at) <= day);
    const yesterday = recent.some(x => dayOf(x.at) === day);
    const quiet = day - dayOf(last.at) >= t.quietDays;
    const bounded = (value: number, delta: number) => Math.max(0,Math.min(100,value + delta)) - value;
    const habit = bounded(p.strength,yesterday && recent.length >= t.habitDays ? t.habitGain : quiet ? -t.habitFade : 0);
    const basis = recent.length ? recent : [last];
    if (habit) {
      p.strength += habit;
      changes.push({key:rule.key,kind:"habit",delta:habit,basis});
    }
    if (rule.interest) {
      const current = person.traits[rule.interest]!;
      const interest = bounded(current,yesterday && recent.length >= t.interestDays ? t.interestGain :
        quiet && habit < 0 ? -t.interestFade : 0);
      if (interest) changes.push({key:rule.interest,kind:"interest",delta:interest,basis});
    }
  }
  d.reviewed = day;
  return changes;
}

export function goalRanking(rules: PersonalRules, p: Person, day: number, currency: string) {
  const d = p.development!;
  return rules.goals.filter(g => !g.reserve || (p.resources[currency] ?? 0) >= g.reserve).map(goal => {
    const practiceDays = new Set(Object.values(d.practice).flatMap(r => r.days)
      .filter(x => dayOf(x.at) > day-growthTuning.windowDays && goal.actions.includes(x.action)).map(x => dayOf(x.at)));
    const pressure = goal.whenShort && (p.resources[currency] ?? 0) < growthTuning.budgetPressure;
    const reflection = d.reflection?.key === goal.key && d.reflection.day === day - 1;
    const score = (p.traits[goal.trait] ?? 0) * .4 + Math.min(4,practiceDays.size)*3 +
      (pressure ? 20 : 0) + (reflection ? growthTuning.reflectionBonus : 0);
    const motive = reflection ? d.reflection?.outlet==="reflection"?"自己回想后的打算":"日记里的打算" :
      pressure ? "手头开支" : practiceDays.size ? "近来亲自做过的事" : "自己的偏好";
    return {goal,score,motive};
  }).sort((a,b) => b.score - a.score);
}

// The caller supplies the P3 instance check. A completed or paused wish stops influencing the next choice immediately.
export function personalBias(rules: PersonalRules | undefined, p: Person, action: string, active?: (id: string) => boolean) {
  if (!rules || !p.development) return 0;
  const d = p.development;
  const habit = Math.max(0,...rules.practices.filter(r => r.actions.includes(action)).map(r => d.practice[r.key]?.strength ?? 0));
  const goal = d.focus && rules.goals.find(g => g.key === d.focus!.key);
  let bias = habit * growthTuning.habitBonus;
  if (goal && d.focus!.steps.length < goal.daysNeeded && (goal.actions.includes(action) || goal.prepare?.includes(action)) && active?.(d.focus!.id))
    bias += goal.actions.includes(action) ? growthTuning.goalBonus : growthTuning.preparationBonus;
  return bias;
}
