import { acceptsImpression, solelyPersonalPast } from "../model/self-impression.ts";
import { hearingPacket, recordedHearing, speechInput } from "../model/speech-scope.ts";
import { dailyReflection } from "./reflection.ts";
import type { SimulationEngine } from "../core/engine.ts";
import { DAY_MS } from "../core/clock.ts";
import { identifier, integer, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { LifeConfig } from "../life/types.ts";
import { diary, meanings, voice } from "../model/language.ts";
import type { ModelInput } from "../model/language.ts";
import { applyStoryInput, STORY } from "../story/runtime.ts";
import { row } from "../story/schema.ts";
import type { StoryState } from "../story/types.ts";
import { settleHeard, takeInitiative } from "./conversation.ts";
import { dialogueProfile, profile, sameProfileAtDelivery } from "./context.ts";
import { expire } from "./daily.ts";
import { remember } from "./memory.ts";
import { storyProposal } from "./proposal.ts";
import { plannerPacket } from "./story-planner.ts";
import { conversationTopic, speakerFrame } from "./speaker-knowledge.ts";
import type { InteractionOptions, InteractionState, Job, Mode } from "./types.ts";
import { appraisalCue, experimentalAppraisal } from "./appraisal.ts";
import type { AppraisalFallback } from "./appraisal.ts";
import { canKeepSilent, compileExpression, initiativeRefs } from "./expression-context.ts";
import { recentDialogue } from "./recent-dialogue.ts";
import { personaTaskView } from "./actor-dossier.ts";

export function packet(s: InteractionState, config: InteractionOptions, j: Job, engine?: SimulationEngine): ModelInput {
  const task = j.task;
  if (task === "story") {
    const frame = s.storyFrames?.[j.id];
    return {task,data:{day:Number(j.owner),experiences:s.storyBriefs[j.id]!,menu:Object.keys(config.stories),
      activities:Object.keys(config.activities),...(config.storyPlanner && frame ? {planner:plannerPacket(config.storyPlanner,frame,j.created)} : {})}};
  }
  if (task === "daily") {
    const page = s.pages[j.owner]!;
    const frame = config.actorClaimView ? speakerFrame(s,config,page.frame,page.actor,(page.day+1)*DAY_MS-1,engine,Boolean(page.frame.dossier)) : page.frame;
    const persona=page.frame.dossier ? personaTaskView(config,page.frame,frame.profile,frame.evidence,"diary",s.since) : undefined;
    const reflection=persona ? personaTaskView(config,page.frame,frame.profile,frame.evidence,"reflection",s.since) : undefined;
    return { task, data: { day: new Date(page.day * DAY_MS).toISOString().slice(0, 10),
      profile: frame.profile, evidence: frame.evidence, ...(config.actorClaimView ? {speakerKnowledge:1} : {}),
      ...(persona ? {rSeriesPersona:persona,rSeriesReflection:reflection!.viewHash} : {}),
      ...(page.goalMenu ? {goalMenu:page.goalMenu} : {}) } };
  }
  const t = s.turns[j.owner]!;
  if (task === "understand") return config.cards?.[t.actor] ? hearingPacket(t.input!) : {task, data:{original:t.input}};
  const frame = t.frame!;
  const card = config.cards?.[t.actor];
  const history = config.rSeriesContext && recentDialogue(s,t.id,j.created,config.rSeriesContext.recentTurns);
  const visible = config.actorClaimView ? speakerFrame(s,config,frame,t.actor,j.created,engine,Boolean(history)) : frame;
  // Derive tone from the original freeze; the projected relationship vocabulary
  // does not alter trust or the expression clause available at the time.
  const profile = card ? dialogueProfile(card,frame.profile) : [...frame.profile];
  if (config.actorClaimView) profile[8]=visible.profile[8]!;
  const reaction = t.receipt?.appraisal && appraisalCue(t.receipt.appraisal);
  const input = history && t.receipt?.scope === "outside" ? { input:null, outside:true } :
    speechInput(t.input, !history && (t.choice || t.receipt?.chain) ? undefined : t.receipt?.scope);
  const view = history ? (() => {
    const ids = new Set([t.id,...history.exchanges.map(e => e.turnId)]);
    const repeated = new Set(s.memories[t.actor]!.filter(m =>
      (m.source === "heard" || m.source === "reply") && ids.has(m.original)).map(m => m.ref));
    const { text:_, ...observed } = history.current ?? {};
    return { profile, evidence:visible.evidence.filter(e => !repeated.has(e.ref)),
      rSeriesHistory:history.exchanges, rSeriesHistoryTarget:history.target,
      currentExchange:{ actor:t.actor,initiator:t.input===null?t.actor:"external-voice",
        observed:history.current?observed:null },
      rSeriesRequiredEvidence:Boolean(t.choice || t.receipt?.chain || Object.hasOwn(input,"personalRemainder")) };
  })() : { ...visible, profile };
  const persona=frame.dossier ? personaTaskView(config,frame,profile,view.evidence,
    t.input===null ? "proactive_social" : "dialogue",s.since) : undefined;
  return { task, data: compileExpression(config,t,{ ...view,
    ...input,
    ...(persona ? {rSeriesPersona:persona} : {}),
    ...(config.actorClaimView ? {speakerKnowledge:1} : {}),
    topic:config.actorClaimView ? conversationTopic(t.topic) : t.topic,
    receipt:t.receipt?.disposition ?? (config.actorClaimView ? "主动开口" : "主动与神明说话"),
    ...(reaction ? {appraisalCue:reaction} : {}) },
    config.languageEditions?.[t.actor]?.contextVersion===2 ? initiativeRefs(s,t,j.created) : []) };
}
export function allowedRefs(s: InteractionState, j: Job) {
  const frame = j.task === "express" ? s.turns[j.owner]?.frame : j.task === "daily" ? s.pages[j.owner]?.frame : null;
  return frame?.evidence.map(e => e.ref) ?? [];
}

function obsolete(s: InteractionState, job: Job, now: number): boolean {
  if (expire(job, now)) return true;
  if (job.task !== "express" && job.task !== "understand") return false;
  const turns = Object.keys(s.turns), index = turns.indexOf(job.owner);
  if (turns.slice(index + 1).some(id => s.turns[id]!.actor === job.actor && (s.turns[id]!.receipt || s.turns[id]!.reply || s.turns[id]!.silence))) {
    job.status = "expired";
    return true;
  }
  return false;
}

export function eligible(s: InteractionState, job: Job, now: number): boolean {
  if (job.status !== "ready") return false;
  if (job.task !== "understand" && job.task !== "express") return true;
  for (const t of Object.values(s.turns)) {
    if (t.id === job.owner) break;
    if (t.actor !== job.actor) continue;
    if (["u-","v-"].some(prefix => {
      const j = s.jobs[prefix + t.id];
      return j && (j.until === null || now < j.until) && ["running","waiting","ready"].includes(j.status);
    })) return false;
  }
  return true;
}

function settleStory(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, job: Job, raw: Json) {
  const story = ctx.getAttribute(STORY) as StoryState;
  const day = Number(job.owner), report = story.reports.at(-1);
  const request = "model-"+job.id;
  if (!report || report.day !== day || story.inputs.includes(request)) return;
  const p = storyProposal(raw,config,life,job,ctx.nowMs,story,s.storyFrames?.[job.id]);
  if (!p) return;
  if (p.op !== "register") {
    applyStoryInput(life,ctx,{...p,request});
    return;
  }
  const busy = story.limits.importantPerDay > 0 && Object.keys(story.active).length > 0 &&
    story.facts.filter(f => f.at >= day*DAY_MS && f.at < (day+1)*DAY_MS && f.importance >= 3).length > story.limits.importantPerDay;
  if (busy || report.generated.length >= story.limits.newPerDay || Object.keys(story.active).length >= story.limits.active) {
    ctx.note("story.draft-deferred",{job:job.id,reason:busy ? "important-per-day" : "capacity"});
    return;
  }
  applyStoryInput(life, ctx, {op:p.op,request,id:request,definition:p.definition,causes:p.causes});
  const next = ctx.getAttribute(STORY) as StoryState;
  next.reports.at(-1)!.generated.push(request);
  next.generated++;
  ctx.setAttribute(STORY, next);
}

function applyResult(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, j: Job,
  raw: Json, mode: Mode, fallback?: AppraisalFallback) {
  if (j.task === "understand") {
    const turn = s.turns[j.owner]!;
    if (config.cards?.[turn.actor] && raw && typeof raw === "object" && Object.hasOwn(raw, "scope")) {
      const {items, scope} = recordedHearing(raw, turn.input!);
      settleHeard(life, config, ctx, s, turn, items, mode === "model" ? "model" : "program", scope);
      turn.receipt!.scope = scope;
    } else {
      // Recorded understand results from before the scope protocol still replay.
      settleHeard(life, config, ctx, s, turn, meanings(raw, turn.input!), fallback ?? (mode === "model" ? "model" : "program"));
    }
  } else if (j.task === "express") {
    const t = s.turns[j.owner]!;
    const current = profile(life, config, ctx, s, t.actor);
    if (!sameProfileAtDelivery(current,t.frame!.profile)) { j.status = "expired"; return; }
    if (raw && typeof raw === "object" && !Array.isArray(raw) && Object.hasOwn(raw,"silence")) {
      if (row(raw,"silence","保持沉默").silence!==true || !canKeepSilent(config,t,s,j)) throw Error("本轮不能以沉默结算");
      t.silence = {at:ctx.nowMs,mode};
    } else if (raw && typeof raw === "object" && !Array.isArray(raw) && Object.hasOwn(raw,"perspective")) {
      const value = row(raw,"perspective text refs","当时的主观判断");
      const spoken = voice({text:value.text!, refs:value.refs!}, []);
      if (!config.cards?.[t.actor] || t.choice || t.receipt?.chain || !solelyPersonalPast(t.receipt?.scope) ||
          j.refs.length || value.perspective !== "self-impression" || !acceptsImpression(spoken.text,t.input!))
        throw Error("主观回忆超出本轮范围");
      t.reply = {...spoken,at:ctx.nowMs,mode,perspective:"self-impression"};
    } else {
      t.reply = { ...voice(raw, j.refs), at: ctx.nowMs, mode };
      remember(s, t.actor, ctx.nowMs, "reply", t.id, "我说：" + t.reply.text, .25);
    }
  } else if (j.task === "daily") {
    const page = s.pages[j.owner]!;
    page.result = { ...diary(dailyReflection(life,ctx,s,j,page,raw), j.refs), mode };
    page.result.summaries.forEach((entry,i) => remember(s, page.actor, ctx.nowMs, "summary", `${j.id}.${i}`,
      "当日日记派生摘要：" + entry.text, .3));
  } else settleStory(life, config, ctx, s, j, raw);
  j.status = "done";
  j.error = null;
}

export function changeWork(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, raw: Json) {
  const o = row(raw, "op id task attempt timeline refs value error mode actor appraisalFallback historyFit personaAudit", "任务回执");
  if (o.timeline !== s.timeline) return;
  if (o.op === "contact") {
    row(raw, "op actor timeline", "上线重判");
    takeInitiative(life, config, ctx, s, identifier(o.actor));
    return;
  }
  const id = identifier(o.id);
  const j = Object.hasOwn(s.jobs, id) ? s.jobs[id]! : null;
  if (!j || j.task !== o.task || j.attempt !== integer(o.attempt,"任务代次") || ["done","expired"].includes(j.status)) return;
  if (obsolete(s, j, ctx.nowMs)) return;
  if (o.op === "retry") {
    row(raw, "op id task attempt timeline", "重试任务");
    if (j.status === "failed") { j.status = "ready"; j.error = null; }
    return;
  }
  if (o.op === "claim") {
    row(raw, "op id task attempt timeline refs historyFit personaAudit", "领取任务");
    if (!eligible(s,j,ctx.nowMs)) return;
    const allowed = allowedRefs(s,j);
    if (!Array.isArray(o.refs) || o.refs.some(r => typeof r !== "string" || !allowed.includes(r)) ||
        o.refs.length !== new Set(o.refs).size) throw new Error("非法证据范围");
    if (o.historyFit !== undefined) {
      if (!config.rSeriesContext || j.task !== "express") throw new Error("该任务不使用近期交流窗口");
      ctx.note("r-series.history-fit",{ owner:j.owner,attempt:j.attempt+1,fit:o.historyFit });
    }
    if (o.personaAudit !== undefined) {
      if (!config.personaDossiers || (j.task!=="express" && j.task!=="daily")) throw new Error("该任务不使用共享人格档案");
      ctx.note("r-series.persona-view",{ owner:j.owner,attempt:j.attempt+1,view:o.personaAudit });
    }
    j.refs = o.refs as string[];
    j.attempt++;
    j.status = "running";
    return;
  }
  if (j.status !== "running") return;
  if (o.op === "fail") {
    row(raw, "op id task attempt timeline error", "任务失败");
    const reason = o.error as Job["error"];
    if (!reason || !(["invalid","unavailable","timeout","interrupted"].includes(reason) ||
        reason === "context_insufficient" && (config.rSeriesContext && j.task === "express" || config.personaDossiers && j.task === "daily"))) throw new Error("无效失败类别");
    j.status = "failed"; j.error = reason;
  } else if (o.op === "result") {
    row(raw, "op id task attempt timeline value mode appraisalFallback", "提交结果");
    if (o.value === undefined || (o.mode !== "mock" && o.mode !== "model")) throw new Error("返回结果无效");
    const fallback = o.appraisalFallback;
    if (fallback !== undefined && (config.appraisalRules !== experimentalAppraisal || j.task !== "understand" ||
        s.turns[j.owner]?.choice || o.mode !== "mock" ||
        (fallback !== "invalid" && fallback !== "unavailable" && fallback !== "timeout") ||
        !sameJson(o.value,{items:[]}))) throw new Error("事件评价降级回执无效");
    applyResult(life, config, ctx, s, j, o.value, o.mode, fallback);
  } else throw new Error("未知交流任务操作");
}
