import { bound } from "../life/attributes.ts";
import type { Association } from "../model/voice-hearing.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { BEGIN, WORK } from "./state.ts";
import { MINUTE } from "../life/types.ts";
import type { Fact, LifeConfig } from "../life/types.ts";
import type { InteractionOptions, InteractionState, Turn } from "./types.ts";
import { isClosedAnswer } from "../model/persona-expression.ts";
import type { SimulationContext } from "../core/registry.ts";

export const confideTopic = "有件心事，想问神明愿不愿意听";
export const shareTopic = "想聊今天收到的消息";
export const legacyChatTopic = "想和神明说几句话";
export const dependencyEvent = "interaction.dependency";

export function initialDependency(life: LifeConfig, config: InteractionOptions) {
  return Object.fromEntries(Object.keys(life.actors).map(actor => [actor,config.dependency.initial]));
}

// Only the program's two witnessed experiences below adjust this relationship.
function increase(s: InteractionState, ctx: SimulationContext, turn: Turn, amount: number, kind: string, source: string) {
  const before = s.dependency[turn.actor]!;
  const after = bound(before + amount);
  s.dependency[turn.actor] = after;
  ctx.note(dependencyEvent,{actor:turn.actor,turn:turn.id,kind,source,change:after-before});
  return after - before;
}

const utterance = (text: string) => text.normalize("NFKC").trim().replace(/[。.!！]+$/u,"").trim();

export function isListeningReply(config: InteractionOptions, input: string) {
  return config.dependency.listeningReplies.some(reply => utterance(reply) === utterance(input));
}

export function recentConfidence(s: InteractionState, actor: string, at: number, windowMin: number, before?:string) {
  const memories = s.memories[actor]!;
  const end=before===undefined?memories.length:memories.findIndex(m=>m.source==="heard"&&m.original===before);
  for (let i = end - 1; i >= 0; i--) {
    const last = memories[i]!;
    if (last.source !== "heard" && last.source !== "reply") continue;
    const turn = s.turns[last.original];
    if (last.source === "reply" && turn?.input === null && turn.topic === confideTopic && turn.reply && !isClosedAnswer(turn.reply.text) &&
        last.at <= at && at - last.at < windowMin * MINUTE) return turn.id;
    break;
  }
  return undefined;
}

type Log=Pick<SimulationContext,"historyBetween">|Pick<EngineSnapshot,"journal">;
// A paused clock can put the player's input and the arriving invitation
// at the same millisecond. Only the order of delivery distinguishes them.
export function offeredConfidence(s:InteractionState,turn:Turn,windowMin:number,log:Log){
  if(turn.pointedAt||turn.choice)return;
  const id=recentConfidence(s,turn.actor,turn.at,windowMin,turn.receipt?turn.id:undefined);
  if(!id||s.turns[id]!.reply!.at<turn.at)return id;
  const events="journal" in log?log.journal:log.historyBetween(turn.at,turn.at,new Set([BEGIN,WORK]));
  const job=s.jobs["v-"+id];
  for(const entry of events){
    if(entry.atMs!==turn.at||entry.kind!=="behavior")continue;
    const p=entry.payload;
    if(!p||typeof p!=="object"||Array.isArray(p))continue;
    if(entry.id===BEGIN&&p.id===turn.id)return;
    if(entry.id===WORK&&job&&p.id===job.id&&p.op==="result"&&p.timeline===s.timeline&&
       p.task==="express"&&p.attempt===job.attempt)return id;
  }
}

// An interpretation can resolve the answer, never supply an actor, source,
// amount or time. On restore replay the same boundary just before hearing.
export function listeningSource(s:InteractionState,config:InteractionOptions,turn:Turn,a:Association,model:boolean,log:Log) {
  const source=offeredConfidence(s,turn,config.replyWindowMin,log);
  if(!model||!source)throw Error("没有对应的倾听机会");
  if(a.listening!==turn.input||a.signals?.some(x=>["press","quiet","stop"].includes(x.kind)))return;
  return source;
}

export function settleListening(s: InteractionState, config: InteractionOptions, ctx: SimulationContext, turn: Turn) {
  if (!turn.listeningTo || recentConfidence(s,turn.actor,ctx.nowMs,config.replyWindowMin) !== turn.listeningTo) return 0;
  return increase(s,ctx,turn,config.dependency.listenedGain,"listened",turn.listeningTo);
}

// An explicit menu selection authorizes proposing its arrangement. Mixed, quoted
// or coercive prose still doesn't count as offering support for this metric.
export function supportedAction(config: InteractionOptions, turn: Turn): string | undefined {
  if (!turn.input || !turn.receipt?.chain || turn.choice?.type === "relay") return;
  const invitation = utterance(turn.input)
    .replace(/^(?:我建议|我提议|我邀请你|请你|不妨|我们|要不要)\s*/u,"").replace(/(?:好吗|吗|吧)?[?？]?$/u,"").trim();
  const key = config.dependency.supportiveOffers.find(k => (!turn.choice || turn.choice.type === "offer" && turn.choice.key === k) &&
    config.offerCues[k]!.some(cue => utterance(cue) === invitation));
  if (!key) return;
  const draft = config.offers[key] as { entry: string; nodes: Record<string,{offer?: {action: string}}> };
  return draft.nodes[draft.entry]?.offer?.action;
}

export function settleCompletedSupport(s: InteractionState, config: InteractionOptions, ctx: SimulationContext, fact: Fact) {
  if (fact.phase !== "complete" || !fact.origin?.startsWith("offer-")) return;
  const turn = s.turns[fact.origin.slice("offer-".length)];
  if (!turn || turn.completedSupport || turn.actor !== fact.actor || turn.receipt?.chain !== fact.origin ||
      supportedAction(config,turn) !== fact.action) return;
  const actionRef = "a-" + fact.serial;
  turn.completedSupport = { at:ctx.nowMs, actionRef, dependencyChange:increase(s,ctx,turn,config.dependency.completedGain,"completed",actionRef) };
}
