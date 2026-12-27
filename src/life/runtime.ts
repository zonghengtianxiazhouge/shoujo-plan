import { DAY_MS } from "../core/clock.ts";
import { SimulationEngine } from "../core/engine.ts";
import type { WorldStart } from "../core/engine.ts";
import { addTime, identifier, integer, record, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { SimulationRegistry } from "../core/registry.ts";
import type { AttributeReader, SimulationContext } from "../core/registry.ts";
import type { ScheduledEvent } from "../core/scheduler.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { actionBlock, applyEffects, available, breakPeriod, cancelOrigin, dismissPlan, finishDue, nextAction, progress, reserves, startAction } from "./actions.ts";
import type { ActionWorld } from "./actions.ts";
import { bound, markNeedChecks, nextNeed, project, settle } from "./attributes.ts";
import { applyStatus, dayNumber, nextCalendar, occurrence, pauses, planKey, plansNear } from "./calendar.ts";
import type { Horizon } from "./horizon.ts";
import { decide } from "./decision.ts";
import type { LifeCandidate,LifePreference,Score } from "./decision.ts";
import { assertSupplyOrigins, expireSupplies, MARKET, marketDelivery, nextExpiry, provision, quote, stockUnits, takeFromMarket, transferItem, validateEconomy, validStock } from "./economy.ts";
import { validTravel } from "./network.ts";
import { location, matches, open, ordinaryPlace, weekDay } from "./places.ts";
import { MINUTE, terminalAction,weatherKinds } from "./types.ts";
import type { Actor, Command, Effects, Environment, Fact, LifeConfig, Metrics, Override, Person, Route, Run, Stock } from "./types.ts";

const ENV = "life.environment";
const BOOT = "life.boot";
export const WAKE = "life.wake";
const DECIDE = "life.decide";
export const INPUT = "life.input";
const ENCOUNTER = "life.encounter";
export const DELIVERY = "life.delivery";
export function firstDeliveryAfter(at: number): number {
  const morning = dayNumber(at) * DAY_MS + 6 * 60 * MINUTE;
  return morning > at ? morning : morning + DAY_MS;
}
const actorKey = (id: string) => `life.person.${id}`;
const fromJson = <T>(v: Json) => v as T;
const actorOf = (ctx: Pick<SimulationContext, "getAttribute">, id: string) => fromJson<Person>(ctx.getAttribute(actorKey(id)));
const envOf = (ctx: Pick<SimulationContext,"getAttribute">): Environment => fromJson<Environment>(ctx.getAttribute(ENV));

export type LifeChange =
  | { kind: "actor"; id: string; before: Person; after: Person; facts: Fact[] }
  | { kind: "environment"; place: string; closed: boolean }
  | { kind: "schedule"; actor: string; id: string };
type ObserveLife = (ctx: SimulationContext, change: LifeChange) => void;
/** Short-lived alternatives still compete with needs, routes and commitments. No command or persistent goal. */
export type LifeAlternatives=(read:AttributeReader,world:Readonly<ActionWorld>)=>readonly Score[];
export type LifePlanning=(ctx:SimulationContext,w:ActionWorld,finished:readonly Fact[])=>{
  candidates:readonly LifeCandidate[];
  preference?:LifePreference;
  day?:Horizon;
  after(facts:readonly Fact[]):void;
};
export const lifeActor = actorOf;

// The actor wake may still be queued at this instant. Project its expiring lots
// on the detached attribute value, without writing receipts during a preflight.
export function freshActor(ctx: Pick<SimulationContext, "getAttribute" | "nowMs">, id:string) {
  const p=actorOf(ctx,id);
  expireSupplies(p,ctx.nowMs,()=>{});
  return p;
}
export const lifeEnvironment = envOf;
export { peerPlace as lifePeerPlace };

function initial(actor: Actor, commerce: boolean): Person {
  return {
    lastMs: 0, place: actor.place, attributes: actor.attributes, traits: actor.traits, mood: actor.mood,
    resources: actor.resources, statuses: {}, active: [], suspended: [], nextRun: 0,
    retries: {}, timer: null, triggers: [], opportunities: [], plans: {}, overrides: {}, decision: null, incomeDay: -1,
    ...(commerce ? { supplies: { held: {}, stored: {} }, recent: {} } : {}),
  };
}

const natural = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const metric = (value: unknown, max: number): boolean => typeof value === "number" &&
  Number.isFinite(value) && value >= 0 && value <= max;
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function validPerson(config: LifeConfig, actor: Actor, value: Json, planning=false): boolean {
  if (!object(value)) return false;
  const p = fromJson<Person>(value);
  const attributes = (raw: unknown, keys: string[]) => object(raw) && keys.every((key) => metric(raw[key], 100)) &&
    Object.keys(raw).length === keys.length;
  const resources = (r: unknown) => object(r) && Object.entries(r).every(([id, n]) =>
    Object.hasOwn(config.inventoryCaps, id) && natural(n) && n <= config.inventoryCaps[id]!);
  const run = (r: Run, paused: boolean) => object(r) && Object.hasOwn(config.actions, r.id) &&
    natural(r.serial) && r.serial < p.nextRun && natural(r.start) && natural(r.segmentStart) && r.segmentStart >= r.start &&
    natural(r.duration) && r.duration > 0 && natural(r.elapsed) && r.elapsed < r.duration &&
    natural(r.phase) && r.phase <= (config.actions[r.id]!.phases?.length ?? 0) && resources(r.reserved) &&
    (paused ? natural(r.suspendedUntil) : r.suspendedUntil === undefined) &&
    (r.returnAt===undefined||paused&&natural(r.returnAt)&&!!r.plan&&!r.route&&!r.origin&&r.returnAt<r.suspendedUntil!)&&
    (r.plan === undefined || typeof r.plan === "string") &&
    (r.intention===undefined || planning && typeof r.intention==="string" && /^r3-[a-z0-9-]+$/u.test(r.intention) && !r.route && !r.plan && !r.origin) &&
    (r.seat===undefined||!r.route&&!paused&&typeof r.seat==="string"&&
      config.actions[r.id]!.facility==="table"&&!!config.places[p.place]?.seats?.includes(r.seat))&&
    (r.toward===undefined || !!r.route?.legs && typeof r.toward==="string" && Object.hasOwn(config.actions,r.toward)) &&
    (r.venueUntil === undefined || r.route && r.origin && natural(r.venueUntil)) &&
    (r.counterpart === undefined || Object.hasOwn(config.actors, r.counterpart) || Object.hasOwn(config.ordinary, r.counterpart)) &&
    (r.route === undefined ? r.id !== config.travelAction : r.id === config.travelAction && object(r.route) &&
      (r.route.passageChecked === undefined || r.route.passageChecked === true) &&
      Array.isArray(r.route.nodes) && r.route.nodes.length > 1 &&
      r.route.nodes.every((id) => Object.hasOwn(config.places, id)) && r.route.travelMinutes * MINUTE === r.duration);
  const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string");
  if (config.economy) {
    if (!p.supplies || !validStock(p.supplies.held,config.economy.items,config) || !validStock(p.supplies.stored,config.economy.items,config) ||
      !object(p.recent) || Object.entries(p.recent).some(([id, at]) => !Object.hasOwn(config.actions, id) || !natural(at) || at > p.lastMs)) return false;
    for (const [id, def] of Object.entries(config.economy.items)) {
      const held = p.supplies.held[id] ?? [], stored = p.supplies.stored[id] ?? [];
      if (stockUnits(stored) > config.inventoryCaps[id]! || [...held, ...stored].some(lot =>
        (lot.until === null) !== (def.shelfMinutes === undefined)) ||
        (def.shelfMinutes !== undefined && p.incomeDay !== -1 && stockUnits(held) !== (p.resources[id] ?? 0))) return false;
    }
  }
  if(p.rhythm!==undefined&&(!object(p.rhythm)||!natural(p.rhythm.day)||p.rhythm.day>dayNumber(p.lastMs)||
    ![p.rhythm.tempo,p.rhythm.outward,p.rhythm.focus].every(n=>typeof n==="number"&&n>=-1&&n<=1)))return false;
  return natural(p.lastMs) && Object.hasOwn(config.places, p.place) && natural(p.nextRun) &&
    (p.venueHold === undefined || object(p.venueHold) && typeof p.venueHold.origin === "string" && natural(p.venueHold.until)) &&
    Number.isSafeInteger(p.incomeDay) && p.incomeDay >= -1 && attributes(p.attributes, Object.keys(actor.attributes)) &&
    attributes(p.traits, Object.keys(actor.traits)) && object(p.mood) &&
    attributes(p.mood.immediate, Object.keys(config.attributes.mood)) &&
    attributes(p.mood.lasting, Object.keys(config.attributes.mood)) && resources(p.resources) &&
    Array.isArray(p.active) && p.active.every((r) => run(r, false)) &&
    Array.isArray(p.suspended) && p.suspended.every((r) => run(r, true)) &&
    new Set([...p.active, ...p.suspended].map((r) => r.serial)).size === p.active.length + p.suspended.length &&
    object(p.statuses) && Object.entries(p.statuses).every(([id, status]) => Object.hasOwn(config.states, id) &&
      object(status) && natural(status.from) && (status.until === null || natural(status.until) && status.until >= status.from) &&
      typeof status.source === "string") &&
    object(p.retries) && Object.entries(p.retries).every(([id, time]) => Object.hasOwn(config.attributes.needs, id) && natural(time)) &&
    (p.timer === null || object(p.timer) && natural(p.timer.at) && natural(p.timer.sequence)) &&
    strings(p.triggers) && strings(p.opportunities) && p.opportunities.every((id) => Object.hasOwn(config.opportunities, id)) &&
    object(p.plans) && Object.values(p.plans).every((state) => ["on-time", "late", "missed", "canceled"].includes(state)) &&
    (p.skipping===undefined||strings(p.skipping)&&p.skipping.length<=actor.weekly.length&&
      new Set(p.skipping).size===p.skipping.length&&p.skipping.every(key=>
        !p.plans[key]&&actor.weekly.some(x=>key===planKey(dayNumber(p.lastMs),x.id))))&&
    object(p.overrides) && Object.values(p.overrides).every((o) => o === null || object(o) &&
      natural(o.start) && o.start < 1440 && natural(o.window) && o.window >= 1 && o.window <= 1440 && Object.hasOwn(config.places, o.place)) &&
    (p.decision === null || object(p.decision) && natural(p.decision.at) && strings(p.decision.triggers) &&
      strings(p.decision.chosen) && Array.isArray(p.decision.candidates) && p.decision.candidates.every((c) =>
        object(c) && typeof c.action === "string" && typeof c.source === "string" && typeof c.reason === "string" &&
        (c.score === null || Number.isFinite(c.score))));
}

function committedWake(journal: EngineSnapshot["journal"], at: number, actor: string): boolean {
  for (let i = journal.length - 1; i >= 0 && journal[i]!.atMs === at; i--) {
    const entry = journal[i]!;
    if (entry.kind === "event" && entry.payload === actor && (entry.id === WAKE || entry.id === DECIDE)) {
      return entry.id === WAKE;
    }
  }
  return false;
}

function validateLifeRestore(config: LifeConfig, { world, journal }: EngineSnapshot): void {
  assertSupplyOrigins(config,journal,id=>world.attributes[actorKey(id)] as Person);
  if(config.economy)for(const [id,offer] of Object.entries(config.economy.offers)){
    if(offer.pack&&offer.pack.edition!==(world.attributes[ENV] as Environment).circulation&&
        (world.attributes[MARKET] as Stock)[id])throw Error("商品不属于这版小镇");
  }
  const encounters = world.events.filter((event) => event.id === ENCOUNTER);
  const entries = config.encounters ?? [];
  const hasEncounters = world.attributes[BOOT] === true && entries.length > 0;
  if (encounters.length !== (hasEncounters ? 1 : 0)) throw new Error("生活遭遇队列数量不匹配");
  const [encounter] = encounters;
  if (encounter) {
    const dueNow = encounter.atMs === world.nowMs && entries.some((e) => e.minute === minuteAt(world.nowMs));
    if (encounter.payload !== null || !dueNow && encounter.atMs !== nextEncounter(config, world.nowMs)) {
      throw new Error("生活遭遇计时与配置不匹配");
    }
  }
  const compact=!!(world.attributes[ENV] as Environment).circulation;
  const pending = new Map<string, ScheduledEvent>();
  for (const event of world.events) {
    if (event.id !== WAKE && event.id !== DECIDE) continue;
    const actor = compact && event.id===DECIDE && object(event.payload) ? event.payload.actor : event.payload;
    if (typeof actor !== "string" || !Object.hasOwn(config.actors, actor) || pending.has(actor)) {
      throw new Error(`角色唤醒队列项无主或重复：${event.sequence}`);
    }
    pending.set(actor, event);
  }
  const seats=new Set<string>();
  const claimed = new Set<number>();
  for (const id of Object.keys(config.actors)) {
    const person = world.attributes[actorKey(id)] as Person;
    for(const r of person.active)if(r.seat){
      const position=person.place+":"+r.seat;
      if(seats.has(position))throw Error("座位重复："+position);
      seats.add(position);
    }
    for(const r of person.suspended)if(r.returnAt!==undefined){
      const slot=plansNear(config.actors[id]!,person,world.nowMs).find(s=>s.key===r.plan);
      const pause=slot&&pauses(slot,(world.attributes[ENV] as Environment).circulation).find(b=>b.end===r.returnAt);
      if(!slot||!pause||slot.entry.action!==r.id||slot.end!==r.suspendedUntil||
        !["on-time","late"].includes(person.plans[slot.key]??"")||pause.start>person.lastMs||
        r.segmentStart>=pause.start||r.elapsed<pause.start-r.segmentStart||
        r.duration-r.elapsed!==slot.end-pause.start)throw Error("课间与本次日程不一致："+id);
    }
    if (person.active.some(r=>r.route&&!validTravel(config,world.attributes[ENV] as Environment,r.route,r.start)))
      throw Error("步行路线与出发路程不一致："+id);
    if (person.active.some((r) => !sameJson(r.reserved, reserves(config.actions[r.id]!, r.phase))) ||
        person.suspended.some((r) => Object.keys(r.reserved).length > 0) ||
        Object.keys(config.inventoryCaps).some((key) => available({ person }, key) < 0)) {
      throw new Error(`角色资源预留与行动或余额不匹配：${id}`);
    }
    const { timer, lastMs } = person;
    const event = pending.get(id);
    if (!world.attributes[BOOT] && !timer && !event) continue;
    if (!world.attributes[BOOT] || !timer || !event || timer.at !== event.atMs || lastMs > world.nowMs ||
        timer.at < world.nowMs || claimed.has(timer.sequence)) throw new Error(`角色唤醒引用不匹配：${id}`);
    claimed.add(timer.sequence);
    if (event.id === WAKE) {
      if (event.sequence !== timer.sequence) throw new Error(`角色唤醒序号不匹配：${id}`);
      continue;
    }
    // Compact worlds keep the consumed wake receipt only on the pending decision.
    const proof=compact ? (object(event.payload)&&event.payload.wake===timer.sequence)
      : committedWake(journal,world.nowMs,id);
    if (timer.at !== world.nowMs || timer.sequence >= event.sequence || world.events.some((e) => e.sequence === timer.sequence) ||
        !proof) throw new Error(`同刻决策缺少已结算的角色唤醒：${id}`);
  }
}

function wakeAt(ctx: SimulationContext, person: Person, id: string, at: number): void {
  if (person.timer?.at === at) return;
  if (person.timer) ctx.cancelEvent(person.timer.sequence);
  person.timer = { at, sequence: ctx.scheduleAt(at, WAKE, id) };
}

function wakeNow(ctx: SimulationContext, person: Person, id: string, trigger: string): void {
  person.triggers.push(trigger);
  wakeAt(ctx, person, id, ctx.nowMs);
}

function peerPlace(config: LifeConfig, ctx: Pick<SimulationContext,"nowMs"|"getAttribute">, id: string): string | null {
  return Object.hasOwn(config.actors, id) ? location(actorOf(ctx, id)) : ordinaryPlace(config, id, ctx.nowMs) ?? null;
}

function recordFact(config: LifeConfig, person: Person, ctx: SimulationContext, fact: Fact, daily:boolean): void {
  const sample=config.practiceSample&&(fact.phase==="start"||fact.phase==="complete")?
    config.practiceSample({nowMs:ctx.nowMs,getAttribute:ctx.getAttribute},fact,{attributes:{...person.attributes},resources:{...person.resources},
      ...(config.supplyProvenance?{nextLot:(item:string)=>{
        const first=Object.hasOwn(config.supplyProvenance!,item)&&person.supplies?.held[item]?.[0];
        if(first)return {...first,...(first.maker?{maker:{...first.maker}}:{})};
      }}:{})}):undefined;
  const recorded=sample?{...fact,practice:sample}:fact;
  // A research observer can write a prediction before the start receipt. It
  // cannot access the scheduler, RNG, running actor or attribute writes.
  if(fact.phase==="start"&&config.auditActionStart)config.auditActionStart({nowMs:ctx.nowMs,journalCursor:ctx.journalCursor,
    getAttribute:ctx.getAttribute,note:ctx.note,historyBetween:ctx.historyBetween},{...recorded});
  ctx.note("life.action", recorded);
  if(config.settleActionResult&&terminalAction(fact))config.settleActionResult({nowMs:ctx.nowMs,journalCursor:ctx.journalCursor,
    getAttribute:ctx.getAttribute,note:ctx.note,historyBetween:ctx.historyBetween,setAttribute:ctx.setAttribute},recorded);
  if (fact.phase !== "complete") return;
  if (person.recent && (daily || config.actions[fact.action]!.auto?.cooldown)) person.recent[fact.action] = ctx.nowMs;
  for (const [key, delta] of Object.entries(config.experience[fact.action] ?? {})) {
    person.mood.lasting[key] = bound(person.mood.lasting[key]! + delta!);
  }
}

function actionWorld(config: LifeConfig, ctx: SimulationContext, id: string, person: Person, facts?: Fact[], goals?: CurrentGoals): ActionWorld {
  const env=envOf(ctx);
  let stock: Stock | undefined;
  let current: ReadonlySet<string> | undefined;
  return {
    config, person, actor: id, now: ctx.nowMs, env,
    peerPlace: (key) => key === id ? location(person) : peerPlace(config, ctx, key),
    fact: (fact) => { recordFact(config, person, ctx, fact,!!env.circulation); facts?.push(fact); },
    resource: (resource, delta, balance, source,run,lots) => ctx.note("life.resource", { actor: id, resource, delta, balance, source,
      ...(config.practiceSample&&run?{action:run.id,serial:run.serial}:{}),...(config.supplyProvenance?.[resource]&&lots?{lots}:{}) }),
    ...(config.economy ? {
      quote: (offer: string, at: number) => quote(config.economy!, stock ??= ctx.getAttribute(MARKET) as Stock, offer, at),
      purchase: (offer: string, price: number) => { takeFromMarket(config.economy!, ctx, offer, price); stock = undefined; },
    } : {}),
    ...(goals ? { goal: (goal: string) => (current ??= goals(ctx.getAttribute,id)).has(goal) } : {}),
  };
}

function spoil(w: ActionWorld) {
  expireSupplies(w.person,w.now,(item,units,balance,lots)=>w.resource(item,units,balance,"expired",undefined,lots));
}
function virtualMonth(day: number) { const d = new Date(day * DAY_MS); return 12 * d.getUTCFullYear() + d.getUTCMonth(); }

function refreshCalendar(w: ActionWorld, ctx: SimulationContext): string[] {
  const day = dayNumber(w.now);
  const actor = w.config.actors[w.actor]!;
  const here = location(w.person);
  const openPlace = here !== null && open(w.config, w.env, here, w.now, w.actor) ? here : null;
  const triggers = [];
  if (w.person.incomeDay < day) {
    if (w.person.incomeDay !== -1 && actor.income) applyEffects(w, { resources: actor.income }, "daily-income");
    if (actor.monthlyIncome && w.person.incomeDay !== -1 && virtualMonth(w.person.incomeDay) !== virtualMonth(day))
      applyEffects(w, { resources: { [w.config.economy!.currency]: actor.monthlyIncome } }, "monthly-allowance");
    w.person.incomeDay = day;
    triggers.push("day");
    for (const table of [w.person.plans, w.person.overrides]) {
      for (const key of Object.keys(table)) if (Number(key.split(":")[0]) < day - 1) delete table[key];
    }
  }
  for (const p of plansNear(actor, w.person, w.now, true)) {
    const away=w.person.skipping?.includes(p.key);
    if (!away&&(w.now === p.lead || w.now === p.start)) triggers.push(`schedule:${p.id}`);
    if (p.end === w.now && !w.person.plans[p.key]) {
      if(away)clearAbsence(w.person,p.key);
      w.person.plans[p.key] = "missed";
      ctx.note("life.schedule", { actor: w.actor, id: p.id, window: p.start, result: "missed" });
      if (p.entry.misses) applyEffects(w, p.entry.misses, `schedule:${p.id}`);
      triggers.push(`missed:${p.id}`);
    }
    if(away||w.now<p.start||w.now>=p.end)continue;
    const bells=pauses(p,w.env.circulation);
    const gap=bells.find(b=>b.start<=w.now&&w.now<b.end);
    if(gap){
      if(gap.start===w.now){
        breakPeriod(w,p.key,gap.end,p.end);
        triggers.push("break:"+p.id);
      }
      continue;
    }
    if(bells.some(b=>b.end===w.now))triggers.push("return:"+p.id);
    if (p.entry.context && openPlace && matches(w.config, openPlace, p.entry.place)) {
      applyStatus(w.config, w.person, p.entry.context, w.now, p.key, bells.find(b=>b.start>w.now)?.start??p.end);
    }
  }
  for (const [id, status] of Object.entries(w.person.statuses)) {
    const plan = plansNear(actor, w.person, w.now).find((p) => p.key === status.source);
    if (plan && (!openPlace || !matches(w.config, openPlace, plan.entry.place))) delete w.person.statuses[id];
  }
  return triggers;
}

function runWake(config: LifeConfig, ctx: SimulationContext, id: string, observe?: ObserveLife, goals?: CurrentGoals, planning?:LifePlanning, situations?:LifeAlternatives): void {
  const person = actorOf(ctx, id);
  const original = observe ? actorOf(ctx, id) : null;
  const facts: Fact[] = [];
  if (person.timer?.at !== ctx.nowMs) throw new Error(`角色唤醒计时器不匹配：${id}`);
  person.timer = null;
  settle(config, person, ctx.nowMs);
  const w = actionWorld(config, ctx, id, person, observe || planning ? facts : undefined, goals);
  spoil(w);
  if (person.venueHold && person.venueHold.until <= ctx.nowMs) delete person.venueHold;
  const expired: string[] = [];
  for (const [state, detail] of Object.entries(person.statuses)) {
    if (detail.until !== null && detail.until <= ctx.nowMs) {
      delete person.statuses[state];
      expired.push(`state-ended:${state}`);
    }
  }
  const trip=person.active.find(r=>r.toward);
  const triggers = [...person.triggers, ...expired, ...finishDue(w), ...refreshCalendar(w, ctx), ...markNeedChecks(config, person, ctx.nowMs)];
  if(trip?.toward&&facts.some(f=>f.phase==="complete"&&f.serial===trip.serial))w.arrivedFor=trip.toward;
  person.triggers = [];
  const before = { ...person.plans };
  const plan=planning?.(ctx,w,facts), first=facts.length;

  // Facts and external opportunities are processed before the weekly calendar supplies candidates.
  decide(w, [...new Set(triggers.length ? triggers : ["threshold-or-window"])], (opportunity, result, reason) =>
    ctx.note("life.opportunity", { actor: id, opportunity, result, reason }),plan?.candidates,plan?.preference,situations?.(ctx.getAttribute,w),plan?.day);
  const decision = person.decision!;
  if (!w.env.circulation && (decision.chosen.length || triggers.some((t) => t.startsWith("external:") || t.startsWith("schedule:")))) {
    const alternatives = decision.candidates.filter((p) => p.reason !== "chosen")
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 2);
    ctx.note("life.decision", {
      actor: id, triggers: decision.triggers, chosen: decision.candidates.filter((p) => p.reason === "chosen"),
      alternatives,
    });
  }
  for (const plan of plansNear(config.actors[id]!, person, ctx.nowMs)) {
    const outcome = person.plans[plan.key];
    if (outcome && outcome !== before[plan.key]) {
      ctx.note("life.schedule", { actor: id, id: plan.id, window: plan.start, result: outcome });
    }
    // Departing after a decision removes any leftover location-bound situation now, not at the next wake.
    const state = plan.entry.context;
    if (state && person.statuses[state]?.source === plan.key && location(person) === null) delete person.statuses[state];
  }

  const next = Math.min(nextNeed(config, person, ctx.nowMs), nextAction(w), nextExpiry(person), person.venueHold?.until ?? Infinity,
    nextCalendar(config.actors[id]!, person, ctx.nowMs, w.env.circulation),plan?.day?.next??Infinity,
    ...Object.values(person.statuses).map((status) => status.until ?? Infinity));
  if (next <= ctx.nowMs) throw new Error(`生命时钟未向前推进：${id}`);
  wakeAt(ctx, person, id, next);
  ctx.setAttribute(actorKey(id), person);
  if (original) observe!(ctx, { kind: "actor", id, before: original, after: person, facts });
  plan?.after(facts.slice(first));
}

