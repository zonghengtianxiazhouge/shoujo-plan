import { integer, sameJson, type Json } from "../core/json.ts";
import type { EngineSnapshot } from "../core/world.ts";
import type { SimulationContext } from "../core/registry.ts";
import { location, weatherAt } from "../life/places.ts";
import { lifeActor, lifeEnvironment } from "../life/runtime.ts";
import type { Environment, LifeConfig } from "../life/types.ts";
import { row } from "../story/schema.ts";
import { COMMIT, ref } from "./protocol.ts";

function parseWeather(life: LifeConfig, raw: Json) {
  const d = row(raw, "op place weather", "天象");
  if (d.op !== "weather.override") throw new Error("不是天象操作");
  const place = ref(d.place, life.places), selection = d.weather;
  if (selection !== "rain" && selection !== "clear" && selection !== "release")
    throw new Error("请选择降雨、放晴或解除人工天气。");
  return {place, selection} as const;
}

/** Executed inside the existing P5 transaction. Never use a walking actor's last settled place. */
export function applyWeatherOverride(life: LifeConfig, ctx: SimulationContext, protagonist: string, raw: Json) {
  const {place, selection} = parseWeather(life, raw);
  const here = location(lifeActor(ctx, ref(protagonist, life.actors)));
  if (here === null) throw new Error("澪正在路上，暂时不能确定施加天象的地点。");
  if (here !== place) throw new Error("澪的位置已改变，请在她当前所在的地点使用天象。");
  const env = lifeEnvironment(ctx);
  const before=weatherAt(life,env,place);
  // Natural events continue to update env.weather even while an intervention masks them.
  if (selection === "release") {
    if (!env.weatherOverrides || !Object.hasOwn(env.weatherOverrides, place))
      throw new Error("当前地点没有可以解除的人工天气。");
    delete env.weatherOverrides[place];
    if (Object.keys(env.weatherOverrides).length === 0) delete env.weatherOverrides;
  } else {
    (env.weatherOverrides ??= {})[place] = selection;
  }
  ctx.setAttribute("life.environment", env);
  const after=weatherAt(life,env,place);
  // What an awake witness could perceive. A command that leaves the effective
  // weather unchanged (including release into natural rain) gives no such cue.
  const sky=before===after?undefined:after==="rain"?"starts":before==="rain"?"stops":
    after==="clear"?"bright":undefined;
  return { place, selection, sky };
}

/** The natural layer is not reconstructed: the existing weather scheduler remains authoritative. */
export function validateWeatherOverrideRestore(snapshot: EngineSnapshot, life: LifeConfig, contextual: boolean) {
  const saved = (snapshot.world.attributes["life.environment"] as Environment | undefined)?.weatherOverrides;
  if (!contextual && saved !== undefined) throw new Error("非情境世界不能含人工天气覆盖。");
  const expected: NonNullable<Environment["weatherOverrides"]> = {};
  for (const entry of snapshot.journal) {
    if (entry.kind !== "behavior" || entry.id !== COMMIT) continue;
    const command = row(entry.payload, "id source identity plan", "已结算权能操作");
    const plan = row(command.plan, "operations", "已结算权能方案");
    if (!Array.isArray(plan.operations)) throw new Error("已结算权能操作列表缺失。");
    for (const raw of plan.operations) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.op !== "weather.override") continue;
      if (!contextual) throw new Error("非情境世界不能含人工天气操作。");
      const {place, selection} = parseWeather(life, raw);
      if (selection === "release") {
        if (!Object.hasOwn(expected, place)) throw new Error("存档天气解除缺少对应的干预。");
        delete expected[place];
      } else expected[place] = selection;
    }
  }
  if (!sameJson(saved, Object.keys(expected).length ? expected : undefined))
    throw new Error("存档的人工天气与已经结算的操作不一致。");
}

/** Convert a grant, not an item-type registration, into the shared capped/escrow-aware settlement. */
export function giftResource(life: LifeConfig, protagonist: string, raw: Json) {
  const d = row(raw, "op actor key quantity", "赐予");
  if (d.op !== "gift") throw new Error("不是赐予操作");
  const actor = ref(d.actor, life.actors);
  if (actor !== protagonist) throw new Error("赐予的对象不是澪。");
  const key = ref(d.key, life.inventoryCaps);
  const economy = life.economy;
  if (!economy || (key !== economy.currency && !Object.hasOwn(economy.items, key)))
    throw new Error("这不是可赐予的货币或已登记的物品。");
  const delta = integer(d.quantity, "赐予数量", 1, life.inventoryCaps[key]);
  return { op: "resource" as const, actor, key, delta };
}
