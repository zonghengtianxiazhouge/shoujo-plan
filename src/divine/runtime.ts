import { SimulationEngine } from "../core/engine.ts";
import { integer, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { AttributeReader, SimulationContext, SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { location, matches } from "../life/places.ts";
import { freshActor, lifeActor, lifeEnvironment, storyLifeCommand, storyLifeEffects } from "../life/runtime.ts";
import { weatherKinds } from "../life/types.ts";
import type { LifeConfig } from "../life/types.ts";
import { addFact, observe } from "../story/ledger.ts";
import { actorDep } from "../story/queries.ts";
import { applyStoryInput, createStoryRegistry, restoreStoryWorld, signal, STORY, storyView } from "../story/runtime.ts";
import type { StoryOptions } from "../story/runtime.ts";
import { row } from "../story/schema.ts";
import type { Definition, StoryState } from "../story/types.ts";
import { catalogKinds, catalogLife, resolveCatalog, roleCatalog } from "./catalog.ts";
import { activityAllowed, compileChain, compileWindow, reviseFutureWindow } from "./chains.ts";
import type { OpportunityRules } from "./chains.ts";
import { acquire, canonical, CATALOG, closed, COMMIT, GRANT, id, initialState, operations, permit, ref, SET_EXTENSIONS, STATE } from "./protocol.ts";
import type { DivineState, Policy, Receipt } from "./protocol.ts";
import { applyWeatherOverride, giftResource, validateWeatherOverrideRestore } from "./power-effects.ts";
import { applyPassage, installPassage, validatePassageRestore } from "./passage.ts";
import type { PassageRules } from "./passage.ts";

export type DivineConfig = { life: LifeConfig; policy: Policy; opportunities: OpportunityRules; publicNames?: string[];
  scheduledStages?: readonly string[];
  contextualGrant?: { note: string; stages: readonly string[] };
  guardStoryEdit?: (id:string, change:"window"|"cancel")=>void;
  wishAllowed?: (read: AttributeReader) => boolean;
  formalPowers?: { active: (read:AttributeReader)=>boolean; protagonist:string; passage:PassageRules;
    weatherChanged?:(ctx:SimulationContext,life:LifeConfig)=>void };
  observed?: (ctx: SimulationContext, life: LifeConfig, story: StoryState, firstObservation: number) => void };
export const visibleLife = (engine: SimulationEngine, config: DivineConfig) =>
  roleCatalog(config.life, engine.attribute(CATALOG), config.publicNames);

const stateOf = (ctx: SimulationContext) => ctx.getAttribute(STATE) as DivineState;
const GRANTED = "divine.granted";
export const divineView = (engine: SimulationEngine) => engine.attribute(STATE) as DivineState;
export const divineLife = (engine: SimulationEngine, base: LifeConfig) => resolveCatalog(base, (key) => engine.attribute(key));
// Called from an installed, trusted world hook, never from an external model plan.
export function grantContextualPower(ctx:SimulationContext, config:NonNullable<DivineConfig["contextualGrant"]>,
  policy:Policy, stage:string, reason:string):void {
  if (!config.stages.includes(stage)) throw new Error("未登记的情境觉醒阶段");
  const state=stateOf(ctx);
  if (state.stages.includes(stage)) return;
  acquire(state,policy,stage);
  ctx.setAttribute(STATE,state);
  ctx.note(config.note,{stage,reason});
}


function intervention(config: DivineConfig, ctx: SimulationContext, life: LifeConfig, power: string, place: string | null = null,
  recipient?: string, value?: string, anonymous=false, sky?:string): void {
  const story = ctx.getAttribute(STORY) as StoryState;
  const tag = "divine-" + power.replaceAll(".", "-");
  const mark = addFact(story, ctx.nowMs, { kind: "intervention", chain: null, tag, place, actors: recipient ? [recipient] : [],
    causes: [], related: [], importance: 1, data: { source: "divine", power, ...(value === undefined ? {} : { value }), ...(sky?{sky}:{}) } });
  const first = story.nextObservation;
  const deps = ["fact:" + tag];
  for (const actor of Object.keys(life.actors)) {
    const p = lifeActor(ctx, actor);
    const here = location(p);
    const sees = place && here && matches(life, here, place) && !p.active.some((a) => life.actions[a.id]?.tags?.includes("sleep"));
    // A private operation is not a message identifying its author. Keep the objective
    // receipt; only actual sensory observations of the local change may enter cognition.
    if (anonymous ? !sees : recipient !== actor && !sees) continue;
    observe(story, mark, { actor, tag, channel: !anonymous && recipient === actor ? "notified" : "witnessed" });
    deps.push("known:" + actor + ":" + tag);
  }
  ctx.setAttribute(STORY, story);
  if (story.nextObservation > first) config.observed?.(ctx, life, story, first);
  signal(ctx, deps, mark.id);
}

function authorizeSource(config: DivineConfig, source: Json | undefined, read: AttributeReader): asserts source is "direct" | "wish" {
  if (source !== "direct" && source !== "wish") throw new Error("无此授权入口");
  if (source === "wish" && config.wishAllowed && !config.wishAllowed(read)) throw new Error("神谕尚未觉醒");
}

// Use the same grants at execution time and at each point in the saved journal.
// A town grant is a capability, not permission to invoke its unrestricted lab operation.
function authorize(config: DivineConfig, state: DivineState, formal: boolean, raw: Json, entries: Json[]) {
  const d = raw as Record<string, Json>;
  const op = id(d?.op);
  const require = (power: string) => {
    if (formal && (power === "resource" || power === "weather" || power === "environment"))
      throw new Error("情境权能不能使用旧式资源、天气或环境指令");
    permit(state, config.policy, power);
  };
  if (op === "weather.override" || op === "gift" || op === "passage") {
    if (!formal) throw new Error("这个存档不使用情境权能");
    permit(state, config.policy, op === "weather.override" ? "weather" : op === "gift" ? "resource" : op);
  } else require(op);
  if (op === "activity" && d.reward !== undefined) require("resource");
  if (op === "schedule") activityAllowed(id(d.activity), entries, config.opportunities, require, false);
  if (op === "chain.cancel" || op === "chain.revise" && d.target !== undefined)
    config.guardStoryEdit?.(id(d.target), op === "chain.cancel" ? "cancel" : "window");
  return { op, require };
}

function settle(config: DivineConfig, ctx: SimulationContext, state: DivineState, raw: Json, request: string, index: number): string | null {
  const formal = config.formalPowers?.active(ctx.getAttribute) ? config.formalPowers : undefined;
  const entries = ctx.getAttribute(CATALOG) as Json[];
  const { op, require } = authorize(config, state, !!formal, raw, entries);
  const life = catalogLife(config.life, entries);
  if (op==="weather.override") {
    const result=applyWeatherOverride(life,ctx,formal!.protagonist,raw);
    signal(ctx,["environment"]);
    intervention(config,ctx,life,"weather",result.place,undefined,result.selection,true,result.sky);
    if(result.sky)formal!.weatherChanged?.(ctx,life);
  } else if (op==="passage") {
    const place=applyPassage(ctx,life,formal!.passage,raw);
    signal(ctx,["environment"]);
    intervention(config,ctx,life,"environment",place,undefined,undefined,true);
  } else if ((catalogKinds as readonly string[]).includes(op)) {
    const d = raw as Record<string, Json>;
    ctx.setAttribute(CATALOG, [...entries, raw]);
    if (op === "schedule") {
      const actor = ref(d.actor, life.actors);
      storyLifeEffects(resolveCatalog(config.life, ctx.getAttribute), ctx, actor, "schedule-created", {});
      signal(ctx, [actorDep(actor, "schedule")]);
    } else if (op === "place" || op === "facility") signal(ctx, ["environment"]);
    intervention(config, ctx, life, op);
  } else if (op === "environment" || op === "weather") {
    const d = row(raw, op === "weather" ? "op place weather" : "op place closed", "环境干预");
    const place = ref(d.place, life.places);
    if (op === "weather") {
      const weather = weatherKinds.find((w) => w === d.weather);
      if (!weather) throw new Error("天气值未注册");
      const env = lifeEnvironment(ctx);
      (env.weather ??= {})[place] = weather;
      ctx.setAttribute("life.environment", env);
    } else storyLifeCommand(life, ctx, { type: "environment", place, closed: closed(d.closed) });
    signal(ctx, ["environment"]);
    intervention(config, ctx, life, op, place,undefined,undefined,!!formal);
  } else if (op === "resource" || op==="gift") {
    const d = op==="gift" ? giftResource(life,formal!.protagonist,raw) : row(raw, "op actor key delta", "资源干预");
    const actor = ref(d.actor, life.actors);
    const key = ref(d.key, life.inventoryCaps);
    const delta = integer(d.delta, "物品数量", -1_000_000, 1_000_000);
    const p = freshActor(ctx, actor);
    const held = p.active.reduce((n, run) => n + (run.reserved[key] ?? 0), 0);
    const next = (p.resources[key] ?? 0) + delta;
    if (!delta || next < held || next > life.inventoryCaps[key]!) throw new Error("资源超出可执行范围");
    storyLifeEffects(life, ctx, actor, "divine-resource", { resources: { [key]: delta } });
    signal(ctx, [actorDep(actor, "resource", key)]);
    intervention(config, ctx, life, "resource", null, actor,undefined,!!formal);
  } else if (op === "chain.create" || op === "chain.revise") {
    const story = ctx.getAttribute(STORY) as StoryState;
    const target = (raw as Record<string, Json>).target;
    const existing = op === "chain.revise" && target !== undefined ? story.active[ref(target, story.active)] : undefined;
    const graph = existing ? reviseFutureWindow(raw, life, existing, story.definitions[existing.definition + "@" + existing.version]!,
      ctx.nowMs, story.limits, config.opportunities, entries, require) :
      compileChain(raw, life, story.limits, config.opportunities, entries, require);
    const key = existing?.id ?? graph.id;
    if (op === "chain.create" ? graph.version !== 1 : !Object.hasOwn(story.active, key)) throw new Error("事件链版本或状态冲突");
    applyStoryInput(life, ctx, { op: op === "chain.create" ? "register" : "revise", request: "divine." + request + "." + index,
      id: key, definition: graph }, undefined, () => { /* The graph was compiled from capability-checked operations above. */ });
    if (!existing) state.recipes[key + "@" + graph.version] = raw;
    intervention(config, ctx, life, op);
    return key;
  } else if (op === "chain.cancel") {
    const d = row(raw, "op target", "撤回未来事件");
    const story = ctx.getAttribute(STORY) as StoryState;
    const key = ref(d.target, story.active);
    const chain = story.active[key]!;
    if (chain.slot && chain.slot.stage !== "soft" || chain.started && !state.recipes[chain.definition + "@" + chain.version])
      throw new Error("只能撤回仍可修改的未来计划");
    applyStoryInput(life, ctx, { op: "cancel", id: key, request: "divine." + request + "." + index });
    intervention(config, ctx, life, op);
  } else if (op.startsWith("domain.")) {
    const d = row(raw, "op value", "已注册客观领域");
    const domain = config.policy.domains![op]!;
    const value = id(d.value);
    if (!domain.values.includes(value)) throw new Error("领域值未登记");
    (state.domains ??= {})[op] = value;
    intervention(config, ctx, life, op, domain.place === undefined ? null : ref(domain.place, life.places), undefined, value);
  } else {
    const d = row(raw, "op delta", "已注册扩展");
    const binding = config.policy.extensions.attributes[op]!;
    const actor = ref(binding.actor, life.actors);
    const key = ref(binding.key, life.actors[actor]!.attributes);
    const delta = integer(d.delta, "扩展变化", -100, 100);
    storyLifeEffects(life, ctx, actor, "divine-extension", { attributes: { [key]: delta } });
    signal(ctx, [actorDep(actor, "attribute", key)]);
    intervention(config, ctx, life, "resource", null, actor,undefined,!!formal);
  }
  return null;
}

function externalDefinition(d: Definition): void {
  if (d.id.startsWith("divine.") || d.traits.length) throw new Error("外部故事无此授权");
  for (const node of Object.values(d.nodes)) for (const b of node.branches) {
    if (b.tag.startsWith("divine-") || b.observations.length || b.effects.length || node.offer || node.perform)
      throw new Error("外部原始剧情不可伪造见证、受理邀约或直接执行效果");
  }
}
export function divineStoryOptions(config: DivineConfig, options: StoryOptions = {}): StoryOptions {
  return { ...options, resolveLife: (read) => resolveCatalog(config.life, read), externalDefinition(d) {
    externalDefinition(d); options.externalDefinition?.(d);
  }, externalInput(raw) {
    options.externalInput?.(raw);
    const d = raw as Record<string, Json>;
    const refs = [d?.id, d?.request, ...(Array.isArray(d?.replaces) ? d.replaces : [])];
    if (refs.some((v) => typeof v === "string" && v.startsWith("divine."))) throw new Error("神权事件须从独立入口处理");
  } };
}

export function installDivine(registry: SimulationRegistry, config: DivineConfig): void {
  registry.registerSystem({ id: "divine", register(r) {
    if (config.formalPowers) installPassage(r,ctx=>resolveCatalog(config.life,ctx.getAttribute),ctx=>signal(ctx,["environment"]));
    r.registerAttribute({ id: CATALOG, initial: [], accepts: (v) => { catalogLife(config.life, v); return true; } });
    r.registerAttribute({ id: STATE, initial: initialState(config.policy), accepts: (v) => {
      const s = v as DivineState;
      return s?.version === 1 && Array.isArray(s.stages) && Array.isArray(s.powers) &&
        typeof s.extensionsEnabled === "boolean" &&
        Boolean(s.receipts && s.recipes && !Array.isArray(s.receipts) && !Array.isArray(s.recipes));
    } });
    r.registerBehavior({ id: SET_EXTENSIONS, run(ctx, value) {
      const s = stateOf(ctx);
      s.extensionsEnabled = closed(value);
      ctx.setAttribute(STATE, s);
    } });
    const grant = (ctx: SimulationContext, raw: Json) => {
      const s = stateOf(ctx);
      const stage = id(raw);
      if (config.contextualGrant?.stages.includes(stage) && s.stages.includes(stage)) return;
      acquire(s, config.policy, stage);
      ctx.note(GRANTED, { stage, powers: config.policy.stages[stage]! });
      ctx.setAttribute(STATE, s);
    };
    if (config.scheduledStages) r.registerEvent({ id: GRANT, handle(ctx, raw) {
      if (!config.scheduledStages!.includes(id(raw))) throw new Error("未登记的正式权能阶段");
      grant(ctx, raw);
    } });
    else r.registerBehavior({ id: GRANT, run: grant });
    r.registerBehavior({ id: COMMIT, run(ctx, raw) {
      const d = row(raw, "id source identity plan", "授权输入");
      const request = id(d.id);
      const state = stateOf(ctx);
      if (Object.hasOwn(state.receipts, request)) throw new Error("请求 ID 已有回执");
      authorizeSource(config, d.source, ctx.getAttribute);
      const ops = operations(d.plan);
      const identity = d.source === "direct" ? canonical(ops) : d.identity;
      if (typeof identity !== "string" || d.source === "wish" && !/^[0-9a-f]{64}$/.test(identity)) throw new Error("请求身份无效");
      const chains = new Set<string>();
      for (const [index, op] of ops.entries()) {
        const chain = settle(config, ctx, state, op, request, index);
        if (chain) chains.add(chain);
      }
      state.receipts[request] = { at: ctx.nowMs, source: d.source, identity, chains: [...chains] };
      ctx.setAttribute(STATE, state);
    } });
  } });
}

export function createDivineRegistry(config: DivineConfig, options: StoryOptions = {}) {
  const registry = createStoryRegistry(config.life, divineStoryOptions(config, options));
  installDivine(registry, config);
  return registry;
}
export function accepted(engine: SimulationEngine, request: string, source: Receipt["source"], identity: string): Receipt | null {
  const receipts = divineView(engine).receipts;
  if (!Object.hasOwn(receipts, request)) return null;
  const receipt = receipts[request]!;
  if (receipt.source !== source || receipt.identity !== identity) throw new Error("请求 ID 与原授权不一致");
  return receipt;
}
export function commitPlan(engine: SimulationEngine, request: string, source: Receipt["source"], plan: Json, digest?: string): Receipt {
  const ops = operations(plan);
  const identity = source === "direct" ? canonical(ops) : digest!;
  const prior = accepted(engine, id(request), source, identity);
  if (prior) return prior;
  engine.runBehavior(COMMIT, { id: request, source, identity: source === "direct" ? null : identity, plan: { operations: ops } });
  return divineView(engine).receipts[request]!;
}
export function directPower(engine: SimulationEngine, request: string, plan: Json): Receipt {
  return commitPlan(engine, request, "direct", plan);
}
export function outcome(engine: SimulationEngine, request: string): "unknown" | "applied" | "pending" | "fulfilled" | "failed" {
  const r = divineView(engine).receipts[id(request)];
  if (!r) return "unknown";
  if (!r.chains.length) return "applied";
  const story = storyView(engine);
  if (r.chains.some((key) => story.archive[key] && story.archive[key]!.status !== "completed")) return "failed";
  return r.chains.every((key) => story.archive[key]?.status === "completed") ? "fulfilled" : "pending";
}

export function restoreDivine(registry: SimulationRegistry, config: DivineConfig, data: EngineSnapshot): SimulationEngine {
  if(data.world.ruleset!==registry.id)throw Error("规则集不匹配，未载入存档。");
  const entries = data.world.attributes[CATALOG];
  if (!Array.isArray(entries)) throw new Error("缺少版本化动态目录");
  const life = catalogLife(config.life, entries);
  const engine = restoreStoryWorld(registry, life, data);
  const state = divineView(engine);
  const story = storyView(engine);
  const grants = initialState(config.policy);
  const formal = config.formalPowers?.active(key => engine.attribute(key)) ? config.formalPowers : undefined;
  const early = new Set<string>();
  const recipes = new Set<string>();
  const archivedLimits = { ...story.limits, nodes: 80, branches: 12, maxMinutes: 366 * 1440, bytes: 180_000 };
  const commits = new Map<string, { at: number; identity: string; source: Json; chains: string[] }>();
  const registered: Json[] = [];
  const domains: Record<string, string> = {};
  for (const [position, entry] of data.journal.entries()) {
    if (entry.kind === "behavior" && entry.id === SET_EXTENSIONS) {
      grants.extensionsEnabled = closed(entry.payload);
      continue;
    }
    if (config.contextualGrant && entry.kind==="note" && entry.id===config.contextualGrant.note) {
      const contextual=row(entry.payload,"stage reason","情境觉醒记录");
      const stage=id(contextual.stage);
      if (!config.contextualGrant.stages.includes(stage) || grants.stages.includes(stage) || typeof contextual.reason!=="string")
        throw new Error("情境觉醒记录损坏");
      early.add(stage);
      acquire(grants,config.policy,stage);
      continue;
    }
    if (entry.id === GRANTED) {
      const next = data.journal[position + 1];
      if (entry.kind !== "note" || next?.id !== GRANT || next.atMs !== entry.atMs) throw new Error("孤立的阶段授予记录");
      continue;
    }
    if (entry.id === GRANT) {
      const stage = id(entry.payload);
      if (config.scheduledStages ? entry.kind !== "event" || !config.scheduledStages.includes(stage) : entry.kind !== "behavior")
        throw new Error("正式权能阶段不匹配");
      const prior = data.journal[position - 1];
      // A contextual awakening consumes this grant early. Its scheduled fallback is a no-op.
      if (early.delete(stage)) {
        if (prior?.id === GRANTED) throw new Error("情境觉醒后重复授予");
        continue;
      }
      const powers = config.policy.stages[ref(stage, config.policy.stages)]!;
      if (prior?.id !== GRANTED || !sameJson(prior.payload, { stage, powers }))
        throw new Error("阶段授予记录与当前权能表不符");
      acquire(grants, config.policy, stage);
      continue;
    }
    if (entry.kind !== "behavior" || entry.id !== COMMIT) continue;
    const command = row(entry.payload, "id source identity plan", "已接纳输入");
    authorizeSource(config, command.source, key => key === STATE ? grants : engine.attribute(key));
    const key = id(command.id);
    if (commits.has(key)) throw new Error("存档中同一授权被执行多次");
    const ops = operations(command.plan);
    const identity = command.source === "direct" ? canonical(ops) : command.identity;
    if (typeof identity !== "string" || !Object.hasOwn(state.receipts, key)) throw new Error("交易日志缺少受理回执");
    const chains = new Set<string>();
    for (const operation of ops) {
      const o = operation as Record<string, Json>;
      const { op: kind, require } = authorize(config, grants, !!formal, operation, registered);
      if (kind === "chain.create" || kind === "chain.revise") {
        if (kind === "chain.revise" && o.target !== undefined) {
          const target = id(o.target);
          const chain = story.active[target] ?? story.archive[target];
          const version = integer(o.version, "修订版本", 2, 1_000_000);
          const old = chain && story.definitions[chain.definition + "@" + (version - 1)];
          if (!chain || chain.version < version || !old) throw new Error("存档修订缺少原始事件链");
          const next = compileWindow(operation, life, old, archivedLimits, config.opportunities, registered, require);
          if (!sameJson(next, story.definitions[chain.definition + "@" + version]))
            throw new Error("目标修订与授权方案不符");
          chains.add(target);
        } else {
          const compiled = compileChain(operation, life, archivedLimits, config.opportunities, registered, require);
          const name = compiled.id + "@" + compiled.version;
          if (recipes.has(name) || !sameJson(operation, state.recipes[name]) || !sameJson(compiled, story.definitions[name]))
            throw new Error("存档中的神权图与授权方案不符");
          recipes.add(name);
          chains.add(compiled.id);
        }
      }
      if ((catalogKinds as readonly string[]).includes(kind)) registered.push(operation);
      if (kind.startsWith("domain.")) {
        const value = id(o.value);
        if (!config.policy.domains?.[kind]?.values.includes(value)) throw new Error("客观领域的存档定义不兼容");
        domains[kind] = value;
      }
    }
    commits.set(key, { at: entry.atMs, source: command.source!, identity, chains: [...chains] });
  }
  if (recipes.size !== Object.keys(state.recipes).length ||
      Object.keys(story.definitions).some(key => key.startsWith("divine.") && !recipes.has(key)))
    throw new Error("存档神权图缺少授权方案");
  if (canonical(grants.stages) !== canonical(state.stages) || canonical(grants.powers) !== canonical(state.powers))
    throw new Error("存档权能与阶段授予记录不符");
  if (grants.extensionsEnabled !== state.extensionsEnabled) throw new Error("本档扩展权能开关与设置记录不符");
  if (canonical(registered) !== canonical(entries)) throw new Error("动态目录与已提交输入不符");
  if (canonical(domains) !== canonical(state.domains ?? {})) throw new Error("客观领域与已提交输入不符");
  for (const [key, receipt] of Object.entries(state.receipts)) {
    const commit = commits.get(key);
    if (!commit || commit.at !== receipt.at || commit.source !== receipt.source || commit.identity !== receipt.identity ||
        canonical(commit.chains) !== canonical(receipt.chains))
      throw new Error("存档授权与提交日志不符");
    id(key); integer(receipt.at, "受理时刻", 0, engine.nowMs);
    if (typeof receipt.identity !== "string" || !["direct", "wish"].includes(receipt.source) ||
        receipt.source === "wish" && !/^[0-9a-f]{64}$/.test(receipt.identity) ||
        !Array.isArray(receipt.chains) || receipt.chains.length > 24 ||
        receipt.chains.some((c) => !Object.hasOwn(story.active, c) && !Object.hasOwn(story.archive, c)))
      throw new Error("存档回执或事件引用无效");
  }
  validatePassageRestore(data,life,formal?.passage);
  validateWeatherOverrideRestore(data,life,!!formal);
  return engine;
}