function parseCommand(config: LifeConfig, raw: Json): Command {
  const input = record(raw, "生命事件");
  function known(value: unknown, table: object): string {
    const id = identifier(value);
    if (!Object.hasOwn(table, id)) throw new Error(`未知生命配置 ID：${id}`);
    return id;
  }
  if (input.type === "opportunity") {
    return { type: input.type, actor: known(input.actor, config.actors), id: known(input.id, config.opportunities) };
  }
  if (input.type === "environment" && typeof input.closed === "boolean") {
    return { type: input.type, place: known(input.place, config.places), closed: input.closed };
  }
  if (input.type === "schedule") {
    const actor = known(input.actor, config.actors);
    const id = identifier(input.id);
    if (!config.actors[actor]!.weekly.some((p) => p.id === id)) throw new Error(`未知周日程：${id}`);
    const day = integer(input.day, "日程日期", 0, 100_000_000);
    let override: Override = null;
    if (input.override !== null) {
      const data = record(input.override, "临时日程");
      override = {
        start: integer(data.start, "开始分钟", 0, 1439),
        window: integer(data.window, "时间窗口", 1, 1440),
        place: known(data.place, config.places),
      };
    }
    return { type: input.type, actor, day, id, override };
  }
  throw new TypeError("无效的生命事件");
}

