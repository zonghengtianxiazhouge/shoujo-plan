import { integer, json } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { weatherKinds } from "../life/types.ts";
import type { LifeConfig } from "../life/types.ts";
import { definition, row } from "../story/schema.ts";
import type { Check, Chain, DeclaredEffect, Definition, Limit, ObservationRule, Score } from "../story/types.ts";
import { closed, id, list, minute, ref } from "./protocol.ts";

export type OpportunityRules = {
  willingness: Record<string, Omit<Score, "actor">>;
  activities: string[];
  encounters?: Record<string, Omit<Check, "id" | "actor" | "maximum" | "unlock">>;
};
export function activityAllowed(action: string, entries: Json[], rules: OpportunityRules, require: (op: string) => void,
  voluntary: boolean): void {
  const dynamic = entries.find((e) => typeof e === "object" && e !== null && !Array.isArray(e) && e.op === "activity" && e.id === action);
  if (dynamic) {
    if ((dynamic as Record<string, Json>).reward !== undefined) require("resource");
  } else if (!voluntary || !rules.activities.includes(action)) throw new Error("该活动未注册为可提议的活动");
}

export function effect(raw: Json, life: LifeConfig, require: (op: string) => void): DeclaredEffect {
  const type = id((raw as Record<string, Json>)?.type);
  require(type);
  if (type === "resource") {
    const d = row(raw, "type actor key delta", "资源效果");
    const delta = integer(d.delta, "物品变化", -1000, 1000);
    if (!delta) throw new Error("资源变化不能是零");
    return { type, actor: ref(d.actor, life.actors), key: ref(d.key, life.inventoryCaps), delta, exact: true };
  }
  if (type === "weather") {
    const d = row(raw, "type place value", "天气效果");
    const value = weatherKinds.find((v) => v === d.value);
    if (!value) throw new Error("天气值未注册");
    return { type, place: ref(d.place, life.places), value };
  }
  if (type === "environment") {
    const d = row(raw, "type place closed", "环境效果");
    return { type, place: ref(d.place, life.places), closed: closed(d.closed) };
  }
  throw new Error("此能力未注册为事件效果");
}

function witnesses(life: LifeConfig, effects: DeclaredEffect[]): ObservationRule[] {
  const result: ObservationRule[] = [];
  for (const e of effects) {
    if (e.type === "resource") result.push({ actor: e.actor, channel: "notified", tag: "divine-resource" });
    if (e.type === "environment" || e.type === "weather") for (const actor of Object.keys(life.actors))
      result.push({ actor, channel: "witnessed", place: e.place, tag: "divine-" + e.type });
  }
  return [...new Map(result.map((o) => [JSON.stringify(o), o])).values()];
}

// Both execution and journal validation must reconstruct the same static graph.
// Only live edits can consult the current visit, slot and pause state.
export function compileWindow(raw: Json, life: LifeConfig, old: Definition, limits: Limit,
  rules: OpportunityRules, entries: Json[], require: (op: string) => void): Definition {
  const d = row(raw, "op target node version start end", "调整未来窗口");
  const name = ref(d.node, old.nodes);
  const start = minute(d.start, 0, old.deadline - 1), end = minute(d.end, start + 1, old.deadline);
  if (old.id.startsWith("divine.") || old.traits.length) throw new Error("仅可调整合法、未运行的外部未来节点");
  for (const n of Object.values(old.nodes)) {
    if (n.offer) activityAllowed(n.offer.action, entries, rules, require, true);
    for (const b of n.branches) {
      if (b.observations.length) throw new Error("外部图含预写认知，不可由神权调整");
      for (const e of b.effects) {
        if (e.type !== "resource" && e.type !== "environment" && e.type !== "weather")
          throw new Error("外部图含未授权的间接效果");
        require(e.type);
      }
    }
  }
  return definition({ ...old, version: integer(d.version, "修订版本", old.version + 1, old.version + 1),
    nodes: { ...old.nodes, [name]: { ...old.nodes[name]!, start, end } } }, life, limits);
}

