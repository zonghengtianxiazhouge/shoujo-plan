import { DAY_MS } from "../core/clock.ts";
import type { Json } from "../core/json.ts";
import { compatible, progress } from "../life/actions.ts";
import { sum } from "../life/attributes.ts";
import { dayNumber } from "../life/calendar.ts";
import { conditions, location, matches, open, route } from "../life/places.ts";
import { cancelStoryLife, holdVenue, freshActor, lifeActor, lifeEnvironment, lifePeerPlace, storyLifeAction, storyLifeCommand, storyLifeEffects } from "../life/runtime.ts";
import { MINUTE } from "../life/types.ts";
import type { Effects, Metrics, Person, Route } from "../life/types.ts";
import { addFact, observe } from "./ledger.ts";
import { actorDep, availability, availableResource, chooseSlot } from "./queries.ts";
import type { QueryWorld } from "./queries.ts";
import type { Branch, DeclaredEffect, Definition, NarrativeFact } from "./types.ts";

export type Notify = (deps: readonly string[], cause?: string) => void;

export function fact(w: QueryWorld, tag: string, kind: string, data: Json, importance: number,
  actors: string[] = [], place: string | null = null, proof: string[] = []): NarrativeFact {
  const evidence = [...w.chain.causes, ...proof, ...(w.chain.latest ? [w.chain.latest] : [])];
  const f = addFact(w.story, w.ctx.nowMs, { chain: w.chain.id, tag, kind, importance, actors, place, data,
    causes: [...new Set(evidence)].map((id) => ({ id, reason: id === w.chain.latest ? "previous-step" : "guard-or-trigger" })), related: [] });
  w.chain.latest = f.id;
  w.chain.causes = [];
  w.ctx.note("story.fact", { id: f.id, chain: w.chain.id, tag, kind });
  return f;
}

export function effectsBlocked(w: QueryWorld, effects: DeclaredEffect[]): boolean {
  const available = new Map<string, number>();
  for (const e of effects) if (e.type === "resource") {
    const id = `${e.actor}:${e.key}`;
    const initial = availableResource(w, e.actor, e.key);
    const held = sum(freshActor(w.ctx, e.actor).resources, e.key) - initial;
    const capacity = w.life.inventoryCaps[e.key]! - held;
    const proposed = (available.get(id) ?? initial) + e.delta;
    if (proposed < 0 || e.exact && proposed > capacity) return true;
    const next = Math.min(capacity, proposed);
    available.set(id, next);
  }
  return false;
}

function effects(w: QueryWorld, active: Branch, mark: NarrativeFact, notify: Notify): void {
  const { life, ctx, chain, story } = w;
  for (const e of active.effects) {
    if (e.type === "weather") {
      const env = lifeEnvironment(ctx);
      (env.weather ??= {})[e.place] = e.value;
      ctx.setAttribute("life.environment", env);
      notify(["environment"], mark.id);
    } else if (e.type === "environment") {
      storyLifeCommand(life, ctx, { type: "environment", place: e.place, closed: e.closed });
      notify(["environment"], mark.id);
    } else if (e.type === "schedule") {
      const at = chain.windowOrigin + e.minute * MINUTE;
      storyLifeCommand(life, ctx, { type: "schedule", actor: e.actor, id: e.id, day: dayNumber(at),
        override: e.cancel ? null : { start: Math.floor(at % DAY_MS / MINUTE), window: e.duration, place: e.place } });
      notify([actorDep(e.actor, "schedule")], mark.id);
    } else if (e.type === "relation") {
      const relations = story.relationships[e.actor] ??= {};
      relations[e.other] = Math.max(0, Math.min(100, (relations[e.other] ?? 0) + e.delta));
      notify([`relation:${e.actor}:${e.other}`], mark.id);
    } else {
      const change = { [e.key]: e.delta };
      const effect: Effects = e.type === "resource" ? { resources: change } : e.type === "attribute" ? { attributes: change }
        : e.type === "mood" ? { mood: change } : {};
      storyLifeEffects(life, ctx, e.actor, `story:${mark.id}`, effect, e.type === "lasting" ? change : {});
      notify([actorDep(e.actor, e.type, e.key)], mark.id);
    }
  }
}

