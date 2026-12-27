import { OFFLINE_LIMIT_MS, parseClockState } from "../core/clock.ts";
import { array, identifier, integer, json, MAX_TIME_MS, record } from "../core/json.ts";
import { UINT32_MAX } from "../core/random.ts";
import { compareEvents } from "../core/scheduler.ts";
import type { ScheduledEvent } from "../core/scheduler.ts";
import type { EngineSnapshot, HistoryArchive, HistoryEntry, WorldState } from "../core/world.ts";
import { VersionedCodec } from "./codec.ts";
import type { Versioned } from "./codec.ts";
import { playback } from "./playback.ts";
import { TOWN_PROGRESS, TOWN_SAVE } from "./town-format.ts";
import type { PlaybackMemory, RoomArrivalCursor, Sight, TransferCursor } from "./playback.ts";
export type { PlaybackMemory, RoomArrivalCursor, Sight, TransferCursor } from "./playback.ts";
import type { TimelineOrigin } from "./timeline.ts";

export interface SnapshotDocument {
  readonly clock: EngineSnapshot["clock"];
  readonly world: Versioned<WorldState>;
  readonly journal: readonly HistoryEntry[];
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
function townState(snapshot:Omit<EngineSnapshot,"journal">) {
  const {offlineRateUnits:_,...clock}=snapshot.clock;
  return {clock,world:worldCodec.encode(snapshot.world)};
}
function townSnapshot(snapshot:EngineSnapshot) {
  return {...townState(snapshot),journal:snapshot.journal.map(townRow)};
}
function unpackSnapshot(input: unknown, town=false): EngineSnapshot {
  const data = record(input, "模拟快照");
  const world = worldCodec.decode(data.world);
  if(town&&world.ruleset!==TOWN)throw Error("存档所属世界不符");
  return {world,clock:parseClockState(town?{...record(data.clock,"时钟"),offlineRateUnits:0}:data.clock),
    journal:parseJournal(data.journal,world.nowMs,town)};
}

type ManualRecord = PlaybackMemory & { snapshot: EngineSnapshot; timeline?: TimelineOrigin };
function manual(input:unknown,town:boolean):ManualRecord {
  const data=record(input,"手动存档"),snapshot=unpackSnapshot(data,town);
  return {snapshot,...playback(data,snapshot.world.nowMs,snapshot.journal.length)};
}

type CheckpointMeta=Omit<RuntimeCache,"snapshot"|"offline">;
function checkpointMeta(raw:unknown,now:number,count:number):CheckpointMeta {
  const data=record(raw,"进度信息");
  return {...playback(data,now,count),checkpointWallMs:integer(data.checkpointWallMs,"缓存时间"),
    ...(data.presentationBlocked===true?{presentationBlocked:true as const}:{})};
}
function progress(input:unknown,town:boolean):RuntimeCache {
  const data=record(input,"本机进度"),snapshot=unpackSnapshot(data.snapshot,town);
  const cache={snapshot,...checkpointMeta(data,snapshot.world.nowMs,snapshot.journal.length)};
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
const townSave=new VersionedCodec<ManualRecord,TownSnapshot & Omit<ManualRecord,"snapshot">>(
  TOWN_SAVE.kind,TOWN_SAVE.version,raw=>manual(raw,true));
const townCache=new VersionedCodec<RuntimeCache,Omit<RuntimeCache,"snapshot"|"offline">&{snapshot:TownSnapshot}>(
  TOWN_PROGRESS.kind,TOWN_PROGRESS.version,raw=>progress(raw,true));
export class LegacyTownSave extends Error {
  constructor(){super("这是重构前的测试存档，请用原版本打开。当前进度没有改变。");}
}

export function writeManualSave(snapshot: EngineSnapshot, timeline?: TimelineOrigin, transfer?:TransferCursor, arrival?:RoomArrivalCursor, sight?:Sight): string {
  const fields=playback({sight,transfer,arrival,timeline},snapshot.world.nowMs,snapshot.journal.length);
  if(snapshot.world.ruleset===TOWN)return JSON.stringify(townSave.encode({...townSnapshot(snapshot),...fields}))+"\n";
  const file=saveCodec.encode({...packSnapshot(snapshot),...fields});
  return JSON.stringify(file,null,2)+"\n";
}

export function readManualSave(text: string): EngineSnapshot {
  return readManualRecord(text).snapshot;
}

export function readManualRecord(text: string,player=false): ManualRecord {
  const raw=record(JSON.parse(text),"存档");
  if(raw.kind===TOWN_SAVE.kind){
    if(player&&typeof raw.version==="number"&&raw.version>0&&raw.version<TOWN_SAVE.version)throw new LegacyTownSave();
    return townSave.decode(raw);
  }
  if(player&&raw.kind==="shoujo.debug.save"&&record(record(record(raw.data,"手动存档").world,"世界").data,"世界").ruleset===TOWN)
    throw new LegacyTownSave();
  return saveCodec.decode(raw);
}

// Cache only immutable, already serialized rows, never live attributes. An
// engine can only append history; switching worlds invalidates the prefix.
type CheckpointSource=Pick<import("../core/engine.ts").SimulationEngine,"snapshotState"|"historySize"|"historyTail">;
export function checkpointEncoder(){
  let source:CheckpointSource|undefined, count=0, rows="";
  return (engine:CheckpointSource,meta:CheckpointMeta)=>{
    if(engine!==source){source=engine;count=0;rows="";}
    const state=engine.snapshotState();
    if(state.world.ruleset!==TOWN)
      return writeRuntimeCache({...meta,snapshot:{...state,journal:engine.historyTail(engine.historySize)}});
    const fields=checkpointMeta(meta,state.world.nowMs,engine.historySize);
    if(engine.historySize>count){
      const tail=engine.historyTail(engine.historySize-count);
      const appended=JSON.stringify(tail.map(townRow)).slice(1,-1);
      rows+=(count?",":"")+appended;
      count=engine.historySize;
    }
    // Only splice our own serialized arrays. No marker search in player text.
    const head=townState(state);
    const {kind,version}=townCache.encode({...fields,snapshot:{...head,journal:[]}});
    const inside=JSON.stringify(head).slice(0,-1)+',"journal":['+rows+']}';
    return JSON.stringify({kind,version}).slice(0,-1)+',"data":'+
      JSON.stringify(fields).slice(0,-1)+',"snapshot":'+inside+'}}';
  };
}

export function writeRuntimeCache(cache: RuntimeCache): string {
  const {snapshot,offline}=cache,fields=checkpointMeta(cache,snapshot.world.nowMs,snapshot.journal.length);
  if(snapshot.world.ruleset===TOWN)
    return JSON.stringify(townCache.encode({...fields,snapshot:townSnapshot(snapshot)}));
  const file=cacheCodec.encode({...fields,...(offline?{offline}:{}),snapshot:packSnapshot(snapshot)});
  return JSON.stringify(file);
}

export function readRuntimeCache(text: string,player=false): RuntimeCache {
  const raw=record(JSON.parse(text),"本机进度");
  if(raw.kind===TOWN_PROGRESS.kind)return townCache.decode(raw);
  if(player)throw new LegacyTownSave();
  return cacheCodec.decode(raw);
}
