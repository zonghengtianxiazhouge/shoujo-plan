import type { RecentExchange } from "../interaction/recent-dialogue.ts";

export type HistoryMessage = Readonly<{ role: "user" | "assistant"; content: string }>;
export const compactHistoryEncoding = "compact-v2";
export type HistoryEncoding = typeof compactHistoryEncoding;
export const compactHistoryLegend = "前序消息是已发生的交流记录。user 数组依次是 [轮号,发起者,角色,结束虚拟时间,结局,来话]；来话是 null 或 [说者,接收者,实听虚拟时间,来源,原话]。assistant 数组是 [轮号,说者,接收者,实送虚拟时间,来源,原话,可选主观标记]。时间单位为毫秒；intentional_silence 是当时本人选择沉默，null 来话不是人说的一句话。";

export function historyMessages(rounds: readonly RecentExchange[],encoding?:HistoryEncoding): HistoryMessage[] {
  const messages: HistoryMessage[] = [];
  for (const [index,round] of rounds.entries()) {
    if(encoding===compactHistoryEncoding){
      const i=index+1, a=round.incoming, b=round.outgoing;
      messages.push({role:"user",content:JSON.stringify([i,round.initiator,round.actor,round.completedAt,round.result,
        a&&[a.speaker,a.to,a.at,a.source,a.text]])});
      if(b)messages.push({role:"assistant",content:JSON.stringify([i,b.speaker,b.to,b.at,b.source,b.text,
        ...(b.perspective?[b.perspective]:[])])});
      continue;
    }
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