export function branchFact(w: QueryWorld, b: Branch, detail: Json, importance: number, notify: Notify): NarrativeFact {
  const mark = fact(w, b.tag, b.on, detail, importance,
    [...new Set([...b.observations.map((o) => o.actor), ...b.effects.flatMap((e) => "actor" in e ? [e.actor] : [])])],
    w.chain.slot?.place ?? null);
  effects(w, b, mark, notify);
  const deps = [`fact:${mark.tag}`];
  for (const rule of b.observations) {
    const place = location(lifeActor(w.ctx, rule.actor));
    if (rule.channel !== "notified" && (!place || !matches(w.life, place, rule.place!))) continue;
    observe(w.story, mark, rule);
    deps.push(`known:${rule.actor}:${rule.tag}`);
  }
  notify(deps, mark.id);
  return mark;
}

export function closeSlot(w: QueryWorld, notify: Notify): void {
  if (!w.chain.slot) return;
  for (const actor of w.chain.slot.actors) cancelStoryLife(w.life, w.ctx, actor, w.chain.id);
  w.chain.slot = null;
  notify(["appointment"], w.chain.latest ?? undefined);
}

export function applyTraits(w: QueryWorld, definition: Definition, cause: NarrativeFact, notify: Notify): void {
  if (definition.size !== "large" || !w.chain.started || w.chain.traitsSettled) return;
  // A person may change only on the path they actually experienced. Nearby or unrelated events do not qualify.
  const eligible = definition.traits.filter(t => t.on === w.chain.status);
  const ancestors = new Set<string>();
  if (eligible.some(t => t.experience)) {
    const pending = cause.causes.map(c => c.id);
    while (pending.length) {
      const id = pending.pop()!;
      if (ancestors.has(id)) continue;
      ancestors.add(id);
      const f = w.story.facts[Number(id.slice(2))]!;
      pending.push(...f.causes.map(c => c.id));
    }
  }
  const proof: string[] = [];
  const changes = eligible.filter(t => {
    if (!t.experience) return true;
    const seen = w.story.observations.find(o => o.observer === t.actor && o.tag === t.experience &&
      o.channel === "experienced" && o.fact && ancestors.has(o.fact) && o.at >= w.chain.origin);
    if (!seen?.fact) return false;
    proof.push(seen.fact);
    return true;
  });
  const inputs = new Map<string, Metrics>();
  for (const t of changes) {
    const row = inputs.get(t.actor) ?? {};
    row[t.key] = sum(row, t.key) + t.delta;
    inputs.set(t.actor, row);
  }
  for (const [actor, traits] of inputs) storyLifeEffects(w.life, w.ctx, actor, `story:${cause.id}`, {}, {}, traits);
  w.chain.traitsSettled = true;
  const mark = fact(w, "traits-settled", "traits", { changes }, 3, [...inputs.keys()],null,proof);
  notify([`fact:${mark.tag}`, ...changes.map((t) => actorDep(t.actor, "trait", t.key))], mark.id);
}

export type SlotResult = { kind: "wait"; at: number } | { kind: "done" | "blocked"; reasons: string[] };

