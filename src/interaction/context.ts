import { DAY_MS } from "../core/clock.ts";
import type { SimulationContext } from "../core/registry.ts";
import { project } from "../life/attributes.ts";
import { lifeActor, lifePeerPlace } from "../life/runtime.ts";
import { location } from "../life/places.ts";
import type { LifeConfig } from "../life/types.ts";
import type { Turn, Frame, InteractionOptions, InteractionState, Memory } from "./types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { speechLines, tendencyLines, validTendencies, orderedSubset } from "./persona.ts";
import type { CharacterCard, Tendency } from "./persona.ts";
import type { PersonalRules } from "../life/goals.ts";
import { isImpressionExchange, recall } from "./memory.ts";
import { freezeDossier } from "./actor-dossier.ts";
import { dialogueRecollection } from "./recollection.ts";
import type { SemanticHint } from "./semantic-recall.ts";

export const trustOf = (s: InteractionState, ctx: Pick<SimulationContext,"getAttribute">, actor: string) =>
  s.trust[actor] ?? lifeActor(ctx, actor).traits.trust ?? 0;
const traitNames: Record<string,string> = { ease:"从容", joy:"开朗", hobby:"好奇", trust:"信任倾向" };

const expressions: Record<string,readonly [string,string,string]> = {
  "体力":["身体容易累，想省点力气","体力尚可","精神充足"],
  "舒适感":["身体有些不舒服","身体还算舒服","身体很舒适"],
  "心情轻松度":["现在提不起劲，可能话少","这会儿心情还算平静","这会儿心情轻松，有兴致聊聊"],
  "对神明的信任":["对神明的话有些戒备，还不太相信承诺","对神明有所了解，仍会自己判断","通常相信神明的承诺，愿意考虑建议，也能说不同意"],
  "日常轻松感":["近来经常紧绷","近来偶有放松的时候","近来通常比较放松"],
  "长期轻松感":["这些日子心事比较重，不容易安心","长期的压力起伏不大","这段日子的压力较轻"],
};
const legacyTrust = "愿意和神明谈心，也能说不同意";
const trustLine = (line: string) => line.split("；")[0]!;
function currentTrust(line: string) { return line === legacyTrust ? expressions["对神明的信任"]![2] : line; }

