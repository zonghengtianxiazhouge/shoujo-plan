import { identifier, integer, json } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { weatherKinds } from "../life/types.ts";
import type { LifeConfig } from "../life/types.ts";
import { defaultLimits, terminal } from "./types.ts";
import type { Appointment, Branch, Check, DeclaredEffect, Definition, Limit, Node, ObservationRule, Query, Score } from "./types.ts";

type Row = Record<string, Json>;
export function row(v: Json | undefined, fields: string, name: string): Row {
  if (v === undefined || v === null || Array.isArray(v) || typeof v !== "object") throw new TypeError(`${name} 必须是对象`);
  const allowed = fields.split(" ");
  for (const key of Object.keys(v)) if (!allowed.includes(key)) throw new Error(`${name} 含未知字段 ${key}`);
  return v;
}
function items(v: Json | undefined, max: number, label: string): Json[] {
  if (!Array.isArray(v) || v.length > max) throw new Error(`${label} 不是数组或超出上限 ${max}`);
  return v;
}
function finite(v: Json | undefined, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new Error(`数值应在 ${min}～${max}`);
  return v;
}
function flag(v: Json | undefined): boolean {
  if (typeof v !== "boolean") throw new Error("需要布尔值");
  return v;
}
function member<T extends string>(v: Json | undefined, expected: readonly T[]): T {
  if (!expected.includes(v as T)) throw new Error(`未知类型：${String(v)}`);
  return v as T;
}
function ref(v: Json | undefined, table: object): string {
  const id = identifier(v);
  if (!Object.hasOwn(table, id)) throw new Error(`未知引用：${id}`);
  return id;
}
const minute = (v: Json | undefined, end: number, min = 0) => integer(v, "剧情分钟", min, end);
const count = (v: Json | undefined, max: number, min = 1) => integer(v, "数量", min, max);
export function limits(raw: Json): Limit {
  const d = row(raw, Object.keys(defaultLimits).join(" "), "故事配置");
  const top: Limit = { active: 60, newPerDay: 30, importantPerDay: 30, nodes: 80, branches: 12,
    visits: 60, rolls: 12, maxMinutes: 366 * 1440, dailyPicks: 24, bytes: 180_000, traceDepth: 8 };
  return Object.fromEntries(Object.entries(defaultLimits).map(([key, value]) =>
    [key, d[key] === undefined ? value : count(d[key], top[key as keyof Limit], ["newPerDay", "importantPerDay", "dailyPicks"].includes(key) ? 0 : 1)])) as Limit;
}

