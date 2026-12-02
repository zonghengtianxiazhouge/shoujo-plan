import { integer, json } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { AttributeReader } from "../core/registry.ts";
import type { LifeConfig } from "../life/types.ts";
import { row } from "../story/schema.ts";
import { CATALOG, id, label, list, minute, ref } from "./protocol.ts";

export const catalogKinds = ["place", "facility", "item", "activity", "person", "schedule"] as const;
function unused(key: string, table: object): void {
  if (Object.hasOwn(table, key)) throw new Error("注册名称已存在");
}
function fields(raw: Json, keys: string) {
  return row(raw, "op id " + keys, "动态注册");
}
export function applyEntry(life: LifeConfig, raw: Json): void {
  const header = raw as Record<string, Json>;
  const key = id(header?.id);
  switch (header.op) {
    case "place": {
      const d = fields(raw, "label via minutes");
      unused(key, life.places);
      const via = ref(d.via, life.places);
      const minutes = minute(d.minutes, 1, 1440);
      life.places[key] = { label: label(d.label) };
      life.edges.push({ from: via, to: key, minutes }, { from: key, to: via, minutes });
      break;
    }
    case "facility": {
      const d = fields(raw, "place");
      const place = life.places[ref(d.place, life.places)]!;
      if ((place.facilities ??= []).includes(key)) throw new Error("设施已存在");
      place.facilities.push(key);
      break;
    }
    case "item": {
      const d = fields(raw, "label capacity");
      const name=label(d.label);
      unused(key, life.inventoryCaps);
      life.inventoryCaps[key] = integer(d.capacity, "库存容量", 1, 1_000_000);
      if(life.economy)life.economy.items[key]={label:name,category:"keepsake"};
      break;
    }
    case "activity": {
      const d = fields(raw, "label place minutes facility reward");
      unused(key, life.actions);
      const place = ref(d.place, life.places);
      const facility = d.facility === undefined ? undefined : id(d.facility);
      if (facility && !life.places[place]!.facilities?.includes(facility)) throw new Error("活动设施不存在");
      const action: LifeConfig["actions"][string] = { label: label(d.label), place, exact: true,
        minutes: minute(d.minutes, 1, 1440), channels: ["body", "attention"], tags: ["awake"], ...(facility ? { facility } : {}) };
      if (d.reward !== undefined) {
        const reward = row(d.reward, "item amount", "活动成果");
        const item = ref(reward.item, life.inventoryCaps);
        action.phases = [{ at: 1, resources: { [item]: integer(reward.amount, "活动产出", 1, life.inventoryCaps[item]) } }];
      }
      life.actions[key] = action;
      break;
    }
    case "person": {
      const d = fields(raw, "label place");
      unused(key, life.actors);
      unused(key, life.ordinary);
      life.ordinary[key] = { label: label(d.label), defaultPlace: ref(d.place, life.places), shifts: [] };
      break;
    }
    case "schedule": {
      const d = fields(raw, "actor activity place days start window");
      const actor = life.actors[ref(d.actor, life.actors)]!;
      if (actor.weekly.some((p) => p.id === key)) throw new Error("日程 ID 已存在");
      const action = ref(d.activity, life.actions);
      const place = ref(d.place, life.places);
      if (life.actions[action]!.place && life.actions[action]!.place !== place) throw new Error("日程活动地点不符");
      const days = list(d.days, 7, 1).map((day) => integer(day, "星期", 0, 6));
      if (new Set(days).size !== days.length) throw new Error("星期重复");
      const start = minute(d.start, 0, 1439);
      const window = minute(d.window, 1, 1440 - start);
      actor.weekly.push({ id: key, days, start, window, place, action, weight: 0 });
      break;
    }
    default: throw new Error("未注册的世界内容类型");
  }
}

export function catalogLife(base: LifeConfig, entries: Json): LifeConfig {
  if (!Array.isArray(entries) || entries.length > 2048) throw new Error("动态目录超出工程容量");
  if (!entries.length) return base;
  const life = json(base) as unknown as LifeConfig;
  for (const entry of entries) applyEntry(life, entry);
  return life;
}
// External descriptions may contain a wish or private planner evidence. Only authored public
// names enter player/role presentation. The omniscient catalog retains the actual definition.
export function roleCatalog(base: LifeConfig, entries: Json, publicNames: readonly string[] = []): LifeConfig {
  if (!Array.isArray(entries)) throw new Error("缺少动态目录");
  const generic: Record<string, string> = { place: "新地点", activity: "新活动", person: "新居民", item: "新物品" };
  const projected = entries.map((raw: Json) => {
    const d = raw as Record<string, Json>;
    const name = generic[String(d.op)];
    return name && typeof d.label === "string" && !publicNames.includes(d.label) ? { ...d, label: name } : raw;
  });
  return catalogLife(base, projected);
}
export function resolveCatalog(base: LifeConfig, read: AttributeReader): LifeConfig {
  return catalogLife(base, read(CATALOG));
}
