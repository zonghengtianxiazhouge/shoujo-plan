import type { SimulationEngine } from "../core/engine.ts";
import type { LifeConfig } from "../life/types.ts";
import { isPrivateAction } from "./player-prose.ts";
import type { TownMoment } from "./town.ts";

const actionEvents=new Set(["life.action"]);
const before:Readonly<Record<string,string>>={
  read:"读过一会儿推理小说","library-read":"在图书馆读过一会儿书",prepare:"预习过明天的课",
  "morning-class":"上过上午的课","afternoon-class":"上过下午的课","morning-reading":"晨读过一阵",
  "library-study":"补过笔记",homework:"理过笔记和作业",sketch:"画过一会儿速写",rest:"在沙发上歇过一会儿",
  sleep:"睡过一觉",drink:"喝过水","drink-milk":"喝过草莓牛奶",idle:"歇过一会儿",riverside:"沿河走过一段",
  "street-walk":"在街上散过步",cook:"做过饭","cook-fresh":"做过饭",
  "eat-home":"吃过自己做的饭","eat-lunch":"吃过午饭","eat-bento":"吃过便当",
  "eat-bread":"吃过一片面包",loaf:"在小麦之家买过面包",
  pantry:"买回了三餐份的食材",staples:"在超市买过食材",fresh:"在超市买过新鲜食材",tidy:"收拾过房间",cups:"在厨房洗过餐具",
};
// A previous *completed body action at the same handover instant*, from this
// actor only. Do not turn merely having started something into an outcome.
// Query a single timestamp using the engine's binary-searched history index.
export function publicTransition(engine:SimulationEngine,life:LifeConfig,frame:TownMoment,name:string) {
  const a=frame.action;
  if(!a || a.started!==a.segmentStart || isPrivateAction(a.id))return;
  const prior=engine.historyBetween(a.started,a.started,actionEvents).flatMap(({kind,payload:p})=>
    kind==="note" && p && typeof p==="object" && !Array.isArray(p) && p.actor===frame.id && p.phase==="complete"
      && typeof p.action==="string" && p.serial!==a.serial && life.actions[p.action]?.channels.includes("body") ? [p] : []);
  if(prior.length!==1)return;
  const p=prior[0]!,id=String(p.action);
  if(isPrivateAction(id)||id===a.id)return;
  if(id===life.travelAction && frame.location && p.place===frame.location)
    return frame.location==="room" && frame.id==="lead" ? `${name}已经走回了家。` : `${name}这一程走到了${life.places[frame.location]!.label}。`;
  return before[id] ? `${name}先前${before[id]}。` : undefined;
}
