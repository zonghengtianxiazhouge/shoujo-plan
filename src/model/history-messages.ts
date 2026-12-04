import type { RecentExchange } from "../interaction/recent-dialogue.ts";

export type HistoryMessage = Readonly<{ role: "user" | "assistant"; content: string }>;

export function historyMessages(rounds: readonly RecentExchange[]): HistoryMessage[] {
  const messages: HistoryMessage[] = [];
  for (const [index,round] of rounds.entries()) {
    const meta = {
      historicalRound:index+1, initiator:round.initiator, participant:round.actor,
      completedAtVirtualMs:round.completedAt, result:round.result,
    };
    // Program notes and player words are deliberately different fields.
    // Especially when the character spoke first, never invent a user utterance.
    messages.push({ role:"user",content:JSON.stringify({ ...meta,incoming:round.incoming }) });
    if(round.outgoing) messages.push({ role:"assistant",content:JSON.stringify({ historicalRound:index+1, ...round.outgoing }) });
  }
  return messages;
}
