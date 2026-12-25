import { hasPrivateText } from "../core/private-text.ts";
export { hasPrivateText } from "../core/private-text.ts";
import { integer, json } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { project } from "../life/attributes.ts";
import { location, ordinaryPlace } from "../life/places.ts";
import { journeyEdges } from "../life/network.ts";
import type { Environment, Person } from "../life/types.ts";
import { row } from "../story/schema.ts";
import type { StoryState } from "../story/types.ts";
import { catalogLife } from "./catalog.ts";
import { CATALOG, COMMIT, id, list, operations, STATE } from "./protocol.ts";
import type { DivineState } from "./protocol.ts";
import type { DivineConfig } from "./runtime.ts";

// The adapter owns provenance. Only authored fictional memory may cross this port.
// It must exclude verbatim player conversation, credential settings and private user data.
export type FictionalMemory = { actor: string; at: number; source: string; content: string;
  ref?: string; original?: string; importance?: number; strength?: number; lastRecall?: number | null };
export type FictionalRelations = (world: SimulationEngine) => Record<string, number>;
export type MemoryReader = (world: SimulationEngine) => readonly FictionalMemory[];
export const topics = ["time", "actors", "relations", "cognition", "memories", "history", "future", "places", "facilities",
  "items", "activities", "schedules", "powers", "conditions", "domains"] as const;
const redact = (value: Json): Json => JSON.parse(JSON.stringify(value, (_k, v: unknown) =>
  typeof v === "string" && hasPrivateText(v) ? "〔已省略私密字段〕" : v)) as Json;

export function freezeQueries(engine: SimulationEngine, config: DivineConfig, request: string, digest: string,
  readMemory: MemoryReader = () => [], readPlayerRelations: FictionalRelations = () => ({})) {
  const snap = engine.snapshot();
  const a = snap.world.attributes;
  const life = catalogLife(config.life, a[CATALOG]!);
  const story = a["story.world"] as StoryState;
  const state = a[STATE] as DivineState;
  const now = snap.world.nowMs;
  const people = Object.fromEntries(Object.keys(life.actors).map((actor) => [actor, a["life.person." + actor] as Person]));
  const relations = readPlayerRelations(engine);
  const memories = readMemory(engine).map(({ actor, at, source, content, ref, original, importance, strength, lastRecall }) =>
    ({ actor, at, source, content, ...(ref === undefined ? {} : { ref }), ...(original === undefined ? {} : { original }),
      ...(importance === undefined ? {} : { importance }), ...(strength === undefined ? {} : { strength }),
      ...(lastRecall === undefined ? {} : { lastRecall }) }))
    .filter((m) => Object.hasOwn(life.actors, m.actor) && Number.isSafeInteger(m.at) && m.at <= now && !hasPrivateText(m.content));
  function data(topic: string): Json {
    switch (topic) {
      case "time": return { now, clock: json(snap.clock) };
      case "actors": return json({ ...Object.fromEntries(Object.entries(people).map(([k, p]) =>
        [k, { ...life.actors[k], ...p, ...project(life, p, now), location: location(p) }])),
        ...Object.fromEntries(Object.entries(life.ordinary).map(([k, p]) => [k, { ...p, location: ordinaryPlace(life, k, now) ?? null }])) });
      case "relations": return { characters: story.relationships, player: relations };
      case "cognition": return story.observations;
      case "memories": return memories;
      case "history": return { facts: story.facts, life: snap.journal.filter((e) => ["life.action", "life.resource", "life.schedule", "life.opportunity", "life.decision", "life.external"].includes(e.id) && e.kind === "note") as unknown as Json };
      case "future": return { active: story.active, definitions: story.definitions, archive: story.archive,
        // No raw P4/model transport jobs or input envelopes.
        queue: snap.world.events.map((e) => ({ at: e.atMs, order: e.sequence, kind: e.id,
          ...(e.id === "story.timer" || e.id === "life.wake" ? { target: e.payload } : {}) })) };
      case "places": return json({ places: life.places, edges: journeyEdges(life,a["life.environment"] as Environment), environment: a["life.environment"] });
      case "facilities": return Object.fromEntries(Object.entries(life.places).map(([k, p]) => [k, p.facilities ?? []]));
      case "items": return { capacities: life.inventoryCaps, holdings: Object.fromEntries(Object.entries(people).map(([k,p]) => [k,p.resources])),
        definitions: (a[CATALOG] as Json[]).filter((e) => (e as Record<string, Json>).op === "item") };
      case "activities": return json(life.actions);
      case "domains": return Object.fromEntries(Object.entries(config.policy.domains ?? {}).map(([key, domain]) =>
        [key, { ...domain, value: state.domains?.[key] ?? domain.initial }]));
      case "schedules": return json(Object.fromEntries(Object.entries(people).map(([k, p]) =>
        [k, { weekly: life.actors[k]!.weekly, overrides: p.overrides, outcomes: p.plans, active: p.active }])));
      case "powers": return { stages: state.stages, unlocked: state.powers, extensionsEnabled: state.extensionsEnabled === true,
        ...(config.formalPowers?.active(key=>a[key]!) && state.powers.includes("passage") ?
          {passage:{places:[...config.formalPowers.passage.places],durations:[...config.formalPowers.passage.durations]}} : {}),
        extensions: state.extensionsEnabled ? json(Object.fromEntries(Object.entries(config.policy.extensions.attributes)
          .filter(([power]) => state.powers.includes(power)))) : {}, willingness: json(config.opportunities.willingness),
        offerable: config.opportunities.activities, encounters: json(config.opportunities.encounters ?? {}) };
      case "conditions": return { environment: a["life.environment"]!, commitments: Object.fromEntries(
        Object.entries(story.active).filter(([, c]) => c.slot).map(([k, c]) => [k, c.slot])), limits: story.limits };
      default: throw new Error("没有该只读查询");
    }
  }
  return (raw: Json): Json => {
    if ((raw as Record<string, Json>)?.topic === "validate") {
      const d = row(raw, "topic plan", "可执行性查询");
      const plan = { operations: operations(d.plan) };
      try {
        engine.inspectBehavior(COMMIT, { id: request, source: "wish", identity: digest, plan });
        return { executable: true };
      } catch (error) { return { executable: false, reason: error instanceof Error ? error.message : "不符合条件" }; }
    }
    const d = row(raw, "topic path cursor", "全知只读查询");
    let value = data(id(d.topic));
    for (const key of list(d.path ?? [], 12)) {
      if (typeof key !== "string" || key in Object.prototype || key === "prototype" ||
          typeof value !== "object" || !value || !Object.hasOwn(value, key)) throw new Error("查询路径不存在");
      value = (value as Record<string, Json>)[key]!;
    }
    if (value === null || typeof value !== "object") return { value: redact(value) };
    const entries = Object.entries(value);
    const cursor = integer(d.cursor ?? 0, "页起点", 0, entries.length);
    const rows = entries.slice(cursor, cursor + 8).map(([key, entry]) => {
      if (entry !== null && typeof entry === "object" && JSON.stringify(entry).length > 1400)
        return { key, children: Object.keys(entry).length };
      return { key, value: redact(entry) };
    });
    return json({ rows, next: cursor + rows.length < entries.length ? cursor + rows.length : null });
  };
}
