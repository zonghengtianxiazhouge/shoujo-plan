// The sequence column joins this audit to the existing place/action matrix.
// Durations count each source clip once, even when a gesture returns later.
import {compose,period,setting} from "../../src/life3d/routine.ts";
import {clips,coverage} from "./coverage.ts";

export function contexts(){
  const rows=coverage();
  const sets=new Map<string,{sequence:readonly string[];venue:ReturnType<typeof setting>;actions:string[]}>();
  for(const {id,cases} of rows)for(const {sequence,scene,anchor} of cases){
    if(!sequence.length)continue;
    const venue=setting(scene,anchor,sequence),key=sequence.join()+venue;
    if(!sets.has(key))sets.set(key,{sequence,venue,actions:[]});
    const ids=sets.get(key)!.actions;
    if(!ids.includes(id))ids.push(id);
  }
  sets.set("drink_sit",{sequence:["drink_sit"],venue:"",actions:["drink"]});
  return [...sets.values()];
}

export function decks() {
  return contexts().map(({actions,sequence,venue})=>{
    const names=new Set<string>(),orders=new Set<string>();
    let firstRepeat=period,minSeconds=Infinity;
    for(let s=0;s<24;s++)for(let round=0;round<3;round++){
      const plan=compose(clips,sequence,sequence.join()+s,round,s%2,venue,s%3===0);
      orders.add(plan.map(b=>b.clip).join());
      const unique=new Set<string>();
      for(const {clip,start} of plan){
        if(unique.has(clip))firstRepeat=Math.min(firstRepeat,start);
        unique.add(clip);names.add(clip);
      }
      minSeconds=Math.min(minSeconds,[...unique].reduce((t,id)=>t+clips[id]!.seconds,0));
    }
    return {actions, sequence, venue, period,
      sampledClips:[...names].sort(),minUniqueSeconds:minSeconds,
      firstRepeatSeconds:firstRepeat===period?null:+firstRepeat.toFixed(2),orders:orders.size};
  });
}
if(import.meta.main)console.log(JSON.stringify(decks(),null,2));
