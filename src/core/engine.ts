import { VirtualClock } from "./clock.ts";
import type { ClockChannel, OfflineAdvance } from "./clock.ts";
import { addTime, identifier, integer, json, MAX_TIME_MS, sameJson } from "./json.ts";
import type { Json } from "./json.ts";
import { SeededRandom } from "./random.ts";
import type { AttributeReader, SimulationContext, SimulationRegistry } from "./registry.ts";
import { EventQueue } from "./scheduler.ts";
import type { ScheduledEvent } from "./scheduler.ts";
import type { EngineSnapshot, HistoryEntry } from "./world.ts";

const MAX_EVENTS_AT_ONE_INSTANT = 10_000;
// Cache short journals only. Once either bound is reached, release retained strings
// and encode owned records directly. These are cache limits, never history limits.
const MAX_CACHED_ENTRIES = 32_768;
const MAX_JOURNAL_PREFIX = 8 * 1024 * 1024;
const JOURNAL_BLOCK = 256;

function ownedRead(value: Json, member?: string): Json {
  if (member === undefined) return json(value);
  if (value === null || typeof value !== "object" || Array.isArray(value) || !Object.hasOwn(value, member))
    throw new Error(`缺少属性字段：${member}`);
  return json(value[member]);
}

export interface WorldStart {
  readonly seed: number;
  readonly startMs: number;
}

export class SimulationAdvanceError extends Error {}

export class SimulationEngine {
  readonly #registry: SimulationRegistry;
  #queue = new EventQueue();
  #random: SeededRandom;
  #attributes = new Map<string, Json>();
  #history: HistoryEntry[];
  // Only allocated by a real checkpoint. Committed history is append-only between
  // continuation installs. Strings cannot expose mutable engine-owned references.
  #encodedJournal = "";
  #encodedCount = 0;
  #checkpointCacheDisabled = false;
  #encodedAttributes = new WeakMap<object, string>();
  #clock: VirtualClock;
  #nowMs = 0;
  #nextSequence = 0;
  readonly #listeners = new Map<string, Set<() => void>>();

  constructor(registry: SimulationRegistry, initial: WorldStart | EngineSnapshot) {
    this.#registry = registry;
    registry.seal();
    if ("seed" in initial) {
      this.#clock = new VirtualClock();
      this.#nowMs = integer(initial.startMs, "世界起点", 0, MAX_TIME_MS);
      this.#random = new SeededRandom(initial.seed);
      this.#history = [];
      for (const id of registry.attributeIds()) this.#attributes.set(id, registry.attribute(id).initial);
      return;
    }
    const { world } = initial;
    if (world.ruleset !== registry.id) throw new Error(`规则集不匹配：${world.ruleset}（需要 ${registry.id}）`);
    this.#clock = new VirtualClock(initial.clock);
    this.#random = new SeededRandom(world.random.seed, world.random.state);
    this.#nowMs = world.nowMs;
    this.#nextSequence = world.nextSequence;
    for (const id of registry.attributeIds()) {
      if (!Object.hasOwn(world.attributes, id)) throw new Error(`存档缺少属性：${id}`);
    }
    for (const [id, value] of Object.entries(world.attributes)) this.#attributes.set(id, this.#validatedAttribute(id, value, (key) => json(world.attributes[key])));
    for (const event of world.events) {
      registry.event(event.id);
      this.#queue.push({ ...event, payload: json(event.payload) });
    }
    registry.validateRestore?.(initial, (id) => this.attribute(id));
    this.#history = initial.journal.map((entry) => ({ ...entry, payload: json(entry.payload) }));
  }

