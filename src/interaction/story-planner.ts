import { DAY_MS } from "../core/clock.ts";
import { identifier, integer, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { ancestors, matches } from "../life/places.ts";
import { MINUTE } from "../life/types.ts";
import type { LifeConfig } from "../life/types.ts";
import { definition, row } from "../story/schema.ts";
import { defaultLimits } from "../story/types.ts";
import type { Chain, Check, Daily, DeclaredEffect, NarrativeFact, Query, Score, StoryState } from "../story/types.ts";
import type { InteractionState } from "./types.ts";
import { graphDefinition, proposalTag } from "./story-graph.ts";

export type PlannerActivity = {
  label:string; action:string; place:string; minutes:number; scores:Score[]; details:string;
};
export type StoryPlanner = {
  limits:{nodes:number; horizonMinutes:number; factSlots:number; causes:number; planSlots:number; postponeMinutes:number};
  activities:Record<string,PlannerActivity>;
  conditions:Record<string,{label:string; query:Query}>;
  encounters:Record<string,{label:string; place:string; check:Pick<Check,"actor"|"attribute"|"base"|"weight">; pass:string; fail:string}>;
  effects:Record<string,{label:string; after:string[]; changes:DeclaredEffect[]}>;
};
type Source = Pick<NarrativeFact,"id"|"at"|"tag"|"actors"|"place"> & {description:string};
type Plan = {id:string; version:number; node:string; latest:string|null; opens:number; deadline:number; step:string};
export type StoryFrame = {version:1; factSlots:number; facts:Source[]; plans:Plan[]};

export function validateStoryPlanner(p: StoryPlanner, life: LifeConfig) {
  const l = p.limits;
  integer(l.nodes,"草案节点数",1,20); integer(l.horizonMinutes,"草案远期窗口",2,30*1440);
  integer(l.factSlots,"规划事实槽",0,16); integer(l.causes,"草案因果引用",0,8);
  integer(l.planSlots,"可修订计划槽",0,8); integer(l.postponeMinutes,"单次延期",0,l.horizonMinutes);
  for (const [key,a] of Object.entries(p.activities)) {
    const action = life.actions[a.action], place = life.places[a.place];
    if (!action || !place || a.action === life.travelAction || a.minutes !== action.minutes || a.scores.length === 0 ||
        action.place && !matches(life,a.place,action.place,action.exact)) throw new Error("故事活动地点、时长或参与者无效：" + key);
    const sites = ancestors(life,a.place).map(id => life.places[id]!);
    if (action.facility && !sites.some(site => site.facilities?.includes(action.facility!)) ||
        a.scores.some(s => sites.some(site => site.access && !site.access.includes(s.actor)))) throw new Error("故事参与者无法使用场地");
  }
  for (const e of Object.values(p.effects)) {
    if (!e.after.length || !e.changes.length) throw new Error("故事成果需要绑定完成的活动");
    for (const use of e.after) {
      if (!Object.hasOwn(p.activities,use)) throw new Error("成果引用未注册活动");
      const actors = p.activities[use]!.scores.map(s => s.actor);
      for (const delta of e.changes) {
        if (delta.type === "relation" && actors.includes(delta.actor) && actors.includes(delta.other) && delta.actor !== delta.other) continue;
        if (delta.type === "mood" && actors.includes(delta.actor)) continue;
        throw new Error("候选成果仅可影响实际参与者的当下心情或双方关系");
      }
    }
  }
  // Validate content-time bindings with the same compiler and P3 schema as a real submission.
  for (const [kind,table] of [["activity",p.activities],["condition",p.conditions],["encounter",p.encounters]] as const) {
    for (const [use,item] of Object.entries(table)) {
      identifier(use);
      if (!item.label.trim()) throw new Error("故事规则缺少说明");
      const next = kind === "activity" ? {done:"completed"} : kind === "condition" ? {met:"completed"} : {pass:"completed",fail:"failed"};
      const effects = Object.entries(p.effects).filter(([,e]) => kind === "activity" && e.after.includes(use)).map(([k]) => k);
      for (const effect of effects.length ? effects : [null]) {
        const raw: Json = [{id:"example",kind,use,window:[1,l.horizonMinutes],next:next as Record<string,string>,...(effect ? {effect} : {})}];
        const d = graphDefinition(raw,p,{id:"validation",created:0},0);
        definition(d,life,defaultLimits);
      }
    }
  }
}

export function plannerClaims(p: StoryPlanner): Record<string,string> {
  const claims: Record<string,string> = {};
  for (const [key,a] of Object.entries(p.activities)) {
    claims[proposalTag("activity",key,"accept")] = "约好了" + a.label;
    claims[proposalTag("activity",key,"decline")] = "这次没有约成" + a.label;
    claims[proposalTag("activity",key,"done")] = "如约" + a.label;
  }
  for (const [key,e] of Object.entries(p.encounters)) {
    claims[proposalTag("encounter",key,"pass")] = e.pass;
    claims[proposalTag("encounter",key,"fail")] = e.fail;
  }
  return claims;
}

const atClose = (r: Daily) => (r.day+1)*DAY_MS;
function selectFacts(story: StoryState, report: Daily, slots: number): Source[] {
  const facts: Source[] = [], seen = new Set<string>();
  const add = (f: NarrativeFact | undefined) => {
    if (!f || f.order > report.lastOrder || f.at >= atClose(report) || seen.has(f.id) || facts.length >= slots) return;
    seen.add(f.id);
    const data = f.data;
    const description = data && typeof data === "object" && !Array.isArray(data) && typeof data.description === "string"
      ? data.description.slice(0,120) : "";
    facts.push({id:f.id,at:f.at,tag:f.tag,actors:f.actors,place:f.place,description});
  };
  // The world's ranked daily evidence and unresolved hooks take priority. A quiet first evening
  // can still respond to a previously committed background fact without inventing a new episode.
  for (const id of [...report.world.flatMap(w => w.evidence),...report.hooks]) add(story.facts[Number(id.slice(2))]);
  for (let i = report.lastOrder; i >= 0 && facts.length < slots; i--) {
    const f = story.facts[i]!;
    if (f.importance >= 3) add(f);
  }
  return facts;
}

function ownedGraph(s: StoryState, c: Chain): boolean {
  const match = /^model-s-(\d+)$/.exec(c.id);
  return Boolean(match && c.definition === "graph-s-"+match[1] && s.inputs.includes(c.id) &&
    s.reports.some(r => r.day === Number(match[1]) && r.generated.includes(c.id)));
}
function planStamp(c: Chain, s: StoryState): Plan {
  const d = s.definitions[c.definition+"@"+c.version]!, n = d.nodes[c.node]!;
  return {id:c.id,version:c.version,node:c.node,latest:c.latest,opens:c.windowOrigin+n.start*MINUTE,deadline:c.deadline,step:n.branches[0]!.tag};
}
export function editablePlan(story: StoryState, id: string, now: number): Plan | null {
  const c = Object.hasOwn(story.active,id) ? story.active[id] : undefined;
  if (!c || !ownedGraph(story,c) || c.slot || c.entered || c.visits[c.node] ||
      c.status !== "active" && c.status !== "pending") return null;
  const plan = planStamp(c,story);
  return plan.opens > now ? plan : null;
}
export function freezeStoryFrame(story: StoryState, report: Daily, p: StoryPlanner): StoryFrame {
  const plans = Object.keys(story.active).map(id => editablePlan(story,id,atClose(report))).filter((c): c is Plan => Boolean(c))
    .slice(0,p.limits.planSlots);
  return {version:1,factSlots:p.limits.factSlots,facts:selectFacts(story,report,p.limits.factSlots),plans};
}

export function assertStoryFrames(s: InteractionState, story: StoryState, planner: StoryPlanner) {
  if (!s.storyFrames) return;
  for (const [key,frame] of Object.entries(s.storyFrames)) {
    row(frame,"version factSlots facts plans","已保存的故事规划材料");
    const job = s.jobs[key], report = story.reports.find(r => String(r.day) === job?.owner);
    if (!job || job.task !== "story" || !report || frame.version !== 1) throw new Error("故事规划快照缺少来源日结");
    const {factSlots,planSlots}=planner.limits;
    if (frame.factSlots!==factSlots || !sameJson(frame.facts,selectFacts(story,report,factSlots)) ||
        !Array.isArray(frame.plans) || frame.plans.length>planSlots ||
        new Set(frame.plans.map(p => p.id)).size!==frame.plans.length) throw new Error("故事规划的冻结证据无效");
    for (const p of frame.plans) {
      row(p,"id version node latest opens deadline step","已保存的未来计划");
      const c = story.active[p.id] ?? story.archive[p.id];
      const d = c && story.definitions[c.definition+"@"+p.version], n = d?.nodes[p.node];
      const f = p.latest === null ? null : story.facts[Number(p.latest.slice(2))];
      // A later P3 freeze/resume may have shifted the live window. Old frames keep their original windows.
      const origin = n ? p.opens-n.start*MINUTE : NaN;
      const originalJob = s.jobs[p.id.slice("model-".length)];
      if (!c || !ownedGraph(story,c) || !d || !n || !originalJob || !Number.isSafeInteger(origin) ||
          origin < originalJob.created || origin > c.windowOrigin || origin >= job.created || c.version < p.version ||
          p.opens <= job.created || p.deadline !== origin+d.deadline*MINUTE ||
          p.step !== n.branches[0]!.tag || p.latest !== null && (!f || f.id !== p.latest || f.chain !== p.id || f.at > job.created))
        throw new Error("失效或越权的日结计划引用");
    }
  }
}

export function plannerPacket(p: StoryPlanner, frame: StoryFrame, midnight: number): Json {
  const minute = (at: number) => Math.floor((at-midnight)/MINUTE);
  const labels = plannerClaims(p);
  return {version:1,limits:{nodes:p.limits.nodes,horizonMinutes:p.limits.horizonMinutes,causes:p.limits.causes,postponeMinutes:p.limits.postponeMinutes},
    activities:Object.fromEntries(Object.entries(p.activities).map(([id,a]) =>
      [id,{label:a.label,who:a.scores.map(s => s.actor),place:a.place,minutes:a.minutes,details:a.details}])),
    conditions:Object.fromEntries(Object.entries(p.conditions).map(([id,c]) => [id,c.label])),
    encounters:Object.fromEntries(Object.entries(p.encounters).map(([id,e]) => [id,e.label])),
    effects:Object.fromEntries(Object.entries(p.effects).map(([id,e]) => [id,{after:e.after,label:e.label}])),
    facts:frame.facts.map(f => ({id:f.id,minute:minute(f.at),tag:f.tag,who:f.actors,place:f.place,
      ...(f.description || labels[f.tag] ? {detail:f.description || labels[f.tag]!} : {})})),
    plans:frame.plans.map(p => ({id:p.id,version:p.version,step:p.step,opens:minute(p.opens),until:minute(p.deadline)}))};
}