function applyCommand(config: LifeConfig, ctx: SimulationContext, cmd: Command, observe?: ObserveLife): void {
  ctx.note("life.external", cmd);
  if (cmd.type === "environment") {
    const env = envOf(ctx);
    env.closed = env.closed.filter((place) => place !== cmd.place);
    if (cmd.closed) env.closed.push(cmd.place);
    ctx.setAttribute(ENV, env);
    for (const id of Object.keys(config.actors)) {
      const person = actorOf(ctx, id);
      for(const run of person.active)if(run.route?.legs&&run.route.nodes.some(node=>matches(config,node,cmd.place)))
        run.route.passageChecked=true;
      wakeNow(ctx, person, id, `environment:${cmd.place}`);
      ctx.setAttribute(actorKey(id), person);
    }
    observe?.(ctx, { kind: "environment", place: cmd.place, closed: cmd.closed });
    return;
  }
  const person = actorOf(ctx, cmd.actor);
  const before = observe ? actorOf(ctx, cmd.actor) : null;
  if (cmd.type === "schedule") {
    const key = planKey(cmd.day, cmd.id);
    const base = config.actors[cmd.actor]!.weekly.find((entry) => entry.id === cmd.id)!;
    const plan = occurrence(person, cmd.day, base);
    const valid = base.days.includes(weekDay(cmd.day)) &&
      (plan ? ctx.nowMs < plan.end : cmd.day >= dayNumber(ctx.nowMs)) &&
      (!person.plans[key] || person.plans[key] === "canceled") &&
      (!cmd.override || ctx.nowMs < cmd.day * DAY_MS + (cmd.override.start + cmd.override.window) * MINUTE);
    if (!valid) {
      ctx.note("life.schedule", { actor: cmd.actor, id: cmd.id, result: "change-refused", day: cmd.day });
      return;
    }
    person.overrides[key] = cmd.override;
    if (cmd.override === null) { clearAbsence(person,key); person.plans[key] = "canceled"; }
    else delete person.plans[key];
    for (const [id, state] of Object.entries(person.statuses)) if (state.source === key) delete person.statuses[id];
    ctx.note("life.schedule", { actor: cmd.actor, id: cmd.id, result: cmd.override === null ? "canceled" : "changed", day: cmd.day });
    wakeNow(ctx, person, cmd.actor, `schedule-change:${cmd.id}`);
  } else {
    const def = config.opportunities[cmd.id]!;
    const short = Object.entries(def.resource ?? {}).find(([key, delta]) => delta < 0 && available({ person:freshActor(ctx,cmd.actor) }, key) < -delta);
    if (short) {
      ctx.note("life.opportunity", { actor: cmd.actor, opportunity: cmd.id, result: "declined", reason: `resource:${short[0]}` });
      return;
    }
    settle(config, person, ctx.nowMs);
    const w = actionWorld(config, ctx, cmd.actor, person);
    spoil(w);
    if (def.state) applyStatus(config, person, def.state, ctx.nowMs, cmd.id);
    applyEffects(w, { ...(def.mood ? { mood: def.mood } : {}), ...(def.resource ? { resources: def.resource } : {}) }, cmd.id);
    person.opportunities.push(cmd.id);
    wakeNow(ctx, person, cmd.actor, `external:${cmd.id}`);
  }
  ctx.setAttribute(actorKey(cmd.actor), person);
  if (cmd.type === "schedule") observe?.(ctx, { kind: "schedule", actor: cmd.actor, id: cmd.id });
  else if (before) observe!(ctx, { kind: "actor", id: cmd.actor, before, after: person, facts: [] });
}

