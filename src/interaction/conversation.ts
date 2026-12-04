import { identifier, json } from "../core/json.ts";
import { nextVirtualMidnight } from "../core/clock.ts";
import type { Json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import { project } from "../life/attributes.ts";
import { lifeActor, storyLifeEffects } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import { MINUTE } from "../life/types.ts";
import { refusedOffer, refusedRelay } from "../model/persona-expression.ts";
import { shortText } from "../model/language.ts";
import type { Meaning } from "../model/language.ts";
import type { SpeechScope } from "../model/speech-scope.ts";
import { applyStoryInput, STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { row } from "../story/schema.ts";
import { activeGoalLabels, trustOf, voiceFrame } from "./context.ts";
import { evaluateHeard, experimentalAppraisal, heardImpact } from "./appraisal.ts";
import type { HearingSource } from "./appraisal.ts";
import { expire, initiative, localClaim, recordClaims } from "./daily.ts";
import { remember } from "./memory.ts";
import { isListeningReply, recentConfidence, settleListening } from "./relationship.ts";
import { PREPARE, WAKE } from "./state.ts";
import { newJob } from "./types.ts";
import type { Choice, InteractionOptions, InteractionState, Turn } from "./types.ts";

const key = (v: unknown) => shortText(identifier(v), 80);
export function playerChoice(life: LifeConfig, config: InteractionOptions, raw: Json | undefined, actor: string): Choice | null {
  if (raw == null) return null;
  const type = row(raw, "type key to observation", "玩家选定操作").type;
  if (type === "offer") {
    const k = key(row(raw, "type key", "提议").key);
    if (!Object.hasOwn(config.offers,k)) throw new Error("提议未开放");
    return { type, key: k };
  }
  if (type === "relay") {
    const obj = row(raw, "type to observation", "转述授权");
    const to = key(obj.to), observation = key(obj.observation);
    if (!Object.hasOwn(life.actors, to) || to === actor || !/^k-\d+$/.test(observation)) throw new Error("转述目标或来源无效");
    return { type, to, observation };
  }
  throw new Error("此处没有可执行的神权命令");
}

function defer(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, turn: Turn) {
  const job = s.jobs["u-" + turn.id]!;
  if (expire(job, ctx.nowMs)) return;
  const p = lifeActor(ctx, turn.actor);
  const busy = p.active.some(r => r.plan || (life.actions[r.id]!.tags ?? []).includes("sleep"));
  job.status = trustOf(s, ctx, turn.actor) < config.trustThreshold && busy ? "waiting" : "ready";
  if (job.status === "waiting") ctx.scheduleAt(Math.min(job.until!, ctx.nowMs + config.deferMin * MINUTE), WAKE, turn.id);
}

export function wakeTurn(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, id: string) {
  if (s.jobs["u-" + id]?.status === "waiting") defer(life, config, ctx, s, s.turns[id]!);
}
export function begin(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, raw: Json) {
  const o = row(raw, "id actor input choice", "玩家交流");
  const actor = key(o.actor), id = key(o.id), input = shortText(o.input, 480);
  if (!s.timeline || !Object.hasOwn(life.actors, actor) || ["constructor","prototype"].includes(id) || id.startsWith("initiative-"))
    throw new Error("角色或交流编号无效");
  const selected = playerChoice(life, config, o.choice, actor);
  if (Object.hasOwn(s.turns, id)) {
    const old = s.turns[id]!;
    if (old.actor !== actor || old.input !== input || JSON.stringify(old.choice) !== JSON.stringify(selected))
      throw new Error("同一交流编号的内容发生变化");
    return;
  }
  const turn: Turn = { id, actor, at: ctx.nowMs, input, choice: selected, topic: "", receipt: null, rolls: [], frame: null, reply: null };
  if (!selected && isListeningReply(config,input)) {
    const source = recentConfidence(s,actor,ctx.nowMs,config.replyWindowMin);
    if (source) turn.listeningTo = source;
  }
  s.turns[id] = turn;
  const jobId = "u-" + id;
  s.jobs[jobId] = newJob(jobId, id, actor, "understand", ctx.nowMs,
    Math.min(nextVirtualMidnight(ctx.nowMs), ctx.nowMs + config.replyWindowMin * MINUTE));
  defer(life, config, ctx, s, turn);
}

// Player confirmation, actor knowledge, and willingness are independent of the parser.
function suggestedOffer(config: InteractionOptions, turn: Turn): Choice | null {
  if (!turn.receipt!.meanings.some(x => ["suggest","request","arrange"].includes(x.kind))) return null;
  const direct = turn.input?.match(/^(?:我建议|我提议|我邀请你|请你|不妨)\s*([^，。！？、；“”「」『』？?！!]+)[。！!]?$/u)?.[1];
  if (!direct) return null;
  const match = Object.entries(config.offerCues).find(([,cues])=>cues.includes(direct.trim()));
  return match ? {type:"offer",key:match[0]} : null;
}
export function narrativeReadOffer(config:InteractionOptions,turn:Turn) {
  const r=turn.receipt;
  const automatic=r?suggestedOffer(config,turn):null;
  return !!(config.narrativeCard&&turn.actor==="lead"&&r&&config.offers.read&&
    (turn.choice?.type==="offer"&&turn.choice.key==="read" || !turn.choice&&r.scope==="personal"&&
      (automatic?.type==="offer"&&automatic.key==="read" ||
        config.narrativeReadInvite?.test(turn.input??"") &&
        r.meanings.some(m=>["suggest","arrange","request"].includes(m.kind)))));
}
function handleChoice(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, turn: Turn, authorized?:Choice): string {
  const pick = authorized ?? turn.choice ?? suggestedOffer(config,turn), who = turn.actor;
  if (!pick) return turn.receipt!.meanings.some(x => x.kind === "promise") ? "已听见并记录玩家的承诺，尚未履行。" :
    turn.receipt!.meanings.some(x => ["request","suggest","arrange"].includes(x.kind)) ? "听见了提议，目前没有确定安排。" : "已听到这句话。";
  const story = ctx.getAttribute(STORY) as StoryState;
  const request = "dialogue-" + turn.id;
  if (pick.type === "relay") {
    const known = localClaim(story, who, ctx.nowMs, pick.observation);
    if (!known) return "没有收到过这条消息，未转述。";
    if (trustOf(s, ctx, who) < config.trustThreshold) return refusedRelay;
    applyStoryInput(life, ctx, { op: "tell", request, actor: who, to: pick.to, observation: known.id });
    const changed = ctx.getAttribute(STORY) as StoryState;
    if (changed.nextObservation === story.nextObservation) return "对方先前已收到，本次未重复送达。";
    recordClaims(s, life, config, changed, story.nextObservation);
    return "这条消息已经转述给对方。";
  }
  const draft = json(config.offers[pick.key]);
  const declared = draft as { id: string; entry: string; nodes: Record<string,{ score?: { actor: string; base: number } }> };
  const score = declared.nodes[declared.entry]?.score;
  if (score?.actor !== who) return "这个安排不适用于我。";
  if (Object.keys(story.active).length >= story.limits.active) return "当下安排已满，未形成约定。";
  const trust = trustOf(s,ctx,who);
  const shift = trust < config.bands[0] ? -config.adviceTrustAdjustment : trust >= config.bands[1] ? config.adviceTrustAdjustment : 0;
  if (shift) {
    // Two reusable, immutable variants per template/policy. Existing commitments
    // keep the exact graph under which the character originally decided.
    declared.id += ".trust-" + (shift > 0 ? "high-" : "low-") + Math.abs(shift);
    if (!Number.isFinite(score.base) || score.base < -100 || score.base > 100) throw new Error("提议基础评分越界");
    score.base = Math.max(-100,Math.min(100,score.base+shift));
  }
  const chain = "offer-" + turn.id;
  applyStoryInput(life, ctx, { op: "register", id: chain, request, definition: draft });
  turn.receipt!.chain = chain;
  return "已提出，等待角色决定。";
}

export function settleHeard(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState,
  turn: Turn, items: Meaning[], source: HearingSource, scope?: SpeechScope, narrative=false) {
  if (turn.receipt || turn.input === null) throw new Error("本轮已经结算");
  const p = lifeActor(ctx, turn.actor);
  const trust = trustOf(s, ctx, turn.actor);
  const before = project(life, p, ctx.nowMs).immediate.ease ?? 50;
  const experimental = config.appraisalRules === experimentalAppraisal;
  const subject = {ease:before,trust,temperament:p.traits.ease ?? 50,autonomy:p.traits.resolve ?? 50,
    goals:experimental ? activeGoalLabels(life,config,ctx,turn.actor) : []};
  const appraisal = evaluateHeard({event:turn.id,actor:turn.actor,timeline:s.timeline,at:ctx.nowMs,
    original:turn.input,source,items,scope},subject,config.appraisalRules);
  const {mood,trust:delta} = heardImpact(appraisal,subject,config);
  if (mood && Object.hasOwn(life.attributes.mood, "ease")) storyLifeEffects(life, ctx, turn.actor, "heard-" + turn.id, { mood: { ease: mood } });
  if (delta) s.trust[turn.actor] = trust + delta;
  const actual = (project(life, lifeActor(ctx, turn.actor), ctx.nowMs).immediate.ease ?? before) - before;
  const dependencyChange = settleListening(s,config,ctx,turn);
  turn.receipt = { at: ctx.nowMs, meanings: items, disposition: "", moodChange: actual, trustChange: delta, dependencyChange, chain: null };
  if(scope!==undefined)turn.receipt.scope=scope;
  if (appraisal.rules === experimentalAppraisal) turn.receipt.appraisal = appraisal;
  if(narrative&&narrativeReadOffer(config,turn)){
    turn.receipt.narrativeOffer="read";
    turn.receipt.disposition="你听到了这次图书馆邀约，还没有决定。";
  }else turn.receipt.disposition = handleChoice(life, config, ctx, s, turn);
  const moodWeight = Math.abs(actual) * .06, trustWeight = Math.abs(delta) * .08;
  const extra = items.some(x=>x.kind === "promise") || turn.choice ? .24 : 0;
  const importance = experimental ? .2 + Math.max(moodWeight+trustWeight,.45*appraisal.importance) + extra :
    .2 + moodWeight + trustWeight + extra;
  remember(s, turn.actor, ctx.nowMs, "heard", turn.id, "神明原话：" + turn.input, importance);
  // The P3 choice timer registered above precedes this event at the same instant.
  ctx.scheduleAt(ctx.nowMs, PREPARE, turn.id);
}

export function submitNarrativeRead(life:LifeConfig,config:InteractionOptions,ctx:SimulationContext,s:InteractionState,turn:Turn) {
  if(turn.receipt?.narrativeOffer!=="read"||turn.receipt.chain||!narrativeReadOffer(config,turn))
    throw Error("本轮无待决定的图书馆邀约");
  turn.receipt.disposition=handleChoice(life,config,ctx,s,turn,{type:"offer",key:"read"});
}

export function settleOfferReceipt(ctx:SimulationContext,turn:Turn) {
  const chainId=turn.receipt?.chain;
  if(!chainId)return;
  const story=ctx.getAttribute(STORY) as StoryState;
  const chain=story.active[chainId]??story.archive[chainId];
  turn.receipt!.disposition=chain?.slot?"我接受了这个安排，约定尚未履行。":
    chain?.status==="completed"?refusedOffer:"我的安排尚未确定。";
}

export function prepare(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, turn: Turn) {
  if (turn.frame) return;
  settleOfferReceipt(ctx,turn);
  turn.frame = voiceFrame(life, config, ctx, s, turn);
  const id = "v-" + turn.id;
  s.jobs[id] = newJob(id, turn.id, turn.actor, "express", ctx.nowMs,
    Math.min(nextVirtualMidnight(ctx.nowMs), ctx.nowMs + config.replyWindowMin * MINUTE));
}
export function takeInitiative(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, actor: string) {
  const pending = s.intents[actor];
  if (!pending) return;
  delete s.intents[actor];
  const valid = initiative(life, config, ctx, s, actor);
  if (!valid || valid.topic !== pending.topic || ctx.nowMs - pending.at >= config.replyWindowMin * MINUTE) return;
  const id = `initiative-${actor}-${pending.at}`;
  if (Object.hasOwn(s.turns,id)) return;
  const turn: Turn = { id, actor, at: ctx.nowMs, input: null, choice: null, topic: valid.topic,
    receipt: null, frame: null, reply: null, rolls: [] };
  s.turns[id] = turn;
  s.lastInitiated[actor] = ctx.nowMs;
  prepare(life, config, ctx, s, turn);
}
