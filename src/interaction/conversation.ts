import { identifier, json, sameJson } from "../core/json.ts";
import { live } from "./mind/types.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import { nextVirtualMidnight } from "../core/clock.ts";
import type { Json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import { project } from "../life/attributes.ts";
import { lifeActor, storyLifeEffects } from "../life/runtime.ts";
import { ownTime } from "./voice-plans.ts";
import { encounter, encounterNote, freeMoment, stageFor, voiceTopic } from "./voice-book.ts";
import type { LifeConfig } from "../life/types.ts";
import { MINUTE } from "../life/types.ts";
import { refusedOffer, refusedRelay } from "../model/persona-expression.ts";
import { shortText } from "../model/language.ts";
import type { Meaning } from "../model/language.ts";
import type { SpeechScope } from "../model/speech-scope.ts";
import { outsideConversationNotice } from "../model/speech-scope.ts";
import type { SocialHearing } from "../model/social-hearing.ts";
import { applyStoryInput, STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { row } from "../story/schema.ts";
import { activeGoalLabels, trustOf, voiceFrame } from "./context.ts";
import { evaluateHeard, experimentalAppraisal, heardImpact } from "./appraisal.ts";
import type { HearingSource } from "./appraisal.ts";
import { canReachVoice, expire, initiative, localClaim, recordClaims } from "./daily.ts";
import { remember } from "./memory.ts";
import { isListeningReply, recentConfidence, settleListening } from "./relationship.ts";
import { PREPARE, WAKE } from "./state.ts";
import { newJob } from "./types.ts";
import { mayRevise,submitted } from "./delivery.ts";
import type { Choice, InteractionOptions, InteractionState, Turn } from "./types.ts";
import { appraisalIdentity, assessedEvent } from "./lived-appraisal.ts";
import { bindHearingFrame, usesBoundedHearing } from "./hearing-frame.ts";
import { evaluateSubjective, subjectiveAppraisal, subjectiveImpact } from "./subjective-appraisal.ts";
import type { SemanticHint } from "./semantic-recall.ts";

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

export function waitsForAttention(life: LifeConfig, config: InteractionOptions, ctx: Pick<SimulationContext,"getAttribute">, s: InteractionState, actor: string) {
  return trustOf(s,ctx,actor)<config.trustThreshold &&
    lifeActor(ctx,actor).active.some(r=>r.plan || life.actions[r.id]!.tags?.includes("sleep"));
}

// Before the first actual hearing, busy periods defer the voice. Afterwards
// the same person decides whether to answer, whisper or remain silent. Sleep
// still blocks delivery. A failed or merely queued line establishes nothing.
export function waitsForVoice(life:LifeConfig,config:InteractionOptions,ctx:Pick<SimulationContext,"getAttribute"|"nowMs">,s:InteractionState){
  const active=lifeActor(ctx,"lead").active;
  return active.some(a=>life.actions[a.id]!.tags?.includes("sleep"))||
    waitsForAttention(life,config,ctx,s,"lead")&&!Object.values(s.turns).some(t=>t.actor==="lead"&&heardDialogue(t,ctx.nowMs));
}

export function matchesMessages(lines:Json,input:string):lines is string[]{
  return Array.isArray(lines)&&lines.every(v=>shortText(v,480)===v)&&lines.join("\n")===input;
}

function defer(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, turn: Turn) {
  const job = s.jobs["u-" + turn.id]!;
  if (expire(job, ctx.nowMs)) return;
  const busy=config.schoolPair?waitsForVoice(life,config,ctx,s):waitsForAttention(life,config,ctx,s,turn.actor);
  job.status = busy ? "waiting" : "ready";
  if (job.status === "waiting") ctx.scheduleAt(Math.min(job.until!, ctx.nowMs + config.deferMin * MINUTE), WAKE, turn.id);
  else if (usesBoundedHearing(config,turn)) turn.hearing=bindHearingFrame(life,config,ctx,s,turn);
}

export function wakeTurn(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, id: string) {
  if (s.jobs["u-" + id]?.status === "waiting") defer(life, config, ctx, s, s.turns[id]!);
}
export function begin(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, raw: Json) {
  const o = row(raw, "id actor input choice pointedAt mindLines sent", "玩家交流");
  const actor = key(o.actor), id = key(o.id), input = shortText(o.input, 480);
  if (!s.timeline || !Object.hasOwn(life.actors, actor) || ["constructor","prototype"].includes(id) || id.startsWith("initiative-"))
    throw new Error("角色或交流编号无效");
  if(config.schoolPair&&actor!==config.voiceBook?.actor&&config.schoolPair.supports(ctx.getAttribute))
    throw Error("对方听不到这道声音");
  const selected = playerChoice(life, config, o.choice, actor);
  const pointedAt=o.pointedAt===undefined?undefined:key(o.pointedAt);
  if (Object.hasOwn(s.turns, id)) {
    const old = s.turns[id]!;
    if (old.actor !== actor || old.input !== input || old.pointedAt!==pointedAt || !sameJson(old.sent,o.sent) || !sameJson(s.jobs["u-"+id]?.mindLines,o.mindLines) || JSON.stringify(old.choice) !== JSON.stringify(selected))
      throw new Error("同一交流编号的内容发生变化");
    return;
  }
  const turn: Turn = { id, actor, at: ctx.nowMs, input, choice: selected, topic: "", receipt: null, rolls: [], frame: null, reply: null };
  if(o.sent!==undefined){
    turn.sent=submitted(o.sent,pointedAt);
    if(turn.sent.replaces&&!mayRevise(s,turn.sent.replaces))throw Error("原话已送达或正在处理");
  }
  if(pointedAt){
    if(selected||!config.scenes?.canPoint(ctx.getAttribute,actor,pointedAt,turn.at))
      throw Error("只能指向当时公开、本人也知道的那件事");
    turn.pointedAt=pointedAt;
  }
  if(config.schoolPair&&(selected||turn.sent?.service||live(ctx)!==(o.mindLines!==undefined)))
    throw Error("这条来话与当前交流方式不符");
  if (!config.schoolPair && !selected && !pointedAt && isListeningReply(config,input)) {
    const source = recentConfidence(s,actor,ctx.nowMs,config.replyWindowMin);
    if (source) turn.listeningTo = source;
  }
  s.turns[id] = turn;
  const jobId = "u-" + id;
  s.jobs[jobId] = newJob(jobId, id, actor, "understand", ctx.nowMs,
    Math.min(nextVirtualMidnight(ctx.nowMs), ctx.nowMs + config.replyWindowMin * MINUTE));
  if(o.mindLines!==undefined){
    if(!config.schoolPair||actor!=="lead"||selected||!live(ctx)||!matchesMessages(o.mindLines,input))
      throw Error("暂存的来话与玩家原话不一致");
    s.jobs[jobId]!.mindLines=o.mindLines;
  }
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
function handleChoice(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, turn: Turn): string {
  // An interpreted suggestion in the new hearing path isn't an action choice.
  const pick = turn.choice ?? (turn.hearing?.subject ? null : suggestedOffer(config,turn)), who = turn.actor;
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
    recordClaims(s, life, config, changed, story.nextObservation,ctx);
    return "这条消息已经转述给对方。";
  }
  const {chain,disposition}=openRegisteredOffer(life,config,ctx,s,turn,pick.key);
  turn.receipt!.chain=chain;
  return disposition;
}

// The traditional choice and the isolated free-dialogue candidate both use
// the same registered definition, willingness modifiers and P3 slot search.
export function openRegisteredOffer(life:LifeConfig,config:InteractionOptions,ctx:SimulationContext,s:InteractionState,
  turn:Turn,key:string): {chain:string|null;disposition:string} {
  const who=turn.actor,story=ctx.getAttribute(STORY) as StoryState;
  const draft = json(config.offers[key]);
  const declared = draft as { id: string; entry: string; nodes: Record<string,{ score?: { actor: string; base: number } }> };
  const score = declared.nodes[declared.entry]?.score;
  if (score?.actor !== who) return {chain:null,disposition:"这个安排不适用于我。"};
  if (Object.keys(story.active).length >= story.limits.active) return {chain:null,disposition:"当下安排已满，未形成约定。"};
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
  applyStoryInput(life, ctx, { op: "register", id: chain, request:"dialogue-"+turn.id, definition: draft });
  return {chain,disposition:"已提出，等待角色决定。"};
}

export function settleHeard(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState,
  turn: Turn, items: Meaning[], source: HearingSource, scope?: SpeechScope, social?:SocialHearing,hint?:SemanticHint) {
  if (turn.receipt || turn.input === null) throw new Error("本轮已经结算");
  const p = lifeActor(ctx, turn.actor);
  const trust = trustOf(s, ctx, turn.actor);
  const before = project(life, p, ctx.nowMs).immediate.ease ?? 50;
  const experimental = config.appraisalRules === experimentalAppraisal;
  const subject = {ease:before,trust,temperament:p.traits.ease ?? 50,autonomy:p.traits.resolve ?? 50,
    goals:experimental ? activeGoalLabels(life,config,ctx,turn.actor) : []};
  const event={event:turn.id,actor:turn.actor,timeline:s.timeline,at:ctx.nowMs,original:turn.input,source,items,scope};
  const appraisal=turn.hearing?.subject ? evaluateSubjective(event,turn.hearing.subject,trust,social) :
    evaluateHeard(event,subject,config.appraisalRules);
  const {mood,trust:delta}=appraisal.rules===subjectiveAppraisal ? subjectiveImpact(appraisal,config) : heardImpact(appraisal,subject,config);
  if (mood && Object.hasOwn(life.attributes.mood, "ease")) storyLifeEffects(life, ctx, turn.actor, "heard-" + turn.id, { mood: { ease: mood } });
  if (delta) s.trust[turn.actor] = trust + delta;
  const actual = (project(life, lifeActor(ctx, turn.actor), ctx.nowMs).immediate.ease ?? before) - before;
  const dependencyChange = settleListening(s,config,ctx,turn);
  turn.receipt = { at: ctx.nowMs, meanings: items, disposition: "", moodChange: actual, trustChange: delta, dependencyChange, chain: null };
  if (appraisal.rules !== "heard-appraisal.legacy") turn.receipt.appraisal = appraisal;
  turn.receipt.disposition = handleChoice(life, config, ctx, s, turn);
  const moodWeight = Math.abs(actual) * .06, trustWeight = Math.abs(delta) * .08;
  const extra = items.some(x=>x.kind === "promise") || turn.choice ? .24 : 0;
  const importance = experimental ? .2 + Math.max(moodWeight+trustWeight,.45*appraisal.importance) + extra :
    .2 + moodWeight + trustWeight + extra;
  remember(s, turn.actor, ctx.nowMs, "heard", turn.id, "神明原话：" + turn.input, importance);
  if (config.rSeriesAppraisals) ctx.note(assessedEvent,json({version:1,
    key:appraisalIdentity(s.timeline,turn.actor,turn.id,"inbound"),stream:"inbound",actor:turn.actor,
    learnedAt:ctx.nowMs,appliedAt:ctx.nowMs,source,ref:turn.id,appraisal,moodChange:actual,trustChange:delta}));
  // The P3 choice timer registered above precedes this event at the same instant.
  ctx.scheduleAt(ctx.nowMs, PREPARE, hint ? json({turn:turn.id,hint}) : turn.id);
}

export function prepare(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, turn: Turn,hint?:SemanticHint) {
  if (turn.frame) return;
  const chainId = turn.receipt?.chain;
  if (chainId) {
    const story = ctx.getAttribute(STORY) as StoryState;
    const chain = story.active[chainId] ?? story.archive[chainId];
    turn.receipt!.disposition = chain?.slot ? "我接受了这个安排，约定尚未履行。" :
      chain?.status === "completed" ? refusedOffer : "我的安排尚未确定。";
  }
  turn.frame = voiceFrame(life, config, ctx, s, turn,hint);
  const book=config.voiceBook;
  if(book?.actor===turn.actor){
    const actor=lifeActor(ctx,turn.actor);
    turn.encounter=encounter(book,s,turn,stageFor(book,actor),ctx.nowMs,ctx.getAttribute(STORY) as StoryState,
      undefined,turn.input&&!turn.choice&&!turn.pointedAt&&!turn.receipt?.chain&&!turn.receipt?.scene?
        ownTime(life,ctx,book,actor):undefined);
    ctx.note(encounterNote,{owner:turn.id,setting:turn.encounter});
  }
  const id = "v-" + turn.id;
  s.jobs[id] = newJob(id, turn.id, turn.actor, "express", ctx.nowMs,
    Math.min(nextVirtualMidnight(ctx.nowMs), ctx.nowMs + config.replyWindowMin * MINUTE));
  if(config.rSeriesNaturalBoundary&&!turn.choice&&turn.receipt?.scope==="outside"&&!chainId){
    // An out-of-scope request doesn't require a character opinion or a model draft.
    turn.receipt.disposition=outsideConversationNotice;
    s.jobs[id]!.status="expired";
  }
}
export function takeInitiative(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, actor: string) {
  const pending = s.intents[actor];
  if (!pending) return;
  delete s.intents[actor];
  if(!canReachVoice(config,s,actor,pending.topic,pending.at,pending.opening,ctx.getAttribute))return;
  const solo=pending.topic===voiceTopic;
  if(solo){
    const book=config.voiceBook;
    if(!book)return;
    const when=stageFor(book,lifeActor(ctx,actor))?.start??freeMoment(book,s,ctx.nowMs,ctx.getAttribute(STORY) as StoryState)?.at;
    if(when!==pending.at)return;
  }
  const valid = initiative(life, config, ctx, s, actor,solo);
  if (!valid || valid.topic !== pending.topic || ctx.nowMs - pending.at >= config.replyWindowMin * MINUTE) return;
  const id = `initiative-${actor}-${pending.at}`;
  if (Object.hasOwn(s.turns,id)) return;
  const turn: Turn = { id, actor, at: ctx.nowMs, input: null, choice: null, topic: valid.topic,
    ...(valid.opening?{opening:valid.opening}:{}),
    receipt: null, frame: null, reply: null, rolls: [] };
  s.turns[id] = turn;
  s.lastInitiated[actor] = ctx.nowMs;
  prepare(life, config, ctx, s, turn);
}
