import type { InteractionState, Turn } from "./types.ts";
import type { SpeechScope } from "../model/speech-scope.ts";

export const recentDialogueWindow = Object.freeze({ min:10, default:30, max:100 });
export const rSeriesContextEdition = "r-series-context.v1";
const player = "external-voice";

type HeardLine = Readonly<{
  speaker: typeof player; to: string; at: number; source:"heard_player"; text: string;
}>;
type DeliveredLine = Readonly<{
  speaker: string; to: typeof player; at: number;
  source: "model" | "program" | "legacy_unknown";
  perspective?: "self-impression"; text: string;
}>;
export type RecentExchange = Readonly<{
  turnId: string; initiator: string; actor: string; completedAt: number;
  incoming: HeardLine | null; outgoing: DeliveredLine | null;
  result: "spoken" | "intentional_silence";
}>;

// Only the official hearing receipt can authorize these clauses. The original
// input remains untouched in the turn; outside requests do not re-enter speech.
export function heardDialogue(turn: Turn, at: number): string {
  const receipt = turn.receipt;
  return receipt && receipt.at<=at ? heardText(turn.input,receipt.scope) : "";
}
export function heardText(input:string|null,scope?:SpeechScope):string {
  if (!input||scope==="outside") return "";
  if (scope && typeof scope !== "string") {
    return [...scope.personal, ...(scope.past ?? [])].sort((a,b) => input.indexOf(a)-input.indexOf(b)).join("\n");
  }
  return input;
}

function heardLine(turn: Turn, cutoff: number): HeardLine | null {
  const text = heardDialogue(turn, cutoff);
  return text ? { speaker:player,to:turn.actor,at:turn.receipt!.at,source:"heard_player",text } : null;
}

/** Select from the original ordered turn log of one frozen save. This is the
 * visibility/window projection; the provider's context budget is a later cut. */
export function recentDialogue(
  state: Pick<InteractionState,"turns">, currentId: string, cutoff: number, target: number = recentDialogueWindow.default,
): { target: number; current: HeardLine | null; exchanges: RecentExchange[] } {
  if (!Number.isInteger(target) || target < recentDialogueWindow.min || target > recentDialogueWindow.max)
    throw RangeError("最近的交流轮数必须在 10 到 100 之间");
  const current = state.turns[currentId];
  if (!current || current.at > cutoff) throw Error("当前交流不在冻结视角内");
  const exchanges: RecentExchange[] = [];
  const ids = Object.keys(state.turns);
  // Walk backward from currentId so a later turn at the same virtual time
  // cannot enter an earlier actor request, even if subsequently delivered.
  for (let i = ids.indexOf(currentId)-1; i >= 0 && exchanges.length < target; i--) {
    const turn = state.turns[ids[i]!]!;
    if (turn.actor !== current.actor) continue;
    const completedAt = turn.reply?.at ?? turn.silence?.at;
    if (completedAt === undefined || completedAt > cutoff) continue;
    const source = turn.receipt?.appraisal?.source;
    if (turn.reply?.mode === "mock" && source && source !== "program" && source !== "model") continue;
    const incoming = heardLine(turn,cutoff);
    // A turn consisting only of an outside request isn't conversational context.
    if (turn.input !== null && !incoming) continue;
    const reply = turn.reply;
    exchanges.push({ turnId:turn.id,initiator:turn.input === null ? turn.actor : player,actor:turn.actor,completedAt,
      incoming,outgoing:reply ? { speaker:turn.actor,to:player,at:reply.at,source:reply.programVoice?"program":reply.mode === "model" ? "model" : "legacy_unknown",
        ...(reply.perspective ? {perspective:reply.perspective} : {}),text:reply.text } : null,
      result:reply ? "spoken" : "intentional_silence" });
  }
  return { target,current:heardLine(current,cutoff),exchanges:exchanges.reverse() };
}
