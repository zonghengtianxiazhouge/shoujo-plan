import { DAY_MS } from "../core/clock.ts";
import { weekDay } from "./places.ts";
import { MINUTE } from "./types.ts";
import type { Actor, LifeConfig, Person, Plan, Weekly } from "./types.ts";

export const planKey = (day: number, id: string): string => `${day}:${id}`;
export const dayNumber = (at: number): number => Math.floor(at / DAY_MS);

export function occurrence(person: Person, day: number, base: Weekly): (Plan & { entry: Weekly }) | null {
  if (!base.days.includes(weekDay(day))) return null;
  const key = planKey(day, base.id);
  const replacement = person.overrides[key];
  if (replacement === null || (base.onNotice && !replacement)) return null;
  const entry = replacement ? { ...base, ...replacement } : base;
  const start = day * DAY_MS + entry.start * MINUTE;
  return { key, id: base.id, entry, start, end: start + entry.window * MINUTE, lead: start - (entry.lead ?? 0) * MINUTE };
}

export function plansNear(actor: Actor, person: Person, at: number) {
  const day = dayNumber(at);
  return [day - 1, day, day + 1].flatMap((d) => actor.weekly.flatMap((entry) => {
    if (d < 0) return [];
    const plan = occurrence(person, d, entry);
    return plan ? [plan] : [];
  }));
}

export function nextCalendar(actor: Actor, person: Person, now: number): number {
  let next = (dayNumber(now) + 1) * DAY_MS;
  for (const p of plansNear(actor, person, now)) {
    for (const at of [p.lead, p.start, p.end]) if (at > now &&
      (!person.plans[p.key] || (p.entry.context && person.plans[p.key] !== "canceled"))) next = Math.min(next, at);
  }
  return next;
}

export function applyStatus(config: LifeConfig, person: Person, id: string, now: number, source: string,
  until = config.states[id]!.minutes === undefined ? null : now + config.states[id]!.minutes! * MINUTE): void {
  const existing = person.statuses[id];
  if (existing && (existing.until === null || (until !== null && existing.until >= until))) return;
  const exclusions = config.states[id]!.excludes ?? [];
  for (const key of Object.keys(person.statuses)) {
    if (exclusions.includes(key) || config.states[key]?.excludes?.includes(id)) delete person.statuses[key];
  }
  person.statuses[id] = { from: existing?.from ?? now, until, source };
}