// Frozen v1 profiles have only trust in slot 8. They still use the state they
// actually froze, including when a pending expression is delivered after import.
export function sameProfileAtDelivery(current: string[], frozen: string[]) {
  return current.length === frozen.length && current.slice(0,-1).every((value,i) =>
    i === 8 && !frozen[i]!.includes("；") ? trustLine(value) === currentTrust(frozen[i]!) : value === frozen[i]);
}
// The adapter reads only this turn's frozen actor view. Old 19-slot saves keep
// their original vocabulary and validation. No new perception or recall occurs.
export function dialogueProfile(card: CharacterCard, frozen: string[]) {
  const familiarAtEase = currentTrust(trustLine(frozen[8]!)) === expressions["对神明的信任"]![2] &&
    frozen[7] === expressions["心情轻松度"]![2] && frozen[5] !== expressions["体力"]![0];
  return [frozen[0]!, ...speechLines(card, frozen.slice(1,5), familiarAtEase), ...frozen.slice(5)];
}
export function frozenAffect(frozen:readonly string[]) {
  const mood = expressions["心情轻松度"]!.indexOf(frozen[7]!);
  const trust = expressions["对神明的信任"]!.indexOf(currentTrust(trustLine(frozen[8]!)));
  return {emotion:(["低落","平静","轻松"] as const)[mood] ?? "平静",
    relation:(["戒备","试探","熟悉"] as const)[trust] ?? "试探",tired:frozen[5]===expressions["体力"]![0]};
}
function withLearnedHabits(card: CharacterCard, rules: PersonalRules | undefined): CharacterCard {
  if (!rules) return card;
  const learned: Tendency[] = rules.practices.map(r => ({key:"habit-"+r.key,group:"习惯",label:r.label,
    inclination:"最近几次相似的日子里会这样做",initial:0}));
  return {...card,tendencies:[...card.tendencies,...learned]};
}
export function validProfile(life: LifeConfig, config: InteractionOptions, who: string, lines: string[], at: number) {
  const p = config.personas[who]!, desc = config.descriptions;
  const validState=(key:string,value:string|undefined)=>config.cards?.[who] ?
    expressions[key]!.some(label=>value===label) : desc.some(d=>value===key+d);
  const traits = Object.keys(life.actors[who]!.traits);
  if (!Array.isArray(lines) || !lines.every(x=>typeof x==="string")) return false;
  const traitLines = lines[4]?.split("、") ?? [];
  const actionLabels = Object.values(life.actions).map(a=>a.label);
  const stateLabels = Object.values(life.states).map(s=>s.label);
  const card = config.cards?.[who];
  if (card) {

    const rules = life.personal?.[who], goals = lines[15]?.slice(5).split("；") ?? [];
    if (rules && goals.filter(label => rules.goals.some(g => g.label === label)).length > 1) return false;
    if(lines.length!==19 || lines[0]!==p.identity || !validTendencies(withLearnedHabits(card,rules),lines.slice(1,5)) ||
      !validState("日常轻松感",lines[13]) || !validState("长期轻松感",lines[14]) ||
      !lines[15]!.startsWith("个人目标：") || !orderedSubset(lines[15]!.slice(5),[...card.goals,...(rules?.goals ?? [])].map(g=>[g.label])) || !["同处人物：","同处人物：正在与自己交谈的人"].includes(lines[16]!) ||
      lines[17]!=="人物投影 v1") return false;
  } else if (!(lines.length===14 && [p.identity,p.interests,p.habits,p.values].every((v,i)=>v===lines[i]) &&
    traitLines.length===traits.length && traits.every((k,i)=>desc.some(d=>traitLines[i]===(traitNames[k]??k)+d)))) return false;
  const [trust, seeking, ...rest] = lines[8]!.split("；");
  const relationship = validState("对神明的信任",currentTrust(trust!)) && !rest.length &&
    (seeking === undefined || config.dependency.descriptions.some(label => label === seeking));
  return ["体力","舒适感","心情轻松度"].every((k,i)=>validState(k,lines[i+5])) && relationship &&
    (lines[9] === "正在路上" || Object.values(life.places).some(p=>p.label === lines[9])) &&
    (lines[10] === "暂时空闲" || lines[10]!.split("、").every(v=>actionLabels.includes(v))) &&
    desc.some(satiety => desc.some(water => lines[11] === "饱腹感"+satiety+"、补水状况"+water)) &&
    (lines[12] === "周围没有特别动静" || lines[12]!.split("、").every(x=>stateLabels.includes(x))) &&
    lines.at(-1) === new Date(at).toISOString().slice(0,16).replace("T"," ");
}

export function activeGoalLabels(life: LifeConfig, config: InteractionOptions, ctx: Pick<SimulationContext,"getAttribute">, actor: string) {
  const story = ctx.getAttribute(STORY) as StoryState;
  const active = (id: string) => Boolean(story.active[id] && story.active[id]!.status !== "paused");
  const goals = (config.cards?.[actor]?.goals ?? []).filter(g => active(g.id)).map(g => g.label);
  const focus = lifeActor(ctx,actor).development?.focus;
  const current = focus && life.personal?.[actor]?.goals.find(g => g.key === focus.key);
  if (current && focus && active(focus.id)) goals.push(current.label);
  return goals;
}

