import { DAY_MS } from "../core/clock.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { Json } from "../core/json.ts";
import { lifeActor, storyLifeEffects } from "../life/runtime.ts";
import { emptyDevelopment, goalDefinition, goalRanking, growthTuning, proofOf, recordPractice, reviewPractice } from "../life/goals.ts";
import type { PersonalGoal, Reflection } from "../life/goals.ts";
import type { LifeConfig, Person } from "../life/types.ts";
import { applyStoryInput, publishWorldFact, recordChainEvidence, signal, STORY } from "./runtime.ts";
import type { StoryOptions } from "./runtime.ts";
import type { Chain, Definition, StoryState } from "./types.ts";

const getStory = (ctx: SimulationContext) => ctx.getAttribute(STORY) as StoryState;
const savePerson = (ctx: SimulationContext, actor: string, p: Person) => ctx.setAttribute("life.person."+actor,p);
export const goalTags = { adopted:"intention-adopted", step:"intention-step", reached:"intention-target", putAside:"intention-put-aside",
  replaced:"intention-changed", growth:"practice-change" } as const;

export function personalGoalGraph(actor: string, goal: PersonalGoal): Json {
  const deadline = goal.deadlineDays * 1440;
  return {id:goalDefinition(actor,goal.key),version:1,size:"small",entry:"pursue",deadline,nodes:{
    pursue:{kind:"objective",start:0,end:deadline,importance:1,conditions:[{type:"fact",tag:goalTags.reached,withinChain:true}],
      branches:[{on:"done",next:"completed",tag:"intention-fulfilled"},{on:"timeout",next:"failed",tag:"intention-unfinished"}]},
  }};
}

export const observePersonalAction: NonNullable<StoryOptions["activity"]> = (ctx,life,change) => {
  const rules = life.personal?.[change.id];
  if (!rules) return;
  const completed = change.facts.filter(f => f.phase === "complete" &&
    (rules.practices.some(r => r.actions.includes(f.action)) || rules.goals.some(g => g.actions.includes(f.action))));
  if (!completed.length) return;
  // An earlier observer in this transaction may already have changed resources or mood.
  const p = lifeActor(ctx,change.id), d = p.development;
  if (!d) return;
  const day = Math.floor(ctx.nowMs / DAY_MS), focus = d.focus;
  const goal = rules.goals.find(g => g.key === focus?.key);
  let changed = false;
  for (const f of completed) {
    const proof = proofOf(f,ctx.nowMs);
    if (recordPractice(rules,d,proof)) changed = true;
    if (!focus || !goal || !goal.actions.includes(f.action) || focus.lastDay === day || focus.steps.length >= goal.daysNeeded) continue;
    const story=getStory(ctx),chain=story.active[focus.id];
    if (!chain || chain.status === "paused" || ctx.nowMs >= chain.deadline) continue;
    const window=story.definitions[chain.definition+"@"+chain.version]!.nodes.pursue!;
    if(ctx.nowMs<chain.windowOrigin+window.start*60_000 || ctx.nowMs>=chain.windowOrigin+window.end*60_000)continue;
    const step = focus.steps.length + 1;
    const ref = recordChainEvidence(life,ctx,focus.id,change.id,step === goal.daysNeeded ? goalTags.reached : goalTags.step,
      {...proof,step,description:life.actors[change.id]!.label+"完成了「"+life.actions[f.action]!.label+"」，是这次目标的第 "+step+" 天。"},f.place);
    focus.steps.push(ref);
    focus.lastDay = day;
    changed = true;
  }
  if (changed) savePerson(ctx,change.id,p);
};

function adopt(life: LifeConfig, ctx: SimulationContext, actor: string, p: Person, goal: PersonalGoal, motive: string,
  prior: Chain | undefined, reflection: Reflection | null) {
  const defId = goalDefinition(actor,goal.key);
  const id = defId+"-"+Math.floor(ctx.nowMs / DAY_MS);
  const replacing = prior && Object.hasOwn(getStory(ctx).active,prior.id);
  applyStoryInput(life,ctx,{op:replacing ? "replace" : "register",request:"choose-"+id,id,definition:personalGoalGraph(actor,goal),
    ...(replacing ? {replaces:[prior.id]} : {causes:prior?.latest ? [prior.latest] : []})});
  recordChainEvidence(life,ctx,id,actor,goalTags.adopted,{key:goal.key,motive,trait:goal.trait,reflection,description:life.actors[actor]!.label+"想试试「"+goal.label+"」。"});
  p.development!.focus = {id,key:goal.key,steps:[],lastDay:null};
}

/** A voluntary withdrawal closes only the speaker's active goal. Keep the
 * original focus and all earned steps as the history of this attempt. */
export function putAside(life:LifeConfig,ctx:SimulationContext,actor:string){
  const focus=lifeActor(ctx,actor).development?.focus;
  const goal=life.personal?.[actor]?.goals.find(g=>g.key===focus?.key);
  if(!focus||!goal||getStory(ctx).active[focus.id]?.definition!==goalDefinition(actor,goal.key))return false;
  recordChainEvidence(life,ctx,focus.id,actor,goalTags.putAside,{reason:"自己改变了主意",
    description:life.actors[actor]!.label+"决定放下「"+goal.label+"」。"});
  applyStoryInput(life,ctx,{op:"cancel",request:"withdraw-"+focus.id,id:focus.id});
  return true;
}