export function storyLifeCommand(config: LifeConfig, ctx: SimulationContext, command: Command): void {
  applyCommand(config, ctx, parseCommand(config, command));
}

function clearAbsence(person:Person,key:string){
  if(!person.skipping)return;
  person.skipping=person.skipping.filter(id=>id!==key);
  if(!person.skipping.length)delete person.skipping;
}

/** A personal decision affects only upcoming periods. Do not dismiss a class
 * for anyone, award attendance, or charge a penalty until the window closes. */
export function chooseAttendance(config:LifeConfig,ctx:SimulationContext,actor:string,keys:string[],attend:boolean){
  const p=actorOf(ctx,actor);
  const future=plansNear(config.actors[actor]!,p,ctx.nowMs,true).filter(x=>
    dayNumber(x.start)===dayNumber(ctx.nowMs)&&x.start>ctx.nowMs&&!p.plans[x.key]);
  if(!keys.length||keys.some(key=>!future.some(x=>x.key===key)))return false;
  for(const key of keys){
    if(attend)clearAbsence(p,key);
    else if(!p.skipping?.includes(key))(p.skipping??=[]).push(key);
  }
  wakeNow(ctx,p,actor,"attendance-decision");
  ctx.setAttribute(actorKey(actor),p);
  return true;
}

