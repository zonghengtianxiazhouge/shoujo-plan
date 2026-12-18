import type { SimulationEngine } from "../core/engine.ts";
import { ancestors, open } from "../life/places.ts";
import type { Environment, LifeConfig } from "../life/types.ts";

// Editorial place uses, deliberately not inferred from the list of feasible actions or stock.
// Obvious and newly discovered places can stand on their public names alone.
const uses = new Map<string, string>([
  ["room", "居住与休息"], ["classroom", "学习"], ["canteen", "获取食物"], ["field", "体育运动"],
  ["library", "阅读与自习"], ["convenience", "购买生活用品"], ["park", "散步与休闲"], ["cafe", "用餐与休闲"],
]);

export function townDirectory(engine: SimulationEngine, life: LifeConfig) {
  const env = engine.attribute("life.environment") as Environment;
  const onMap = new Set(life.edges.map(edge => edge.to));
  // Include the named district in the drawing, not as an invented walkable destination.
  if (life.places.street?.parent === "residential") onMap.add("residential");
  return Object.entries(life.places).filter(([id]) => onMap.has(id)).map(([id, place]) => {
    const privateHome = ancestors(life, id).some(key => life.places[key]!.access !== undefined);
    const access = privateHome ? "私人住所" : open(life, env, id, engine.nowMs) ? "" : "暂未开放";
    return { id, label: place.label, status:access||"开放中",hours:privateHome?undefined:place.opens, lines: [uses.get(id), access].filter(Boolean).join("。") };
  });
}

export { townArchive } from "./town-chronicle.ts";
export { encodeArchive, readArchive } from "../storage/timeline.ts";
