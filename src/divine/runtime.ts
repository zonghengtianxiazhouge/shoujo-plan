import { SimulationEngine } from "../core/engine.ts";
import { integer } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { AttributeReader, SimulationContext, SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { location, matches } from "../life/places.ts";
import { freshActor, lifeActor, lifeEnvironment, storyLifeCommand, storyLifeEffects } from "../life/runtime.ts";
import { weatherKinds } from "../life/types.ts";
import type { LifeConfig } from "../life/types.ts";
import { addFact, observe } from "../story/ledger.ts";
import { actorDep } from "../story/queries.ts";
import { applyStoryInput, createStoryRegistry, restoreStoryWorld, signal, STORY, storyView, upgradeP2 } from "../story/runtime.ts";
import type { StoryOptions } from "../story/runtime.ts";
import { row } from "../story/schema.ts";
import type { Definition, StoryState } from "../story/types.ts";
import { catalogKinds, catalogLife, resolveCatalog, roleCatalog } from "./catalog.ts";
import { activityAllowed, compileChain, reviseFutureWindow } from "./chains.ts";
import type { OpportunityRules } from "./chains.ts";
import { acquire, bounded, canonical, CATALOG, closed, COMMIT, GRANT, id, initialState, operations, permit, recordGrant, ref, SET_EXTENSIONS, STATE } from "./protocol.ts";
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
export function divineView(engine: SimulationEngine) {
  const state = engine.attribute(STATE) as DivineState;
  // Early V0.6 saves omit this setting. Interpret omission as off without changing their journal or bytes.
  return { ...state, extensionsEnabled: state.extensionsEnabled === true };
}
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

function settle(config: DivineConfig, ctx: SimulationContext, state: DivineState, raw: Json, request: string, index: number): string | null {
  const op = id((raw as Record<string, Json>)?.op);
  const formal = config.formalPowers?.active(ctx.getAttribute) ? config.formalPowers : undefined;
  // Power names in the ledger are stable. They are not executable aliases for contextual operations.
  const require = (power: string) => {
    if (formal && (power==="resource" || power==="weather")) throw new Error("情境权能不能使用旧式资源或天气指令");
    permit(state, config.policy, power);
  };
  if (op==="weather.override" || op==="gift" || op==="passage") {
    if (!formal) throw new Error("这个存档不使用情境权能");
    permit(state,config.policy,op==="weather.override" ? "weather" : op==="gift" ? "resource" : op);
  } else require(op);
  const entries = ctx.getAttribute(CATALOG) as Json[];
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
    if (op === "activity" && d.reward !== undefined) require("resource");
    if (op === "schedule") activityAllowed(id(d.activity), entries, config.opportunities, require, false);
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
    if(existing)config.guardStoryEdit?.(existing.id,"window");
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
    config.guardStoryEdit?.(key,"cancel");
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
        (s.extensionsEnabled === undefined || typeof s.extensionsEnabled === "boolean") &&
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
      ctx.note("divine.granted", { stage, powers: config.policy.stages[stage]! });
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
      if (d.source !== "direct" && d.source !== "wish") throw new Error("无此授权入口");
      if (d.source === "wish" && config.wishAllowed && !config.wishAllowed(ctx.getAttribute))
        throw new Error("神谕尚未觉醒");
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

export function restoreDivine(registry: SimulationRegistry, config: DivineConfig, snapshot: EngineSnapshot,
  oldStoryRuleset = "story-lab.v1"): SimulationEngine {
  if (snapshot.world.ruleset === "life-lab.v1") {
    const legacy = createStoryRegistry({ ...config.life, id: oldStoryRuleset });
    return restoreDivine(registry, config, upgradeP2(snapshot, legacy).snapshot(), oldStoryRuleset);
  }
  let data = snapshot;
  if (snapshot.world.ruleset === oldStoryRuleset && oldStoryRuleset !== registry.id) {
    if (Object.hasOwn(snapshot.world.attributes, STATE) || Object.hasOwn(snapshot.world.attributes, CATALOG))
      throw new Error("旧规则集含未知神权记录");
    data = { ...snapshot, world: { ...snapshot.world, ruleset: registry.id, attributes: { ...snapshot.world.attributes,
      [STATE]: initialState(config.policy), [CATALOG]: [] } } };
  }
  const entries = data.world.attributes[CATALOG];
  if (!Array.isArray(entries)) throw new Error("缺少版本化动态目录");
  const life = catalogLife(config.life, entries);
  const engine = restoreStoryWorld(registry, life, data);
  const state = divineView(engine);
  const story = storyView(engine);
  const grants = initialState(config.policy);
  const check = (op: string) => permit(state, config.policy, op);
  const archivedLimits = { ...story.limits, nodes: 80, branches: 12, maxMinutes: 366 * 1440, bytes: 180_000 };
  for (const [key, recipe] of Object.entries(state.recipes)) {
    const compiled = compileChain(bounded(recipe), life, archivedLimits, config.opportunities, entries, check);
    if (key !== compiled.id + "@" + compiled.version || !Object.hasOwn(story.definitions, key) ||
        canonical(compiled) !== canonical(story.definitions[key]!)) throw new Error("存档中的神权图与授权方案不符");
  }
  for (const key of Object.keys(story.definitions)) if (key.startsWith("divine.") && !Object.hasOwn(state.recipes, key))
    throw new Error("存档神权图缺少授权方案");
  const commits = new Map<string, { at: number; identity: string; source: Json; chains: string[] }>();
  const registered: Json[] = [];
  const domains: Record<string, string> = {};
  let extensionsEnabled = false;
  for (const [position, entry] of data.journal.entries()) {
    if (entry.kind === "behavior" && entry.id === SET_EXTENSIONS) {
      extensionsEnabled = closed(entry.payload);
      continue;
    }
    if (config.contextualGrant && entry.kind==="note" && entry.id===config.contextualGrant.note) {
      const contextual=row(entry.payload,"stage reason","情境觉醒记录");
      const stage=id(contextual.stage);
      if (!config.contextualGrant.stages.includes(stage) || grants.stages.includes(stage) || typeof contextual.reason!=="string")
        throw new Error("情境觉醒记录损坏");
      acquire(grants,config.policy,stage);
      continue;
    }
    if (entry.id === GRANT && (config.scheduledStages ? entry.kind === "event" : entry.kind === "behavior")) {
      const stage = id(entry.payload);
      if (config.scheduledStages && !config.scheduledStages.includes(stage)) throw new Error("正式权能阶段不匹配");
      const prior = data.journal[position - 1];
      if (prior?.kind === "note" && prior.id === "divine.granted" && prior.atMs === entry.atMs) {
        const atGrant = row(prior.payload, "stage powers", "阶段授予记录");
        if (atGrant.stage !== stage || !Array.isArray(atGrant.powers)) throw new Error("阶段授予记录损坏");
        recordGrant(grants, stage, atGrant.powers);
      } else acquire(grants, config.policy, stage); // Early V0.6 fixtures recorded only the stage name.
      continue;
    }
    if (entry.kind !== "behavior" || entry.id !== COMMIT) continue;
    const command = row(entry.payload, "id source identity plan", "已接纳输入");
    const key = id(command.id);
    if (commits.has(key)) throw new Error("存档中同一授权被执行多次");
    const ops = operations(command.plan);
    const identity = command.source === "direct" ? canonical(ops) : command.identity;
    if (typeof identity !== "string" || !Object.hasOwn(state.receipts, key)) throw new Error("交易日志缺少受理回执");
    const chains = new Set<string>();
    for (const operation of ops) {
      const o = operation as Record<string, Json>;
      const kind = id(o.op);
      if (kind === "chain.create" || kind === "chain.revise")
        chains.add(o.target === undefined ? "divine." + id(o.id) : id(o.target));
      if ((catalogKinds as readonly string[]).includes(kind)) registered.push(operation);
      if (kind.startsWith("domain.")) {
        const value = id(o.value);
        if (!config.policy.domains?.[kind]?.values.includes(value)) throw new Error("客观领域的存档定义不兼容");
        domains[kind] = value;
      }
    }
    commits.set(key, { at: entry.atMs, source: command.source!, identity, chains: [...chains] });
  }
  if (canonical(grants.stages) !== canonical(state.stages) || canonical(grants.powers) !== canonical(state.powers))
    throw new Error("存档权能与阶段授予记录不符");
  if (extensionsEnabled !== state.extensionsEnabled) throw new Error("本档扩展权能开关与设置记录不符");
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
  const formal= config.formalPowers?.active(id=>engine.attribute(id)) ? config.formalPowers : undefined;
  validatePassageRestore(data,life,formal?.passage);
  validateWeatherOverrideRestore(data,life,!!formal);
  return engine;
}
