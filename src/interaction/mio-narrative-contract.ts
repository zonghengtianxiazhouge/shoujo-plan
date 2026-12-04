import type { Turn } from "./types.ts";

export type MioChoice = "accept" | "refuse" | "undecided";
export const mioChoice = (value:unknown): value is MioChoice => value==="accept" || value==="refuse" || value==="undecided";

export function canMioKeepSilent(turn:Turn) {
  const r=turn.receipt, scope=r?.scope;
  return turn.actor==="lead"&&!turn.choice&&!r?.chain&&!r?.narrativeOffer&&
    (turn.input===null||scope==="personal"||(typeof scope==="object"&&!scope.past?.length));
}
