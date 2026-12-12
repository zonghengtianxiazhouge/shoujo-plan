import type { SimulationEngine } from "../core/engine.ts";
import type { HistoryEntry } from "../core/world.ts";
import type { Thread,Paper } from "../content/town/moments.ts";
import { experiences } from "../content/town/experiences.ts";
import { townStats } from "../content/town/simulation.ts";
import { storyView } from "../story/runtime.ts";
import type { Observation } from "../observation/types.ts";
import { archiveFactTitle } from "./town-evidence.ts";

const facts=new Set(["story.fact"]);
export type Beat={at:number;tag:string;thread:Thread;line:string;archive:string;paper?:Paper;weight?:number;decision?:string;phase?:string};
type LiveLine=Pick<Beat,"line"|"paper">&{peer?:string};
function decode(engine:SimulationEngine,entries:HistoryEntry[]):Beat[]{
  if(!entries.length)return [];
  const edition=townStats(engine).storyEdition;
  if(!edition)return [];
  const story=storyView(engine);
  const index=new Map(experiences(story,engine.nowMs,edition===2).map(r=>[r.fact.id,r]));
  const result:Beat[]=[];
  for(const e of entries){
    const p=e.payload;
    if(e.kind!=="note"||!p||typeof p!=="object"||Array.isArray(p)||typeof p.id!=="string")continue;
    const f=story.facts[Number(p.id.slice(2))];
    if(!f||f.id!==p.id||f.at!==e.atMs||f.tag!==p.tag)continue;
    const moment=index.get(f.id);
    if(!moment?.line||moment.weight<1||(edition===2&&moment.weight<2))continue;
    const {thread,line,paper,decision,phase,weight}=moment;
    result.push({at:f.at,tag:f.tag,thread,line,archive:archiveFactTitle(f,line)!,
      ...(paper?{paper}:{}),...(decision?{decision}:{}),...(phase?{phase}:{}),...(edition===2?{weight}:{})});
  }
  return result;
}
export const publicBeats=(engine:SimulationEngine,from:number,to:number)=>decode(engine,engine.historyBetween(from,to,facts));

/** Only a visible crossing can introduce a caption. Pausing, loading a
 * timeline, reopening the HUD or returning from sleep cannot replay the result. */
export function liveMoments(engine:SimulationEngine) {
  let time=engine.nowMs,revision=engine.historySize;
  let skips=engine.historyBetween(time,time,facts).length;
  let line:Beat|undefined,expires=0;
  return (view:Observation,visible:boolean,wall:number):LiveLine|undefined=>{
    let next:Beat|undefined;
    const now=view.time;
    if(engine.historySize!==revision){
      const rows=engine.historyBetween(time,now,facts);
      if(visible){
        const recent=rows.slice(skips).filter(row=>now-row.atMs<=20*60000);
        next=decode(engine,recent).sort((a,b)=>(a.weight??1)-(b.weight??1)).at(-1);
      }
      skips=rows.filter(row=>row.atMs===now).length;
      revision=engine.historySize;
    }else if(time!==now)skips=0;
    time=now;
    if(!visible){line=undefined;return;}
    if(next){line=next;expires=wall+12500;}
    const m=view.town,a=m?.action;
    const together=(person:string)=>a?.partners.includes(person)&&m?.present.some(p=>p.id===person);
    if(m?.id==="lead"&&!m.journey){
      if(a?.id==="compare-roles"&&together("rina"))return {line:"分工表摊在课桌上。澪和莉奈正一项一项地对。"};
      if(a?.id==="lunch-seat"&&together("chinatsu"))return {line:"午休的食堂里，千夏坐在澪对面。"};
    }
    if(line&&wall<expires&&now-line.at<35*60000)return {
      line:line.line,...(line.paper?{paper:line.paper}:{}),
      ...(line.tag==="sheet-shown"&&m?.location==="classroom"&&m.present.some(p=>p.id==="rina")?{peer:"rina"}:{})};
  };
}

// Only events inside the absence can be joined. Never infer a signature from
// an empty column, a reconciliation from a seat, or a purchase from a gift.
export function episodeHighlights(beats:readonly Beat[]) {
  const groups=new Map<Thread,Beat[]>();
  for(const beat of beats){
    if(!groups.has(beat.thread))groups.set(beat.thread,[]);
    groups.get(beat.thread)!.push(beat);
  }
  return [...groups.values()].map(rows=>{
    const relevant=rows.filter(b=>b.tag!=="campus-incident"&&b.phase!=="tried");
    const last=relevant.at(-1)??rows.at(-1)!;
    const prior=(tag:string)=>rows.some(b=>b.tag===tag);
    let line=last.line;
    if(last.tag==="work-split-signed"&&prior("sheet-return"))
      line="莉奈主动约澪再看一次。那张分工表上，终于有了两个人的笔迹。";
    else if(last.tag==="lunch-twice"&&prior("lunch-return"))
      line="这回是千夏先开口。下一次午休，两人又坐到了一起。";
    else if(last.tag==="sheet-shown"&&prior("sheet-own"))
      line="澪只填了自己的部分。后来，她把那张留着空栏的表给莉奈看了。";
    else if(last.tag==="work-split-signed"&&prior("sheet-left"))
      line="上次莉奈先走了。这一回，她们终于一起填完了分工表。";
    else if(["sheet-own","sheet-draft"].includes(last.tag)&&prior("sheet-left"))
      line="分工没对完，莉奈先走了。"+line;
    else if(last.tag==="lunch-sat"&&prior("lunch-apart"))
      line="上回澪吃午饭时，千夏不在旁边。后来两人又坐到了一起。";
    else if(["book-bought","book-opened"].includes(last.tag)&&prior("book-wait"))
      line="上一趟为留饭钱没买的书，澪这次带回来了。";
    else if(last.tag==="book-marked"&&prior("book-bought"))
      line="书店买来的小说里，多了张标着阅读进度的便签。";
    else if(last.tag==="book-opened"&&prior("book-bought"))
      line="澪买下了那本小说，后来坐下来读了好一会儿。";
    const weight=Math.max(...rows.map(b=>b.weight??1));
    return {at:last.at,line,weight};
  }).sort((a,b)=>b.weight-a.weight||b.at-a.at).slice(0,3).sort((a,b)=>a.at-b.at).map(({at,line})=>({at,line}));
}
