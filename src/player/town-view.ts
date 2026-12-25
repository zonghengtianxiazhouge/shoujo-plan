import type { SimulationEngine } from "../core/engine.ts";
import { budget, hasNetwork, surveyedPath } from "../life/network.ts";
import { ancestors, open, weatherAt } from "../life/places.ts";
import type { Environment, LifeConfig } from "../life/types.ts";

// Editorial place uses, deliberately not inferred from the list of feasible actions or stock.
// Obvious and newly discovered places can stand on their public names alone.
const uses = new Map<string, string>([
  ["bakery","街边窗口 · 切片面包"], ["room", "居住与休息"], ["classroom", "学习"], ["canteen", "获取食物"], ["field", "体育运动"],
  ["library", "阅读与自习"], ["convenience", "购买生活用品"], ["park", "散步与休闲"], ["cafe", "用餐与休闲"],
]);

const floors:Record<string,string>={
  classroom:"教学楼二层",library:"教学楼二层",canteen:"教学楼一层",rooftop:"教学楼顶层",
};

export function townDirectory(engine: SimulationEngine, life: LifeConfig) {
  const env = engine.attribute("life.environment") as Environment;
  const onMap = new Set(life.edges.map(edge => edge.to));
  if(hasNetwork(life,env))for(const [from,to] of life.network!.paths){onMap.add(from);onMap.add(to);}
  // The area title is also shown on editions predating the surveyed meeting point.
  if (life.places.street?.parent === "residential") onMap.add("residential");
  return Object.entries(life.places).filter(([id]) => onMap.has(id)).map(([id, place]) => {
    const privateHome = ancestors(life, id).some(key => life.places[key]!.access !== undefined);
    const access = privateHome ? "私人住所" : open(life, env, id, engine.nowMs) ? "" : "暂未开放";
    const use = [env.circulation?floors[id]:"",uses.get(id)].filter(Boolean).join(" · ");
    return { id, label: place.label, status:access||"开放中",hours:privateHome?undefined:place.opens, lines: [use,access].filter(Boolean).join("。") };
  });
}

// Public estimates to each door, not entry rights or the person’s intentions.
// Do not put every ticking estimate into the search index or observation.
export function townWalks(engine: SimulationEngine, life: LifeConfig, from: string) {
  const env=engine.attribute("life.environment") as Environment;
  if(!hasNetwork(life,env))return;
  const wet=(id:string)=>weatherAt(life,env,id)==="rain";
  const ways=[];
  for(const to of Object.keys(life.places)){
    const path=surveyedPath(life,env,from,to);
    if(path?.length!==1)continue;
    const leg=budget(path[0]!,wet,engine.nowMs);
    ways.push({to,metres:leg.metres!,seconds:Math.round(leg.minutes*60),
      waiting:Math.round((leg.wait?.ms??0)/1000)});
  }
  return ways.sort((a,b)=>a.metres-b.metres);
}

export { townArchive } from "./town-chronicle.ts";
export { encodeArchive, readArchive } from "../storage/timeline.ts";
