import { playerEntries } from "./archive-presentation.ts";
import { DAY_MS } from "../core/clock.ts";
import { array } from "../core/json.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { LifeConfig } from "../life/types.ts";
import { VersionedCodec } from "../storage/codec.ts";
import type { RuntimeCacheStore } from "../storage/port.ts";
import { encodeTimeline, maxArchiveEntries, maxImportChars, readTimeline, visibleEntries } from "../storage/timeline.ts";
import type { Timeline, TimelineOrigin } from "../storage/timeline.ts";
import { townChronicle } from "./town-chronicle.ts";

const maxBranches=12, maxShelfChars=8_000_000;
// The browser uses a distinct IndexedDB key. Small in-memory/legacy adapters can commit synchronously.
export type TimelineStore = Pick<RuntimeCacheStore,"read"> & {write(text:string):void | Promise<void>};
const shelf = new VersionedCodec<Timeline[],string[]>("shoujo.town.timeline-shelf",1, raw => {
  const rows=array(raw,"历次时间线");
  if (rows.length>maxBranches) throw Error("时间线数量过多");
  return rows.map(text=>{
    if (typeof text!=="string") throw Error("时间线内容损坏");
    return readTimeline(text);
  });
});
const recordKey=(t:Timeline)=>t.origin.id+"."+t.from+"."+t.through;
function origin(at:number|null, parent:string|null):TimelineOrigin {
  const entropy=new Uint8Array(16);
  crypto.getRandomValues(entropy);
  return {id:"life-"+Array.from(entropy,b=>b.toString(16).padStart(2,"0")).join(""),forkAt:at,parent};
}
export function forkOrigin(at:number,source?:TimelineOrigin){
  return origin(at,source?.id??null);
}
export function timelineBook(first:SimulationEngine, base:()=>LifeConfig, transparent:()=>boolean, restored?:TimelineOrigin, store?:TimelineStore) {
  let engine=first, current=restored??origin(null,null), reader=townChronicle(first,base);
  let frozen:Timeline[]=[], overflow:Timeline|undefined, notice="", writeSequence=0;
  if (store) try {
    const source=store.read();
    if (source!==null) {
      if (source.length>maxShelfChars) throw Error("时间线集合超限");
      frozen=shelf.decode(JSON.parse(source));
      if (new Set(frozen.map(recordKey)).size!==frozen.length) throw Error("时间线重复");
    }
  } catch {
    notice="旧时间线暂时无法读取，原文件已保留。新分支可在本页下载。";
    store=undefined;
  }
  let cached: {revision:number;day:number;transparent:boolean;entries:Timeline["entries"]}|undefined;
  function capture(show=true): Timeline {
    return {origin:{...current},from:reader.from,through:engine.nowMs,entries:reader.between(reader.from,engine.nowMs,show)};
  }
  function retain(t:Timeline) {
    const encoded=encodeTimeline(t);
    const key=recordKey(t);
    if (overflow && recordKey(overflow)===key) overflow=undefined;
    // The shelf escapes each timeline again. Test the exact persisted envelope
    // before evicting anything, including a previously readable smaller branch.
    if (t.entries.length>maxArchiveEntries || JSON.stringify(shelf.encode([encoded])).length>maxShelfChars) {
      overflow=t;
      notice="这一段记录较长，仅在本页保留，请下载这条时间线。";
      return;
    }
    const next=[...frozen.filter(x=>recordKey(x)!==key),t].slice(-maxBranches);
    const strings=next.map(x=>x===t?encoded:encodeTimeline(x));
    let serialized=JSON.stringify(shelf.encode(strings));
    while (serialized.length>maxShelfChars && next.length>1) {
      next.shift();strings.shift();
      serialized=JSON.stringify(shelf.encode(strings));
    }
    if (store) try {
      const seq=++writeSequence;
      const written=store.write(serialized);
      notice=next.length<frozen.length+1 ? "早期分支已按本机容量轮换。下载的档案可以随时打开。" : "";
      if (written) void written.catch(()=>{if(seq===writeSequence) notice="旧时间线没能保存在本机，请在离开前导出。";});
    } catch { notice="旧时间线没能保存在本机，请在离开前导出。"; }
    else if (!notice) notice="此页可以阅读旧时间线，关闭前可下载保留。";
    frozen=next;
  }
  function past(id:string) {
    if (overflow && recordKey(overflow)===id) return overflow;
    return frozen.find(t=>recordKey(t)===id);
  }
  function choices() {
    return [{key:current.id,origin:{...current},from:reader.from,through:engine.nowMs,live:true},
      ...[...(overflow ? [overflow] : []),...frozen.filter(t=>!overflow||recordKey(t)!==recordKey(overflow)).reverse()].map(t=>({key:recordKey(t),origin:{...t.origin},from:t.from,through:t.through,live:false}))];
  }
  return {
    publicRange:(from:number,to:number)=>reader.between(from,to,false),
    get origin(){return current;},get notice(){return notice;}, choices,
    day(id:string,day:number) {
      if (!Number.isSafeInteger(day) || day<0) return [];
      const from=day*DAY_MS,to=from+DAY_MS-1;
      const show=transparent();
      if (id!==current.id) return playerEntries(past(id)?.entries.filter(e=>e.atMs>=from && e.atMs<=to)??[],show);
      if (!cached || cached.revision!==engine.historySize || cached.day!==day || cached.transparent!==show)
        cached={revision:engine.historySize,day,transparent:show,entries:playerEntries(reader.between(from,to,show),show)};
      return cached.entries;
    },
    file(id:string, day?:number) {
      const show=transparent();
      const live=id===current.id, t=live?undefined:past(id);
      if (!live && !t) throw Error("找不到这条时间线");
      const begin=t?.from??reader.from, end=t?.through??engine.nowMs;
      const from=day===undefined?begin:Math.max(begin,day*DAY_MS);
      const through=day===undefined?end:Math.min(end,(day+1)*DAY_MS-1);
      if (!Number.isSafeInteger(from) || !Number.isSafeInteger(through) || from>through) throw Error("这条时间线没有选中日期");
      const entries=playerEntries(live?reader.between(from,through,show):t!.entries.filter(e=>e.atMs>=from && e.atMs<=through),show);
      if (entries.length>maxArchiveEntries) throw Error("整条时间线过长，可以按天下载");
      const file=encodeTimeline({origin:t?.origin??current,from,through,entries});
      if (file.length>maxImportChars) throw Error("整条时间线过长，可以按天下载");
      return file;
    },
    importTimeline(t:Timeline) {
      const key=recordKey(t), existing=past(key), incoming=encodeTimeline(t);
      if (existing) {
        const variants=(source:Timeline)=>[source.entries,visibleEntries(source.entries,false),playerEntries(source.entries,true),playerEntries(source.entries,false)]
          .map(entries=>encodeTimeline({...source,entries}));
        if (variants(existing).includes(incoming)) return key;
        if (!variants(t).includes(encodeTimeline(existing)))
          throw Error("这条时间线在同一时刻有不同记录；本机原件已保留");
      }
      retain(t);
      return key;
    },
    switchTo(next:SimulationEngine,branch:TimelineOrigin) {
      const nextReader=townChronicle(next,base);
      retain(capture());
      engine=next;current=branch;reader=nextReader;cached=undefined;
    },
  };
}
