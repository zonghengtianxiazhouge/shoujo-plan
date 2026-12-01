import { DAY_MS } from "../core/clock.ts";
import type { SimulationContext } from "../core/registry.ts";
import { project } from "../life/attributes.ts";
import { lifeActor } from "../life/runtime.ts";
import { location } from "../life/places.ts";
import type { LifeConfig } from "../life/types.ts";
import type { Turn, Frame, InteractionOptions, InteractionState, Memory } from "./types.ts";
import { recall } from "./memory.ts";

export const trustOf = (s: InteractionState, ctx: SimulationContext, actor: string) =>
  s.trust[actor] ?? lifeActor(ctx, actor).traits.trust ?? 0;
const traitNames: Record<string,string> = { ease:"从容", joy:"开朗", hobby:"好奇", trust:"信任倾向" };

export function validProfile(life: LifeConfig, config: InteractionOptions, who: string, lines: string[], at: number) {
  const p = config.personas[who]!, desc = config.descriptions;
  const traits = Object.keys(life.actors[who]!.traits);
  const traitLines = lines[4]?.split("、") ?? [];
  const actionLabels = Object.values(life.actions).map(a=>a.label);
  const stateLabels = Object.values(life.states).map(s=>s.label);
  return lines.length === 14 && [p.identity,p.interests,p.habits,p.values].every((v,i)=>v === lines[i]) &&
    traitLines.length === traits.length && traits.every((k,i)=>desc.some(d=>traitLines[i] === (traitNames[k] ?? k)+d)) &&
    ["体力","舒适感","心情轻松度","对神明的信任"].every((k,i)=>desc.some(d=>lines[i+5] === k+d)) &&
    (lines[9] === "正在路上" || Object.values(life.places).some(p=>p.label === lines[9])) &&
    (lines[10] === "暂时空闲" || lines[10]!.split("、").every(v=>actionLabels.includes(v))) &&
    desc.some(satiety => desc.some(water => lines[11] === "饱腹感"+satiety+"、补水状况"+water)) &&
    (lines[12] === "周围没有特别动静" || lines[12]!.split("、").every(x=>stateLabels.includes(x))) &&
    lines[13] === new Date(at).toISOString().slice(0,16).replace("T"," ");
}

export function profile(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, actor: string) {
  const p = lifeActor(ctx, actor), v = project(life, p, ctx.nowMs);
  const band = (n: number) => config.descriptions[n < config.bands[0] ? 0 : n < config.bands[1] ? 1 : 2];
  const persona = config.personas[actor]!;
  const place = location(p);
  const traits = Object.entries(p.traits).map(([k, n]) => `${traitNames[k] ?? k}${band(n)}`);
  return [persona.identity, persona.interests, persona.habits, persona.values, traits.join("、"),
    "体力" + band(v.attributes.energy ?? v.derived.comfort), "舒适感" + band(v.derived.comfort),
    "心情轻松度" + band(v.immediate.ease ?? 50), "对神明的信任" + band(trustOf(s, ctx, actor)),
    place ? life.places[place]!.label : "正在路上", p.active.map(r => life.actions[r.id]!.label).join("、") || "暂时空闲",
    "饱腹感"+band(v.attributes.satiety ?? 50)+"、补水状况"+band(v.attributes.water ?? 50),
    Object.keys(p.statuses).filter(k=>p.statuses[k]!.from <= ctx.nowMs && (p.statuses[k]!.until ?? Infinity) > ctx.nowMs)
      .map(k=>life.states[k]!.label).join("、") || "周围没有特别动静",
    new Date(ctx.nowMs).toISOString().slice(0,16).replace("T"," ")];
}
export function evidence(m: Memory) { return { ref: m.ref, text: m.text.slice(0, 160) }; }
export function voiceFrame(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, turn: Turn): Frame {
  const actor = turn.actor;
  const recent = Object.values(s.turns).filter(t => t.id !== turn.id && t.actor === actor && t.reply &&
    t.reply.at <= ctx.nowMs && ctx.nowMs - t.reply.at < DAY_MS).sort((a,b) => a.reply!.at - b.reply!.at).slice(-2);
  const memories = s.memories[actor]!;
  const omit = memories.filter(m => (m.source === "heard" || m.source === "reply") &&
    (m.original === turn.id || recent.some(t => t.id === m.original))).map(m => m.ref);
  const here = profile(life, config, ctx, s, actor);
  const { found, rolls } = recall(memories, { actor, timeline: s.timeline, at: ctx.nowMs },
    [turn.input ?? turn.topic, here[9], here[10]].join(" "), config.memory, () => ctx.random(), omit);
  turn.rolls = rolls;
  return { profile: here, evidence: found.map(evidence), recent: recent.map(t => ({
    player: (t.input ?? "").slice(0, 90), reply: t.reply!.text.slice(0, 100) })) };
}
