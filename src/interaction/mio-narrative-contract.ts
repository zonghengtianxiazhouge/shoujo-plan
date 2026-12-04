import type { Turn } from "./types.ts";

export type MioChoice = "accept" | "refuse" | "undecided";
export const mioChoice = (value:unknown): value is MioChoice => value==="accept" || value==="refuse" || value==="undecided";
export const mioTextProtocol = "mio-text-v1";
export const mioReadProtocol = "read-lines-v1";

// Published invitation lines also identify the meaning of already delivered dialogue in the journal.
export const mioReadLines:Readonly<Record<MioChoice,readonly string[]>> = {
  accept:["好啊，有空我会去学校图书馆看会儿书。","行，那我找个空当去图书馆看会儿书。"],
  refuse:["不用了，这次我不去了。","算啦，这次先不约了。"],
  undecided:["我还没想好，先别约。","我得想想，晚点再说吧。"],
};
export const matchesMioReadChoice = (value:unknown,text:unknown):boolean =>
  mioChoice(value)&&typeof text==="string"&&mioReadLines[value].includes(text);

export function canMioKeepSilent(turn:Turn) {
  const r=turn.receipt, scope=r?.scope;
  return turn.actor==="lead"&&!turn.choice&&!r?.chain&&!r?.narrativeOffer&&
    (turn.input===null||scope==="personal"||(typeof scope==="object"&&!scope.past?.length));
}
