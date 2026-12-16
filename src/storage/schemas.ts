import { OFFLINE_LIMIT_MS, parseClockState } from "../core/clock.ts";
import { array, identifier, integer, json, MAX_TIME_MS, record } from "../core/json.ts";
import { UINT32_MAX } from "../core/random.ts";
import { compareEvents } from "../core/scheduler.ts";
import type { ScheduledEvent } from "../core/scheduler.ts";
import type { EngineSnapshot, HistoryArchive, HistoryEntry, WorldState } from "../core/world.ts";
import { VersionedCodec } from "./codec.ts";
import type { Versioned } from "./codec.ts";
import { parseOrigin } from "./timeline.ts";
import type { TimelineOrigin } from "./timeline.ts";

export interface SnapshotDocument {
  readonly clock: EngineSnapshot["clock"];
  readonly world: Versioned<WorldState>;
  readonly journal: readonly HistoryEntry[];
}

// Optional visual cursor, outside the engine snapshot. Old readers ignore it.
export interface TransferCursor { key:string; at:number; elapsed:number }
/** Optional public camera/locomotion cursor; no indoor movement enters the engine. */
export interface RoomArrivalCursor {
  key:string; target:string; source:string; from:[number,number,number]; yaw:number;
  exit:"rise"|"get_up"|null; at:number; elapsed:number;
}
/** View-only references to witnessed public events. Never include prose or model inputs. */
export type Sight={target:string;seen:number[]};
export interface PlaybackMemory { transfer?:TransferCursor; arrival?:RoomArrivalCursor; sight?:Sight }
function readSight(raw:unknown,n:number):PlaybackMemory{
  if(raw===undefined)return {};
  const data=record(raw,"观察记录");
  if(typeof data.target!=="string"||!/^@?[a-z][a-z0-9-]{0,63}$/u.test(data.target))throw Error("观察对象无效");
  const seen=array(data.seen,"亲眼所见").map(i=>integer(i,"观察位置",0,n-1));
  if(seen.some((v,i)=>i&&seen[i-1]!>=v))throw Error("观察记录次序无效");
  return {sight:{target:data.target,seen}};
}
function readArrival(raw:unknown,now:number):PlaybackMemory {
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return {};
  const {key,target,source,from,yaw,exit,at,elapsed}=raw as Partial<RoomArrivalCursor>;
  const anchor=(s:unknown):s is string=>typeof s==="string" && /^[a-z][a-z0-9-]{0,31}$/u.test(s);
  if(typeof key!=="string"||!key.length||key.length>180||!anchor(target)||!anchor(source)||
    !Array.isArray(from)||from.length!==3||!from.every(x=>typeof x==="number"&&Number.isFinite(x)&&Math.abs(x)<=4)||
    typeof yaw!=="number"||!Number.isFinite(yaw)||Math.abs(yaw)>8||
    exit!==null&&exit!=="rise"&&exit!=="get_up"||typeof at!=="number"||!Number.isSafeInteger(at)||at<0||at>now||
    typeof elapsed!=="number"||!Number.isFinite(elapsed)||elapsed<0||elapsed>25_000)return {};
  return {arrival:{key,target,source,from:[...from],yaw,exit,at,elapsed}};
}
function readTransfer(raw:unknown,now:number):PlaybackMemory {
  if(!raw||typeof raw!=="object")return {};
  const {key,at,elapsed}=raw as Partial<TransferCursor>;
  if(typeof key!=="string" || !key.length || key.length>1024 || typeof at!=="number" ||
     !Number.isSafeInteger(at) || at<0 || at>now || typeof elapsed!=="number" ||
     !Number.isFinite(elapsed) || elapsed<0 || elapsed>MAX_TIME_MS/1000)return {};
  return {transfer:{key,at,elapsed}};
}

export interface RuntimeCache extends PlaybackMemory {
  /** A crash during a presentation must not retrospectively charge the wait as offline life. */
  readonly presentationBlocked?: true;
  readonly checkpointWallMs: number;
  readonly snapshot: EngineSnapshot;
  readonly timeline?: TimelineOrigin;
  readonly offline?: { readonly mode: "model" | "program"; readonly targetMs?: number };
}

interface CacheDocument extends PlaybackMemory {
  readonly presentationBlocked?: true;
  readonly checkpointWallMs: number;
  readonly snapshot: SnapshotDocument;
  readonly offline?: RuntimeCache["offline"];
  readonly timeline?: TimelineOrigin;
}

function parseWorld(input: unknown): WorldState {
  const world = record(input, "世界");
  const nowMs = integer(world.nowMs, "世界时间", 0, MAX_TIME_MS);
  const nextSequence = integer(world.nextSequence, "下一事件序号");
  const random = record(world.random, "随机数");
  const attributes = record(world.attributes, "属性");
  const sequences = new Set<number>();
  const events: ScheduledEvent[] = array(world.events, "事件队列").map((raw) => {
    const data = record(raw, "待执行事件");
    const sequence = integer(data.sequence, "事件序号", 0, nextSequence - 1);
    if (sequences.has(sequence)) throw new Error(`事件序号重复：${sequence}`);
    sequences.add(sequence);
    return {
      atMs: integer(data.atMs, "待执行事件时间", nowMs, MAX_TIME_MS),
      sequence,
      id: identifier(data.id),
      payload: json(data.payload),
    };
  });
  return {
    ruleset: identifier(world.ruleset),
    nowMs,
    random: {
      seed: integer(random.seed, "随机种子", 0, UINT32_MAX),
      state: integer(random.state, "随机状态", 0, UINT32_MAX),
    },
    attributes: Object.fromEntries(Object.entries(attributes).map(([key, value]) => [identifier(key), json(value)])),
    events: events.sort(compareEvents),
    nextSequence,
  };
}

