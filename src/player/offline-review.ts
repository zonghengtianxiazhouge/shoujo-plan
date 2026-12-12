import type { ArchiveEntry } from "../core/world.ts";
import { episodeHighlights, type Beat } from "./town-moments.ts";

export function completedDiaryDates(entries:readonly {date:string;complete:boolean}[]):string[] {
  return entries.filter(entry=>entry.complete).map(entry=>entry.date);
}

export type OfflineReview = {
  from:number;through:number;moments:readonly string[];diaries:number;jump?:true;
  days?:ReadonlyMap<string,string>;openAt?:string;
};
const day=(at:number)=>new Date(at).toISOString().slice(0,10);
/** A transient receipt for a completed catch-up, never a save field or a new simulation event. */
export function offlineReviewBook() {
  let pending:{from:number;written:Set<string>}|undefined, card:OfflineReview|undefined;
  const references=new Map<string,string>();
  return {
    begin(from:number,written:()=>readonly string[]) {
      if (pending) return; // canceled at midnight or waiting for a model: keep the actual start
      pending={from,written:new Set(written())};card=undefined;references.clear();
    },
    complete(through:number,written:()=>readonly string[],read:(from:number,to:number)=>readonly ArchiveEntry[],
      story?:(from:number,to:number)=>readonly Beat[],jump=false) {
      const started=pending;pending=undefined;
      if (!started || through<=started.from) return;
      const beats=story?.(started.from+1,through)??[];
      if(jump&&!beats.length)return;
      const rows=jump?[]:read(started.from+1,through);
      const grouped=new Set(beats.map(b=>b.archive));
      const selected=episodeHighlights(beats);
      const moments=new Map(selected.map(m=>[m.line,m.at]));
      for(const {line,point} of selected)if(point)references.set(line,point);
      for(let i=rows.length-1;i>=0 && moments.size<3;i--){
        const e=rows[i]!;
        if(e.id==="life.experience"&&!e.visibility&&typeof e.payload==="string"&&!grouped.has(e.payload)&&!moments.has(e.payload))
          moments.set(e.payload,e.atMs);
      }
      const dates=new Set(written().filter(d=>!started.written.has(d)));
      card={from:started.from,through,moments:[...moments].sort((a,b)=>a[1]-b[1]).map(([line])=>line),diaries:dates.size,
        ...(jump?{jump:true as const}:{})};
      if(day(started.from)!==day(through)){
        card.days=new Map([...moments].map(([line,at])=>[line,day(at)]));
        const answer=selected.filter(m=>m.answered&&dates.has(day(m.at))).at(-1);
        const openAt=answer?day(answer.at):[...dates].sort()[0];
        if(openAt)card.openAt=openAt;
      }
    },
    get card(){return card;},
    point(line:string){return references.get(line);},
    dismiss(){card=undefined;references.clear();},
    clear(){pending=undefined;card=undefined;references.clear();},
  };
}
