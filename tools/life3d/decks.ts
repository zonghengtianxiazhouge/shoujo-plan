// The sequence column joins this audit to the existing place/action matrix.
// Durations count each source clip once, even when a gesture returns later.
import {compose,period} from "../../src/life3d/routine.ts";
import {clips,coverage} from "./coverage.ts";

export function decks() {
  const rows=coverage();
  const keys=new Set(rows.flatMap(r=>r.cases.map(c=>c.sequence.join())).filter(Boolean));
  keys.add("drink_sit");
  return [...keys].sort().map(key=>{
    const actions=rows.filter(r=>r.cases.some(c=>c.sequence.join()===key)).map(r=>r.id);
    const sequence=key.split(","), names=new Set<string>(),orders=new Set<string>();
    let firstRepeat=period,minSeconds=Infinity;
    for(let s=0;s<24;s++)for(let round=0;round<3;round++){
      const plan=compose(clips,sequence,key+s,round,s%2);
      orders.add(plan.map(b=>b.clip).join());
      const unique=new Set<string>();
      for(const {clip,start} of plan){
        if(unique.has(clip))firstRepeat=Math.min(firstRepeat,start);
        unique.add(clip);names.add(clip);
      }
      minSeconds=Math.min(minSeconds,[...unique].reduce((t,id)=>t+clips[id]!.seconds,0));
    }
    return {actions:key==="drink_sit"?["drink"]:actions, sequence, period,
      sampledClips:[...names].sort(),minUniqueSeconds:minSeconds,
      firstRepeatSeconds:firstRepeat===period?null:+firstRepeat.toFixed(2),orders:orders.size};
  });
}
if(import.meta.main)console.log(JSON.stringify(decks(),null,2));