export function profile(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, actor: string) {
  const p = lifeActor(ctx, actor), v = project(life, p, ctx.nowMs);
  const level = (n:number) => n<config.bands[0] ? 0 : n<config.bands[1] ? 1 : 2;
  const band = (n:number) => config.descriptions[level(n)];
  const describe=(key:string,n:number)=>config.cards?.[actor] ? expressions[key]![level(n)] : key+band(n);
  const persona = config.personas[actor]!;
  const place = location(p);
  const traits = Object.entries(p.traits).map(([k, n]) => `${traitNames[k] ?? k}${band(n)}`);
  const card = config.cards?.[actor];
  const extra: string[] = [];
  const rules = life.personal?.[actor];
  const currentTraits = {...p.traits};
  for (const [key,practice] of Object.entries(p.development?.practice ?? {})) currentTraits["habit-"+key] = practice.strength;
  if (card) {
    // Shared coordinates alone establish neither perception nor identity.
    const speakingWith = place!==null && p.active.some(run=>run.counterpart &&
      life.actions[run.id]!.channels.includes("speech") && lifePeerPlace(life,ctx,run.counterpart)===place);
    const goals = activeGoalLabels(life,config,ctx,actor);
    extra.push(describe("日常轻松感",v.ordinary.ease ?? 50),describe("长期轻松感",p.mood.lasting.ease ?? 50),
      "个人目标："+goals.join("；"),speakingWith ? "同处人物：正在与自己交谈的人" : "同处人物：","人物投影 v1");
  }
  return [persona.identity, ...(card ? tendencyLines(withLearnedHabits(card,rules),currentTraits,config.bands) :
    [persona.interests, persona.habits, persona.values, traits.join("、")]),
    describe("体力",v.attributes.energy ?? v.derived.comfort), describe("舒适感",v.derived.comfort),
    describe("心情轻松度",v.immediate.ease ?? 50), describe("对神明的信任",trustOf(s,ctx,actor))+"；"+config.dependency.descriptions[level(s.dependency[actor]!)],
    place ? life.places[place]!.label : "正在路上", p.active.map(r => life.actions[r.id]!.label).join("、") || "暂时空闲",
    "饱腹感"+band(v.attributes.satiety ?? 50)+"、补水状况"+band(v.attributes.water ?? 50),
    Object.keys(p.statuses).filter(k=>p.statuses[k]!.from <= ctx.nowMs && (p.statuses[k]!.until ?? Infinity) > ctx.nowMs)
      .map(k=>life.states[k]!.label).join("、") || "周围没有特别动静",
    ...extra, new Date(ctx.nowMs).toISOString().slice(0,16).replace("T"," ")];
}
export function evidence(m: Memory, dated = false) {
  const sourceTime = dated ? new Date(m.at).toISOString().slice(0,16).replace("T"," ")+" " : "";
  return { ref: m.ref, text: sourceTime+m.text.slice(0,160) };
}
export function voiceFrame(life: LifeConfig, config: InteractionOptions, ctx: SimulationContext, s: InteractionState, turn: Turn,hint?:SemanticHint): Frame {
  const actor = turn.actor;
  if(config.rSeriesRecall){
    const here=profile(life,config,ctx,s,actor), p=lifeActor(ctx,actor), place=location(p);
    const recalled=dialogueRecollection(ctx,life,config,s,turn,[here[9],here[10]].join(" "),place?{place}:{},hint);
    return {profile:here,recent:[],...recalled,
      ...(config.personaDossiers ? {dossier:freezeDossier(life,config,ctx,s,actor,"v-"+turn.id)} : {})};
  }
  const recent = Object.values(s.turns).filter(t => t.id !== turn.id && t.actor === actor && t.reply && !t.reply.perspective &&
    t.reply.at <= ctx.nowMs && ctx.nowMs - t.reply.at < DAY_MS).sort((a,b) => a.reply!.at - b.reply!.at).slice(-2);
  const memories = s.memories[actor]!.filter(m=>!isImpressionExchange(s,m));
  const omit = memories.filter(m => (m.source === "heard" || m.source === "reply") &&
    (m.original === turn.id || recent.some(t => t.id === m.original))).map(m => m.ref);
  const here = profile(life, config, ctx, s, actor);
  const cue=config.scenes?.dialogueCue?.(ctx.getAttribute,s,turn,ctx.nowMs);
  const { found, rolls } = recall(memories, { actor, timeline: s.timeline, at: ctx.nowMs },
    [turn.input ?? turn.topic, here[9], here[10]].join(" "), config.memory, () => ctx.random(), omit,
    cue ? m=>m.ref===cue?1:0 : undefined);
  turn.rolls = rolls;
  return { profile: here, evidence: found.map(m=>evidence(m,Boolean(config.cards?.[actor]))), recent: recent.map(t => ({
    player: (t.input ?? "").slice(0, 90), reply: t.reply!.text.slice(0, 100) })),
    ...(config.personaDossiers ? {dossier:freezeDossier(life,config,ctx,s,actor,"v-"+turn.id)} : {}) };
}