function reviewActor(life: LifeConfig, ctx: SimulationContext, actor: string, day: number, mayStart: boolean) {
  const rules = life.personal![actor]!, p = lifeActor(ctx,actor), money = life.economy!.currency;
  const d = p.development ??= emptyDevelopment(day-1);
  if (d.reviewed >= day) return false;
  const changes = reviewPractice(rules,p,day);
  if (changes.length) {
    const mark = publishWorldFact(ctx,life,{tag:goalTags.growth,actors:[actor],place:null,importance:1,data:{day,changes:changes.map(c => ({...c,basis:c.basis.map(a => a.serial)})),description:life.actors[actor]!.label+"回看几天里的实际活动，习惯和兴趣有了小变化。"}});
    const traits = Object.fromEntries(changes.filter(c => c.kind === "interest").map(c => [c.key,c.delta]));
    if (Object.keys(traits).length) {
      storyLifeEffects(life,ctx,actor,"practice:"+mark.id,{}, {},traits);
      signal(ctx,Object.keys(traits).map(key => "actor:"+actor+":trait:"+key),mark.id);
      // storyLifeEffects also settles the body and updates the wake. Keep both writes in the transaction.
      Object.assign(p,lifeActor(ctx,actor),{development:d});
    }
  }
  const story = getStory(ctx);
  const previous = d.focus && (story.active[d.focus.id] ?? story.archive[d.focus.id]);
  const active = previous && story.active[previous.id];
  const current = rules.goals.find(g => g.key === d.focus?.key);
  const ranked = goalRanking(rules,p,day,money).filter(({goal}) => story.limits.branches >= 2 &&
    goal.deadlineDays * 1440 <= story.limits.maxMinutes && JSON.stringify(personalGoalGraph(actor,goal)).length <= story.limits.bytes);
  const different = ranked.find(r => r.goal.key !== current?.key);
  let opened = false;
  if (active && current?.reserve && (p.resources[money] ?? 0) < current.reserve) {
    recordChainEvidence(life,ctx,active.id,actor,goalTags.putAside,{reason:"先留出生活费",balance:p.resources[money] ?? 0,description:life.actors[actor]!.label+"决定先留足生活费，把「"+current.label+"」放一放。"});
    applyStoryInput(life,ctx,{op:"cancel",request:"withdraw-"+active.id,id:active.id});
  } else if (!active && mayStart && Object.keys(story.active).length < story.limits.active) {
    const next = different ?? ranked[0];
    if (next) {
      adopt(life,ctx,actor,p,next.goal,next.motive,previous || undefined,reflectionFor(next.motive,d.reflection));
      opened = true;
    }
  } else if (active && active.status !== "paused" && mayStart && Object.keys(story.active).length <= story.limits.active && current && d.focus && different) {
    const stagnant = Math.floor(ctx.nowMs/DAY_MS) - (d.focus.lastDay ?? Math.floor(active.origin/DAY_MS));
    const score = ranked.find(r => r.goal.key === current.key)?.score;
    if (stagnant >= growthTuning.reviewAfterDays && score !== undefined && different.score >= score + growthTuning.switchMargin) {
      recordChainEvidence(life,ctx,active.id,actor,goalTags.replaced,{reason:different.motive,next:different.goal.key,description:life.actors[actor]!.label+"想换个方向，决定先放下「"+current.label+"」。"});
      adopt(life,ctx,actor,p,different.goal,different.motive,active,reflectionFor(different.motive,d.reflection));
      opened = true;
    }
  }
  // The diary may be used once, at the next midnight. Backlogged pages never rewrite the past.
  d.reflection = null;
  savePerson(ctx,actor,p);
  return opened;
}

function reflectionFor(motive:string,proposal:Reflection|null) {
  return motive==="日记里的打算"||motive==="自己回想后的打算"?proposal:null;
}

/** Called by the existing P3 midnight transaction, after that day's report and frozen diaries. */
export function reviewPersonalGoals(ctx: SimulationContext, life: LifeConfig) {
  if (!life.personal) return;
  const actors = Object.keys(life.personal), day = Math.floor(ctx.nowMs / DAY_MS) - 1;
  let created = 0;
  for (let i=0; i<actors.length; i++) {
    const actor = actors[(day+i)%actors.length]!;
    if (reviewActor(life,ctx,actor,day,created < growthTuning.newGoalsPerDay)) created++;
  }
  ctx.note("intention.review",{day});
}

// Reserved program chains carry progress from actual P2 completions. External inputs cannot end, impersonate or revise them.
const reserved = (v: unknown) => typeof v === "string" && v.startsWith("intention-");
export function guardPersonalInput(raw: Json) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  if (reserved(raw.id) || Array.isArray(raw.replaces) && raw.replaces.some(reserved)) throw new Error("个人目标由角色依据自己的经历调整");
}
export function guardPersonalDefinition(d: Definition) {
  if (reserved(d.id) || Object.values(d.nodes).some(n => n.branches.some(b => reserved(b.tag) || b.tag === goalTags.growth))) throw new Error("外来提案不能冒充本人的目标");
}
