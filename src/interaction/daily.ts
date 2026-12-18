import { DAY_MS } from "../core/clock.ts";
import { json } from "../core/json.ts";
import type { AttributeReader, SimulationContext } from "../core/registry.ts";
import { lifeActor } from "../life/runtime.ts";
import { inInterval } from "../life/places.ts";
import { project } from "../life/attributes.ts";
import type { LifeConfig } from "../life/types.ts";
import { MINUTE } from "../life/types.ts";
import { knownBy } from "../story/ledger.ts";
import type { StoryState } from "../story/types.ts";
import { STORY } from "../story/runtime.ts";
import type { InteractionOptions, InteractionState, Intent, Job } from "./types.ts";
import { newJob } from "./types.ts";
import { evidence, profile, trustOf } from "./context.ts";
import { isImpressionExchange, remember } from "./memory.ts";
import { confideTopic, shareTopic } from "./relationship.ts";
import { closeSchool } from "./school-director.ts";
import { freezeStoryFrame } from "./story-planner.ts";
import { CALENDAR, stateOf, storeState } from "./state.ts";
import { freezeDossier } from "./actor-dossier.ts";
import { freeMoment, voiceOccasion, voiceTopic } from "./voice-book.ts";
import { quietRequested } from "./voice-memory.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import { needsReview } from "./voice-review.ts";
import { appraiseExperiences } from "./lived-appraisal.ts";
import { diaryRecollection,recallBranchKey,scopeSources } from "./recollection.ts";
import { memoryRevisionNote,receivedMemoryRevision } from "./memory-revisions.ts";
import { appointmentMemoryEvidence } from "./memory-sources.ts";
import { reflectionJobId,reflectionOptions } from "./reflection.ts";
import { claimLabel } from "./appointment-notice.ts";

