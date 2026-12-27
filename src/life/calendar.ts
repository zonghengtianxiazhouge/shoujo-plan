import { DAY_MS } from "../core/clock.ts";
import { weekDay } from "./places.ts";
import { MINUTE } from "./types.ts";
import type { Actor, LifeConfig, Person, Plan, Run, Weekly } from "./types.ts";

export const planKey = (day: number, id: string): string => `${day}:${id}`;
export const dayNumber = (at: number): number => Math.floor(at / DAY_MS);

export function occurrence(person: Person, day: number, base: Weekly, timetable=false): (Plan & { entry: Weekly }) | null {
  if (!base.days.includes(weekDay(day))) return null;
  const key = planKey(day, base.id);
  if(!timetable&&person.skipping?.includes(key))return null;
  const replacement = person.overrides[key];
  if (replacement === null || (base.onNotice && !replacement)) return null;
  const entry = replacement ? { ...base, ...replacement } : base;
  const start = day * DAY_MS + entry.start * MINUTE;
  return { key, id: base.id, entry, start, end: start + entry.window * MINUTE, lead: start - (entry.lead ?? 0) * MINUTE };
}

export function plansNear(actor: Actor, person: Person, at: number, timetable=false) {
  const day = dayNumber(at);
  return [day - 1, day, day + 1].flatMap((d) => actor.weekly.flatMap((entry) => {
    if (d < 0) return [];
    const plan = occurrence(person, d, entry, timetable);
    return plan ? [plan] : [];
  }));
}

type Slot=ReturnType<typeof plansNear>[number];

// A shortened, moved or canceled period must not leave freestanding
// bells behind. Only whole breaks strictly inside the *current* window.
export function pauses(p: Slot,edition?:string) {
  const rule=p.entry.intervals;
  if(!rule||rule.edition!==edition||!p.entry.untilEnd)return [];
  const date=dayNumber(p.start)*DAY_MS;
  return rule.breaks.map(([a,b])=>({start:date+a*MINUTE,end:date+b*MINUTE}))
    .filter(b=>p.start<b.start&&b.end<p.end);
}

export function pending(slots:Slot[],person:Person,now:number,edition?:string){
  const ready: (Slot & {resume?:Run})[]=[];
  for(const slot of slots){
    if(now>=slot.end||slot.entry.minimumEnergy!==undefined&&!(person.attributes.energy!>=slot.entry.minimumEnergy))continue;
    const resume=person.suspended.find(r=>r.returnAt!==undefined&&r.plan===slot.key);
    if(person.plans[slot.key]&&!resume)continue;
    const pause=pauses(slot,edition).find(b=>b.start<=now&&now<b.end);
    // A late arrival during recess waits too. Attendance is recorded
    // against the original start, not this new departure target.
    const bell=pause?.end??resume?.returnAt;
    ready.push(bell===undefined?slot:{...slot,start:bell,lead:bell,...(resume?{resume}:{})});
  }
  return ready;
}

export function nextCalendar(actor: Actor, person: Person, now: number, edition?:string): number {
  let next = (dayNumber(now) + 1) * DAY_MS;
  for (const p of plansNear(actor, person, now, true)) {
    if(person.skipping?.includes(p.key)){
      if(p.end>now)next=Math.min(next,p.end);
      continue;
    }
    if(p.start<=now&&now<p.end)for(const {start,end} of pauses(p,edition)){
      if(start>now)next=Math.min(next,start);
      else if(end>now)next=Math.min(next,end);
    }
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