/** Trusted timetable changes can also dismiss a period already in progress.
 * Keep its attendance: stopping midway is not the same as never showing up. */
export function dismissPeriod(config:LifeConfig,ctx:SimulationContext,actor:string,id:string) {
  const day=dayNumber(ctx.nowMs),key=planKey(day,id),p=actorOf(ctx,actor);
  if(!p.plans[key])return storyLifeCommand(config,ctx,{type:"schedule",actor,id,day,override:null});
  if(![...p.active,...p.suspended].some(run=>run.plan===key))return;
  settle(config,p,ctx.nowMs);
  dismissPlan(actionWorld(config,ctx,actor,p),key);
  for(const [name,s] of Object.entries(p.statuses))if(s.source===key)delete p.statuses[name];
  p.overrides[key]=null;
  wakeNow(ctx,p,actor,"dismissed:"+id);
  ctx.setAttribute(actorKey(actor),p);
}

/** Reconsider actual movements without forcing a decision, moving an actor or settling unrelated effects here. */
export function wakeLifePlaceChange(ctx: SimulationContext, life: LifeConfig, place: string) {
  if (!ctx.getAttribute(BOOT)) return;
  for (const actor of Object.keys(life.actors)) {
    const p = lifeActor(ctx, actor);
    for (const run of [...p.active, ...p.suspended]) {
      if (run.route && !run.route.passageChecked && run.route.nodes.some(node => matches(life, node, place))) {
        run.route.passageChecked = true;
      }
    }
    wakeNow(ctx, p, actor, "passage:" + place);
    ctx.setAttribute(actorKey(actor), p);
  }
}