export function reviseFutureWindow(raw: Json, life: LifeConfig, chain: Chain, old: Definition, now: number, limits: Limit,
  rules: OpportunityRules, entries: Json[], require: (op: string) => void): Definition {
  const next = compileWindow(raw, life, old, limits, rules, entries, require);
  const name = id((raw as Record<string, Json>).node);
  if (chain.visits[name] || chain.node === name && (chain.entered || chain.slot) ||
      chain.windowOrigin + next.nodes[name]!.start * 60_000 < (chain.frozenAt ?? now))
    throw new Error("仅可调整合法、未运行的外部未来节点");
  return next;
}

// Compile a restricted authoring format into normal P3 graphs. Branch outcomes, willingness,
// witness claims and action settlement are supplied by the simulation.
export function compileChain(raw: Json, life: LifeConfig, limits: Limit, rules: OpportunityRules, entries: Json[],
  require: (op: string) => void): Definition {
  const d = row(raw, "op id version deadline steps", "神权事件链");
  const steps = list(d.steps, Math.min(12, limits.nodes), 1);
  const deadline = minute(d.deadline, 1, limits.maxMinutes);
  const nodes: Record<string, Json> = {};
  for (const [index, step] of steps.entries()) {
    const key = "n" + index;
    const next = index + 1 < steps.length ? "n" + (index + 1) : "completed";
    const kind = (step as Record<string, Json>)?.kind;
    if (kind === "occasion") {
      const s = row(step, "kind start end conditions effects", "未来事件");
      const effects = list(s.effects ?? [], 8).map((e) => effect(e, life, require));
      nodes[key] = { kind: "objective", start: s.start!, end: s.end!, conditions: list(s.conditions ?? [], 8),
        branches: [{ on: "done", next, tag: "divine-occurrence", effects, observations: witnesses(life, effects) }] };
    } else if (kind === "encounter") {
      const s = row(step, "kind actor rule start end", "世界遭遇");
      const ruleset = rules.encounters ?? {};
      const check = ruleset[ref(s.rule, ruleset)]!;
      const actor = ref(s.actor, life.actors);
      nodes[key] = { kind: "encounter", start: s.start!, end: s.end!,
        check: { ...check, id: key + "-check", actor, maximum: 1 },
        branches: [{ on: "pass", next, tag: "divine-encounter-passed" },
          { on: "fail", next: "failed", tag: "divine-encounter-missed" }] };
    } else if (kind === "invitation") {
      const s = row(step, "kind actor actors action places start end earliest latest", "机会邀约");
      const actor = ref(s.actor, rules.willingness);
      const action = ref(s.action, life.actions);
      activityAllowed(action, entries, rules, require, true);
      const actors = list(s.actors, 4, 1).map((who) => ref(who, rules.willingness));
      const consents = actors.filter((who) => who !== actor).map((who) => ({ actor: who, ...rules.willingness[who]! }));
      const visit = key + "-visit";
      const notified = (tag: string) => [{ actor, channel: "notified", tag }];
      nodes[key] = { kind: "choice", start: s.start!, end: s.end!, score: { actor, ...rules.willingness[actor]! },
        ...(consents.length ? { consents } : {}), offer: { actors, action, places: list(s.places, 8, 1), earliest: s.earliest!, latest: s.latest! },
        branches: [{ on: "accept", next: visit, tag: "divine-offer-accepted", observations: notified("divine-offer-accepted") },
          { on: "decline", next: "failed", tag: "divine-offer-declined", observations: notified("divine-offer-declined") }] };
      nodes[visit] = { kind: "objective", start: s.start!, end: deadline, perform: true,
        branches: [{ on: "done", next, tag: "divine-activity-completed", observations: notified("divine-activity-completed") },
          { on: "blocked", next: "failed", tag: "divine-activity-missed" }] };
    } else throw new Error("未知的事件节点类型");
  }
  return definition(json({ id: "divine." + id(d.id), version: integer(d.version, "事件链版本", 1, 1_000_000),
    size: "small", entry: "n0", deadline, nodes }), life, limits);
}