function parseJournal(input: unknown, endMs: number): readonly HistoryEntry[] {
  let previousTime = 0;
  return array(input, "历史记录").map((raw): HistoryEntry => {
    const data = record(raw, "历史条目");
    const atMs = integer(data.atMs, "历史时间", previousTime, MAX_TIME_MS);
    if (atMs > endMs) throw new Error("历史记录晚于世界时间");
    previousTime = atMs;
    const { kind } = data;
    if (kind !== "event" && kind !== "behavior" && kind !== "note") throw new TypeError("未知历史条目类型");
    return { atMs, kind, id: identifier(data.id), payload: json(data.payload) };
  });
}

export const worldCodec = new VersionedCodec("shoujo.world", 1, parseWorld);
export const historyCodec = new VersionedCodec("shoujo.history", 1, (input): HistoryArchive => {
  const archive = record(input, "只读历史档案");
  const endedAtMs = integer(archive.endedAtMs, "归档时刻", 0, MAX_TIME_MS);
  return { ruleset: identifier(archive.ruleset), endedAtMs, entries: parseJournal(archive.entries, endedAtMs) };
});

function packSnapshot(snapshot: EngineSnapshot): SnapshotDocument {
  return { clock: snapshot.clock, world: worldCodec.encode(snapshot.world), journal: snapshot.journal };
}

function unpackSnapshot(input: unknown): EngineSnapshot {
  const data = record(input, "模拟快照");
  const world = worldCodec.decode(data.world);
  return { world, clock: parseClockState(data.clock), journal: parseJournal(data.journal, world.nowMs) };
}

type ManualRecord = PlaybackMemory & { snapshot: EngineSnapshot; timeline?: TimelineOrigin };
const migrations = new Map<number,(data:unknown)=>unknown>([[1, data => data],[2, data => data]]);
const saveCodec = new VersionedCodec<ManualRecord,SnapshotDocument & PlaybackMemory & {timeline?:TimelineOrigin}>("shoujo.debug.save",2, raw => {
  const data = record(raw,"手动存档"), snapshot = unpackSnapshot(data);
  return {snapshot,...readSight(data.sight,snapshot.journal.length),...readTransfer(data.transfer,snapshot.world.nowMs),...readArrival(data.arrival,snapshot.world.nowMs),...(data.timeline === undefined ? {} : {timeline:parseOrigin(data.timeline,snapshot.world.nowMs)})};
}, migrations);
const cacheCodec = new VersionedCodec<RuntimeCache, CacheDocument>("shoujo.debug.cache", 3, (input) => {
  const data = record(input, "运行缓存"), snapshot = unpackSnapshot(data.snapshot);
  const cache = {...(data.presentationBlocked===true?{presentationBlocked:true as const}:{}),checkpointWallMs:integer(data.checkpointWallMs,"缓存时间"),snapshot,...readSight(data.sight,snapshot.journal.length),...readTransfer(data.transfer,snapshot.world.nowMs),...readArrival(data.arrival,snapshot.world.nowMs),
    ...(data.timeline === undefined ? {} : {timeline:parseOrigin(data.timeline,snapshot.world.nowMs)})};
  if (data.offline === undefined) return cache;
  const offline = record(data.offline, "离线补算");
  if (offline.mode !== "model" && offline.mode !== "program") throw Error("离线补算模式无效");
  const now = cache.snapshot.world.nowMs;
  return {...cache, offline:{mode:offline.mode, ...(offline.targetMs === undefined ? {} :
    {targetMs:integer(offline.targetMs, "剩余离线目标", now, Math.min(MAX_TIME_MS, now + OFFLINE_LIMIT_MS))})}};
}, migrations);

export function writeManualSave(snapshot: EngineSnapshot, timeline?: TimelineOrigin, transfer?:TransferCursor, arrival?:RoomArrivalCursor, sight?:Sight): string {
  const file=saveCodec.encode({...packSnapshot(snapshot),...readSight(sight,snapshot.journal.length),...(timeline ? {timeline} : {}),...(transfer?{transfer}:{}),...readArrival(arrival,snapshot.world.nowMs)});
  return JSON.stringify(timeline ? file : {...file,version:1},null,2)+"\n";
}

export function readManualSave(text: string): EngineSnapshot {
  return readManualRecord(text).snapshot;
}

export function readManualRecord(text: string): ManualRecord {
  return saveCodec.decode(JSON.parse(text));
}

export function writeRuntimeCache(cache: RuntimeCache): string {
  const file=cacheCodec.encode({...cache,snapshot:packSnapshot(cache.snapshot)});
  return JSON.stringify(cache.timeline ? file : {...file,version:2});
}

export function readRuntimeCache(text: string): RuntimeCache {
  return cacheCodec.decode(JSON.parse(text));
}
