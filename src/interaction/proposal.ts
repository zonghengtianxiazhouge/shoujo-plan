import { identifier, integer, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { MINUTE } from "../life/types.ts";
import { row } from "../story/schema.ts";
import type { StoryState } from "../story/types.ts";
import { graphDefinition } from "./story-graph.ts";
import { editablePlan } from "./story-planner.ts";
import type { StoryFrame, StoryPlanner } from "./story-planner.ts";
import type { Job } from "./types.ts";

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

export function storyProposal(raw:Json, planner:StoryPlanner, job:Job, now:number, story:StoryState, frame:StoryFrame):Proposal|null {
  const pick=row(raw,"candidate","候选故事").candidate;
  if(pick===null)return null;
  if(!pick||Array.isArray(pick)||typeof pick!=="object")throw Error("故事提案无效");
  if(pick.kind==="postpone"||pick.kind==="cancel")return changePlan(pick,planner,frame,story,now);
  const o=row(pick,"kind causes nodes","多分支草案");
  if(o.kind!=="graph")throw Error("不支持该类规划请求");
  if(!Array.isArray(o.causes)||o.causes.length>planner.limits.causes)throw Error("草案因果引用超限");
  const causes=o.causes.map(identifier);
  if(new Set(causes).size!==causes.length||causes.some(id=>!frame.facts.some(f=>f.id===id)))
    throw Error("草案引用了重复或未提供的世界事实");
  return {op:"register",definition:graphDefinition(o.nodes,planner,job,now),causes};
}
