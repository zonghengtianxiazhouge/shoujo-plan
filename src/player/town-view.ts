import type { SimulationEngine } from "../core/engine.ts";
import { DAY_MS } from "../core/clock.ts";
import type { HistoryArchive, HistoryEntry } from "../core/world.ts";
import { claims } from "../content/town/stories.ts";
import { townEnding, townRules } from "../content/town/simulation.ts";
import { MARKET, quote } from "../life/economy.ts";
import { open } from "../life/places.ts";
import type { Environment, LifeConfig, Stock } from "../life/types.ts";
import { storyView } from "../story/runtime.ts";
import { interactionView } from "../interaction/state.ts";
import { historyCodec } from "../storage/schemas.ts";

export function townDirectory(engine:SimulationEngine,life:LifeConfig) {
  const economy=life.economy!;
  const current=engine.attribute(MARKET) as Stock;
  const env=engine.attribute("life.environment") as Environment;
  const hm = (n:number) => String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
  return Object.entries(life.places).filter(([id])=>life.edges.some(e=>e.to===id)).map(([id,p]) => {
    const links = life.edges.filter(e=>e.from===id && !life.places[e.to]?.access)
      .map(e=>life.places[e.to]!.label+" "+e.minutes+"分钟");
    const stock = Object.entries(economy.offers).filter(([,o])=>o.place===id).map(([key,o])=>{
      const currentOffer=quote(economy,current,key,engine.nowMs);
      return economy.items[o.item]!.label+" "+(currentOffer ? currentOffer.price+" 元"+(currentOffer.price<o.price?"（优惠）":"") : "已售完");
    });
    const activities = Object.values(life.actions).filter(a => !a.purchase &&
      (a.place===id || !a.place && a.facility && p.facilities?.includes(a.facility))).slice(0,4).map(a=>a.label);
    const hours = p.access ? "私人住所" : p.opens ? hm(p.opens[0])+"–"+hm(p.opens[1]) : "全天通行";
    let area = p.parent ?? id;
    const visited = new Set<string>();
    while(life.places[area]?.parent && !visited.has(area)) { visited.add(area); area=life.places[area]!.parent!; }
    const available = !p.access && open(life,env,id,engine.nowMs);
    return {id,label:p.label,area:life.places[area]?.label ?? p.label,hours,
      availability:p.access?"private":available?"open":"closed",items:stock,activities,links,
      lines:[p.areaSqm ? "约 "+p.areaSqm+" 平方米" : "",hours,(!p.access && !available)?"现在未开放":"",
      ...(stock.length ? [stock.join(" · ")] : activities.length && (!p.access || p.areaSqm) ? [activities.join("、")] : []),
      links.length?"步行可达："+links.join("、"):""].filter(Boolean).join("。")};
  });
}

export function townArchive(engine:SimulationEngine):HistoryArchive|null {
  const ending=townEnding(engine);
  if (!ending) return null;
  const story=storyView(engine);
  const entries: HistoryEntry[] = story.observations.filter(o=>o.observer==="lead" && o.at<=ending.at && Object.hasOwn(claims,o.tag))
    .map(o=>({atMs:o.at,id:"life.experience",kind:"note",payload:claims[o.tag]!}));
  for(const p of Object.values(interactionView(engine).pages)) {
    const at=(p.day+1)*DAY_MS-1;
    if(p.actor==="lead" && p.result && at<=ending.at) entries.push({atMs:at,id:"life.diary",kind:"note",payload:p.result.diary});
  }
  entries.push({atMs:ending.at,id:"life.ending",kind:"note",payload:ending.kind==="good"?"GOOD END · 还有想做的事":"BAD END · 没有回来的春天"});
  return {ruleset:townRules,endedAtMs:ending.at,entries:entries.sort((a,b)=>a.atMs-b.atMs)};
}
export function encodeArchive(a:HistoryArchive) { return JSON.stringify(historyCodec.encode(a),null,2)+"\n"; }
export function readArchive(source:string):HistoryArchive { return historyCodec.decode(JSON.parse(source)); }