export function perform(w: QueryWorld, until: number, notify: Notify): SlotResult {
  const { life, ctx, chain } = w;
  const slot = chain.slot;
  const now = ctx.nowMs;
  if (!slot) return { kind: "blocked", reasons: ["no-appointment"] };
  const blocked = (reason: string): SlotResult => {
    if (!slot.absent?.length && slot.stage !== "actual" && slot.changes === 0) {
      const later = chooseSlot(w, { ...slot.offer,
        earliest: Math.max(slot.offer.earliest, Math.floor((now - chain.windowOrigin) / MINUTE) + 1) }).slot;
      if (later && later.start > slot.start && later.end <= until) {
        for (const actor of slot.actors) cancelStoryLife(life, ctx, actor, chain.id);
        chain.slot = { ...later, changes: 1, offer: slot.offer,
          ...(slot.commitment ? { commitment: slot.commitment } : {}) };
        const mark = fact(w, "appointment-adjusted", "revised", { reason, old: slot.start, start: later.start }, 3, later.actors, later.place);
        notify(["appointment", `fact:${mark.tag}`], mark.id);
        // This one allowed adjustment may need to depart at this exact instant.
        return { kind: "wait", at: Math.min(until, Math.max(now, later.depart)) };
      }
    }
    return { kind: "blocked", reasons: [reason] };
  };
  if (slot.stage === "actual") {
    if (slot.done.length === slot.actors.length) return { kind: "done", reasons: [] };
    if (slot.actors.some((actor) => !slot.done.includes(actor) &&
        !lifeActor(ctx, actor).active.some((r) => r.id === slot.action && r.origin === chain.id))) return blocked("activity-interrupted");
    return now > slot.end ? blocked("activity-overdue") : { kind: "wait", at: Math.min(until, slot.end + 1) };
  }
  if (now < slot.depart) return { kind: "wait", at: Math.min(until, slot.depart) };
  const env = lifeEnvironment(ctx);
  const action = life.actions[slot.action]!;
  // A due lesson or meal is neither skippable nor retroactively interrupted.
  // Yield to its own life wake before starting an appointment at the same instant.
  const wouldSuspendFinished = (person: Person, next: string) => person.timer?.at === now && person.active.some((run) => {
    const active = life.actions[run.id]!;
    return (env.circulation||active.interrupt && active.interrupt.resume) && progress(run, now) === run.duration &&
      !compatible(active, life.actions[next]!);
  });
  let waitForLife = false;
  if (slot.stage === "soft") {
    const travelling=slot.actors.filter(actor=>!slot.absent?.includes(actor));
    const routes = new Map<string, Route>();
    for (const actor of travelling) {
      const p = lifeActor(ctx, actor);
      const here = location(p);
      const moving = p.active.find(run => run.route);
      if (!here && moving) {
        const arrival = moving.segmentStart - moving.elapsed + moving.duration;
        // An unrelated trip must finish and release the actor before replanning.
        // Here the strict inequality guarantees the extra tick fits before the appointment.
        if (arrival >= now && arrival < slot.start) return { kind: "wait", at: Math.min(until, arrival + 1) };
      }
      if (here === slot.place) continue;
      const r = here && route(life, env, here, slot.place, now, actor);
      if (!r || now + r.travelMinutes * MINUTE > slot.start) return blocked(`travel:${actor}`);
      const reason = storyLifeAction(life, ctx, actor, life.travelAction, chain.id, false, r);
      if (reason) return blocked(`${actor}:${reason}`);
      waitForLife ||= wouldSuspendFinished(p, life.travelAction);
      routes.set(actor, r);
    }
    if (waitForLife) return { kind: "wait", at: now };
    for (const actor of travelling) {
      const path = routes.get(actor);
      if (path) storyLifeAction(life, ctx, actor, life.travelAction, chain.id, true, path, life.appointmentArrivalHold ? slot.start+2 : undefined);
      else if (life.appointmentArrivalHold && now < slot.start) holdVenue(ctx, actor, chain.id, slot.start+2);
    }
    slot.stage = "travel";
    notify(["appointment"]);
  }
  if (now < slot.start) return { kind: "wait", at: Math.min(until, slot.start) };
  const end=now+action.minutes*MINUTE;
  const latestEnd=Math.min(until,chain.deadline,chain.windowOrigin+slot.offer.latest*MINUTE);
  // Preserve the recorded one-tick handoff when it fits. At the very last
  // feasible start, queue behind the arrival at this same instant instead.
  if (now === slot.start && slot.actors.some((actor) => lifeActor(ctx, actor).active.some((r) =>
    r.origin === chain.id && r.route && r.segmentStart - r.elapsed + r.duration === now))) {
    const room=end<latestEnd&&open(life,env,slot.place,end);
    return { kind: "wait", at: room?now+1:now };
  }
  if(slot.absent?.length)return {kind:"blocked",reasons:slot.absent.map(id=>"absent:"+id)};
  if(end>latestEnd)return blocked("appointment-window");
  const venue = conditions(life, env, slot.place, action, now, (id) => lifePeerPlace(life, ctx, id) === slot.place, slot.action);
  if (venue) return blocked(venue);
  for (const actor of slot.actors) {
    const person = lifeActor(ctx, actor);
    if (location(person) !== slot.place) return blocked(`absent:${actor}`);
    const commitments = availability(w, actor, slot.action, now, end);
    if (commitments.hard || commitments.cost > slot.cost + 10)
      return blocked(commitments.reasons[0] ?? "new-conflict");
    const reason = storyLifeAction(life, ctx, actor, slot.action, chain.id);
    if (reason) return blocked(`${actor}:${reason}`);
    waitForLife ||= wouldSuspendFinished(person, slot.action);
  }
  if (waitForLife) return { kind: "wait", at: now };
  for (const actor of slot.actors) storyLifeAction(life, ctx, actor, slot.action, chain.id, true);
  slot.stage = "actual";
  slot.end = end;
  notify(["appointment"]);
  const mark = fact(w, "appointment-started", "activity", { action: slot.action }, 2, slot.actors, slot.place);
  notify([`fact:${mark.tag}`], mark.id);
  return { kind: "wait", at: Math.min(until, slot.end + 1) };
}
