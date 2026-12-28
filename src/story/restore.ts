import { DAY_MS, nextVirtualMidnight } from "../core/clock.ts";
import { addTime, identifier, integer, json, record, sameJson } from "../core/json.ts";
import type { EngineSnapshot } from "../core/world.ts";
import type { LifeConfig, Person } from "../life/types.ts";
import { dailyObservations } from "./ledger.ts";
import { definition, limits } from "./schema.ts";
import { terminal } from "./types.ts";
import type { Chain, StoryState } from "./types.ts";

export function assertStoryRestore(snapshot: EngineSnapshot, state: StoryState, life: LifeConfig): void {
  const now = snapshot.world.nowMs;
  const fail = (description: string): never => { throw new Error(`剧情存档无效：${description}`); };
  const l = limits(json(state.limits));
  const bySequence = new Map(snapshot.world.events.map((e) => [e.sequence, e]));
  const referenced = new Set<number>();
  const timer = (when: Chain["timer"], kind: string, id: string | null): void => {
    if (!when || !Number.isSafeInteger(when.at) || when.at < now) return fail(`${kind}/${id} 缺少有效计时器`);
    const e = bySequence.get(when.sequence);
    if (!e || e.id !== kind || e.payload !== id || e.atMs !== when.at || referenced.has(e.sequence))
      return fail(`${kind}/${id} 队列引用不匹配`);
    referenced.add(e.sequence);
  };
  // Rebuild the consumed midnight cursor. At exactly midnight the next event
  // may already have run, or it may still be queued; the clock alone cannot tell.
  const opening = snapshot.journal.find(e => e.kind === "behavior" && e.id === "life.boot")?.atMs;
  let due: number | undefined;
  let count = 0;
  let noted = false;
  for (const entry of snapshot.journal) {
    if (entry.id === "story.init") {
      if (due !== undefined || entry.kind !== "behavior" || entry.payload !== true || entry.atMs !== opening || entry.atMs > now) fail("日结起点无效");
      due = nextVirtualMidnight(entry.atMs);
    } else if (entry.id === "story.daily") {
      const receipt = record(entry.payload, "日结记录");
      const report = state.reports[count];
      if (noted || entry.kind !== "note" || entry.atMs !== due || !report ||
          report.day !== entry.atMs / DAY_MS - 1 || receipt.day !== report.day ||
          receipt.selected !== report.world.length) fail("日结报告与结算记录不符");
      noted = true;
    } else if (entry.id === "story.day") {
      if (!noted || entry.kind !== "event" || entry.atMs !== due || entry.atMs > now || entry.payload !== null) fail("日结事件不连续");
      noted = false;
      count++;
      due = nextVirtualMidnight(entry.atMs);
    }
  }
  if (noted || count !== state.reports.length || (state.reports.at(-1)?.day ?? null) !== state.lastDay ||
      due === undefined || state.day?.at !== due) fail("日结检查点与下一次日界不符");
  timer(state.day, "story.day", null);
  for (const [key, value] of Object.entries(record(state.definitions, "图定义"))) {
    // Existing definitions remain loadable if the author subsequently reduces a creation limit.
    const d = definition(json(value), life, {
      ...l, nodes: 80, branches: 12, maxMinutes: 366 * 1440, rolls: 12, visits: 60, bytes: 180_000,
    });
    if (key !== `${d.id}@${d.version}`) fail("定义版本索引不匹配");
  }
  if (!Array.isArray(state.facts) || state.nextFact !== state.facts.length ||
      !Array.isArray(state.observations) || state.nextObservation !== state.observations.length) fail("事实名单或序号损坏");
  const chains = { ...state.archive, ...state.active };
  const factIndex = new Map<string, StoryState["facts"][number]>();
  const frozen = new Map<string, number>();
  const delay = new Map<string, number>();
  for (const [i, f] of state.facts.entries()) {
    if (f.id !== `f-${i}` || f.order !== i || !Number.isSafeInteger(f.at) || f.at < 0 || f.at > now ||
        i > 0 && f.at < state.facts[i-1]!.at ||
        f.chain !== null && !Object.hasOwn(chains, f.chain) ||
        !f.causes.every((c) => factIndex.has(c.id)) || !f.related.every((id) => factIndex.has(id))) fail(`事实账本：${i}`);
    factIndex.set(f.id, f);
    if (f.chain === null) continue;
    if (f.kind === "paused" && f.tag === "chain-paused" && f.data &&
        typeof f.data === "object" && !Array.isArray(f.data) && f.data.freeze === true) {
      if (frozen.has(f.chain) || f.at < chains[f.chain]!.origin) fail("冻结记录不符");
      frozen.set(f.chain, f.at);
    } else if (f.kind === "resumed" && f.tag === "chain-resumed" && f.data === null) {
      const at = frozen.get(f.chain);
      if (at !== undefined) delay.set(f.chain, (delay.get(f.chain) ?? 0) + (f.at - at));
      frozen.delete(f.chain);
    }
  }
  const owned = new Map<string, Set<string>>();
  for (const [table, alive] of [[state.active, true], [state.archive, false]] as const) for (const [key, c] of Object.entries(table)) {
    if (c.id !== key || identifier(c.id) !== key || alive === terminal.has(c.status) ||
        alive && !["pending","active","paused"].includes(c.status) || Object.hasOwn(alive ? state.archive : state.active, key))
      fail(`实例状态错误：${key}`);
    const d = state.definitions[`${c.definition}@${c.version}`];
    const n = d?.nodes[c.node];
    if (!d || !n || !Object.hasOwn(d.nodes, c.node)) return fail(`定义/节点未找到：${key}`);
    const decision = c.decision;
    if (!Array.isArray(decision?.reasons) || !decision.reasons.every((r) => typeof r === "string") ||
        decision.score !== undefined && !Number.isFinite(decision.score) ||
        decision.result !== undefined && typeof decision.result !== "string") fail(`决策记录错误：${key}`);
    if (c.latest !== null && factIndex.get(c.latest)?.chain !== c.id ||
        !c.causes.every(id => factIndex.has(id))) fail(`因果引用错误：${key}`);
    for (const [id, count] of Object.entries(record(c.visits, "剧情访问记录"))) {
      if (!Object.hasOwn(d.nodes, identifier(id))) fail("访问记录不属于当前定义：" + id);
      integer(count, "剧情访问次数", 1);
    }
    record(c.locks, "检定锁");
    for (const [id, lock] of Object.entries(c.locks)) {
      identifier(id);
      const check = Object.values(d.nodes).find((n) => n.check?.id === id)?.check;
      if (!check || lock.attempts < 1 || !Number.isInteger(lock.attempts) || lock.attempts > check.maximum ||
          !Number.isFinite(lock.draw) || !Number.isFinite(lock.chance) ||
          lock.draw < 0 || lock.draw >= 1 || lock.chance < 0 || lock.chance > 1 || lock.pass !== (lock.draw < lock.chance) ||
          lock.locked !== true) fail(`检定锁错误：${key}/${id}`);
    }
    integer(c.origin, "剧情起点", 0, now);
    if (c.windowOrigin !== c.origin + (delay.get(key) ?? 0) || c.windowOrigin > now ||
        c.frozenAt !== (alive ? frozen.get(key) ?? null : null) ||
        c.frozenAt !== null && (c.status !== "paused" || c.frozenAt < c.windowOrigin))
      fail("剧情冻结时间与事实不符：" + key);
    if (c.deadline !== addTime(c.windowOrigin, d.deadline * 60_000)) fail(`截止时间错误：${key}`);
    if (!alive || c.status === "paused" && c.frozenAt !== null) {
      if (c.timer !== null) fail(`已停实例有幽灵计时器：${key}`);
    } else {
      timer(c.timer, "story.timer", c.id);
      if (c.timer!.at > c.deadline) fail(`计时器超过期限：${key}`);
    }
    if (!c.slot) continue;
    const s = c.slot;
    if (!alive || !n.perform || !Object.hasOwn(life.places, s.place) || !Object.hasOwn(life.actions, s.action) ||
        !s.actors.length || !s.actors.every((id) => Object.hasOwn(life.actors, id)) ||
        new Set(s.actors).size !== s.actors.length || !s.done.every((id) => s.actors.includes(id)) ||
        new Set(s.done).size !== s.done.length || !["soft","travel","actual"].includes(s.stage) ||
        s.commitment !== undefined && (factIndex.get(s.commitment)?.chain !== c.id || factIndex.get(s.commitment)?.kind !== "accept") ||
        s.depart > s.start || s.start >= s.end || s.end > c.deadline) fail(`占用错误：${key}`);
    if(s.absent!==undefined&&(!Array.isArray(s.absent)||!s.absent.length||s.stage==="actual"||s.actors.length<2||
      new Set(s.absent).size!==s.absent.length||s.absent.some(id=>!s.actors.includes(id))))fail("缺席名单与约定不符："+key);
    if (s.stage !== "soft") owned.set(key, new Set(s.actors.filter(id=>!s.absent?.includes(id))));
    if (s.stage === "actual") for (const who of s.actors) {
      if (s.done.includes(who)) continue;
      const p = snapshot.world.attributes[`life.person.${who}`] as Person;
      const resultQueued = snapshot.world.events.some((e) => {
        if (e.id !== "story.activity-result" || e.atMs !== now || e.payload === null || typeof e.payload !== "object" || Array.isArray(e.payload)) return false;
        return e.payload.origin === c.id && e.payload.actor === who && e.payload.action === s.action;
      });
      if (!p?.active.some((r) => r.origin === c.id && r.id === s.action) && !resultQueued) fail(`占用没有实际行为：${key}/${who}`);
    }
  }
  for (const id of Object.keys(life.actors)) {
    const p = snapshot.world.attributes[`life.person.${id}`] as Person;
    for (const r of [...p.active, ...p.suspended]) if (r.origin !== undefined && !owned.get(r.origin)?.has(id))
      fail(`实际行为没有对应剧情：${id}/${r.origin}`);
  }
  for (const e of snapshot.world.events) if (["story.timer","story.day"].includes(e.id) && !referenced.has(e.sequence))
    fail(`孤立的剧情定时器：${e.sequence}`);
  const observations = new Map<string, (typeof state.observations)[number]>();
  for (const [i, o] of state.observations.entries()) {
    const source = o.source ? observations.get(o.source) : undefined;
    const parent = o.fact ? factIndex.get(o.fact) : undefined;
    const validSource = o.channel === "told"
      ? source && source.observer === o.from && o.from !== o.observer && source.at <= o.at &&
        source.tag === o.tag && source.chain === o.chain && o.fact === null
      : ["notified","experienced","witnessed"].includes(o.channel) && parent && parent.at === o.at &&
        parent.chain === o.chain && o.source === null && o.from === null;
    if (o.id !== `o-${i}` || o.order !== i || !Number.isSafeInteger(o.at) || o.at < 0 || o.at > now ||
        i > 0 && o.at < state.observations[i-1]!.at || !Object.hasOwn(life.actors, o.observer) ||
        o.chain !== null && !Object.hasOwn(chains, o.chain) || !validSource)
      fail(`人物所知：${i}`);
    observations.set(o.id, o);
  }
  const dayPicks = dailyObservations(state, Object.keys(life.actors));
  for (const report of state.reports) {
    const before = (report.day + 1) * DAY_MS;
    for (const c of report.world) for (const id of c.evidence) {
      const f = factIndex.get(id);
      if (!f || f.at >= before) fail("全知日结引用了未知或未来事实");
    }
    if (report.version !== 2) return fail("日结版本未知");
    const limit = limits({ dailyPicks: report.characterLimit }).dailyPicks;
    if (limit !== report.characterLimit) return fail("人物日结条数配置无效");
    const expected = dayPicks(report.day, limit);
    if (!sameJson(report.characters, expected)) fail("人物日结与可知证据不匹配");
  }
}
