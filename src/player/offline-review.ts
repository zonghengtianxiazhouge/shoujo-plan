import type { ArchiveEntry } from "../core/world.ts";

export function completedDiaryDates(entries:readonly {date:string;complete:boolean}[]):string[] {
  return entries.filter(entry=>entry.complete).map(entry=>entry.date);
}

export type OfflineReview = { from:number; through:number; moments:readonly string[]; diaries:number };
/** A transient receipt for a completed catch-up, never a save field or a new simulation event. */
export function offlineReviewBook() {
  let pending:{from:number;written:Set<string>}|undefined, card:OfflineReview|undefined;
  return {
    begin(from:number,written:()=>readonly string[]) {
      if (pending) return; // canceled at midnight or waiting for a model: keep the actual start
      pending={from,written:new Set(written())};card=undefined;
    },
    complete(through:number,written:()=>readonly string[],read:(from:number,to:number)=>readonly ArchiveEntry[]) {
      const started=pending;pending=undefined;
      if (!started || through<=started.from) return;
      const rows=read(started.from+1,through);
      const moments=new Set<string>();
      for(let i=rows.length-1;i>=0 && moments.size<3;i--){
        const e=rows[i]!;
        if(e.id==="life.experience"&&!e.visibility&&typeof e.payload==="string")moments.add(e.payload);
      }
      const dates=new Set(written().filter(d=>!started.written.has(d)));
      card={from:started.from,through,moments:[...moments].reverse(),diaries:dates.size};
    },
    get card(){return card;},
    dismiss(){card=undefined;},
    clear(){pending=undefined;card=undefined;},
  };
}