export function storyLifeEffects(config: LifeConfig, ctx: SimulationContext, id: string, source: string,
  effects: Effects, lasting: Metrics = {}, traits: Metrics = {}): void {
  const person = actorOf(ctx, id);
  settle(config, person, ctx.nowMs);
  const w = actionWorld(config, ctx, id, person);
  spoil(w);
  applyEffects(w, effects, source);
  for (const [key, delta] of Object.entries(lasting)) person.mood.lasting[key] = bound(person.mood.lasting[key]! + delta);
  for (const [key, delta] of Object.entries(traits)) person.traits[key] = bound(person.traits[key]! + delta);
  wakeNow(ctx, person, id, source);
  ctx.setAttribute(actorKey(id), person);
}

export function giftItem(config: LifeConfig, ctx: SimulationContext, from: string, to: string, item: string) {
  if (from === to || !config.economy || !Object.hasOwn(config.economy.items, item)) return false;
  const giver = lifeActor(ctx, from), receiver = lifeActor(ctx, to);
  if (location(giver) === null || location(giver) !== location(receiver)) return false;
  const a = actionWorld(config, ctx, from, giver), b = actionWorld(config, ctx, to, receiver);
  if (available({person:freshActor(ctx,from)}, item) < 1 ||
      (freshActor(ctx,to).resources[item] ?? 0) >= config.inventoryCaps[item]!) return false;
  spoil(a); spoil(b);
  const lots=transferItem(config.economy,giver,receiver,item,1);
  for (const [world, delta] of [[a, -1], [b, 1]] as const) {
    world.resource(item,delta,world.person.resources[item]!,`gift:${from}:${to}`,undefined,lots);
    wakeNow(ctx, world.person, world.actor, "gift");
    ctx.setAttribute(actorKey(world.actor), world.person);
  }
  return true;
}

