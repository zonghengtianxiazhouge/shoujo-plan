import { DAY_MS } from "../core/clock.ts";
import { identifier, integer, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { LifeConfig } from "../life/types.ts";
import { MINUTE } from "../life/types.ts";
import { storyChoice } from "../model/language.ts";
import { row } from "../story/schema.ts";
import type { StoryState } from "../story/types.ts";
import { graphDefinition } from "./story-graph.ts";
import { editablePlan } from "./story-planner.ts";
import type { StoryFrame, StoryPlanner } from "./story-planner.ts";
import type { InteractionOptions, Job } from "./types.ts";

// The model may propose a future window for a registered voluntary activity.
// Actors, effects, actions and locations are authored. P3 still validates and decides the graph.
export function futureDraft(raw: Json, config: InteractionOptions, life: LifeConfig, job: Job, at: number): Json | null {
  const pick = row(raw,"candidate","候选故事").candidate;
  if (pick === null || typeof pick === "string") {
    const key = storyChoice(raw,Object.keys(config.stories));
    return key === null ? null : config.stories[key]!;
  }
  const o = row(pick,"activity earliest latest","未来活动");
  if (typeof o.activity !== "string" || !Object.hasOwn(config.activities,o.activity)) throw new Error("未注册活动");
  const {actor,action,place} = config.activities[o.activity]!;
  const earliest = integer(o.earliest,"当日开始分钟",1,1439), latest = integer(o.latest,"当日最迟分钟",earliest+1,1440);
  const dayStart = (Number(job.owner)+1)*DAY_MS;
  const start = Math.ceil((dayStart+earliest*MINUTE-at)/MINUTE);
  const end = Math.floor((dayStart+latest*MINUTE-at)/MINUTE);
  if (start < 1 || end-start < life.actions[action]!.minutes) throw new Error("窗口已过或放不下完整行动");
  return { id:"future-"+job.id, version:1, entry:"ask", size:"small", deadline:end+1, nodes:{
    ask:{kind:"choice",start:0,end:1,score:{actor,trait:"hobby",threshold:16,base:15,weight:.6},
      offer:{actors:[actor],action,places:[place],earliest:start,latest:end},branches:[
        {on:"accept",next:"visit",tag:"activity-promised",observations:[{actor,channel:"notified",tag:"activity-promised"}]},
        {on:"decline",next:"completed",tag:"activity-declined",observations:[{actor,channel:"notified",tag:"activity-declined"}]}]},
    visit:{kind:"objective",perform:true,start:1,end:end+1,branches:[
      {on:"done",next:"completed",tag:"activity-completed",observations:[{actor,channel:"notified",tag:"activity-completed"}]},
      {on:"blocked",next:"failed",tag:"activity-blocked"},{on:"timeout",next:"expired",tag:"activity-missed"}]},
  }};
}

type Proposal = {op:"register"; definition:Json; causes:string[]} |
  {op:"revise"; id:string; definition:Json} | {op:"cancel"; id:string};

function changePlan(pick: Json, planner: StoryPlanner, frame: StoryFrame, story: StoryState, now: number): Proposal {
  const o = row(pick,"kind target minutes","未来计划调整");
  const id = identifier(o.target), stamp = frame.plans.find(p => p.id === id);
  if (!stamp || !sameJson(stamp,editablePlan(story,id,now))) throw new Error("未来计划不属于本次日结或已发生进展");
  if (o.kind === "cancel") {
    row(pick,"kind target","撤销未来计划");
    return {op:"cancel",id};
  }
  const delay = integer(o.minutes,"延期分钟",1,planner.limits.postponeMinutes);
  const chain = story.active[id]!, old = story.definitions[chain.definition+"@"+chain.version]!;
  const nodes = {...old.nodes};
  const future = new Set([chain.node]);
  for (const key of future) {
    const n = old.nodes[key]!;
    if (chain.visits[key] || n.check && chain.locks[n.check.id] || chain.windowOrigin+n.start*MINUTE <= now)
      throw new Error("只能延期窗口尚未开启的后续节点");
    nodes[key] = {...n,start:n.start+delay,end:n.end+delay,
      conditions:n.conditions.map(q => q.type === "time" || q.type === "free" ? {...q,minute:q.minute+delay} : q),
      ...(n.offer ? {offer:{...n.offer,earliest:n.offer.earliest+delay,latest:n.offer.latest+delay}} : {})};
    for (const b of n.branches) if (Object.hasOwn(old.nodes,b.next)) future.add(b.next);
  }
  const deadline = Math.max(...Object.values(nodes).map(n => n.end));
  if (deadline > planner.limits.horizonMinutes) throw new Error("延期超出原计划允许的期限");
  return {op:"revise",id,definition:{...old,version:old.version+1,nodes,deadline}};
}

export function storyProposal(raw: Json, config: InteractionOptions, life: LifeConfig, job: Job, now: number,
  story: StoryState, frame?: StoryFrame): Proposal | null {
  const pick = row(raw,"candidate","候选故事").candidate;
  if (pick && typeof pick === "object" && !Array.isArray(pick) && Object.hasOwn(pick,"kind")) {
    const p = config.storyPlanner;
    if (!p || !frame) throw new Error("当日日结未登记图规划权限");
    if (pick.kind === "postpone" || pick.kind === "cancel") return changePlan(pick,p,frame,story,now);
    const o = row(pick,"kind causes nodes","多分支草案");
    if (o.kind !== "graph") throw new Error("不支持该类规划请求");
    if (!Array.isArray(o.causes) || o.causes.length > p.limits.causes) throw new Error("草案因果引用超限");
    const causes = o.causes.map(identifier);
    if (new Set(causes).size !== causes.length || causes.some(id => !frame.facts.some(f => f.id === id)))
      throw new Error("草案引用了重复或未提供的世界事实");
    return {op:"register",definition:graphDefinition(o.nodes,p,job,now),causes};
  }
  const legacy = futureDraft(raw,config,life,job,now);
  return legacy === null ? null : {op:"register",definition:legacy,causes:[]};
}

// A school candidate binds a frozen source AND the one permissible operation.
// Do not compile it to a scored graph: a person's choice still has to happen.
export function schoolProposal(raw:Json,menu:string[]){
  const {candidate,reason}=row(raw,"candidate reason","学校日结");
  if(reason!==undefined&&(typeof reason!=="string"||reason.length>300))throw Error("日结理由无效");
  if(candidate===undefined)throw Error("学校日结缺少选择");
  return {key:storyChoice({candidate},menu),reason:typeof reason==="string"?reason:""};
}
