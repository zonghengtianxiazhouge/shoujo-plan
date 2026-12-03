import { addTime, integer, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { Registrations, SimulationContext } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { ancestors } from "../life/places.ts";
import { lifeEnvironment, wakeLifePlaceChange } from "../life/runtime.ts";
import { MINUTE } from "../life/types.ts";
import type { Environment, LifeConfig, PassageOverride } from "../life/types.ts";
import { row } from "../story/schema.ts";
import { closed, COMMIT, id, ref } from "./protocol.ts";

export type PassageRules = { places: readonly string[]; durations: readonly number[] };
export const PASSAGE_EXPIRY = "divine.passage-expire";
const TIMER_NOTE = "divine.passage-timer";
const ENV = "life.environment";

function parse(life: LifeConfig, rules: PassageRules | undefined, raw: Json) {
  const d = row(raw, "op place closed durationMinutes", "临时通行");
  const place = ref(d.place, life.places);
  if (d.op !== "passage" || !rules?.places.includes(place) ||
      ancestors(life, place).some(p => life.places[p]!.access !== undefined || life.places[p]!.category === "home"))
    throw new Error("只能干预登记过的公共地点");
  const duration = integer(d.durationMinutes, "通行时长", 1);
  if (!rules.durations.includes(duration)) throw new Error("未登记的通行时长");
  return { place, duration, closed: closed(d.closed) };
}

/** Called only inside the shared, capability-checked divine commit transaction.
 * Time windows are half-open. The base calendar and ordinary closure list are never rewritten. */
export function applyPassage(ctx: SimulationContext, life: LifeConfig, rules: PassageRules | undefined, raw: Json): string {
  const cmd = parse(life, rules, raw);
  const until = addTime(ctx.nowMs, cmd.duration * MINUTE);
  const env = lifeEnvironment(ctx);
  const old = env.passages?.[cmd.place];
  if (old) ctx.cancelEvent(old.sequence);
  const sequence = ctx.scheduleAt(until, PASSAGE_EXPIRY, cmd.place);
  const entry = { closed: cmd.closed, start: ctx.nowMs, until, sequence };
  (env.passages ??= {})[cmd.place] = entry;
  ctx.setAttribute(ENV, env);
  ctx.note(TIMER_NOTE, { place: cmd.place, ...entry });
  wakeLifePlaceChange(ctx, life, cmd.place);
  return cmd.place;
}

/** Install alongside the P5 handlers, before sealing the registry. The callback
 * signals the existing story environment dependency, without manufacturing a new intervention. */
export function installPassage(r: Registrations, resolveLife: (ctx: SimulationContext) => LifeConfig,
  onExpired?: (ctx: SimulationContext, place: string) => void) {
  r.registerEvent({ id: PASSAGE_EXPIRY, handle(ctx, raw) {
    const place = id(raw);
    const env = lifeEnvironment(ctx);
    if (env.passages?.[place]?.until !== ctx.nowMs) throw new Error("通行到期事件不匹配");
    delete env.passages[place];
    if (!Object.keys(env.passages).length) delete env.passages;
    ctx.setAttribute(ENV, env);
    wakeLifePlaceChange(ctx, resolveLife(ctx), place);
    onExpired?.(ctx, place);
  } });
}

/** Cross-check accepted P5 operations with their timed state, historic expiries and the actual scheduler.
 * Removing both the pending event AND its live override must not silently erase an accepted change to access. */
export function validatePassageRestore(snapshot: EngineSnapshot, life: LifeConfig, rules?: PassageRules): void {
  const fail = (): never => { throw new Error("存档通行记录、期限与待办不一致"); };
  const active = new Map<string, PassageOverride>();
  const notes: { at: number; raw: Json }[] = [];
  for (const entry of snapshot.journal) {
    if (entry.kind === "note") {
      if (entry.id === TIMER_NOTE) notes.push({ at: entry.atMs, raw: entry.payload });
      continue;
    }
    if (entry.kind === "behavior" && entry.id === COMMIT) {
      const plan = (entry.payload as { plan?: { operations?: Json[] } })?.plan;
      for (const op of plan?.operations ?? []) {
        if ((op as { op?: string })?.op !== "passage") continue;
        const cmd = parse(life, rules, op), note = notes.shift();
        if (!note || note.at !== entry.atMs) return fail();
        const sequence = integer((note.raw as { sequence?: number })?.sequence, "通行到期序号");
        const expected = { closed: cmd.closed, start: entry.atMs, until: addTime(entry.atMs, cmd.duration * MINUTE), sequence };
        if (!sameJson(note.raw, { place: cmd.place, ...expected })) fail();
        active.set(cmd.place, expected);
      }
    } else if (entry.kind === "event" && entry.id === PASSAGE_EXPIRY) {
      const place = id(entry.payload);
      if (active.get(place)?.until !== entry.atMs) fail();
      active.delete(place);
    }
    if (notes.length) fail();
  }
  if (notes.length) fail();
  const stored = (snapshot.world.attributes[ENV] as Environment).passages;
  if (!sameJson(stored, active.size ? Object.fromEntries(active) : undefined)) fail();
  const timers = snapshot.world.events.filter(e => e.id === PASSAGE_EXPIRY);
  if (timers.length !== active.size) fail();
  const found = new Set<string>();
  for (const timer of timers) {
    const place = id(timer.payload), v = active.get(place);
    if (!v || found.has(place) || v.until !== timer.atMs || v.sequence !== timer.sequence || v.until < snapshot.world.nowMs) fail();
    found.add(place);
  }
}
