import { DAY_MS } from "../core/clock.ts";
import type { SimulationContext } from "../core/registry.ts";
import { lifeActor } from "../life/runtime.ts";
import { inInterval } from "../life/places.ts";
import { project } from "../life/attributes.ts";
import type { LifeConfig } from "../life/types.ts";
import { MINUTE } from "../life/types.ts";
import { knownBy } from "../story/ledger.ts";
import type { StoryState } from "../story/types.ts";
import type { InteractionOptions, InteractionState, Intent, Job } from "./types.ts";
import { newJob } from "./types.ts";
import { evidence, profile, trustOf } from "./context.ts";
import { isImpressionExchange, remember } from "./memory.ts";
import { confideTopic, shareTopic } from "./relationship.ts";
import { freezeStoryFrame } from "./story-planner.ts";
import { CALENDAR, stateOf, storeState } from "./state.ts";
import { freezeDossier } from "./actor-dossier.ts";

export function recordClaims(s: InteractionState, life: LifeConfig, config: InteractionOptions, story: StoryState, first: number) {
  const added = story.observations.slice(first);
  const counts = new Map<string, number>();
  for (const o of story.observations.slice(0, first)) counts.set(o.observer, (counts.get(o.observer) ?? 0) + 1);
  for (const o of added) {
    const n = counts.get(o.observer) ?? 0;
    counts.set(o.observer, n + 1);
    const channel = o.channel === "told" ? `${life.actors[o.from!]!.label}转述` :
      ({ experienced:"亲历", witnessed:"目击", notified:"收到通知" } as const)[o.channel];
    remember(s, o.observer, o.at, "claim", `k-${n}`, channel + "：" + (config.claims[o.tag] ?? o.tag),
      o.channel === "experienced" ? .65 : .4);
  }
}

export function closeDay(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, story: StoryState) {
  const s = stateOf(ctx), report = story.reports.at(-1)!;
  const day = report.day, end = (day + 1) * DAY_MS;
  if (!s.timeline) return;
  if (s.closedAt !== end - 1) throw new Error("日记缺少当日截止快照");
  for (const actor of Object.keys(life.actors)) {
    const id = `d-${actor}-${day}`;
    if (s.pages[id]) continue;
    const dossier=s.dayDossiers?.[actor];
    const memories = s.memories[actor]!.filter((m,i) => (!dossier || i<dossier.memoryCursor) &&
      m.at >= Math.max(s.since, day * DAY_MS) && m.at < end && m.source !== "summary" && !isImpressionExchange(s,m));
    const selected = new Set(report.characters[actor]?.flatMap(p => p.evidence) ?? []);
    const score = (m: typeof memories[number]) => (m.source === "claim" && selected.has(m.original) ? 2 : 0) + m.importance;
    const top = memories.sort((a,b) => score(b) - score(a) || b.at - a.at).slice(0, 8).sort((a,b) => a.at - b.at);
    const goals = life.personal?.[actor]?.goals;
    s.pages[id] = { day, actor, result: null, ...(goals ? {goalMenu:goals.map(({key,label}) => ({key,label}))} : {}),
      frame: { profile: s.dayProfiles[actor]!, recent: [], evidence: top.map(m=>evidence(m,Boolean(config.cards?.[actor]))),
        ...(dossier ? {dossier} : {}) } };
    s.jobs[id] = newJob(id, id, actor, "daily", end, null);
  }
  // A story draft is valid only for the next virtual day. P3 has already advanced its fixed templates.
  const key = `s-${day}`;
  if ((config.storyPlanner || Object.keys(config.stories).length || Object.keys(config.activities).length) && !s.jobs[key]) {
    s.storyBriefs[key] = report.world.map(p => story.facts[Number(p.anchor.slice(2))]!.tag);
    if (config.storyPlanner) (s.storyFrames ??= {})[key] = freezeStoryFrame(story,report,config.storyPlanner);
    s.jobs[key] = newJob(key, String(day), null, "story", end, end + DAY_MS);
  }
  for (const job of Object.values(s.jobs)) expire(job, ctx.nowMs);
  storeState(ctx, s);
}

export function expire(job: Job, now: number): boolean {
  if (job.status === "done" || job.status === "expired" || job.until === null || job.until > now) return false;
  job.status = "expired";
  return true;
}

export function initiative(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, actor: string): Intent | null {
  const p = lifeActor(ctx, actor), v = project(life, p, ctx.nowMs);
  if (inInterval(ctx.nowMs, config.quiet) || p.active.some(r => (life.actions[r.id]!.tags ?? []).includes("sleep") || r.plan) ||
      ctx.nowMs - (s.lastInitiated[actor] ?? -Infinity) < config.cooldownMin * MINUTE) return null;
  const d = config.dependency;
  const need = d.needBelowEase - (v.immediate.ease ?? 50);
  const temperament = ((p.traits.social ?? 50) - (p.traits.resolve ?? 50)) * d.temperamentWeight;
  if (need > 0 && s.dependency[actor]! + need + temperament >= d.initiativeThreshold)
    return { at: ctx.nowMs, topic: confideTopic };
  const recent = s.memories[actor]!.filter(m => m.at <= ctx.nowMs && ctx.nowMs - m.at < DAY_MS && m.source === "claim").at(-1);
  const trust = trustOf(s, ctx, actor);
  if (recent && trust + (p.traits.hobby ?? 0) >= config.trustThreshold) return { at: ctx.nowMs, topic: shareTopic };
  return null;
}

export function calendar(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, kind: string) {
  const s = stateOf(ctx);
  if (kind === "cutoff") {
    for (const actor of Object.keys(life.actors)) {
      s.dayProfiles[actor] = profile(life, config, ctx, s, actor);
      if (config.personaDossiers) (s.dayDossiers??={})[actor]=freezeDossier(life,config,ctx,s,actor,`d-${actor}-${Math.floor(ctx.nowMs/DAY_MS)}`);
    }
    s.closedAt = ctx.nowMs;
  } else if (kind === "initiative") {
    for (const actor of Object.keys(life.actors)) {
      const intent = initiative(life, config, ctx, s, actor);
      if (intent) s.intents[actor] = intent;
      else delete s.intents[actor];
    }
  } else throw new Error("未知交流时钟事件");
  ctx.scheduleAt(ctx.nowMs + DAY_MS, CALENDAR, kind);
  storeState(ctx, s);
}
export function startCalendar(config: InteractionOptions, ctx: SimulationContext) {
  const day = Math.floor(ctx.nowMs / DAY_MS) * DAY_MS;
  ctx.scheduleAt(day + DAY_MS - 1, CALENDAR, "cutoff");
  const time = day + config.initiativeMinute * MINUTE;
  ctx.scheduleAt(time < ctx.nowMs ? time + DAY_MS : time, CALENDAR, "initiative");
}

export function localClaim(story: StoryState, actor: string, at: number, ref: string) {
  return knownBy(story, actor, at).find(c => c.id === ref);
}
