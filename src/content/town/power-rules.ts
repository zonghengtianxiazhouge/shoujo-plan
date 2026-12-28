import { DAY_MS, nextVirtualMidnight } from "../../core/clock.ts";
import type { AttributeReader } from "../../core/registry.ts";
import { defaultPolicy } from "../../divine/protocol.ts";
import type { Policy } from "../../divine/protocol.ts";

export const TOWN_POWER_EDITION = "contextual-powers.v1";
export const TOWN_AWAKENING = "town.power.awakened";
export const awakening = {
  "discover-weather": { powers:["weather"], fallback:0, reason:"outdoors" },
  "discover-gift": { powers:["resource"], fallback:2, reason:"budget-pressure" },
  "discover-passage": { powers:["passage"], fallback:4, reason:"place-closed" },
  "discover-oracle": { powers:["oracle","chain.create","chain.revise","chain.cancel"], fallback:5, reason:"campus-exclusion" },
} as const;
export type AwakeningStage = keyof typeof awakening;
export function isAwakeningStage(stage: string): stage is AwakeningStage { return Object.hasOwn(awakening,stage); }
export const powerEdition = (read:AttributeReader):boolean =>
  (read("town.life") as {powerEdition?:unknown}|null)?.powerEdition===TOWN_POWER_EDITION;
export const townPolicy = ():Policy => {
  const { initial, extensions, stages } = defaultPolicy();
  // The town uses temporary public passage, never unrestricted world edits.
  return { initial, extensions, stages: {
    initial: stages.initial!,
    ...Object.fromEntries(Object.entries(awakening).map(([k,v])=>[k,[...v.powers]])),
    final: stages.final!.filter(power => power !== "environment"),
  } };
};
export function townPowerFallbacks(start:number):Map<string,number> {
  const midnight=nextVirtualMidnight(start);
  return new Map(Object.entries(awakening).map(([key,v])=>[key,midnight+v.fallback*DAY_MS]));
}

// This release does not grant access to homes, the campus, or private facilities.
export const publicPassage = {
  places:["bookstore","cafe","cinema","convenience","supermarket","park","river"],
  durations:[60,180,360],
} as const;
