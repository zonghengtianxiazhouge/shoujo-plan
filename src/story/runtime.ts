import { DAY_MS, nextVirtualMidnight } from "../core/clock.ts";
import { SimulationEngine } from "../core/engine.ts";
import type { LifeStart } from "../life/runtime.ts";
import { identifier, json, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { SimulationContext, SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot, WorldState } from "../core/world.ts";
import { dayNumber } from "../life/calendar.ts";
import { goalDefinition } from "../life/goals.ts";
import { location } from "../life/places.ts";
import { createLifeRegistry, startLifeWorld } from "../life/runtime.ts";
import type { LifeAlternatives, LifeChange, LifePlanning, ResolveLife } from "../life/runtime.ts";
import { MINUTE } from "../life/types.ts";
import type { Fact, LifeConfig, Person } from "../life/types.ts";
import { evaluate, nodeEnd, resolveRoll,type ChoiceGate } from "./graph.ts";
import { addFact, observe, sift, tell } from "./ledger.ts";
import { actorDep, chooseSlot, dependencies } from "./queries.ts";
import type { QueryWorld } from "./queries.ts";
import { assertStoryRestore } from "./restore.ts";
import { definition, limits, row } from "./schema.ts";
import { applyTraits, branchFact, closeSlot, effectsBlocked, fact, perform } from "./settlement.ts";
import type { Notify } from "./settlement.ts";
import { defaultLimits, terminal } from "./types.ts";
import type { Chain, Definition, Limit, NarrativeFact, Observation, ObservationRule, StoryState, Status } from "./types.ts";

export const STORY = "story.world";
export const STORY_INPUT = "story.input";
export const STORY_TIMER = "story.timer";
export const STORY_DAY = "story.day";
const INIT = "story.init";
const WATCH = "story.watch";
const SIGNAL = "story.signal";
const RESULT = "story.activity-result";
export const localSocialPrefix="r3-social-";
export const localSocialRules=".r3-social-v1";
export const localSocialRevisionRules=".r3-social-v2";
export const localSocialRebookingRules=".r3-social-v3";
export const localSocialArranged=localSocialPrefix+"arranged";
export const localRevisionTags={revision:"r3-social-revision",revisionYes:"r3-social-revision-yes",
  revisionNo:"r3-social-revision-no",revisionFailed:"r3-social-revision-failed",revised:"r3-social-revised"} as const;
export type AppointmentRevision=Readonly<{previous:string;oldStart:number;oldEnd:number;oldPlace:string;start:number;end:number}>;
export const supportsLocalSocialRevisions=(life:LifeConfig)=>
  life.id.endsWith(localSocialRevisionRules)||life.id.endsWith(localSocialRebookingRules);
const hasLocalSocial=(life:LifeConfig)=>life.id.endsWith(localSocialRules)||supportsLocalSocialRevisions(life);
const localSocialAuthority=Symbol("local social story");
type Watch = Record<string, string[]>;
type DailyTemplate = { key: string; days: number[]; afterTag?: string; definition: Json };
export type WorldFact = { tag: string; place: string | null; actors: string[]; importance: number; data: Json; causes?: string[]; causeIds?: string[];
  observations?: ObservationRule[]; relationships?: { from: string; to: string; delta: number }[] };
export type StoryOptions = { limits?: Partial<Limit>; initial?: { id: string; definition: Json; causes?: string[] }[]; daily?: DailyTemplate[];
  opening?: { history: (WorldFact & { agoMinutes: number })[]; relationships: StoryState["relationships"] };
  review?: (ctx: SimulationContext, life: LifeConfig) => void;
  planning?: LifePlanning;
  voluntary?:ChoiceGate;
  alternatives?:LifeAlternatives;
  // Content may publish a witnessed consequence only after the original step is committed.
  afterStep?: (ctx:SimulationContext, life:LifeConfig, story:StoryState, first:number, publish:(fact:WorldFact)=>void)=>void;
  activity?: (ctx: SimulationContext, life: LifeConfig, change: Extract<LifeChange, { kind: "actor" }>, publish: (fact: WorldFact) => void) => void;
  resolveLife?: ResolveLife; presentationLife?: ResolveLife; externalDefinition?: (d: Definition) => void; externalInput?: (raw: Json) => void };
export type StoryHooks = {
  appointmentAdjusted?: (ctx:SimulationContext,story:StoryState,fact:NarrativeFact)=>Observation|undefined;
  claims?: (ctx: SimulationContext, story: StoryState, first: number) => void;
  day?: (ctx: SimulationContext, story: StoryState) => void;
  activity?: (ctx: SimulationContext, change: Extract<LifeChange, { kind: "actor" }>) => void;
};

const from = <T>(v: Json): T => v as T;
const defKey = (id: string, v: number) => `${id}@${v}`;
const get = (ctx: SimulationContext) => from<StoryState>(ctx.getAttribute(STORY));
const getDef = (s: StoryState, c: Chain) => s.definitions[defKey(c.definition, c.version)]!;

function initial(l: Limit): StoryState {
  return { limits: l, active: {}, archive: {}, definitions: {}, relationships: {}, facts: [], observations: [],
    reports: [], day: null, lastDay: null, nextFact: 0, nextObservation: 0, generated: 0, inputs: [] };
}

function watchOf(state: StoryState): Watch {
  const out: Watch = {};
  for (const chain of Object.values(state.active)) {
    if (chain.status === "paused") continue;
    const n = getDef(state, chain).nodes[chain.node]!;
    const keys = n.conditions.flatMap(dependencies);
    for (const route of n.routes ?? []) keys.push(`fact:${route.tag}`);
    if (n.check?.unlock) keys.push(...dependencies(n.check.unlock.query));
    for (const effect of n.branches.flatMap((b) => b.effects)) if (effect.type === "resource" && (effect.delta < 0 || effect.exact))
      keys.push(actorDep(effect.actor, "resource", effect.key));
    // Invitations never reserve anything until proposed. A failed affordability check can
    // re-evaluate when a cost changes only whilst the node is still waiting for its guards.
    if (chain.slot) {
      keys.push("environment", ...chain.slot.actors.map((id) => actorDep(id, "schedule")));
    }
    for (const key of new Set(keys)) (out[key] ??= []).push(chain.id);
  }
  return out;
}

function save(ctx: SimulationContext, state: StoryState): void {
  ctx.setAttribute(STORY, state);
  ctx.setAttribute(WATCH, watchOf(state));
}

function addWorldFact(state: StoryState, life: LifeConfig, at: number, f: WorldFact, kind: string) {
  if (f.place !== null && !Object.hasOwn(life.places, f.place) ||
      [...f.actors, ...(f.observations ?? []).map(o => o.actor)].some(id =>
        !Object.hasOwn(life.actors, id) && !Object.hasOwn(life.ordinary, id))) throw new Error(`世界事实的地点或人物未登记：${f.tag}`);
  const causes = (f.causes ?? []).map(tag => {
    const cause = state.facts.slice().reverse().find(row => row.tag === tag && row.at <= at);
    if (!cause) throw new Error(`找不到已发生的原因：${tag}`);
    return { id: cause.id, reason: "recorded-cause" };
  });
  for (const id of f.causeIds ?? []) {
    if (!state.facts.some(row => row.id===id && row.at<=at)) throw new Error("世界事实引用了尚未发生的原因");
    if (!causes.some(cause=>cause.id===id)) causes.push({id,reason:"recorded-cause"});
  }
  const mark = addFact(state, at, { tag: f.tag, chain: null, kind, data: f.data, place: f.place, actors: f.actors,
    importance: f.importance, causes, related: [] });
  for (const o of f.observations ?? []) observe(state, mark, o);
  return mark;
}

// Trusted content systems supply observed facts. Proposals cannot use this entry point.
export function publishWorldFact(ctx: SimulationContext, life: LifeConfig, f: WorldFact, claims?: StoryHooks["claims"],
  relations = f.relationships ?? []) {
  const state = get(ctx), first = state.nextObservation;
  const mark = addWorldFact(state, life, ctx.nowMs, f, "objective");
  for (const { from, to, delta } of relations) {
    const row = state.relationships[from] ??= {};
    row[to] = Math.min(100, Math.max(0, (row[to] ?? 0) + delta));
  }
  save(ctx, state);
  ctx.note("story.fact", { id: mark.id, chain: null, tag: f.tag, kind: mark.kind });
  signal(ctx, [`fact:${f.tag}`, ...(f.observations ?? []).map(o => `known:${o.actor}:${o.tag}`), ...relations.map(r => `relation:${r.from}:${r.to}`)], mark.id);
  if (first < state.nextObservation) claims?.(ctx, state, first);
  return mark;
}

/** Attach a trusted program observation to this exact running instance. External drafts cannot target its ledger. */
export function recordChainEvidence(life: LifeConfig, ctx: SimulationContext, id: string, actor: string, tag: string,
  data: Json, place: string | null = null, heard?:{actors:readonly string[]; claims:NonNullable<StoryHooks["claims"]>}) {
  const state = get(ctx), chain = state.active[id];
  if (!chain || !Object.hasOwn(life.actors,actor)) throw new Error("个人经历缺少当前实例或人物");
  const first=state.nextObservation;
  const mark = fact(wFor(life,ctx,state,chain),tag,"personal",data,1,[actor],place);
  for(const listener of heard?.actors??[]){
    if(!Object.hasOwn(life.actors,listener))throw Error("收到消息的人物未登记");
    observe(state,mark,{actor:listener,tag,channel:"notified"});
  }
  save(ctx,state);
  signal(ctx,[`fact:${tag}`,...(heard?.actors??[]).map(listener=>`known:${listener}:${tag}`)],mark.id);
  if(heard&&first<state.nextObservation)heard.claims(ctx,state,first);
  return mark.id;
}

export function signal(ctx: SimulationContext, deps: readonly string[], cause?: string): void {
  const watch = from<Watch>(ctx.getAttribute(WATCH));
  const keys = [...new Set(deps)].filter((key) => key in watch);
  if (keys.length) ctx.scheduleAt(ctx.nowMs, SIGNAL, { keys, cause: cause ?? null });
}

function observeLife(ctx: SimulationContext, change: LifeChange): void {
  const keys: string[] = [];
  if (change.kind === "environment") {
    const state = get(ctx);
    const entry = addFact(state, ctx.nowMs, { chain: null, tag: change.closed ? "place-closed" : "place-opened", kind: "objective",
      actors: [], place: change.place, causes: [], related: [], data: { place: change.place }, importance: 1 });
    // Keep the new fact with the staged life event; explicit notification belongs to a story rule.
    save(ctx, state);
    signal(ctx, ["environment", `fact:${entry.tag}`], entry.id);
    return;
  }
  if (change.kind === "schedule") {
    signal(ctx, [actorDep(change.actor, "schedule")]);
    return;
  }
  const { id, before, after, facts } = change;
  const watch = from<Watch>(ctx.getAttribute(WATCH));
  for (const key of Object.keys(watch)) {
    const [, actor, kind, k] = key.split(":");
    if (!key.startsWith("actor:") || actor !== id) continue;
    if (kind === "place" && location(before) !== location(after) ||
      kind === "busy" && before.active.map((r) => r.serial).join() !== after.active.map((r) => r.serial).join() ||
      kind === "state" && Boolean(before.statuses[k!]) !== Boolean(after.statuses[k!]) ||
      kind === "resource" && (before.resources[k!] !== after.resources[k!] ||
        before.active.some((r) => r.reserved[k!]) !== after.active.some((r) => r.reserved[k!])) ||
      kind === "attribute" && before.attributes[k!] !== after.attributes[k!] ||
      kind === "trait" && before.traits[k!] !== after.traits[k!]) keys.push(key);
  }
  signal(ctx, keys);
  for (const f of facts) if (f.origin && (f.phase === "complete" || f.phase === "fail" || f.phase === "interrupt")) {
    ctx.scheduleAt(ctx.nowMs, RESULT, f);
  }
}

function setTimer(ctx: SimulationContext, chain: Chain, at: number): void {
  if (chain.timer?.at === at) return;
  if (chain.timer) ctx.cancelEvent(chain.timer.sequence);
  if (at < ctx.nowMs) throw new Error("剧情唤醒不得早于当前世界时间");
  chain.timer = { at, sequence: ctx.scheduleAt(at, STORY_TIMER, chain.id) };
}
function clearTimer(ctx: SimulationContext, chain: Chain): void {
  if (chain.timer) ctx.cancelEvent(chain.timer.sequence);
  chain.timer = null;
}

function authorize(d: Definition): void {
  for (const b of Object.values(d.nodes).flatMap((n) => n.branches)) for (const e of b.effects) {
    if (e.type === "environment" || e.type === "weather" || e.type === "schedule") throw new Error(`外来提案不可直接修改：${e.type}`);
  }
}

function register(life: LifeConfig, ctx: SimulationContext, state: StoryState, id: string, raw: Json, proof: string[], check: ((d: Definition) => void) | null = authorize): void {
  if (Object.hasOwn(state.active, id) || Object.hasOwn(state.archive, id)) throw new Error("故事实例 ID 已存在，不可复活");
  if (Object.keys(state.active).length >= state.limits.active) throw new Error("活跃故事容量已满");
  const d = definition(raw, life, state.limits);
  check?.(d);
  const key = defKey(d.id, d.version);
  if (state.definitions[key] && !sameJson(state.definitions[key], d)) throw new Error("同版本定义内容不一致");
  if (proof.some((id) => !state.facts.some((f) => f.id === id && f.at <= ctx.nowMs))) throw new Error("无效因果引用");
  state.definitions[key] = d;
  const chain: Chain = { id, definition: d.id, version: d.version, origin: ctx.nowMs, deadline: ctx.nowMs + d.deadline * MINUTE,
    status: "pending", node: d.entry, entered: false, visits: {}, timer: null, latest: null, causes: proof,
    slot: null, locks: {}, started: false, frozenAt: null, decision: { reasons: ["awaiting-opening"] }, traitsSettled: false };
  state.active[id] = chain;
  setTimer(ctx, chain, ctx.nowMs + d.nodes[d.entry]!.start * MINUTE);
}

// A decision not to go is private. Keep the other participants' appointment
// and departure; they have not been notified of a cancellation.
export function chooseVisit(ctx:SimulationContext,id:string,actor:string,attend:boolean){
  const state=get(ctx),c=state.active[id],slot=c?.slot;
  if(!slot||c.status!=="active"||slot.stage!=="soft"||!slot.actors.includes(actor)||
      slot.depart<=ctx.nowMs||slot.actors.length<2)return false;
  const absent=new Set(slot.absent);
  if(attend)absent.delete(actor);
  else absent.add(actor);
  if(absent.size)slot.absent=[...absent];
  else delete slot.absent;
  save(ctx,state);
  return true;
}

// Recalculate only the time to set out. Neither the promise nor its participants change.
export function leaveForSlot(ctx:SimulationContext,chainId:string,depart:number){
  const state=get(ctx),c=state.active[chainId];
  if(!c?.slot||c.slot.stage!=="soft"||c.status!=="active"||depart<ctx.nowMs||depart>c.slot.start)return;
  c.slot.depart=depart;
  setTimer(ctx,c,depart);
  save(ctx,state);
}

function wFor(life: LifeConfig, ctx: SimulationContext, state: StoryState, chain: Chain): QueryWorld {
  return { life, ctx, story: state, chain };
}
function end(w: QueryWorld, status: Status, reason: string, notify: Notify): void {
  const { ctx, chain, story } = w;
  chain.status = status;
  clearTimer(ctx, chain);
  closeSlot(w, notify);
  const mark = fact(w, `chain-${status}`, status, { reason }, 2);
  applyTraits(w, getDef(story, chain), mark, notify);
  delete story.active[chain.id];
  story.archive[chain.id] = chain;
  notify([`fact:${mark.tag}`], mark.id);
}

function advanceBranch(w: QueryWorld, on: string, p: { reasons: string[]; evidence: string[]; score?: number; slot?: Chain["slot"]; revision?:AppointmentRevision },
  notify: Notify): void {
  const d = getDef(w.story, w.chain);
  const n = d.nodes[w.chain.node]!;
  const b = n.branches.find((b) => b.on === on);
  w.chain.decision = { reasons: p.reasons, result: on, ...(p.score !== undefined ? { score: p.score } : {}) };
  if (!b) {
    end(w, on === "timeout" ? "expired" : "failed", on, notify);
    return;
  }
  if (effectsBlocked(w, b.effects)) {
    if (on === "timeout") { end(w, "expired", "timeout-effects-unavailable", notify); return; }
    w.chain.decision.reasons.push("effect-resource-unavailable");
    setTimer(w.ctx, w.chain, nodeEnd(w, n));
    return;
  }
  if (p.slot) {
    w.chain.slot = p.slot;
    notify(["appointment"]);
  }
  if (on !== "timeout") w.chain.started = true;
  w.chain.visits[w.chain.node] = (w.chain.visits[w.chain.node] ?? 0) + 1;
  w.chain.causes.push(...p.evidence);
  if (n.kind === "choice" && !w.chain.entered && on !== "timeout") {
    const invite = fact(w, "choice-presented", "invitation", { node: w.chain.node, proposedSlot: p.slot?.start ?? null },
      0, n.offer?.actors ?? [n.score!.actor], null, p.evidence);
    notify([`fact:${invite.tag}`], invite.id);
  }
  const commitment = w.chain.slot?.commitment;
  const mark = branchFact(w, b, { node: w.chain.node, score: p.score ?? null, reasons: p.reasons,
    ...(p.revision?{revision:p.revision}:{}) }, n.importance, notify);
  if (p.slot) p.slot.commitment = mark.id;
  if (n.perform && commitment && !mark.causes.some((ref) => ref.id === commitment)) {
    mark.causes.push({ id: commitment, reason: "original-appointment" });
  }
  if (terminal.has(b.next)) { end(w, b.next as Status, on, notify); return; }
  if (n.perform) closeSlot(w, notify);
  if (on !== "retry" && (w.chain.visits[b.next] ?? 0) >= d.nodes[b.next]!.repeat) {
    end(w, "failed", "visit-limit", notify);
    return;
  }
  w.chain.node = b.next;
  w.chain.status = "active";
  w.chain.entered = on === "retry";
  // A retry will reach its lock on the first subsequent pass; future relevant signals
  // can move the same single timer earlier, without polling.
  setTimer(w.ctx, w.chain, Math.max(w.ctx.nowMs, w.chain.origin + d.nodes[b.next]!.start * MINUTE));
}

// A participant supplied new evidence. Wake the existing timer, not a new
// appointment, and recheck feasibility through the same graph transition.
export function reconsiderChoice(ctx:SimulationContext,id:string){
  const state=get(ctx),chain=state.active[id];
  if(!chain||chain.slot||chain.status==="paused"||getDef(state,chain).nodes[chain.node]?.kind!=="choice")return;
  setTimer(ctx,chain,ctx.nowMs);
  save(ctx,state);
}

function tick(life: LifeConfig, ctx: SimulationContext, state: StoryState, chain: Chain, notify: Notify,gate?:ChoiceGate): void {
  if (chain.status === "paused") { end(wFor(life, ctx, state, chain), "expired", "paused-deadline", notify); return; }
  const w = wFor(life, ctx, state, chain);
  const n = getDef(state, chain).nodes[chain.node]!;
  let p = evaluate(w, n,gate);
  if (n.perform && p.kind === "branch" && p.on === "done") {
    const result = perform(w, nodeEnd(w, n), notify);
    w.chain.entered = w.chain.slot?.stage === "actual" || w.chain.entered;
    p = result.kind === "wait" ? { kind: "wait", at: result.at, reasons: [w.chain.slot?.stage ?? "appointment"] }
      : { kind: "branch", on: result.kind, reasons: result.reasons, evidence: p.evidence };
  }
  if (p.kind === "wait") {
    const reasons = p.reasons;
    chain.decision = { reasons };
    setTimer(ctx, chain, p.at);
    return;
  }
  if (p.kind === "branch") { advanceBranch(w, p.on, p, notify); return; }
  if (n.branches.filter((b) => ["pass","fail","retry"].includes(b.on)).some((b) => effectsBlocked(w, b.effects))) {
    chain.decision = { reasons: ["effect-resource-unavailable"] };
    setTimer(ctx, chain, nodeEnd(w, n));
    return;
  }
  chain.entered = true;
  const result = resolveRoll(p, chain.locks[p.check.id], ctx.random(), n);
  chain.locks[p.check.id] = result.lock;
  const roll = fact(w, "probability-check", "encounter", { check: p.check.id, ...result.lock }, n.importance, [p.check.actor], null, p.evidence);
  notify([`fact:${roll.tag}`], roll.id);
  advanceBranch(w, result.on, p, notify);
}

export function applyStoryInput(life: LifeConfig, ctx: SimulationContext, raw: Json, hooks?: StoryHooks, check: (d: Definition) => void = authorize,
  authority?:symbol): void {
  const o = row(raw, "op request id definition causes replaces freeze actor to observation limits", "剧情请求");
  const foreign=hasLocalSocial(life)&&authority!==localSocialAuthority;
  const checkDefinition=(d:Definition)=>{
    if(foreign&&Object.values(d.nodes).some(n=>[...n.branches.flatMap(b=>[b.tag,...b.observations.map(o=>o.tag)]),
      ...(n.routes??[]).map(r=>r.tag)].some(tag=>tag.startsWith(localSocialPrefix))))
      throw Error("本人邀约事实只能由各自的生活选择生成");
    check(d);
  };
  if(foreign){
    const def=o.definition as {id?:unknown}|undefined;
    const refs=[o.id,o.request,def?.id,...(Array.isArray(o.replaces)?o.replaces:[])];
    if(refs.some(ref=>typeof ref==="string"&&ref.startsWith(localSocialPrefix)))throw Error("本人邀约由各自的生活选择办理");
  }
  const request = identifier(o.request);
  const state = get(ctx);
  if (!state.day) throw new Error("故事世界尚未初始化");
  if (state.inputs.includes(request)) return;
  const first = state.nextObservation;
  const notify: Notify = (keys, cause) => signal(ctx, keys, cause);
  if (o.op === "register" || o.op === "replace") {
    if (o.causes !== undefined && (!Array.isArray(o.causes) || o.causes.length > 8)) throw new Error("因果输入超限");
    const proof = (o.causes as Json[] ?? []).map(identifier);
    if (o.op === "replace") {
      if (!Array.isArray(o.replaces) || !o.replaces.length || o.replaces.length > 4) throw new Error("需指定要合并的未来计划");
      for (const old of new Set(o.replaces.map(identifier))) {
        const c = Object.hasOwn(state.active, old) ? state.active[old] : undefined;
        if (!c || c.slot && c.slot.stage !== "soft") throw new Error("只能替换尚未执行的计划");
        end(wFor(life, ctx, state, c), "canceled", "future-replaced", notify);
        proof.push(c.latest!);
      }
    }
    register(life, ctx, state, identifier(o.id), o.definition!, proof, checkDefinition);
  } else if (o.op === "limits") {
    state.limits = limits({ ...state.limits, ...row(o.limits, Object.keys(defaultLimits).join(" "), "容量") });
  } else if (o.op === "tell") {
    const actor = identifier(o.actor);
    const to = identifier(o.to);
    if (actor === to || !Object.hasOwn(life.actors, actor) || !Object.hasOwn(life.actors, to)) throw new Error("转述人物无效");
    const entry = tell(state, ctx.nowMs, actor, to, identifier(o.observation));
    if (entry) notify([`known:${to}:${entry.tag}`]);
  } else {
    const id = identifier(o.id);
    const chain = Object.hasOwn(state.active, id) ? state.active[id]! : undefined;
    if (!chain) throw new Error("故事不在运行，不能改写已结束历史");
    const w = wFor(life, ctx, state, chain);
    if (o.op === "cancel") end(w, "canceled", "requested", notify);
    else if (o.op === "pause") {
      if (chain.status === "paused" || chain.slot && chain.slot.stage !== "soft" ||
          o.freeze !== undefined && typeof o.freeze !== "boolean") throw new Error("当前不可暂停；执行中的约定可取消");
      chain.status = "paused";
      chain.frozenAt = o.freeze === true ? ctx.nowMs : null;
      clearTimer(ctx, chain);
      if (chain.frozenAt === null) setTimer(ctx, chain, Math.min(chain.deadline, nodeEnd(w, getDef(state, chain).nodes[chain.node]!)));
      else if (chain.slot) notify(["appointment"]);
      fact(w, "chain-paused", "paused", { freeze: chain.frozenAt !== null }, 1);
    } else if (o.op === "resume") {
      if (chain.status !== "paused") throw new Error("仅暂停故事可恢复");
      if (chain.frozenAt !== null) {
        const delta = ctx.nowMs - chain.frozenAt;
        chain.origin += delta; chain.deadline += delta; chain.frozenAt = null;
        if (chain.slot) { chain.slot.start += delta; chain.slot.end += delta; chain.slot.depart += delta; notify(["appointment"]); }
      }
      chain.status = "active";
      fact(w, "chain-resumed", "resumed", null, 1);
      setTimer(ctx, chain, ctx.nowMs);
    } else if (o.op === "revise") {
      const old = getDef(state, chain);
      const next = definition(o.definition!, life, state.limits);
      checkDefinition(next);
      if (next.id !== old.id || next.version !== chain.version + 1 || !next.nodes[chain.node] || next.entry !== old.entry)
        throw new Error("修订须递增定义版本并保留当前节点");
      const immutable = new Set([...Object.keys(chain.visits), ...(chain.entered || chain.slot ? [chain.node] : [])]);
      for (const [id, n] of Object.entries(old.nodes)) {
        if (n.check && chain.locks[n.check.id]) immutable.add(id);
        if (immutable.has(id) && !sameJson(n, next.nodes[id])) throw new Error(`不可改写已运行节点：${id}`);
      }
      const deadline = chain.origin + next.deadline * MINUTE;
      if (deadline <= ctx.nowMs || chain.origin + next.nodes[chain.node]!.end * MINUTE <= ctx.nowMs || chain.slot && chain.slot.end > deadline)
        throw new Error("修订时窗已结束或与约定不兼容");
      const key = defKey(next.id, next.version);
      if (state.definitions[key] && !sameJson(state.definitions[key], next)) throw new Error("同版本修订冲突");
      state.definitions[key] = next;
      chain.deadline = deadline;
      chain.version = next.version;
      fact(w, "chain-revised", "revised", { version: next.version }, 2);
      if (chain.status !== "paused") setTimer(ctx, chain, ctx.nowMs);
      else if (chain.frozenAt === null) setTimer(ctx, chain, nodeEnd(w, next.nodes[chain.node]!));
    } else throw new Error("未知剧情请求");
  }
  state.inputs.push(request);
  ctx.note("story.accepted-input", raw);
  save(ctx, state);
  if (first < state.nextObservation) hooks?.claims?.(ctx, state, first);
}

export function applyLocalInvitation(life:LifeConfig,ctx:SimulationContext,request:{op:"register";id:string;definition:Json}|
  {op:"cancel";id:string;request:string}) {
  if(!hasLocalSocial(life)||!request.id.startsWith(localSocialPrefix))throw Error("当前规则未启用本人邀约");
  applyStoryInput(life,ctx,"request" in request?request:{...request,request:request.id},undefined,authorize,localSocialAuthority);
}

// Only called after the two participants have heard and chosen the new terms.
// Probe the ordinary slot finder without the old reservation. A failed probe
// does not release, pause or retime the old invitation or any life action.
export function replaceLocalAppointment(life:LifeConfig,ctx:SimulationContext,previous:string,oldCommitment:string,
  window:{start:number;end:number},raw:Json,proof:readonly [string,string],claims:NonNullable<StoryHooks["claims"]>) {
  if(!supportsLocalSocialRevisions(life)||!previous.startsWith(localSocialPrefix))
    throw Error("当前规则未启用双方改约");
  const state=get(ctx), old=state.active[previous], before=old?.slot, next=definition(raw,life,state.limits);
  if(!old || before?.stage!=="soft" || before.commitment!==oldCommitment ||
    before.start!==window.start || before.end!==window.end || before.depart<=ctx.nowMs)return false;
  if(next.id!==previous+"-v2"||state.active[next.id]||state.archive[next.id])return false;
  authorize(next);
  const node=next.nodes[next.entry]!, offer=node.offer;
  if(node.kind!=="choice"||!offer||!sameJson(offer.actors,before.actors)||offer.action!==before.action)throw Error("改约不可替换当事方或活动");
  const heard=(id:string)=>state.observations.filter(o=>o.fact===id&&o.channel==="notified").map(o=>o.observer);
  const [proposed,affirmed]=proof.map(id=>state.facts.find(f=>f.id===id));
  if(!proposed||!affirmed||proposed.chain!==previous||affirmed.chain!==previous||proposed.order>=affirmed.order||
    proposed.tag!==localRevisionTags.revision||affirmed.tag!==localRevisionTags.revisionYes||
    affirmed.at!==ctx.nowMs||proposed.actors.length!==1||affirmed.actors.length!==1||
    proposed.actors[0]===affirmed.actors[0]||!before.actors.every(a=>[proposed.actors[0],affirmed.actors[0]].includes(a)&&
      heard(proposed.id).includes(a)&&heard(affirmed.id).includes(a)))throw Error("改约缺少各方实际收到的承诺");
  const origin=ctx.nowMs,deadline=origin+next.deadline*MINUTE;
  const terms=row(proposed.data,"version action place from until replaces start end expiresAt","双方听到的改约条件"),
    answer=row(affirmed.data,"version offer","改约同意");
  if(answer.offer!==proposed.id||answer.version!==2||terms.version!==2||terms.replaces!==oldCommitment||
    terms.action!==offer.action||offer.places.length!==1||terms.place!==offer.places[0]||
    terms.start!==before.start||terms.end!==before.end||!(typeof terms.expiresAt==="number"&&origin<terms.expiresAt)||
    typeof terms.from!=="number"||typeof terms.until!=="number"||
    offer.earliest!==Math.ceil((terms.from-origin)/MINUTE)||offer.latest!==Math.floor((terms.until-origin)/MINUTE))
    throw Error("改约同意和计划使用了不同条件");
  const shadow={...state,active:{...state.active}};
  delete shadow.active[previous];
  const selected=chooseSlot(wFor(life,ctx,shadow,{...old,id:next.id,origin,deadline,slot:null}),offer);
  if(!selected.slot)return false;

  const first=state.nextObservation, notify:Notify=(keys,cause)=>signal(ctx,keys,cause);
  end(wFor(life,ctx,state,old),"canceled","consented-replacement",notify);
  register(life,ctx,state,next.id,raw,[...proof,old.latest!]);
  advanceBranch(wFor(life,ctx,state,state.active[next.id]!),"accept",{slot:selected.slot,reasons:["consented-replacement"],evidence:[],
    revision:{previous,oldStart:before.start,oldEnd:before.end,oldPlace:before.place,start:selected.slot.start,end:selected.slot.end}},notify);
  ctx.note("r3.social-replaced",{previous,next:next.id,commitment:oldCommitment,proof:[...proof]});
  save(ctx,state);
  if(first<state.nextObservation)claims(ctx,state,first);
  return true;
}

export function createStoryRegistry(life: LifeConfig, options: StoryOptions = {}, hooks?: StoryHooks) {
  const resolve = options.resolveLife ?? (() => life);
  const registry = createLifeRegistry(life, (ctx, change) => {
    observeLife(ctx, change);
    if (change.kind === "actor" && change.facts.length) {
      hooks?.activity?.(ctx, change);
      if (options.activity) {
        const current = resolve(ctx.getAttribute);
        options.activity(ctx, current, change, f => publishWorldFact(ctx, current, f, hooks?.claims));
      }
    }
  }, resolve, life.economy ? (read, actor) => {
    const active = (read(STORY) as StoryState).active, rules = life.personal?.[actor];
    if (!rules) return new Set(Object.keys(active));
    return new Set(Object.values(active).filter(c => c.status !== "paused" &&
      (rules.opening.some(g => g.id === c.id) || rules.goals.some(g => c.definition === goalDefinition(actor,g.key)))).map(c => c.id));
  } : undefined,options.planning,options.alternatives);
  const config = limits(options.limits ?? {});
  registry.registerSystem({ id: "story", register(r) {
    r.registerAttribute({ id: STORY, initial: initial(config), accepts: (v) =>
      v !== null && typeof v === "object" && !Array.isArray(v) && v.active !== null && typeof v.active === "object" &&
      Array.isArray(v.facts) && Array.isArray(v.observations) && Array.isArray(v.reports) });
    r.registerAttribute({ id: WATCH, initial: {}, accepts: (v) => v !== null && typeof v === "object" && !Array.isArray(v) });
    r.registerBehavior({ id: INIT, run(ctx, raw) {
      const state = get(ctx);
      if (state.day) throw new Error("剧情已初始化");
      if (raw !== false) {
        if (options.opening) {
          state.relationships = json(options.opening.relationships) as StoryState["relationships"];
          for (const f of options.opening.history) addWorldFact(state, life, ctx.nowMs - f.agoMinutes * MINUTE, f, "history");
        }
        for (const item of options.initial ?? []) register(life, ctx, state, identifier(item.id), item.definition,
          (item.causes ?? []).map(tag => {
            const f = state.facts.find(f => f.tag === tag);
            if (!f) throw new Error(`缺少开局因果：${tag}`);
            return f.id;
          }), null);
      }
      const at = nextVirtualMidnight(ctx.nowMs);
      state.day = { at, sequence: ctx.scheduleAt(at, STORY_DAY, null) };
      save(ctx, state);
    } });
    r.registerBehavior({ id: STORY_INPUT, run(ctx, payload) {
      options.externalInput?.(payload);
      applyStoryInput(resolve(ctx.getAttribute), ctx, payload, hooks, (d) => { authorize(d); options.externalDefinition?.(d); });
    } });
    r.registerEvent({ id: STORY_TIMER, handle(ctx, raw) {
      const state = get(ctx);
      const chain = state.active[identifier(raw)];
      if (!chain || chain.timer?.at !== ctx.nowMs) return; // Canceled/obsolete chain cannot emit another result.
      chain.timer = null;
      const first = state.nextObservation;
      const priorFact = state.nextFact;
      const current=resolve(ctx.getAttribute);
      tick(current, ctx, state, chain, (deps, cause) => signal(ctx, deps, cause),options.voluntary);
      if(hooks?.appointmentAdjusted)for(const fact of state.facts.slice(priorFact))if(fact.tag==="appointment-adjusted"){
        const notice=hooks.appointmentAdjusted(ctx,state,fact);
        if(notice)signal(ctx,["known:"+notice.observer+":"+notice.tag],fact.id);
      }
      save(ctx, state);
      if (first < state.nextObservation) hooks?.claims?.(ctx, state, first);
      if (state.nextFact>priorFact) options.afterStep?.(ctx,current,state,priorFact,f=>publishWorldFact(ctx,current,f,hooks?.claims));
    } });
    r.registerEvent({ id: SIGNAL, handle(ctx, raw) {
      const { keys } = from<{ keys: string[]; cause: string | null }>(raw);
      const state = get(ctx);
      const watch = watchOf(state);
      for (const id of new Set(keys.flatMap((key) => watch[key] ?? []))) {
        const chain = state.active[id]!;
        setTimer(ctx, chain, ctx.nowMs);
      }
      save(ctx, state);
    } });
    r.registerEvent({ id: RESULT, handle(ctx, raw) {
      const life = resolve(ctx.getAttribute);
      const f = from<Fact>(raw);
      const state = get(ctx);
      const chain = state.active[f.origin!];
      if (!chain?.slot || !chain.slot.actors.includes(f.actor)) return;
      const w = wFor(life, ctx, state, chain);
      const mark = fact(w, f.action === life.travelAction ? "travel-result" : "activity-result", "execution",
        { action: f.action, actor: f.actor, phase: f.phase, serial: f.serial }, 1, [f.actor], f.place);
      if (chain.slot.stage === "actual" && f.action === chain.slot.action && f.phase === "complete" && !chain.slot.done.includes(f.actor))
        chain.slot.done.push(f.actor);
      if (f.phase !== "complete" || chain.slot.done.length === chain.slot.actors.length || ctx.nowMs >= chain.slot.start)
        setTimer(ctx, chain, ctx.nowMs);
      save(ctx, state);
      signal(ctx, [`fact:${mark.tag}`], mark.id);
    } });
    r.registerEvent({ id: STORY_DAY, handle(ctx) {
      const life = resolve(ctx.getAttribute);
      const state = get(ctx);
      if (state.day?.at !== ctx.nowMs) return;
      const day = dayNumber(ctx.nowMs) - 1;
      if (state.lastDay !== null && day <= state.lastDay) return;
      const report = sift(state, day, Object.keys(life.actors), Object.values(state.active));
      const newDay = day + 1;
      const weekday = (newDay + 4) % 7;
      const meaningful = state.facts.filter((f) => f.at >= day * DAY_MS && f.at < ctx.nowMs && f.importance >= 3).length;
      for (const candidate of options.daily ?? []) {
        if (!candidate.days.includes(weekday) || report.generated.length >= state.limits.newPerDay ||
            (state.limits.importantPerDay > 0 && meaningful > state.limits.importantPerDay && Object.keys(state.active).length > 0) ||
            Object.keys(state.active).length >= state.limits.active) continue;
        const cause = candidate.afterTag ? state.facts.slice().reverse().find((f) => f.tag === candidate.afterTag && f.at < ctx.nowMs) : undefined;
        if (candidate.afterTag && !cause) continue;
        try {
          const id = `${candidate.key}-${newDay}`;
          register(life, ctx, state, id, candidate.definition, cause ? [cause.id] : [], null);
          report.generated.push(id); state.generated++;
          ctx.note("story.accepted-input", { op: "daily", id, definition: candidate.definition });
        } catch (error) {
          ctx.note("story.draft-rejected", { key: candidate.key, reason: error instanceof Error ? error.message : String(error) });
        }
      }
      state.reports.push(report);
      state.lastDay = day;
      const at = ctx.nowMs + DAY_MS;
      state.day = { at, sequence: ctx.scheduleAt(at, STORY_DAY, null) };
      ctx.note("story.daily", { day, selected: report.world.length, generated: report.generated });
      save(ctx, state);
      hooks?.day?.(ctx, state);
      options.review?.(ctx, life);
    } });
  } });
  return registry;
}

export function startStoryWorld(registry: ReturnType<typeof createStoryRegistry>, start: LifeStart): SimulationEngine {
  const engine = startLifeWorld(registry, start);
  engine.runBehavior(INIT, true);
  engine.advanceVirtual(0);
  return engine;
}

export function sendStoryInput(engine: SimulationEngine, data: Json): void {
  engine.runBehavior(STORY_INPUT, data);
  engine.advanceVirtual(0);
}

export function storyView(engine: SimulationEngine): StoryState { return from<StoryState>(engine.attribute(STORY)); }

export function restoreStoryWorld(registry: SimulationRegistry, life: LifeConfig, snapshot: EngineSnapshot): SimulationEngine {
  const engine = new SimulationEngine(registry, snapshot);
  const state = storyView(engine);
  const reports = assertStoryRestore(snapshot, state, life);
  if (!sameJson(engine.attribute(WATCH), watchOf(state))) throw new Error("剧情存档无效：依赖索引不匹配");
  if (!reports) return engine;
  return new SimulationEngine(registry, { ...snapshot,
    world: { ...snapshot.world, attributes: { ...snapshot.world.attributes, [STORY]: { ...state, reports } } } });
}

export function upgradeP2(snapshot: EngineSnapshot, registry: SimulationRegistry): SimulationEngine {
  if (snapshot.world.ruleset !== "life-lab.v1") throw new Error("只可从 P2 生活存档升级");
  const world: WorldState = { ...snapshot.world, ruleset: registry.id, attributes: { ...snapshot.world.attributes,
    [STORY]: registry.attribute(STORY).initial, [WATCH]: registry.attribute(WATCH).initial } };
  for (const key of registry.attributeIds()) if (key.startsWith("life.person.")) {
    const old = world.attributes[key] as Person;
    const current = registry.attribute(key).initial as Person;
    if (!old) throw new Error(`旧存档缺少角色：${key}`);
    world.attributes[key] = { ...old, resources: { ...current.resources, ...old.resources } };
  }
  const engine = new SimulationEngine(registry, { ...snapshot, world });
  engine.runBehavior(INIT, false);
  return engine;
}