  get nowMs(): number { return this.#nowMs; }
  get paused(): boolean { return this.#clock.snapshot().paused; }
  get ended(): boolean { return this.#registry.stopped(id => this.attribute(id)); }
  get nextSequence(): number { return this.#nextSequence; }
  get historySize(): number { return this.#history.length; }
  get pendingEventCount(): number { return this.#queue.size; }

  // Wake external work only after the synchronous transaction has committed.
  onCommit(ids: string[], wake: () => void): () => void {
    for (const id of ids) {
      if (!this.#listeners.has(id)) this.#listeners.set(id, new Set());
      this.#listeners.get(id)!.add(wake);
    }
    return () => { for (const id of ids) this.#listeners.get(id)?.delete(wake); };
  }

  rate(channel: ClockChannel): number { return this.#clock.rate(channel); }
  setRate(channel: ClockChannel, rate: number): void { this.#clock.setRate(channel, rate); }
  setPaused(paused: boolean): void { this.#clock.setPaused(paused); }

  attribute(id: string, member?: string): Json {
    if (!this.#attributes.has(id)) throw new Error(`未注册的属性：${id}`);
    return ownedRead(this.#attributes.get(id)!, member);
  }

  historyTail(count: number): HistoryEntry[] {
    integer(count, "日志条数");
    return this.#history.slice(Math.max(0, this.#history.length - count))
      .map((entry) => ({ ...entry, payload: json(entry.payload) }));
  }

  /** Newest first, down to (and including) the supplied journal index. Check the
   * selector before copying each entry; callers may narrow it once a window fills. */
  *recentHistorySince(index: number, ids: ReadonlySet<string>): Generator<HistoryEntry> {
    integer(index, "日志位置", 0, this.#history.length);
    for (let i = this.#history.length - 1; i >= index; --i) {
      const entry = this.#history[i]!;
      if (ids.has(entry.id)) yield { ...entry, payload: json(entry.payload) };
    }
  }

  /** Copy only selected committed entries from an inclusive virtual-time interval. */
  historyBetween(from: number, through: number, ids: ReadonlySet<string>): HistoryEntry[] {
    let lo = 0, hi = this.#history.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (this.#history[mid]!.atMs < from) lo = mid + 1;
      else hi = mid;
    }
    const result: HistoryEntry[] = [];
    for (let i = lo; i < this.#history.length; i++) {
      const entry = this.#history[i]!;
      if (entry.atMs > through) break;
      if (ids.has(entry.id)) result.push({ ...entry, payload: json(entry.payload) });
    }
    return result;
  }

  #releaseCheckpointCache(): void {
    this.#checkpointCacheDisabled = true;
    this.#encodedJournal = "";
    this.#encodedCount = 0;
    this.#encodedAttributes = new WeakMap();
  }

  /** Synchronous compact JSON for a checkpoint; same data/field order as snapshot().
   * Retains only a serialized history prefix and weakly held immutable attribute values.
   * No disk access or storage version decisions belong to the simulation. */
  checkpointJSON(): {clock: string; world: string; journal: string} {
    if (!this.#checkpointCacheDisabled && this.#history.length >= MAX_CACHED_ENTRIES) this.#releaseCheckpointCache();
    const attributes: string[] = [];
    for (const [id, value] of this.#attributes) {
      let encoded: string;
      if (!this.#checkpointCacheDisabled && value !== null && typeof value === "object") {
        const cached = this.#encodedAttributes.get(value);
        encoded = cached ?? JSON.stringify(value);
        if (cached === undefined) this.#encodedAttributes.set(value, encoded);
      } else encoded = JSON.stringify(value);
      attributes.push(JSON.stringify(id) + ":" + encoded);
    }
    const world = `{"ruleset":${JSON.stringify(this.#registry.id)},"nowMs":${this.#nowMs},` +
      `"random":${JSON.stringify(this.#random.snapshot())},"attributes":{${attributes.join(",")}},` +
      `"events":${JSON.stringify(this.#queue.ordered())},"nextSequence":${this.#nextSequence}}`;
    while (!this.#checkpointCacheDisabled && this.#encodedCount < this.#history.length) {
      const end = Math.min(this.#history.length, this.#encodedCount + JOURNAL_BLOCK);
      const block = JSON.stringify(this.#history.slice(this.#encodedCount,end)).slice(1,-1);
      const comma = this.#encodedCount === 0 ? "" : ",";
      if (this.#encodedJournal.length + comma.length + block.length > MAX_JOURNAL_PREFIX) {
        this.#releaseCheckpointCache();
        break;
      }
      this.#encodedJournal += comma + block;
      this.#encodedCount = end;
    }
    const journal = this.#checkpointCacheDisabled ? JSON.stringify(this.#history) : "[" + this.#encodedJournal + "]";
    return { clock: JSON.stringify(this.#clock.snapshot()), world, journal };
  }

  snapshot(): EngineSnapshot {
    return {
      clock: this.#clock.snapshot(),
      world: {
        ruleset: this.#registry.id,
        nowMs: this.#nowMs,
        random: this.#random.snapshot(),
        attributes: Object.fromEntries([...this.#attributes].map(([id, value]) => [id, json(value)])),
        events: this.#queue.ordered().map((event) => ({ ...event, payload: json(event.payload) })),
        nextSequence: this.#nextSequence,
      },
      journal: this.historyTail(this.#history.length),
    };
  }

  /** Install only a persisted continuation of the same world, leaving the
   * clock/observer handles to this engine intact. The caller holds its write
   * window from taking `base` until the persistence transaction completes. */
  installPersistedContinuation(base:EngineSnapshot, staged:SimulationEngine):void {
    const end=staged.snapshot();
    if(staged===this || staged.#registry!==this.#registry || !sameJson(json(this.snapshot()),json(base)) ||
      end.world.nowMs!==base.world.nowMs || !sameJson(json(end.clock),json(base.clock)) ||
      end.journal.length<=base.journal.length || !sameJson(json(end.journal.slice(0,base.journal.length)),json(base.journal)))
      throw Error("不能应用已落盘的不同世界或非续行快照");
    // The snapshot is an owned copy; the staged engine cannot mutate this one.
    const queue=new EventQueue();
    for(const event of end.world.events)queue.push(event);
    this.#queue=queue;
    this.#attributes=new Map(Object.entries(end.world.attributes));
    this.#random=new SeededRandom(end.world.random.seed,end.world.random.state);
    this.#nextSequence=end.world.nextSequence;
    this.#history=[...end.journal];
    // A restored branch can have identical values but different object key insertion order.
    this.#encodedCount=0;
    this.#encodedJournal="";
    this.#checkpointCacheDisabled=false;
    this.#encodedAttributes=new WeakMap();
    for(const id of new Set(end.journal.slice(base.journal.length).map(entry=>entry.id)))
      for(const wake of this.#listeners.get(id)??[]) void Promise.resolve().then(wake);
  }

  scheduleAt(atMs: number, id: string, payload: Json): void {
    const event = this.#newEvent(atMs, id, payload, this.#nextSequence);
    this.#nextSequence = integer(event.sequence + 1, "事件序号");
    this.#queue.push(event);
  }

  runBehavior(id: string, input: Json): void {
    if (this.ended) throw new Error("这段人生已经结束。可以阅读人生档案，或手动读回此前的存档。");
    const def = this.#registry.behavior(id);
    this.#invoke("behavior", id, input, def.run);
  }

  // Use the normal transaction, including staged RNG and timers, then discard it.
  inspectBehavior(id: string, input: Json): void {
    this.#invoke("behavior", id, input, this.#registry.behavior(id).run, false);
  }

  advanceOnline(elapsedMs: number): number {
    if (this.ended) return 0;
    const before = this.#nowMs;
    const next = new VirtualClock(this.#clock.snapshot());
    const advance = next.advanceOnline(elapsedMs);
    if (advance > 0) this.advanceVirtual(advance);
    this.#clock = next;
    return this.#nowMs - before;
  }

  catchUp(elapsedMs: number): OfflineAdvance {
    const next = new VirtualClock(this.#clock.snapshot());
    const result = next.catchUp(elapsedMs);
    const before = this.#nowMs;
    if (result.advancedMs > 0) this.advanceVirtual(result.advancedMs);
    this.#clock = next;
    return { ...result, advancedMs: this.#nowMs - before };
  }

  // The session persists the returned budget as an absolute target before consuming it by day.
  reserveOffline(elapsedMs: number, allowanceMs?: number): OfflineAdvance {
    return this.#clock.catchUp(elapsedMs,allowanceMs);
  }

  // 调试/批量模拟入口，直接推进虚拟时间，不消耗真实时钟余数。
  advanceVirtual(deltaMs: number): void {
    const target = addTime(this.#nowMs, integer(deltaMs, "虚拟经过时间"));
    let processedAtInstant = 0;
    let instant = -1;
    while (!this.ended) {
      const event = this.#queue.peek();
      if (!event || event.atMs > target) break;
      if (event.atMs !== instant) {
        instant = event.atMs;
        processedAtInstant = 0;
      }
      if (++processedAtInstant > MAX_EVENTS_AT_ONE_INSTANT) {
        throw new SimulationAdvanceError(`同一虚拟时刻的事件超过 ${MAX_EVENTS_AT_ONE_INSTANT} 条：${instant} ms；检查循环调度`);
      }
      this.#queue.pop();
      const lastCommittedMs = this.#nowMs;
      this.#nowMs = event.atMs;
      try {
        this.#invoke("event", event.id, event.payload, this.#registry.event(event.id).handle);
      } catch (error) {
        this.#nowMs = lastCommittedMs;
        this.#queue.push(event);
        const detail = error instanceof Error ? error.message : String(error);
        throw new SimulationAdvanceError(`事件 ${event.id}（${event.atMs} ms）结算失败：${detail}`, { cause: error });
      }
    }
    if (!this.ended) this.#nowMs = target;
  }

  #validatedAttribute(id: string, value: Json, read: AttributeReader): Json {
    const data = json(value);
    if (!this.#registry.acceptsAttribute(id, data, read)) throw new TypeError(`属性值无效：${id}`);
    return data;
  }

  #newEvent(atMs: number, id: string, payload: Json, sequence: number): ScheduledEvent {
    this.#registry.event(id);
    return { atMs: integer(atMs, "事件时间", this.#nowMs, MAX_TIME_MS), sequence, id, payload: json(payload) };
  }

  #invoke(kind: "behavior" | "event", id: string, input: Json, run: (context: SimulationContext, data: Json) => void, commit = true): void {
    const payload = json(input);
    const atMs = this.#nowMs;
    const attributes = new Map<string, Json>();
    const events: ScheduledEvent[] = [];
    const canceled = new Set<number>();
    const notes: HistoryEntry[] = [];
    let sequence = this.#nextSequence;
    const { seed, state } = this.#random.snapshot();
    const random = new SeededRandom(seed, state);
    const read: SimulationContext["getAttribute"] = (key, member) =>
      attributes.has(key) ? ownedRead(attributes.get(key)!, member) : this.attribute(key, member);
    const journalStart = this.#history.length;
    const result = run({
      nowMs: atMs,
      get journalCursor() { return journalStart + notes.length; },
      getAttribute: read,
      setAttribute: (key, value) => { attributes.set(key, this.#validatedAttribute(key, value, read)); },
      random: () => random.next(),
      scheduleAt: (at, key, data) => {
        const event = this.#newEvent(at, key, data, sequence);
        sequence = integer(sequence + 1, "事件序号");
        events.push(event);
        return event.sequence;
      },
      cancelEvent: (key) => { canceled.add(integer(key, "事件序号")); },
      note: (key, data) => { notes.push({ atMs, kind: "note", id: identifier(key), payload: json(data) }); },
      historyBetween: (from,through,ids) => [
        ...this.historyBetween(from,Math.min(atMs,through),ids),
        ...(from<=atMs&&atMs<=through?notes.filter(n=>ids.has(n.id)).map(n=>({...n,payload:json(n.payload)})):[]),
      ],
    }, json(payload));
    if (result !== undefined) throw new Error(`${id} 必须同步结算且不返回值`);
    if (!commit) return;
    for (const [key, value] of attributes) this.#attributes.set(key, value);
    for (const key of canceled) this.#queue.remove(key);
    for (const event of events) if (!canceled.has(event.sequence)) this.#queue.push(event);
    for (const note of notes) this.#history.push(note);
    this.#nextSequence = sequence;
    this.#random = new SeededRandom(seed, random.snapshot().state);
    this.#history.push({ atMs, kind, id, payload });
    for (const wake of this.#listeners.get(id) ?? []) void Promise.resolve().then(wake);
  }
}
