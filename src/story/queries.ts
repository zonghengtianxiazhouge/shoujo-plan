import { DAY_MS } from "../core/clock.ts";
import type { SimulationContext } from "../core/registry.ts";
import { activityShortage, available, compatible, progress } from "../life/actions.ts";
import { project } from "../life/attributes.ts";
import { dayNumber, occurrence, plansNear } from "../life/calendar.ts";
import { ancestors, conditions, departure as leaveBy, location, matches, open, ordinaryPlace, route, weatherAt } from "../life/places.ts";
import { freshActor, lifeActor, lifeEnvironment, lifePeerPlace } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import { MINUTE } from "../life/types.ts";
import type { Appointment, Chain, Query, Slot, StoryState } from "./types.ts";

export type QueryWorld = { life: LifeConfig; ctx: SimulationContext; story: StoryState; chain: Chain };
export const actorDep = (id: string, kind: string, key = "") => `actor:${id}:${kind}${key ? `:${key}` : ""}`;
export function dependencies(q: Query): string[] {
  switch (q.type) {
    case "time": return [];
    case "fact": return [`fact:${q.tag}`];
    case "known": return [`known:${q.actor}:${q.tag}`];
    case "relation": return [`relation:${q.actor}:${q.other}`];
    case "weather": case "open": return ["environment"];
    case "reachable": case "present": return ["environment", actorDep(q.actor, "place")];
    case "free": return [actorDep(q.actor, "busy"), actorDep(q.actor, "schedule"), "appointment"];
    default: return [actorDep(q.actor, q.type, q.key)];
  }
}
const overlap = (a: number, b: number, c: number, d: number) => a < d && c < b;
export function availability(w: QueryWorld, actor: string, action: string, start: number, end: number) {
  const { life, ctx, story, chain } = w;
  const person = lifeActor(ctx, actor);
  const proposed = life.actions[action]!;
  let cost = 0;
  const reasons: string[] = [];
  let hard = false;
  for (const other of person.active) {
    const until = other.segmentStart - other.elapsed + other.duration;
    if (other.origin === chain.id || !overlap(start, end, ctx.nowMs, until) || compatible(proposed, life.actions[other.id]!)) continue;
    const rule = life.actions[other.id]!.interrupt;
    if (rule === false || progress(other, ctx.nowMs) + (start - ctx.nowMs) < (rule?.minMinutes ?? 0) * MINUTE) hard = true;
    else cost += (rule?.commitment ?? 0) + (other.plan ? 15 : 8);
    reasons.push(`active:${actor}:${other.id}`);
  }
  // A previous-day schedule (including an override) can extend past midnight.
  for (let d = Math.max(0, dayNumber(start) - 1); d <= dayNumber(end - 1); d++) {
    for (const entry of life.actors[actor]!.weekly) {
      const p = occurrence(person, d, entry);
      if (p && (!person.plans[p.key] || ["on-time","late"].includes(person.plans[p.key]!)) &&
          overlap(start, end, p.start, p.end) && !compatible(proposed, life.actions[p.entry.action]!)) {
        cost += p.entry.weight * (p.entry.important ? 1 : .45);
        reasons.push(`schedule:${actor}:${p.id}`);
      }
    }
  }
  for (const other of Object.values(story.active)) {
    const slot = other.slot;
    if (!slot || other.id === chain.id || !slot.actors.includes(actor) || slot.absent?.includes(actor) || other.frozenAt !== null) continue;
    const travelConflict = slot.depart < slot.start && overlap(start, end, slot.depart, slot.start) &&
      !compatible(proposed, life.actions[life.travelAction]!);
    const visitConflict = overlap(start, end, slot.start, slot.end) && !compatible(proposed, life.actions[slot.action]!);
    if (!travelConflict && !visitConflict) continue;
    if (slot.stage === "actual") hard = true;
    else cost += 30;
    reasons.push(`appointment:${actor}:${slot.stage}`);
  }
  return { cost, reasons, hard };
}
export function queryValue(w: QueryWorld, q: Query): { ok: boolean; value: number | null; evidence: string | null } {
  const { life, ctx, story, chain } = w;
  const person = () => lifeActor(ctx, "actor" in q ? q.actor : "");
  const at = ctx.nowMs;
  let value: number | null = null;
  let truth = false;
  let evidence: string | null = null;
  switch (q.type) {
    case "time": truth = at >= chain.windowOrigin + q.minute * MINUTE; break;
    case "resource": value = availableResource(w, q.actor, q.key); break;
    case "attribute": value = project(life, person(), at).attributes[q.key]!; break;
    case "trait": value = person().traits[q.key]!; break;
    case "relation": value = story.relationships[q.actor]?.[q.other] ?? 0; break;
    case "weather": truth = weatherAt(life, lifeEnvironment(ctx), q.place) === q.value; break;
    case "open": truth = open(life, lifeEnvironment(ctx), q.place, at); break;
    case "reachable": {
      const here = location(person());
      truth = here !== null && open(life, lifeEnvironment(ctx), q.place, at, q.actor) &&
        route(life, lifeEnvironment(ctx), here, q.place, at, q.actor) !== null;
      break;
    }
    case "present": {
      const here = location(person());
      truth = here !== null && matches(life, here, q.place); break;
    }
    case "state": truth = Boolean(person().statuses[q.key]); break;
    case "fact": {
      const f = [...story.facts].reverse().find((f) => f.tag === q.tag && f.at <= at && (!q.withinChain || f.chain === chain.id));
      evidence = f?.id ?? null; truth = f !== undefined; break;
    }
    case "known": {
      const o = story.observations.slice().reverse().find((item) => item.observer === q.actor && item.tag === q.tag && item.at <= at);
      truth = o !== undefined; evidence = o?.fact ?? null; break;
    }
    case "free": {
      const start = chain.windowOrigin + q.minute * MINUTE;
      const slot = availability(w, q.actor, q.action, start, start + q.duration * MINUTE);
      truth = !slot.hard && slot.cost === 0; break;
    }
  }
  if ("op" in q) truth = q.op === "gte" ? value! >= q.value : q.op === "lte" ? value! <= q.value : value === q.value;
  return { ok: truth, value, evidence };
}

