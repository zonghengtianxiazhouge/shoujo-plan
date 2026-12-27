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
  if(typeof key==="string"&&!key.endsWith(":indoor-pace-1"))throw Error("室内移动记录版本不匹配。");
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
  /** Diagnostic marker only; a presentation hold never advances the world. */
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

// The town keeps action evidence (including travel and participants), not a trace of
// the scheduler. The short tuple is lossless: one durable position per action.
type ActionRow = readonly [number, string, string, number, string, number, string, ...Record<string,unknown>[]];
function townRow(row:HistoryEntry):HistoryEntry|ActionRow {
  if(row.kind!=="note"||row.id!=="life.action")return row;
  const {actor,action,serial,phase,progress,place,...extra}=row.payload as import("../life/types.ts").Fact;
  return [row.atMs,actor,action,serial,phase,progress,place,...(Object.keys(extra).length?[extra]:[])];
}
function expandRow(input:unknown[]) {
  if(input.length!==7&&input.length!==8)throw Error("行动记录长度无效");
  const [atMs,actor,action,serial,phase,progress,place,detail]=input;
  if(typeof actor!=="string"||typeof action!=="string"||typeof phase!=="string"||typeof place!=="string"||
    typeof progress!=="number"||!Number.isSafeInteger(serial))throw Error("行动记录无效");
  const extra=detail===undefined?{}:record(detail,"行动详情");
  if(["actor","action","serial","phase","progress","place"].some(k=>Object.hasOwn(extra,k)))throw Error("行动字段重复");
  return {atMs,kind:"note",id:"life.action",payload:{actor,action,serial,phase,progress,place,...extra}};
}
function parseJournal(input: unknown, endMs: number, town=false): readonly HistoryEntry[] {
  let previousTime = 0;
  return array(input, "历史记录").map((raw): HistoryEntry => {
    const data = town&&Array.isArray(raw)?expandRow(raw):record(raw, "历史条目");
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

const TOWN = "asakura-town.v1";
function townSnapshot(snapshot:EngineSnapshot) {
  const {offlineRateUnits:_,...clock}=snapshot.clock;
  return {clock,world:worldCodec.encode(snapshot.world),journal:snapshot.journal.map(townRow)};
}
function unpackSnapshot(input: unknown, town=false): EngineSnapshot {
  const data = record(input, "模拟快照");
  const world = worldCodec.decode(data.world);
  if(town&&world.ruleset!==TOWN)throw Error("存档所属世界不符");
  return {world,clock:parseClockState(town?{...record(data.clock,"时钟"),offlineRateUnits:0}:data.clock),
    journal:parseJournal(data.journal,world.nowMs,town)};
}

type ManualRecord = PlaybackMemory & { snapshot: EngineSnapshot; timeline?: TimelineOrigin };
function playback(data:Record<string,unknown>,snapshot:EngineSnapshot):ManualRecord {
  return {snapshot,...readSight(data.sight,snapshot.journal.length),...readTransfer(data.transfer,snapshot.world.nowMs),
    ...readArrival(data.arrival,snapshot.world.nowMs),...(data.timeline===undefined?{}:{timeline:parseOrigin(data.timeline,snapshot.world.nowMs)})};
}
function manual(input:unknown,town:boolean) {
  const data=record(input,"手动存档");
  return playback(data,unpackSnapshot(data,town));
}
function progress(input:unknown,town:boolean):RuntimeCache {
  const data=record(input,"本机进度"),snapshot=unpackSnapshot(data.snapshot,town);
  const cache={...playback(data,snapshot),checkpointWallMs:integer(data.checkpointWallMs,"缓存时间"),
    ...(data.presentationBlocked===true?{presentationBlocked:true as const}:{})};
  if(town||data.offline===undefined)return cache;
  const offline = record(data.offline, "离线补算");
  if (offline.mode !== "model" && offline.mode !== "program") throw Error("离线补算模式无效");
  const now = cache.snapshot.world.nowMs;
  return {...cache, offline:{mode:offline.mode, ...(offline.targetMs === undefined ? {} :
    {targetMs:integer(offline.targetMs, "剩余离线目标", now, Math.min(MAX_TIME_MS, now + OFFLINE_LIMIT_MS))})}};
}
const saveCodec = new VersionedCodec<ManualRecord,SnapshotDocument & PlaybackMemory & {timeline?:TimelineOrigin}>("shoujo.debug.save",2,
  raw=>manual(raw,false));
const cacheCodec = new VersionedCodec<RuntimeCache, CacheDocument>("shoujo.debug.cache",3,raw=>progress(raw,false));
type TownSnapshot=ReturnType<typeof townSnapshot>;
const townSave=new VersionedCodec<ManualRecord,TownSnapshot & Omit<ManualRecord,"snapshot">>("shoujo.town.save",1,raw=>manual(raw,true));
const townCache=new VersionedCodec<RuntimeCache,Omit<RuntimeCache,"snapshot"|"offline">&{snapshot:TownSnapshot}>(
  "shoujo.town.progress",1,raw=>progress(raw,true));
export class LegacyTownSave extends Error {
  constructor(){super("这是重构前的测试存档，请用原版本打开。当前进度没有改变。");}
}

export function writeManualSave(snapshot: EngineSnapshot, timeline?: TimelineOrigin, transfer?:TransferCursor, arrival?:RoomArrivalCursor, sight?:Sight): string {
  const fields={...readSight(sight,snapshot.journal.length),...(timeline ? {timeline} : {}),...(transfer?{transfer}:{}),...readArrival(arrival,snapshot.world.nowMs)};
  if(snapshot.world.ruleset===TOWN)return JSON.stringify(townSave.encode({...townSnapshot(snapshot),...fields}))+"\n";
  const file=saveCodec.encode({...packSnapshot(snapshot),...fields});
  return JSON.stringify(file,null,2)+"\n";
}

export function readManualSave(text: string): EngineSnapshot {
  return readManualRecord(text).snapshot;
}

export function readManualRecord(text: string,player=false): ManualRecord {
  const raw=record(JSON.parse(text),"存档");
  if(raw.kind==="shoujo.town.save")return townSave.decode(raw);
  if(player&&raw.kind==="shoujo.debug.save"&&record(record(record(raw.data,"手动存档").world,"世界").data,"世界").ruleset===TOWN)
    throw new LegacyTownSave();
  return saveCodec.decode(raw);
}

// Cache only immutable, already serialized rows, never live attributes. An
// engine can only append history; switching worlds invalidates the prefix.
type CheckpointSource=Pick<import("../core/engine.ts").SimulationEngine,"snapshotState"|"historySize"|"historyTail">;
export function checkpointEncoder(){
  let source:CheckpointSource|undefined, count=0, rows="";
  return (engine:CheckpointSource,meta:Omit<RuntimeCache,"snapshot"|"offline">)=>{
    if(engine!==source){source=engine;count=0;rows="";}
    const state=engine.snapshotState();
    if(state.world.ruleset!==TOWN)
      return writeRuntimeCache({...meta,snapshot:{...state,journal:engine.historyTail(engine.historySize)}});
    if(engine.historySize>count){
      const tail=engine.historyTail(engine.historySize-count);
      const appended=JSON.stringify(tail.map(townRow)).slice(1,-1);
      rows+=(count?",":"")+appended;
      count=engine.historySize;
    }
    // Only splice our own serialized arrays. No marker search in player text.
    const snapshot=townSnapshot({...state,journal:[]});
    const {kind,version}=townCache.encode({...meta,snapshot});
    const {journal:_,...head}=snapshot;
    const inside=JSON.stringify(head).slice(0,-1)+',"journal":['+rows+']}';
    return JSON.stringify({kind,version}).slice(0,-1)+',"data":'+
      JSON.stringify(meta).slice(0,-1)+',"snapshot":'+inside+'}}';
  };
}

export function writeRuntimeCache(cache: RuntimeCache): string {
  if(cache.snapshot.world.ruleset===TOWN){
    const {offline:_,snapshot,...rest}=cache;
    return JSON.stringify(townCache.encode({...rest,snapshot:townSnapshot(snapshot)}));
  }
  const file=cacheCodec.encode({...cache,snapshot:packSnapshot(cache.snapshot)});
  return JSON.stringify(file);
}

export function readRuntimeCache(text: string,player=false): RuntimeCache {
  const raw=record(JSON.parse(text),"本机进度");
  if(raw.kind==="shoujo.town.progress")return townCache.decode(raw);
  if(player)throw new LegacyTownSave();
  return cacheCodec.decode(raw);
}