function query(v: Json, life: LifeConfig, until: number): Query {
  const d = row(v, "type actor key action other op value place tag minute duration withinChain", "条件");
  const type = member(d.type, ["time","resource","attribute","trait","relation","weather","open","reachable","present","state","fact","known","free"] as const);
  if (d.action !== undefined && (type !== "free" || d.key !== undefined && d.key !== d.action)) {
    throw new Error("条件的 action 字段只可指向空闲检查的行为");
  }
  if (d.withinChain !== undefined && (type !== "fact" || d.withinChain !== true)) throw new Error("限定实例的条件只适用于事实");
  const actor = () => ref(d.actor, life.actors);
  const op = () => member(d.op, ["gte","lte","eq"] as const);
  const value = () => finite(d.value, -1_000_000, 1_000_000);
  switch (type) {
    case "time": return { type, minute: minute(d.minute, until) };
    case "resource": return { type, actor: actor(), key: ref(d.key, life.inventoryCaps), op: op(), value: value() };
    case "attribute": return { type, actor: actor(), key: ref(d.key, life.actors[actor()]!.attributes), op: op(), value: value() };
    case "trait": return { type, actor: actor(), key: ref(d.key, life.actors[actor()]!.traits), op: op(), value: value() };
    case "relation": return { type, actor: actor(), other: ref(d.other, life.actors), op: op(), value: value() };
    case "weather": return { type, place: ref(d.place, life.places), value: member(d.value, weatherKinds) };
    case "open": return { type, place: ref(d.place, life.places) };
    case "reachable": case "present": return { type, actor: actor(), place: ref(d.place, life.places) };
    case "state": return { type, actor: actor(), key: ref(d.key, life.states) };
    case "fact": return { type, tag: identifier(d.tag), ...(d.withinChain === true ? {withinChain:true} : {}) };
    case "known": return { type, actor: actor(), tag: identifier(d.tag) };
    // Original proposals use key; persisted v1 definitions use the normalized action field.
    case "free": return { type, actor: actor(), action: ref(d.action ?? d.key, life.actions),
      minute: minute(d.minute, until), duration: minute(d.duration, until, 1) };
  }
}
function effect(v: Json, life: LifeConfig, until: number): DeclaredEffect {
  const d = row(v, "type actor key other delta place closed id minute duration cancel value exact", "效果");
  const type = member(d.type, ["resource","attribute","mood","lasting","relation","environment","weather","schedule"] as const);
  const actor = () => ref(d.actor, life.actors);
  const delta = () => finite(d.delta, -100, 100);
  switch (type) {
    case "resource": return { type, actor: actor(), key: ref(d.key, life.inventoryCaps), delta: integer(d.delta, "物品变化", -1000, 1000),
      ...(d.exact === undefined || !flag(d.exact) ? {} : { exact: true }) };
    case "attribute": return { type, actor: actor(), key: ref(d.key, life.actors[actor()]!.attributes), delta: delta() };
    case "mood": case "lasting": return { type, actor: actor(), key: ref(d.key, life.attributes.mood), delta: delta() };
    case "relation": return { type, actor: actor(), other: ref(d.other, life.actors), delta: delta() };
    case "weather": return { type, place: ref(d.place, life.places), value: member(d.value, weatherKinds) };
    case "environment": return { type, place: ref(d.place, life.places), closed: flag(d.closed) };
    case "schedule": {
      const who = actor();
      const id = identifier(d.id);
      if (!life.actors[who]!.weekly.some((p) => p.id === id)) throw new Error(`未知日程：${id}`);
      return { type, actor: who, id, minute: minute(d.minute, until), duration: minute(d.duration, 1440, 1),
        place: ref(d.place, life.places), cancel: flag(d.cancel) };
    }
  }
}
function observation(v: Json, life: LifeConfig): ObservationRule {
  const d = row(v, "actor channel tag place", "见证");
  const channel = member(d.channel, ["experienced","witnessed","notified"] as const);
  if (channel !== "notified" && !d.place) throw new Error("亲历/目击需要明确地点");
  return { actor: ref(d.actor, life.actors), channel, tag: identifier(d.tag), ...(d.place ? { place: ref(d.place, life.places) } : {}) };
}
function appointment(v: Json, life: LifeConfig, until: number): Appointment {
  const d = row(v, "actors action places earliest latest intervalDays", "约定");
  const actors = items(d.actors, 4, "参与者").map((v) => ref(v, life.actors));
  const places = items(d.places, 10, "地点").map((v) => ref(v, life.places));
  const action = ref(d.action, life.actions);
  const earliest = minute(d.earliest, until);
  const latest = minute(d.latest, until, 1);
  if (actors.length < 1 || places.length < 1 || actors.length !== new Set(actors).size || action === life.travelAction ||
    earliest + life.actions[action]!.minutes > latest) throw new Error("约定的参与者、活动或时间窗不成立");
  if (d.intervalDays===undefined) return {actors,action,places,earliest,latest};
  const intervalDays=integer(d.intervalDays,"可约时段的间隔天数",1,366);
  if (latest-earliest>intervalDays*1440) throw new Error("可约时段不能超过下一次开放日期");
  return {actors,action,places,earliest,latest,intervalDays};
}
function score(v: Json, life: LifeConfig): Score {
  const d = row(v, "actor threshold base trait weight other relationWeight", "邀请评分");
  const actor = ref(d.actor, life.actors);
  return { actor, threshold: finite(d.threshold, -500, 500), base: finite(d.base, -100, 100),
    trait: ref(d.trait, life.actors[actor]!.traits), weight: finite(d.weight, -10, 10),
    ...(d.other ? { other: ref(d.other, life.actors), relationWeight: finite(d.relationWeight ?? 0, -10, 10) } : {}) };
}
function encounter(v: Json, life: LifeConfig, l: Limit, until: number): Check {
  const d = row(v, "id actor attribute base weight maximum unlock", "检定");
  const actor = ref(d.actor, life.actors);
  const maximum = count(d.maximum, l.rolls);
  const out: Check = { id: identifier(d.id), actor, attribute: ref(d.attribute, life.actors[actor]!.attributes),
    base: finite(d.base, 0, 1), weight: finite(d.weight, -2, 2), maximum };
  if (d.unlock) {
    const u = row(d.unlock, "query delta", "解锁");
    out.unlock = { query: query(u.query!, life, until), delta: finite(u.delta, .01, 100) };
  }
  if (maximum > 1 && !out.unlock) throw new Error("重复检定必须声明实质变化条件");
  return out;
}
export function definition(raw: Json, life: LifeConfig, l: Limit): Definition {
  if (JSON.stringify(raw).length > l.bytes) throw new Error("剧情 JSON 超出大小上限");
  const d = row(raw, "id version entry deadline size nodes traits", "剧情");
  const deadline = minute(d.deadline, l.maxMinutes, 1);
  if (!d.nodes || typeof d.nodes !== "object" || Array.isArray(d.nodes)) throw new Error("节点必须是对象");
  const list = Object.entries(d.nodes);
  if (!list.length || list.length > l.nodes) throw new Error("剧情节点数超限");
  const checks = new Set<string>();
  const nodes: Record<string, Node> = Object.fromEntries(list.map(([key, v]) => {
    const id = identifier(key);
    if (terminal.has(id)) throw new Error(`结局保留字：${id}`);
    const o = row(v, "kind start end conditions branches routes repeat score consents check offer perform importance", "节点");
    const kind = member(o.kind, ["objective","choice","encounter"] as const);
    const start = minute(o.start, deadline);
    const end = minute(o.end, deadline, start + 1);
    const conditions = items(o.conditions ?? [], 12, "条件").map((q) => query(q, life, deadline));
    let routes: Node["routes"];
    if (o.routes !== undefined) {
      if (kind !== "objective" || o.perform) throw new Error("只有非履约客观节点可以按事实分流");
      routes = items(o.routes, l.branches, "事实分流").map(item => {
        const r = row(item, "on tag", "事实分流");
        return { on: identifier(r.on), tag: identifier(r.tag) };
      });
      if (!routes.length || new Set(routes.map(r => r.tag)).size !== routes.length ||
          new Set(routes.map(r => r.on)).size !== routes.length || routes.some(r =>
            ["done","timeout","retry","accept","decline","pass","fail","blocked"].includes(r.on)))
        throw new Error("事实分流需要互异的事实与分支名");
    }
    const required = routes ? routes.map(r => r.on) : kind === "choice" ? ["accept","decline"] :
      kind === "encounter" ? ["pass","fail"] : ["done"];
    const allowed = [...required,"timeout"];
    if (kind==="objective" && o.perform) allowed.push("blocked");
    if (kind==="encounter" && o.check && typeof o.check==="object" && !Array.isArray(o.check) && Number(o.check.maximum)>1)
      allowed.push("retry");
    const branches = items(o.branches, l.branches, "分支").map((b): Branch => {
      const a = row(b, "on next effects tag observations", "分支");
      return { on: member(a.on, allowed), next: identifier(a.next), tag: identifier(a.tag),
        effects: items(a.effects ?? [], 12, "效果").map((e) => effect(e, life, deadline)),
        observations: items(a.observations ?? [], 8, "见证").map((e) => observation(e, life)) };
    });
    if (new Set(branches.map((b) => b.on)).size !== branches.length ||
      required.some((on) => !branches.some((b) => b.on === on)))
      throw new Error(`节点 ${id} 缺少分支或分支重复`);
    const node: Node = { kind, start, end, conditions, branches, ...(routes ? {routes} : {}), repeat: count(o.repeat ?? 1, l.visits),
      importance: count(o.importance ?? 1, 5, 0) };
    if (kind === "choice") {
      node.score = score(o.score!, life);
      if (o.offer) {
        node.offer = appointment(o.offer, life, deadline);
        if (!node.offer.actors.includes(node.score.actor)) throw new Error("受邀人不在约定参与者中");
      }
      if (o.consents !== undefined) {
        const extra = items(o.consents, 3, "共同赴约意愿").map((s) => score(s, life));
        const voters = [node.score.actor, ...extra.map((s) => s.actor)];
        if (!node.offer || new Set(voters).size !== voters.length || voters.length !== node.offer.actors.length ||
            voters.some((id) => !node.offer!.actors.includes(id))) throw new Error("共同赴约须逐人核对意愿");
        node.consents = extra;
      }
    } else if (o.score || o.offer || o.consents) throw new Error("只有选择节点可以评分或发邀请");
    if (kind === "encounter") {
      node.check = encounter(o.check!, life, l, deadline);
      if (checks.has(node.check.id)) throw new Error("检定 ID 重复");
      checks.add(node.check.id);
    } else if (o.check) throw new Error("只有遭遇节点可检定");
    if (o.perform !== undefined) {
      if (kind !== "objective" || !flag(o.perform)) throw new Error("实际履约是客观节点");
      node.perform = true;
    }
    return [id, node];
  }));
  const entry = ref(d.entry, nodes);
  const reached = new Set<string>();
  function visit(id: string): void {
    if (terminal.has(id) || reached.has(id)) return;
    reached.add(id);
    const n = nodes[id]!;
    for (const b of n.branches) {
      if (!terminal.has(b.next)) ref(b.next, nodes);
      if (!terminal.has(b.next) && nodes[b.next]!.perform && !n.offer) throw new Error("履约节点必须承接实际邀请");
      if (n.offer && b.on === "accept" && !nodes[b.next]?.perform) throw new Error("接受约定须接到履约节点");
      if (b.on === "retry" && b.next !== id) throw new Error("检定复查必须留在原节点");
      visit(b.next);
    }
  }
  visit(entry);
  if (nodes[entry]!.perform || reached.size !== list.length) throw new Error("存在不可达节点或无来源预约");
  const traits = items(d.traits ?? [], 8, "人格结算").map((t) => {
    const a = row(t, "actor key delta on experience", "人格结算");
    const actor = ref(a.actor, life.actors);
    const on = identifier(a.on);
    if (!terminal.has(on)) throw new Error("人格只能在可识别的结局结算");
    return { actor, key: ref(a.key, life.actors[actor]!.traits), delta: finite(a.delta, -100, 100), on,
      ...(a.experience === undefined ? {} : {experience:identifier(a.experience)}) };
  });
  const size = member(d.size, ["small","medium","large"] as const);
  if (traits.length && size !== "large") throw new Error("人格结算仅适用于大型事件");
  return { id: identifier(d.id), version: count(d.version, 1_000_000), entry, deadline, size, nodes, traits };
}
export const parseJson = (text: string): Json => json(JSON.parse(text));
