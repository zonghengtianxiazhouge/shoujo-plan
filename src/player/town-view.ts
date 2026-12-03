import type { SimulationEngine } from "../core/engine.ts";
import { MARKET, quote } from "../life/economy.ts";
import { ancestors, open } from "../life/places.ts";
import type { Environment, LifeConfig, Stock } from "../life/types.ts";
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
    // Classrooms and the field use their school's hours, just as open() does.
    const opening = ancestors(life,id).map(key=>life.places[key]!.opens).find(interval=>interval!==undefined);
    const hours = p.access ? "私人住所" : opening ? hm(opening[0])+"–"+hm(opening[1]) : "全天通行";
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

export { townArchive } from "./town-chronicle.ts";
export { encodeArchive, readArchive } from "../storage/timeline.ts";
