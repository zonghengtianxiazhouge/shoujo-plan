import { DAY_MS } from "../core/clock.ts";
import type { InteractionState, Memory, MemoryPolicy, Roll } from "./types.ts";

export const baselineMemory: MemoryPolicy = { halfLifeDays: 8, reinforcement: .22, candidates: 6, slots: 3,
  aliases: [], stopTerms:["怎么","什么","么说","说的","今天","这件","件事","觉得","我说","的是","记得","还记","神明","原话"],
  recentFraction: .18, cueFloor: .28, importanceWeight:.16, lexicalScale:3,
  strengthWeight:.38, relevanceWeight:.68, maxChance:.985 };

export function remember(s: InteractionState, actor: string, at: number, source: Memory["source"],
  original: string, text: string, importance: number): Memory {
  const list = s.memories[actor]!;
  const weight = Math.min(1, Math.max(0, importance));
  const entry: Memory = { ref: `m-${list.length}`, actor, timeline: s.timeline, at, source, original, text,
    importance: weight, strength: .5 + .5 * weight, lastRecall: null };
  list.push(entry);
  return entry;
}
export function strengthAt(m: Memory, at: number, policy: MemoryPolicy): number {
  const days = Math.max(0, at - (m.lastRecall ?? m.at)) / DAY_MS;
  return m.strength * 2 ** (-days / (policy.halfLifeDays * (.5 + 2 * m.importance)));
}
function terms(text: string, aliases: string[][]): Set<string> {
  const base = text.normalize("NFKC").toLowerCase();
  const tokens = new Set<string>();
  for (const word of base.match(/[a-z0-9]+|[\p{Script=Han}]+/gu) ?? []) {
    if (/^[a-z0-9]/.test(word) || word.length < 2) tokens.add(word);
    else for (let i = 1; i < word.length; i++) tokens.add(word.slice(i - 1, i + 1));
  }
  for (const [i, group] of aliases.entries()) if (group.some(a => base.includes(a))) tokens.add("alias-" + i);
  return tokens;
}

// Rank only memories the actor had already formed on this timeline. IDF is scoped too.
export function rank(memories: Memory[], scope: { actor: string; timeline: string; at: number }, cue: string,
  policy: MemoryPolicy, omit: readonly string[] = [], concept?: (m:Memory)=>number) {
  const query = terms(cue, policy.aliases);
  for (const term of policy.stopTerms) query.delete(term);
  const eligible = memories.filter(m => m.actor === scope.actor && m.timeline === scope.timeline && m.at <= scope.at &&
    !omit.includes(m.ref));
  const rows = eligible.map(m => ({ m, tokens: terms(m.text, policy.aliases) }));
  const weights = new Map([...query].map(t => [t, Math.log(1 + (rows.length + 1) /
    (1 + rows.reduce((n, r) => n + Number(r.tokens.has(t)), 0))) * (t.startsWith("alias-") ? 1.6 : 1)]));
  return rows.map(({ m, tokens }) => {
    let score = 0;
    for (const [t, weight] of weights) if (tokens.has(t)) score += weight;
    const relevance = 1 - Math.exp(-score / policy.lexicalScale) * (1 - (concept?.(m)??0));
    const strength = strengthAt(m, scope.at, policy);
    return { m, relevance, strength, score: relevance * (1 + policy.recentFraction * strength + policy.importanceWeight * m.importance) };
  }).filter(x => x.relevance > 0).sort((a, b) => b.score - a.score || b.m.at - a.m.at ||
    Number(a.m.ref.slice(2)) - Number(b.m.ref.slice(2))).slice(0, policy.candidates);
}

export const recallChance=(strength:number,relevance:number,policy:MemoryPolicy)=>
  Math.min(policy.maxChance,strength*(policy.strengthWeight+policy.relevanceWeight*relevance)+policy.cueFloor*relevance);
export const recalledStrength=(strength:number,policy:MemoryPolicy)=>
  Math.min(1,strength+policy.reinforcement*(1-strength));

export function recall(memories: Memory[], scope: { actor: string; timeline: string; at: number }, cue: string,
  policy: MemoryPolicy, random: () => number, omit: readonly string[],concept?:(m:Memory)=>number): { rolls: Roll[]; found: Memory[] } {
  const rolls: Roll[] = [], found: Memory[] = [];
  for (const { m, relevance, strength } of rank(memories, scope, cue, policy, omit,concept)) {
    if (found.length >= policy.slots) break;
    const chance = recallChance(strength,relevance,policy);
    const draw = random();
    rolls.push({ ref: m.ref, chance, draw });
    if (draw >= chance) continue;
    m.strength = recalledStrength(strength,policy);
    m.lastRecall = scope.at;
    found.push(m);
  }
  return { rolls, found };
}

export function isImpressionExchange(s: InteractionState, memory: Memory) {
  return (memory.source === "heard" || memory.source === "reply") &&
    s.turns[memory.original]?.reply?.perspective === "self-impression";
}
