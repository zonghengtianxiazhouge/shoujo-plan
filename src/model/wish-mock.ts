import type { Json } from "../core/json.ts";
import type { ModelRequest } from "./port.ts";
import { workshopPlan } from "../content/divine-lab.ts";
import type { WishFrame } from "../divine/wish-contract.ts";
import { canonical } from "../divine/protocol.ts";

export const workshopWish = "给她一个能亲手做书签的机会";
export const surpriseWish = "想给她一个小惊喜";
export function exactLabIntent(text: string): Json | undefined {
  const amount = /^给少女\s*(\d{1,5})\s*枚硬币[。！]?$/.exec(text.trim());
  if (amount) return { operations: [{ op: "resource", actor: "lead", key: "coins", delta: Number(amount[1]) }] };
  if (text.trim() === "让起居室下雨") return { operations: [{ op: "weather", place: "room", weather: "rain" }] };
  return undefined;
}
export const mockWishPlanner = {
  async respond({ prompt }: ModelRequest) {
    const frame = JSON.parse(prompt) as WishFrame;
    const plan = exactLabIntent(frame.wish) ??
      ([workshopWish, surpriseWish].includes(frame.wish.trim()) ? workshopPlan() : undefined);
    let result: Json;
    if (!plan) result = { kind: "impossible" };
    else if (frame.phase === "verify") result = { kind: frame.candidate && canonical(plan) === canonical(frame.candidate) ? "match" : "mismatch" };
    else if (!frame.evidence.length) result = { kind: "query", query: { topic: "powers" } };
    else if (frame.evidence.length === 1) result = { kind: "query", query: { topic: "validate", plan } };
    else if ((frame.evidence.at(-1)?.answer as { executable?: boolean }).executable === false) result = { kind: "impossible" };
    else result = { kind: "plan", plan };
    return { text: JSON.stringify(result) };
  },
};
