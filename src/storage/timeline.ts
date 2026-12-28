import { array, integer, MAX_TIME_MS, record } from "../core/json.ts";
import { hasPrivateText } from "../core/private-text.ts";
import { fields, VersionedCodec } from "./codec.ts";
import type { ArchiveEntry, HistoryArchive } from "../core/world.ts";

export type TimelineOrigin = { id: string; parent: string | null; forkAt: number | null };
export type Timeline = { origin: TimelineOrigin; from: number; through: number; entries: readonly ArchiveEntry[] };
export const archiveKinds = {
  "life.action":"行动", "life.conversation":"对话", "life.diary":"日记",
  "life.experience":"经历", "life.intervention":"神权", "life.change":"变化", "life.portrait":"人物状态", "life.ending":"结局",
} as const;
const TOWN = "asakura-town.v1";
export const maxArchiveEntries = 100_000;
export const maxImportChars = 12_000_000;

export function archiveText(value: string) {
  return hasPrivateText(value) ? "〔这段文字含有私密资料，已略去〕" : value;
}
function branchId(value: unknown): string {
  if (typeof value !== "string" || !/^life-[a-f0-9]{32}$/.test(value)) throw Error("时间线编号无效");
  return value;
}
export function parseOrigin(value: unknown, through: number): TimelineOrigin {
  const row = fields(value,"时间线来源",["id","parent","forkAt"]);
  const id = branchId(row.id), parent = row.parent === null ? null : branchId(row.parent);
  const forkAt = row.forkAt === null ? null : integer(row.forkAt,"分支时刻",0,through);
  if (parent === id || parent !== null && forkAt === null) throw Error("时间线来源无效");
  return {id,parent,forkAt};
}
function parseEntries(value: unknown, from: number, through: number): ArchiveEntry[] {
  const list = array(value,"档案条目");
  if (list.length > maxArchiveEntries) throw new RangeError("单份人生档案太大");
  let previous = from;
  return list.map(raw => {
    const e = fields(raw,"只读档案条目",["atMs","kind","id","visibility","payload"]);
    const atMs = integer(e.atMs,"记录时刻",previous,through);
    if (e.kind !== "note" || typeof e.id !== "string" || !Object.hasOwn(archiveKinds,e.id) ||
        e.visibility !== undefined && e.visibility!=="transparent" || typeof e.payload !== "string" || !e.payload.trim() || e.payload.length > 8192)
      throw Error("人生档案含有无法识别的条目");
    previous = atMs;
    return {atMs,kind:"note",id:e.id,payload:archiveText(e.payload),...(e.visibility==="transparent" || e.id==="life.change" || e.id==="life.portrait"?{visibility:"transparent"}:{})};
  });
}
const timelineCodec = new VersionedCodec<Timeline,Timeline & {ruleset:string}>("shoujo.town.timeline",1,(raw):Timeline => {
  const data = fields(raw,"人生时间线",["ruleset","origin","from","through","entries"]);
  if (data.ruleset !== TOWN) throw Error("人生档案属于另一个世界");
  const from=integer(data.from,"起始时刻",0,MAX_TIME_MS), through=integer(data.through,"记录时刻",from,MAX_TIME_MS);
  // A day exported from a branch's inherited past can precede the later fork itself.
  return {origin:parseOrigin(data.origin,MAX_TIME_MS),from,through,entries:parseEntries(data.entries,from,through)};
});
const history = new VersionedCodec("shoujo.history",2,(raw):HistoryArchive => {
  const data=fields(raw,"结局档案",["ruleset","endedAtMs","entries"]);
  if (data.ruleset !== TOWN) throw Error("结局档案属于另一个世界");
  const endedAtMs=integer(data.endedAtMs,"结局时刻",0,MAX_TIME_MS);
  const entries=parseEntries(data.entries,0,endedAtMs);
  if (entries.at(-1)?.id !== "life.ending" || entries.at(-1)?.atMs !== endedAtMs) throw Error("缺少结局记录");
  return {ruleset:TOWN,endedAtMs,entries};
});
export const visibleEntries = (entries:readonly ArchiveEntry[], transparent:boolean) => transparent ? entries : entries.filter(e=>e.visibility!=="transparent");
function document(text: string) {
  if(typeof text!=="string")throw Error("人生档案格式不正确");
  if (text.length > maxImportChars) throw Error("人生档案文件太大");
  return record(JSON.parse(text),"只读档案");
}
function packEntries(entries:readonly ArchiveEntry[]) {
  return entries.map(e=>({atMs:e.atMs,kind:e.kind,id:e.id,payload:e.payload,...(e.visibility?{visibility:e.visibility}:{})}));
}
export const encodeTimeline = (t:Timeline) => JSON.stringify(timelineCodec.encode({origin:{id:t.origin.id,parent:t.origin.parent,forkAt:t.origin.forkAt},from:t.from,through:t.through,
  entries:packEntries(t.entries),ruleset:TOWN}))+"\n";
export function readPlayerArchive(text:string):{kind:"timeline";value:Timeline}|{kind:"ending";value:HistoryArchive} {
  const data=document(text);
  if (data.kind==="shoujo.history") return {kind:"ending",value:history.decode(data)};
  if (data.kind!=="shoujo.town.timeline") throw Error("请选择时间线或结局档案文件");
  return {kind:"timeline",value:timelineCodec.decode(data)};
}
export const readTimeline = (text:string):Timeline => timelineCodec.decode(document(text));
const endingEnvelope = (a:HistoryArchive) => history.encode({ruleset:a.ruleset,endedAtMs:a.endedAtMs,entries:packEntries(a.entries)});
// The in-memory shelf also identifies long, pending endings. An export limit
// must never interrupt the game's own checkpoint or discard a readable page.
export const endingRecord = (a:HistoryArchive) => JSON.stringify(endingEnvelope(a))+"\n";
export function encodeArchive(a:HistoryArchive,pretty=true) {
  const envelope=endingEnvelope(a);
  history.decode(envelope);
  if(pretty){
    const file=JSON.stringify(envelope,null,2)+"\n";
    if(file.length<=maxImportChars)return file;
  }
  const compact=JSON.stringify(envelope);
  if(compact.length>maxImportChars)throw new RangeError("人生档案文件太大");
  return compact.length===maxImportChars?compact:compact+"\n";
}
export const readArchive = (text:string):HistoryArchive => history.decode(document(text));
