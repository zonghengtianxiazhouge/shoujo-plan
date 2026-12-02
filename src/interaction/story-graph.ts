import { identifier, integer } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { MINUTE } from "../life/types.ts";
import { row } from "../story/schema.ts";
import type { DeclaredEffect, ObservationRule } from "../story/types.ts";
import type { StoryPlanner } from "./story-planner.ts";
import type { Job } from "./types.ts";

const exits = ["completed", "failed", "expired"];
const outcomes = {activity:["done","decline","blocked","timeout"], encounter:["pass","fail","timeout"], condition:["met","timeout"]} as const;
type Kind = keyof typeof outcomes;
const defaults: Record<string, string> = {decline:"failed", blocked:"failed", timeout:"expired"};
export const proposalTag = (kind: Kind, use: string, outcome: string) => `proposal-${kind}-${use}-${outcome}`;

function localId(value: Json | undefined): string {
  const id = identifier(value);
  if (id.length > 32 || exits.includes(id)) throw new Error("节点名称过长或使用了保留结局");
  return id;
}
function registered<T>(value: Json | undefined, table: Record<string, T>): T {
  const id = identifier(value);
  if (!Object.hasOwn(table, id)) throw new Error("提案引用未注册：" + id);
  return table[id]!;
}
type Step = {
  id:string; kind:Kind; use:string; start:number; end:number; offerAt:number;
  next:Record<string,string>; effect:string | null;
};

/** Day-relative windows remain fixed while an asynchronous model response is in flight. */
export function graphDefinition(raw: Json | undefined, planner: StoryPlanner, job: Pick<Job,"id"|"created">, now: number): Json {
  if (!Array.isArray(raw) || !raw.length || raw.length > planner.limits.nodes) throw new Error("候选节点数越界");
  const offset = (v: Json, end = false) => {
    const absolute = job.created + integer(v,"未来分钟",1,planner.limits.horizonMinutes) * MINUTE;
    if (absolute <= now) throw new Error("候选窗口已经开始或过期");
    return (end ? Math.floor : Math.ceil)((absolute - now) / MINUTE);
  };
  const effectsUsed = new Set<string>();
  const steps = raw.map((input): Step => {
    const o = row(input,"id kind use window offerAt next effect","规划节点");
    const kind = o.kind as Kind;
    if (!Object.hasOwn(outcomes,kind)) throw new Error("未知规划节点类别");
    const use = identifier(o.use);
    const catalog = kind === "activity" ? planner.activities : kind === "encounter" ? planner.encounters : planner.conditions;
    if (!Object.hasOwn(catalog,use)) throw new Error("规划节点引用未注册：" + use);
    if (!Array.isArray(o.window) || o.window.length !== 2) throw new Error("规划窗口需要起止两个分钟");
    const start = offset(o.window[0]!), end = offset(o.window[1]!, true);
    const offerAt = o.offerAt === undefined ? start : offset(o.offerAt);
    if (end <= start || offerAt > start || kind !== "activity" && o.offerAt !== undefined)
      throw new Error("规划窗口或邀约时间无效");
    if (kind === "activity" && end - start <= planner.activities[use]!.minutes) throw new Error("没有足够时间完成活动");
    const next = row(o.next,outcomes[kind].join(" "),"分支走向");
    const targets = Object.fromEntries(outcomes[kind].map(on => [on, identifier(Object.hasOwn(next,on) ? next[on] : defaults[on])]));
    let effect = null;
    if (o.effect !== undefined) {
      effect = identifier(o.effect);
      if (kind !== "activity" || !registered(effect, planner.effects).after.includes(use) || effectsUsed.has(effect))
        throw new Error("该行动不能登记这个成果或已重复登记");
      effectsUsed.add(effect);
    }
    return {id:localId(o.id),kind,use,start,end,offerAt,next:targets,effect};
  });
  const index = new Map(steps.map((s,i) => [s.id,i]));
  if (index.size !== steps.length) throw new Error("规划节点重名");
  const earliest = new Map([[0,0]]);
  const nodes: Record<string,Json> = {};
  const deadline = Math.max(...steps.map(s => s.end));

  for (const [i,s] of steps.entries()) {
    const arrival = earliest.get(i);
    if (arrival === undefined) throw new Error("存在不可达的规划节点");
    const opens = Math.max(arrival,s.offerAt);
    if (opens >= s.end || s.kind === "activity" && Math.max(opens,s.start) + planner.activities[s.use]!.minutes >= s.end)
      throw new Error("前序节点挡住全部后续时窗");
    const targets: Record<string,string> = {};
    for (const [on,target] of Object.entries(s.next)) {
      if (exits.includes(target)) { targets[on] = target; continue; }
      const j = index.get(target);
      if (j === undefined || j <= i) throw new Error("只能指向后续节点或有效结局");
      const first = on === "timeout" ? s.end : s.kind === "activity" && on === "done"
        ? Math.max(opens,s.start) + planner.activities[s.use]!.minutes : opens;
      if (first >= steps[j]!.end) throw new Error("此分支的后续窗口已经结束");
      earliest.set(j,Math.min(earliest.get(j) ?? Infinity,first));
      targets[on] = "n" + j;
    }
    const branch = (on: string, target = targets[on]!, observations: ObservationRule[] = [], effects: DeclaredEffect[] = []) =>
      ({on:on === "met" ? "done" : on,next:target,tag:proposalTag(s.kind,s.use,on),observations,effects});
    const time = {start:s.start,end:s.end};
    const id = "n" + i; // Model-local names are never emitted into a world fact or a character observation.
    if (s.kind === "activity") {
      const a = planner.activities[s.use]!, actors = a.scores.map(score => score.actor);
      const seen = (on: string, channel: "notified" | "experienced") =>
        actors.map(actor => ({actor,channel,tag:proposalTag(s.kind,s.use,on),...(channel === "experienced" ? {place:a.place} : {})}));
      nodes[id] = {kind:"choice",start:s.offerAt,end:s.end,score:a.scores[0]!,consents:a.scores.slice(1),
        offer:{action:a.action,actors,places:[a.place],earliest:s.start,latest:s.end-1},
        branches:[branch("accept",id+"-do",seen("accept","notified")),branch("decline",targets.decline,seen("decline","notified")),branch("timeout")]};
      nodes[id+"-do"] = {kind:"objective",perform:true,start:s.offerAt,end:s.end,branches:[
        branch("done",targets.done,seen("done","experienced"),s.effect ? planner.effects[s.effect]!.changes : []),
        branch("blocked"),branch("timeout")]};
    } else if (s.kind === "encounter") {
      const e = planner.encounters[s.use]!;
      const experienced = (on: string): ObservationRule[] =>
        [{actor:e.check.actor,channel:"experienced",place:e.place,tag:proposalTag(s.kind,s.use,on)}];
      nodes[id] = {kind:"encounter",...time,conditions:[{type:"present",actor:e.check.actor,place:e.place}],
        check:{...e.check,id,maximum:1},branches:[branch("pass",targets.pass,experienced("pass")),
          branch("fail",targets.fail,experienced("fail")),branch("timeout")]};
    } else {
      nodes[id] = {kind:"objective",...time,conditions:[planner.conditions[s.use]!.query],branches:[branch("met"),branch("timeout")]};
    }
  }
  return {id:"graph-"+job.id,version:1,entry:"n0",size:"small",deadline,nodes};
}