export function availableResource(w: QueryWorld, actor: string, key: string): number {
  return available({ person: freshActor(w.ctx, actor) }, key);
}

export function chooseSlot(w: QueryWorld, offer: Appointment, departure = w.ctx.nowMs): { slot: Slot | null; reason: string[] } {
  const { chain, life, story, ctx } = w;
  const env = lifeEnvironment(ctx);
  const action = life.actions[offer.action]!;
  const duration = action.minutes * MINUTE;
  const first = Math.max(departure, chain.windowOrigin + offer.earliest * MINUTE);
  const last = Math.min(chain.deadline, chain.windowOrigin + offer.latest * MINUTE) - duration;
  const points = new Set([first, last]);
  const add = (ms: number) => { if (ms >= first && ms <= last) points.add(ms); };
  for (const place of offer.places) for (const site of ancestors(life, place)) {
    const span = life.places[site]!.opens;
    if (span) for (let day = dayNumber(first); day <= dayNumber(last); day++) {
      add(day * DAY_MS + span[0] * MINUTE);
      add(day * DAY_MS + span[1] * MINUTE - duration);
    }
  }
  const people=offer.actors.map(actor=>({actor,p:lifeActor(ctx,actor)}));
  for (const {actor,p} of people) {
    for (const r of p.active) add(r.segmentStart - r.elapsed + r.duration);
    for (let day = dayNumber(first); day <= dayNumber(last); day++) {
      for (const p2 of plansNear(life.actors[actor]!, p, day * DAY_MS)) {
        add(p2.start - duration); add(p2.end);
      }
    }
    for (const other of Object.values(story.active)) if (other.slot?.actors.includes(actor)) {
      add(other.slot.depart - duration); add(other.slot.end);
    }
  }
  let best: Slot | null = null;
  const rejected = new Set<string>();
  for (const place of offer.places) for (const anchor of [...points].sort((a, b) => a - b)) {
    let longest = 0;
    const origins=new Map<string,string>();
    let impossible = false;
    for (const {actor,p} of people) {
      // A currently moving person projects from the destination of that committed move.
      const here = location(p) ?? p.active.find((r) => r.route)?.route?.nodes.at(-1) ?? p.place;
      origins.set(actor,here);
      const path = route(life, env, here, place, Math.max(ctx.nowMs, anchor), actor);
      if (!path) { rejected.add(`route:${actor}`); impossible = true; break; }
      longest = Math.max(longest, path.travelMinutes * MINUTE);
    }
    if (impossible) continue;
    // Both the proposed start and a start after travelling from a boundary are valid candidates.
    for (const start of new Set([Math.max(first, departure + longest, anchor), anchor + longest])) {
      const end = start + duration;
      if(people.some(({actor,p})=>{
        const missing=activityShortage(p,action,start);
        if(missing)rejected.add(`resource:${actor}:${missing}`);
        return !!missing;
      }))continue;
      // People start together. The timetable at the meeting time is not
      // necessarily the one they encounter on their way to the meeting.
      const depart = env.circulation?Math.min(...offer.actors.map(id=>
        leaveBy(life,env,origins.get(id)!,place,start,id))):start-longest;
      if (start > last || depart < departure || !open(life, env, place, end - 1) ||
          conditions(life, env, place, action, start, (id) => (Object.hasOwn(life.ordinary,id)
            ? ordinaryPlace(life,id,start) : lifePeerPlace(life, ctx, id)) === place, offer.action)) {
        rejected.add("window-or-place"); continue;
      }
      if(env.circulation&&offer.actors.some(id=>{
        const path=route(life,env,origins.get(id)!,place,depart,id);
        return !path||depart+path.travelMinutes*MINUTE>start;
      })){
        rejected.add("shared-departure");continue;
      }
      const conflicts = offer.actors.flatMap((actor) => [
        ...((depart < start && !compatible(life.actions[life.travelAction]!, action))
          ? [availability(w, actor, life.travelAction, depart, start)] : []),
        availability(w, actor, offer.action, start, end),
      ]);
      if (conflicts.some((r) => r.hard)) {
        for (const reason of conflicts.flatMap((c) => c.reasons)) rejected.add(reason);
        continue;
      }
      const cost = conflicts.reduce((n, c) => n + c.cost, (start-depart) / MINUTE * life.inertia.travelPerMinute);
      const slot = { start, end, depart, actors: offer.actors, action: offer.action, place, cost, stage: "soft" as const,
        done: [], reason: [...new Set(conflicts.flatMap((c) => c.reasons))], offer, changes: 0 };
      if (!best || cost < best.cost || cost === best.cost && start < best.start) best = slot;
    }
  }
  return { slot: best, reason: best?.reason ?? [...rejected] };
}