export function recordClaims(s: InteractionState, life: LifeConfig, config: InteractionOptions, story: StoryState, first: number,
  ctx?:SimulationContext) {
  const added = story.observations.slice(first);
  const counts = new Map<string, number>();
  for (const o of story.observations.slice(0, first)) counts.set(o.observer, (counts.get(o.observer) ?? 0) + 1);
  for (const o of added) {
    const n = counts.get(o.observer) ?? 0;
    counts.set(o.observer, n + 1);
    const channel = o.channel === "told" ? `${life.actors[o.from!]!.label}转述` :
      ({ experienced:"亲历", witnessed:"目击", notified:"收到通知" } as const)[o.channel];
    remember(s, o.observer, o.at, "claim", `k-${n}`, channel + "：" + claimLabel(story,o,config.claims),
      o.channel === "experienced" ? .65 : .4);
    if(ctx&&config.rSeriesMemoryRevisions){
      const corrected=receivedMemoryRevision(story,o,(ctx.getAttribute(recallBranchKey) as string|null)??s.timeline,s.timeline);
      if(corrected)ctx.note(memoryRevisionNote,json(corrected));
    }
  }
  if (ctx && config.rSeriesAppraisals) appraiseExperiences(s,life,config,ctx,story,first);
  const book=config.voiceBook;
  if(ctx&&book?.freeMoment&&added.some(o=>o.observer===book.actor&&o.channel==="notified")){
    const notice=freeMoment(book,s,ctx.nowMs,story),pending=s.intents[book.actor];
    if(notice?.options&&notice.at===ctx.nowMs&&(!pending||pending.topic===shareTopic)){
      const intent=initiative(life,config,ctx,s,book.actor,true);
      if(intent)s.intents[book.actor]=intent;
    }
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
    const index=config.rSeriesRecall?scopeSources(ctx,s,life,config,actor,"diary",end-1,story,
      config.rSeriesMemoryRevisions?dossier:undefined).index:null;
    const qualified=index&&new Map(index.items.filter(p=>!index.retired(p.ref.memory)).map(p=>[p.ref.memory,p]));
    const memories = s.memories[actor]!.filter((m,i) => (!dossier || i<dossier.memoryCursor) &&
      (!qualified||qualified.has(m.ref)) && m.at >= Math.max(s.since, day * DAY_MS) && m.at < end && m.source !== "summary" && !isImpressionExchange(s,m));
    const selected = new Set(report.characters[actor]?.flatMap(p => p.evidence) ?? []);
    const emphasis=config.scenes?.diaryWeights(ctx.getAttribute,story,actor,day*DAY_MS,end);
    const score = (m: typeof memories[number]) => {
      const state=qualified?.get(m.ref)?.appointment;
      const weight=m.source==="claim"?(emphasis?.get(m.original)??(selected.has(m.original)?2:0)):0;
      return (state==="replacement"||state==="withdrawal"?4:0)+weight+m.importance;
    };
    const reuse=config.rSeriesRecall?diaryRecollection(ctx,actor,day):undefined;
    const recalled=reuse&&!index?.retired(reuse.item.ref)?reuse:undefined;
    const top = memories.sort((a,b) => score(b) - score(a) || b.at - a.at).slice(0, recalled?7:8).sort((a,b) => a.at - b.at);
    const memoryRevisionRefs:string[]=[], items=top.map(m=>{
      const source=qualified?.get(m.ref), current=source&&appointmentMemoryEvidence(source);
      if(current){memoryRevisionRefs.push(current.ref);return current;}
      return evidence(m,Boolean(config.cards?.[actor]));
    });
    if(recalled)items.push(recalled.item);
    const goals = life.personal?.[actor]?.goals;
    const personal=config.voiceBook?.actor===actor&&needsReview(s,config.voiceBook,day);
    s.pages[id] = { day, actor, result: null, ...(goals ? {goalMenu:goals.map(({key,label}) => ({key,label}))} : {}),
      ...(personal?{review:{v:1}}:{}),
      frame: { profile: s.dayProfiles[actor]!, recent: [], evidence:items,
        ...(recalled?{recalled:{episodes:[recalled.episode.id],refs:[recalled.item.ref]}}:{}),
        ...(memoryRevisionRefs.length?{memoryRevisionRefs}:{}),
        ...(dossier ? {dossier} : {}) } };
    s.jobs[id] = newJob(id, id, actor, "daily", end, null);
    if(config.rSeriesReflection&&reflectionOptions(life,s,story,s.pages[id]!).length){
      const reflect=reflectionJobId(id);
      s.jobs[reflect]=newJob(reflect,id,actor,"reflection",end,end+DAY_MS);
    }
  }
  // A story draft is valid only for the next virtual day. P3 has already advanced its fixed templates.
  const key = `s-${day}`;
  if ((config.storyPlanner || Object.keys(config.stories).length || Object.keys(config.activities).length) && !s.jobs[key]) {
    s.storyBriefs[key] = report.world.map(p => story.facts[Number(p.anchor.slice(2))]!.tag);
    if (config.storyPlanner) {
      const frame=freezeStoryFrame(story,report,config.storyPlanner);
      (s.storyFrames ??= {})[key]=frame;
      if(config.schoolPair)closeSchool(ctx,config.schoolPair,life,story,report,frame);
    }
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

// Check what she could know when the impulse arose, not what the player has
// observed since. An unanswered sound can prompt an investigation; everyday
// news needs a back-and-forth. In distress she can try calling out sooner.
export function canReachVoice(config:InteractionOptions,s:InteractionState,actor:string,topic:string,at:number,
  opening?:string,read?:AttributeReader|"queue"){
  if(!config.voiceBook)return true;
  if(actor!==config.voiceBook.actor)return false;
  let answered=false;
  let promised:string|undefined;
  for(const t of Object.values(s.turns)){
    if(t.actor!==actor||!heardDialogue(t,at))continue;
    if(topic===voiceTopic||answered)return true;
    if(t.reply&&t.reply.at<=at){
      if(topic===confideTopic)return true;
      if(topic===shareTopic&&t.reply.takeIdea&&t.receipt?.scene?.idea==="follow")promised=t.id;
      answered=true;
    }
  }
  // The queue can wake on a possible report. Scheduling, taking an intent
  // and claiming a draft all check the actual outcome against her own answer.
  if(!promised||!opening||!config.scenes?.reportSource)return false;
  return read==="queue"||!!read&&config.scenes.reportSource(read,opening,at)===promised;
}

export function initiative(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState,
  actor: string, solo=false): Intent | null {
  if(config.schoolPair&&actor!==config.voiceBook?.actor&&config.schoolPair.supports(ctx.getAttribute))return null;
  const p = lifeActor(ctx, actor), v = project(life, p, ctx.nowMs);
  if (inInterval(ctx.nowMs, config.quiet) || p.active.some(r => (life.actions[r.id]!.tags ?? []).includes("sleep") || r.plan))return null;
  const moment=solo&&config.voiceBook?.actor===actor?
    voiceOccasion(config.voiceBook,s,p,ctx.nowMs,ctx.getAttribute(STORY) as StoryState):undefined;
  // These continue a specific accepted exchange, not another unsolicited
  // opening. Each is spent once. A generic daily hello cannot consume a date.
  if(moment&&(moment.why==="visit"||moment.why==="return"||moment.why==="picture"))
    return {at:ctx.nowMs,topic:voiceTopic};
  // Live news keeps priority. An expired item can no longer be delivered
  // by takeInitiative; don't let it block a newly remembered conversation.
  const pending=s.intents[actor];
  if(solo&&pending?.topic===shareTopic&&
      (moment?.why!=="revisit"&&moment?.why!=="break"||ctx.nowMs-pending.at<config.replyWindowMin*MINUTE))return null;
  if(ctx.nowMs-(s.lastInitiated[actor]??-Infinity)<config.cooldownMin*MINUTE)return null;
  if(!solo&&config.voiceBook?.actor===actor&&quietRequested(config.voiceBook,Object.values(s.turns),ctx.nowMs))return null;
  const d = config.dependency;
  const need = d.needBelowEase - (v.immediate.ease ?? 50);
  const temperament = ((p.traits.social ?? 50) - (p.traits.resolve ?? 50)) * d.temperamentWeight;
  if (need > 0 && s.dependency[actor]! + need + temperament >= d.initiativeThreshold)
    return solo||!canReachVoice(config,s,actor,confideTopic,ctx.nowMs)?null:{ at: ctx.nowMs, topic: confideTopic };
  if(solo)return moment?{at:ctx.nowMs,topic:voiceTopic}:null;
  const recent = s.memories[actor]!.filter(m => m.at <= ctx.nowMs && ctx.nowMs - m.at < DAY_MS && m.source === "claim").at(-1);
  const trust = trustOf(s, ctx, actor);
  if (trust + (p.traits.hobby ?? 0) >= config.trustThreshold) {
    const opening=config.scenes?.opening(ctx.getAttribute,s,actor,ctx.nowMs);
    if(opening===false||!canReachVoice(config,s,actor,shareTopic,ctx.nowMs,opening,ctx.getAttribute))return null;
    if(opening)return {at:ctx.nowMs,topic:shareTopic,opening};
    if(recent)return {at:ctx.nowMs,topic:shareTopic};
  }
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
