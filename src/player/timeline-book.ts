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
// The browser uses a distinct IndexedDB key. In-memory stores can commit synchronously.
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
  let frozen:Timeline[]=[], overflow:Timeline|undefined, protection="", notice="";
  // A checkpoint of the *new* life says nothing about the branch just left.
  // Even after rotation, keep the sole copy reachable until written or exported.
  const pending=new Map<string,{record:Timeline;days:Set<number>;writing:boolean}>();
  if (store) try {
    const source=store.read();
    if (source!==null) {
      if (typeof source!=="string" || source.length>maxShelfChars) throw Error("时间线集合无效");
      const rows=shelf.decode(JSON.parse(source));
      if (new Set(rows.map(recordKey)).size!==rows.length) throw Error("时间线重复");
      frozen=rows;
    }
  } catch {
    protection="本机时间线暂时无法读取，原文件已保留。";
    store=undefined;
  }
  let cached: {revision:number;day:number;transparent:boolean;entries:Timeline["entries"]}|undefined;
  function capture(show=true): Timeline {
    return {origin:{...current},from:reader.from,through:engine.nowMs,entries:reader.between(reader.from,engine.nowMs,show)};
  }
  function retain(t:Timeline,leaving=false) {
    const encoded=encodeTimeline(t);
    const key=recordKey(t);
    if(leaving||pending.has(key)||store)pending.set(key,{record:t,days:new Set(),writing:false});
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
    notice=next.length<frozen.length+1 ? "早期分支已按本机容量轮换。下载的档案可以随时打开。" : "";
    frozen=next;
    if(!store)return;
    const saved=()=>{
      for(const record of next){
        const id=recordKey(record);
        if(pending.get(id)?.record===record)pending.delete(id);
      }
    };
    const item=pending.get(key)!;
    const failed=()=>{
      item.writing=false;
      if(frozen===next)notice="这条时间线没能保存在本机。";
    };
    try {
      const written=store.write(serialized);
      if(written){item.writing=true;void written.then(saved,failed);}else saved();
    } catch { failed(); }
  }
  function past(id:string) {
    if(pending.has(id))return pending.get(id)!.record;
    if (overflow && recordKey(overflow)===id) return overflow;
    return frozen.find(t=>recordKey(t)===id);
  }
  function choices() {
    const records=new Map(frozen.map(t=>[recordKey(t),t]));
    if(overflow)records.set(recordKey(overflow),overflow);
    for(const [id,{record}] of pending)records.set(id,record);
    return [{key:current.id,origin:{...current},from:reader.from,through:engine.nowMs,live:true,unsaved:false},
      ...Array.from(records,([key,t])=>({key,origin:{...t.origin},from:t.from,through:t.through,live:false,unsaved:pending.get(key)?.writing===false})).reverse()];
  }
  return {
    publicRange:(from:number,to:number)=>reader.between(from,to,false),
    get origin(){return current;},get notice(){return protection+notice;}, choices,
    get warning(){
      let count=0;
      for(const item of pending.values())if(!item.writing)count++;
      return count ? protection+count+" 条历史时间线尚未保存，关闭后会丢失。请导出或在「档案」逐日下载。" : "";
    },
    async exportFile(id:string,day:number|undefined,download:(text:string)=>Promise<boolean>){
      const item=pending.get(id);
      if(!await download(this.file(id,day)))return false;
      if(item&&pending.get(id)===item){
        if(day!==undefined)item.days.add(day);
        const {from,through}=item.record;
        if(day===undefined||item.days.size===Math.floor(through/DAY_MS)-Math.floor(from/DAY_MS)+1)pending.delete(id);
      }
      return true;
    },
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
      if(day!==undefined&&(!Number.isSafeInteger(day)||day<0))throw Error("导出日期无效");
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
      retain(capture(),true);
      engine=next;current=branch;reader=nextReader;cached=undefined;
    },
  };
}