export function storyLifeAction(config: LifeConfig, ctx: SimulationContext, actor: string, action: string,
  origin: string, commit = false, route?: Route, venueUntil?: number): string | null {
  const person = actorOf(ctx, actor);
  settle(config, person, ctx.nowMs);
  const w = actionWorld(config, ctx, actor, person);
  const choice = { id: action, origin, source: "story-appointment", score: 0, ...(route ? { route } : {}),
    ...(venueUntil === undefined ? {} : { venueUntil }) };
  // Only expire the projection while checking: a refused action has no ledger entries.
  const check = person.supplies && nextExpiry(person)<=w.now ? freshActor(ctx,actor) : person;
  if(check!==person)settle(config,check,w.now);
  const blocked = actionBlock({...w,person:check}, choice);
  if (!blocked && commit) {
    spoil(w);
    if (!route && person.venueHold?.origin === origin) delete person.venueHold;
    startAction(w, choice);
    wakeNow(ctx, person, actor, choice.source);
    ctx.setAttribute(actorKey(actor), person);
  }
  return blocked;
}

export function holdVenue(ctx: SimulationContext, actor: string, origin: string, until: number) {
  const person = actorOf(ctx, actor);
  person.venueHold = { origin, until };
  wakeNow(ctx, person, actor, "appointment-venue");
  ctx.setAttribute(actorKey(actor), person);
}

/** A real incoming event can request one coalesced reconsideration. It cannot choose an action. */
export function reconsiderLife(ctx:SimulationContext,actor:string,source:string) {
  const p=actorOf(ctx,actor);
  wakeNow(ctx,p,actor,source);
  ctx.setAttribute(actorKey(actor),p);
}

export function cancelStoryLife(config: LifeConfig, ctx: SimulationContext, actor: string, origin: string): void {
  const person = actorOf(ctx, actor);
  const waiting = person.venueHold?.origin === origin;
  if (!waiting && ![...person.active, ...person.suspended].some((run) => run.origin === origin)) return;
  if (waiting) delete person.venueHold;
  settle(config, person, ctx.nowMs);
  cancelOrigin(actionWorld(config, ctx, actor, person), origin);
  wakeNow(ctx, person, actor, "story-ended");
  ctx.setAttribute(actorKey(actor), person);
}

