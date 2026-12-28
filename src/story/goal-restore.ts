import { DAY_MS } from "../core/clock.ts";
import { json, sameJson } from "../core/json.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { emptyDevelopment, goalDefinition, growthTuning, proofOf, recordPractice } from "../life/goals.ts";
import type { ActionProof, Development } from "../life/goals.ts";
import type { Fact, LifeConfig, Person } from "../life/types.ts";
import { goalTags, personalGoalGraph } from "./personal-goals.ts";
import { definition } from "./schema.ts";
import { defaultLimits } from "./types.ts";
import type { NarrativeFact, StoryState } from "./types.ts";

const dayOf = (at: number) => Math.floor(at / DAY_MS);
const eq = (a: unknown, b: unknown) => sameJson(json(a),json(b));
const fail = (why: string): never => { throw Error("个人目标存档无效："+why); };
const data = (f: NarrativeFact) => f.data && typeof f.data === "object" && !Array.isArray(f.data) ? f.data : {};

/** The first review initializes development. Thereafter every story midnight owns exactly one review. */
export function assertGoalRestore(snapshot: EngineSnapshot, life: LifeConfig, story: StoryState) {
  if (!life.personal) return;
  const actors = Object.keys(life.personal);
  const practiced: Record<string, Development> = Object.fromEntries(actors.map(a => [a,emptyDevelopment(0)]));
  const actions = new Map<string,ActionProof>(), suggestions = new Map<string,unknown>();
  const independent=new Map<string,{at:number;proposal:unknown}>();
  let reviews = 0;
  for (const h of snapshot.journal) {
    if (h.kind !== "note") continue;
    if (h.id === "intention.review") {
      const day = dayOf(h.atMs)-1;
      if (!eq(h.payload,{day}) || h.atMs % DAY_MS !== 0 || day !== story.reports[reviews]?.day) fail("成长日结日期不连续");
      reviews++; suggestions.clear();
    } else if (h.id === "life.action" && reviews > 0) {
      const f = h.payload as Fact;
      if (f.phase !== "complete" || !life.personal[f.actor]) continue;
      const action = proofOf(f,h.atMs);
      recordPractice(life.personal[f.actor]!,practiced[f.actor]!,action);
      actions.set(f.actor+"/"+f.serial,action);
    } else if (h.id === "intention.proposed") {
      const {actor,...reflection} = h.payload as {actor:string;key:string;day:number;ref:string;outlet?:string};
      suggestions.set(actor,reflection);
      if(reflection.outlet==="reflection")independent.set(actor+":"+reflection.day,{at:h.atMs,proposal:reflection});
    }
  }
  if (reviews !== story.reports.length) fail("缺少成长日结记录");
  const chains = {...story.archive,...story.active};
  const byDefinition = new Map(actors.flatMap(actor => life.personal![actor]!.goals.map(g =>
    [goalDefinition(actor,g.key),{actor,goal:g}] as const)));
  const events = new Map<string,NarrativeFact[]>();
  for (const f of story.facts) {
    if (f.chain && byDefinition.has(chains[f.chain]!.definition)) {
      const list = events.get(f.chain);
      if (list) list.push(f); else events.set(f.chain,[f]);
    }
    if (f.tag !== goalTags.growth) continue;
    const actor = f.actors[0]!, rules = life.personal[actor], packet = data(f);
    if (!rules || f.actors.length !== 1 || f.chain !== null || dayOf(f.at)-1 !== packet.day || !Array.isArray(packet.changes))
      return fail("习惯回顾缺少本人或日期");
    for (const change of packet.changes) {
      if (!change || typeof change !== "object" || Array.isArray(change)) return fail("缺少变化记录");
      const rule = rules.practices.find(r => change.kind === "habit" ? r.key === change.key : change.kind === "interest" && r.interest === change.key);
      if (!rule || typeof change.delta !== "number" || !change.delta ||
          Math.abs(change.delta) > (change.kind === "habit" ? growthTuning.habitGain : growthTuning.interestGain) ||
          !Array.isArray(change.basis) || !change.basis.length || change.basis.length > growthTuning.windowDays) return fail("变化超出登记范围");
      const days = new Set<number>();
      for (const serial of change.basis) {
        const action = actions.get(actor+"/"+serial);
        if (!action || !rule.actions.includes(action.action) || action.at >= f.at || days.has(dayOf(action.at))) return fail("变化缺少不同日的亲历");
        days.add(dayOf(action.at));
      }
      if (change.delta > 0 && days.size < (change.kind === "interest" ? growthTuning.interestDays : growthTuning.habitDays))
        return fail("积累的天数不足");
      if (change.kind === "habit") {
        const p = practiced[actor]!.practice[rule.key];
        if (!p) return fail("习惯没有行动");
        p.strength += change.delta;
        if (p.strength < 0 || p.strength > 100) fail("习惯强度越界");
      }
    }
  }
  for (const id of Object.keys(chains).filter(id => id.startsWith("intention-"))) {
    const c = chains[id]!, owner = byDefinition.get(c.definition);
    if (!owner || c.id !== c.definition+"-"+dayOf(c.origin) || c.origin % DAY_MS !== 0) return fail("目标实例不属于登记人物");
    const {actor,goal} = owner, rows = events.get(id) ?? [], adopted = rows.filter(f => f.tag === goalTags.adopted);
    if (adopted.length !== 1 || !eq(adopted[0]!.actors,[actor]) || adopted[0]!.at !== c.origin ||
        data(adopted[0]!).key !== goal.key || data(adopted[0]!).trait !== goal.trait ||
        !["自己的偏好","手头开支","近来亲自做过的事","日记里的打算","自己回想后的打算"].includes(String(data(adopted[0]!).motive))) fail("目标形成来源不符");
    if(data(adopted[0]!).motive==="自己回想后的打算"){
      const proposal=independent.get(actor+":"+(dayOf(c.origin)-2));
      if(!proposal||proposal.at>=c.origin||!eq(proposal.proposal,data(adopted[0]!).reflection))fail("已采纳的独立反思缺少原候选");
    }
    const base=definition(personalGoalGraph(actor,goal),life,defaultLimits),edits=rows.filter(f=>f.tag==="chain-revised");
    if (c.version!==edits.length+1 || !eq(story.definitions[c.definition+"@1"],base)) fail("目标定义与实际条件不符");
    // A power can move an unvisited window, never the objective, its effects or its owner.
    for (const [i,edit] of edits.entries()) {
      const version=i+2,updated=story.definitions[c.definition+"@"+version],window=updated?.nodes.pursue;
      if (!window || data(edit).version!==version || c.windowOrigin+window.start*60_000<edit.at ||
        !eq(updated,{...base,version,nodes:{pursue:{...base.nodes.pursue!,start:window.start,end:window.end}}}))
        fail("目标修订没有对应的未来时段");
    }
    const steps = rows.filter(f => f.tag === goalTags.step || f.tag === goalTags.reached);
    if (steps.length > goal.daysNeeded || c.status === "completed" && steps.length !== goal.daysNeeded) fail("达成条件不符");
    let day = -1;
    for (const [i,f] of steps.entries()) {
      const record = data(f), witness = actions.get(actor+"/"+record.serial);
      if (!witness || !goal.actions.includes(witness.action) || !eq(f.actors,[actor]) || f.place !== witness.place ||
          !eq(witness, {at:record.at,serial:record.serial,place:record.place,action:record.action}) ||
          f.at !== witness.at || f.at < c.origin || f.at >= c.deadline || dayOf(f.at) <= day || record.step !== i+1 ||
          (f.tag === goalTags.reached) !== (i+1 === goal.daysNeeded)) fail("目标进展缺少本人不同日的完成证据");
      day = dayOf(f.at);
    }
  }
  for (const actor of actors) {
    const p = snapshot.world.attributes["life.person."+actor] as Person, d = p.development;
    const own = Object.values(chains).filter(c => byDefinition.get(c.definition)?.actor === actor).sort((a,b) => b.origin-a.origin);
    if (story.lastDay === null) {
      if (d !== undefined || own.length) fail("首次复盘前出现个人目标");
      continue;
    }
    if (!d || d.version !== 1 || d.reviewed !== story.lastDay || !eq(d.practice,practiced[actor]!.practice) ||
        !eq(d.reflection,suggestions.get(actor) ?? null)) return fail("练习、建议或日期与本人记录不一致");
    if (own.filter(c => story.active[c.id]).length > 1) fail("本人同时登记了多项日常打算");
    const current = own[0];
    if (!current) { if (d.focus !== null) fail("当前打算没有对应实例"); continue; }
    const steps = events.get(current.id)!.filter(f => f.tag === goalTags.step || f.tag === goalTags.reached);
    const focus = {id:current.id,key:byDefinition.get(current.definition)!.goal.key,steps:steps.map(f => f.id),
      lastDay:steps.length ? dayOf(steps.at(-1)!.at) : null};
    if (!eq(d.focus,focus)) fail("当前目标进度和事实账本不符");
  }
}