// Input events are enqueued before the coalesced decision at that instant.
export type ResolveLife = (read: AttributeReader) => LifeConfig;
type CurrentGoals = (read: AttributeReader, actor: string) => ReadonlySet<string>;
export function createLifeRegistry(base: LifeConfig, observe?: ObserveLife, resolve: ResolveLife = () => base, goals?: CurrentGoals,
  planning?:LifePlanning,alternatives?:LifeAlternatives): SimulationRegistry {
  const config = base;
  const conditioning=config.attributes.conditioning;
  if(conditioning){
    const {reserve,energy,nutrition,minimumCapacity,mealEnergy}=conditioning;
    if(new Set([reserve,energy,nutrition]).size!==3 || !Number.isFinite(minimumCapacity) || minimumCapacity<=0 || minimumCapacity>100 ||
      !Number.isFinite(mealEnergy) || mealEnergy<0 || mealEnergy>1 ||
      [reserve,energy,nutrition].some(k=>!Object.hasOwn(config.attributes.rates,k) ||
        Object.values(config.actors).some(a=>!Object.hasOwn(a.attributes,k)))) throw Error("体质配置无效");
  }
  const registry = new SimulationRegistry(config.id, (snapshot, read) => validateLifeRestore(resolve(read), snapshot));
  registry.registerSystem({ id: "life", register(r) {
    if (config.economy) {
      const market = config.economy;
      validateEconomy(config);
      r.registerAttribute({ id: MARKET, initial: {}, accepts: v => validStock(v, market.offers) &&
        Object.entries(v).every(([id, lots]) => stockUnits(lots) <= market.offers[id]!.target) });
      r.registerEvent({ id: DELIVERY, handle(ctx) {
        marketDelivery(market, ctx, envOf(ctx).circulation);
        ctx.scheduleAt(ctx.nowMs + DAY_MS, DELIVERY, null);
      } });
    }
    r.registerAttribute({ id: ENV, initial: { closed: [] }, accepts: (v, read) => {
      if (!object(v) || !Array.isArray(v.closed)) return false;
      const places = read ? resolve(read).places : base.places;
      return (v.circulation===undefined||!!config.network&&v.circulation===config.network.edition) &&
        (v.survey===undefined||!!v.circulation&&v.survey===config.network?.survey) &&
        v.closed.every((id) => typeof id === "string" && Object.hasOwn(places, id)) &&
        (v.weather === undefined || object(v.weather) && Object.entries(v.weather).every(([id, weather]) =>
          Object.hasOwn(places, id) && weatherKinds.some((kind) => kind === weather))) &&
        (v.weatherOverrides === undefined || object(v.weatherOverrides) && Object.entries(v.weatherOverrides).every(([id, weather]) =>
          Object.hasOwn(places, id) && (weather === "rain" || weather === "clear"))) &&
        (v.passages === undefined || object(v.passages) && Object.entries(v.passages).every(([id, entry]) =>
          Object.hasOwn(places,id) && object(entry) && Object.keys(entry).length===4 && typeof entry.closed==="boolean" &&
          typeof entry.start==="number" && Number.isSafeInteger(entry.start) && entry.start>=0 &&
          typeof entry.until==="number" && Number.isSafeInteger(entry.until) && entry.until>entry.start &&
          typeof entry.sequence==="number" && Number.isSafeInteger(entry.sequence) && entry.sequence>=0));
    } });
    r.registerAttribute({ id: BOOT, initial: false, accepts: (v) => typeof v === "boolean" });
    for (const [id, actor] of Object.entries(config.actors)) {
      r.registerAttribute({ id: actorKey(id), initial: initial(actor, !!config.economy), accepts: (v, read) => validPerson(read ? resolve(read) : base, actor, v, Boolean(planning)) });
    }
    r.registerBehavior({ id: BOOT, run(ctx,edition) {
      if (ctx.getAttribute(BOOT)) throw new Error("生命世界已初始化");
      if(edition!==null){
        const net=config.network;
        if(!net||edition!==net.edition&&edition!==net.survey)throw Error("未知的步行版本");
        ctx.setAttribute(ENV,{...envOf(ctx),circulation:net.edition,...(edition===net.survey?{survey:edition}:{})});
      }
      ctx.setAttribute(BOOT, true);
      for (const id of Object.keys(config.actors)) {
        const person = actorOf(ctx, id);
        person.lastMs = ctx.nowMs;
        if (config.economy) provision(config.economy, person, ctx.nowMs);
        wakeNow(ctx, person, id, "start");
        ctx.setAttribute(actorKey(id), person);
      }
      if (config.economy) {
        marketDelivery(config.economy, ctx, envOf(ctx).circulation);
        ctx.scheduleAt(firstDeliveryAfter(ctx.nowMs), DELIVERY, null);
      }
      if (config.encounters?.length) ctx.scheduleAt(nextEncounter(config, ctx.nowMs), ENCOUNTER, null);
    } });
    r.registerBehavior({ id: INPUT, run(ctx, raw) { ctx.scheduleAt(ctx.nowMs, INPUT, parseCommand(resolve(ctx.getAttribute), raw)); } });
    r.registerEvent({ id: INPUT, handle(ctx, raw) { const current = resolve(ctx.getAttribute); applyCommand(current, ctx, parseCommand(current, raw), observe); } });
    r.registerEvent({ id: ENCOUNTER, handle(ctx) {
      const config = resolve(ctx.getAttribute);
      const entries = config.encounters!;
      for (const entry of entries) if (minuteAt(ctx.nowMs) === entry.minute && ctx.random() < entry.chance) {
        applyCommand(config, ctx, { type: "opportunity", actor: entry.actor, id: entry.opportunity }, observe);
      }
      ctx.scheduleAt(nextEncounter(config, ctx.nowMs), ENCOUNTER, null);
    } });
    // Keep the detailed scheduler trace in the historical labs only. Filtering before
    // insertion preserves every committed journal index, including personal witnesses.
    const record = (read:AttributeReader) => !(read(ENV) as Environment).circulation;
    r.registerEvent({ id: WAKE, record, handle(ctx, id) {
      ctx.scheduleAt(ctx.nowMs, DECIDE, record(ctx.getAttribute)?id:{actor:id,wake:ctx.eventSequence!});
    } });
    r.registerEvent({ id: DECIDE, record, handle(ctx, data) {
      const id=identifier(object(data)?data.actor:data);
      runWake(resolve(ctx.getAttribute), ctx, id, observe, goals, planning,alternatives);
    } });
  } });
  return registry;
}

const minuteAt = (at: number) => at % DAY_MS / MINUTE;
function nextEncounter(config: LifeConfig, now: number): number {
  const day = dayNumber(now) * DAY_MS;
  return Math.min(...config.encounters!.map(({ minute }) => {
    const at = addTime(day, minute * MINUTE);
    return at > now ? at : addTime(at, DAY_MS);
  }));
}

export type LifeStart = WorldStart & { circulation?:string; survey?:string };
export function startLifeWorld(registry: SimulationRegistry, start: LifeStart): SimulationEngine {
  const engine = new SimulationEngine(registry, start);
  engine.runBehavior(BOOT, start.survey??start.circulation??null);
  engine.advanceVirtual(0);
  return engine;
}

export function sendLifeInput(engine: SimulationEngine, input: Command): void {
  engine.runBehavior(INPUT, input);
  engine.advanceVirtual(0);
}

export function lifeView(engine: SimulationEngine, config: LifeConfig) {
  const now = engine.nowMs;
  const people = Object.entries(config.actors).map(([id, actor]) => {
    const person = fromJson<Person>(engine.attribute(actorKey(id)));
    const show = project(config, person, now);
    return {
      ...person, id, label: actor.label, role: actor.role, location: location(person),
      ...show, attributes: Object.fromEntries(Object.entries(show.attributes).filter(([key]) => config.attributes.rates[key]?.visible !== false)),
      active: person.active.map((run) => ({ ...run, progress: progress(run, now) / run.duration })),
      suspended: person.suspended.map((run) => ({ ...run, progress: run.elapsed / run.duration })),
    };
  });
  const ordinary = Object.keys(config.ordinary).map((id) => ({ id, label: config.ordinary[id]!.label, place: ordinaryPlace(config, id, now) ?? null }));
  return { now, people, ordinary, environment: fromJson<Environment>(engine.attribute(ENV)) };
}
