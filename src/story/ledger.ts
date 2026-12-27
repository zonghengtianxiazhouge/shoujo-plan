import { DAY_MS } from "../core/clock.ts";
import type { Candidate, Chain, Daily, NarrativeFact, Observation, ObservationRule, StoryState } from "./types.ts";

export function addFact(state: StoryState, at: number, entry: Omit<NarrativeFact, "id" | "at" | "order">): NarrativeFact {
  const order = state.nextFact++;
  const id = `f-${order}`;
  const prior = (ref: string) => {
    const index = Number(ref.slice(2));
    return Number.isInteger(index) && state.facts[index]?.id === ref && state.facts[index]!.at <= at;
  };
  if (!entry.causes.every((edge) => prior(edge.id)) || !entry.related.every(prior)) throw new Error("事实引用必须指向已发生事实");
  const fact = { ...entry, at, order, id, causes: [...new Map(entry.causes.map((edge) => [edge.id, edge])).values()] };
  state.facts.push(fact);
  return fact;
}

export function observe(state: StoryState, fact: NarrativeFact, rule: ObservationRule): Observation {
  const order = state.nextObservation++;
  const entry: Observation = { id: `o-${order}`, order, at: fact.at, observer: rule.actor, tag: rule.tag, channel: rule.channel,
    chain: fact.chain, from: null, source: null, fact: fact.id };
  state.observations.push(entry);
  return entry;
}

type ObservationLog = Pick<StoryState, "observations">;
const observationRef = (index: number) => `k-${index}`;
function observationsBy(state: ObservationLog, actor: string, at: number): Observation[] {
  return state.observations.filter((o) => o.observer === actor && o.at <= at);
}

export function tell(state: StoryState, at: number, from: string, to: string, source: string): Observation | null {
  // A role reference is local to the sender. Recorded v1 inputs can still use
  // that sender's internal ID; stored lineage always uses the internal ID.
  const heard = observationsBy(state, from, at).find((o, index) => observationRef(index) === source || o.id === source);
  if (!heard) throw new Error("发送者没有这条观察");
  let root = heard;
  while (root.source) root = state.observations.find((o) => o.id === root.source)!;
  const already = state.observations.filter((o) => o.observer === to && o.tag === heard.tag);
  if (already.some((o) => {
    let ancestor = o;
    while (ancestor.source) ancestor = state.observations.find((s) => s.id === ancestor.source)!;
    return ancestor.id === root.id;
  })) return null;
  const order = state.nextObservation++;
  const entry: Observation = { id: `o-${order}`, order, at, observer: to, tag: heard.tag, channel: "told", source: heard.id, from,
    chain: heard.chain, fact: null };
  state.observations.push(entry);
  return entry;
}

export function knownBy(state: ObservationLog, actor: string, at: number) {
  return observationsBy(state, actor, at)
    .map(({ at: learnedAt, tag, channel, from }, index) => ({ id: observationRef(index), learnedAt, tag, channel, from }));
}

export function trace(state: StoryState, id: string, direction: "causes" | "effects", depth = state.limits.traceDepth): NarrativeFact[] {
  const facts = new Map(state.facts.map((fact) => [fact.id, fact]));
  const reverse = new Map<string, string[]>();
  if (direction === "effects") for (const f of state.facts) for (const edge of f.causes) {
    const list = reverse.get(edge.id) ?? [];
    list.push(f.id); reverse.set(edge.id, list);
  }
  if (!facts.has(id)) return [];
  const seen = new Set([id]);
  const out = [];
  let frontier = [id];
  for (let level = 0; frontier.length && level < depth && out.length < 64; level++) {
    const next = [];
    for (const from of frontier) for (const ref of direction === "causes" ? facts.get(from)!.causes.map((edge) => edge.id) : reverse.get(from) ?? []) {
      if (seen.has(ref) || out.length >= 64) continue;
      seen.add(ref); next.push(ref); out.push(facts.get(ref)!);
    }
    frontier = next;
  }
  return out;
}

type Entry = { id: string; at: number; chain: string | null; kind: string; parents: string[]; importance: number };
function picks(entries: Entry[], from: number, until: number, lim: number): Candidate[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const candidates: Candidate[] = [];
  const unique = new Set<string>();
  for (const e of entries.slice().reverse()) {
    if (e.at < from || e.at >= until || e.importance <= 0) continue;
    let prior: Entry[] = [];
    let layer = e.parents;
    for (let depth = 0; depth < 3 && layer.length && prior.length < 4; depth++) {
      const found = layer.map((id) => byId.get(id)).filter((x): x is Entry => Boolean(x) &&
        x!.at <= e.at && x!.chain === e.chain && !prior.some((p) => p.id === x!.id)) .slice(0, 4 - prior.length);
      prior = prior.concat(found);
      layer = found.flatMap((item) => item.parents);
    }
    const unresolved = e.kind === "accept" || e.kind === "encounter" || e.kind === "notice";
    const pattern = ["done","blocked","timeout"].includes(e.kind) && prior.some((x) => x.kind === "accept")
      ? "commitment-outcome" : ["blocked","revised","timeout"].includes(e.kind)
        ? "obstacle-adjustment" : e.kind === "told" || prior.some((x) => x.kind === "told") ? "news-plan"
          : unresolved ? "open-hook" : "turning-point";
    const group = `${e.chain ?? e.id}:${pattern}`;
    if (unique.has(group)) continue;
    unique.add(group);
    candidates.push({ version: 1, anchor: e.id, evidence: [e.id, ...prior.map((p) => p.id)], unresolved, pattern,
      score: e.importance * 4 + prior.length + (unresolved ? 1 : 3), reason: `${pattern}:${prior.length}` });
  }
  return candidates.sort((a, b) => b.score - a.score || Number(a.anchor.slice(2)) - Number(b.anchor.slice(2))).slice(0, lim);
}

// Local observation numbers are cumulative. Verification reads consecutive days
// with one cursor instead of rebuilding each person's entire past for each day.
export function dailyObservations(state: ObservationLog, actors: string[]) {
  const counts = new Map<string, number>();
  let cursor = 0, lastDay = -1;
  return (day: number, limit: number): Record<string, Candidate[]> => {
    if (day <= lastDay) throw Error("人物日结日期应递增");
    lastDay = day;
    const from = day * DAY_MS, until = from + DAY_MS;
    const picks = Object.fromEntries(actors.map(actor => [actor, [] as Candidate[]]));
    while (cursor < state.observations.length && state.observations[cursor]!.at < until) {
      const {observer, channel, at} = state.observations[cursor++]!;
      const index = counts.get(observer) ?? 0;
      counts.set(observer, index + 1);
      const own = picks[observer];
      if (at < from || !own || own.length >= limit) continue;
      const anchor = observationRef(index);
      own.push({version: 2, pattern: channel === "told" ? "news-plan" : "received-claim",
        anchor, evidence: [anchor], score: 1, reason: "observation:" + channel, unresolved: false});
    }
    return picks;
  };
}

export function sift(state: StoryState, day: number, actors: string[], live: Chain[]): Daily {
  const from = day * DAY_MS;
  const until = from + DAY_MS;
  const available = state.facts.filter((f) => f.at < until);
  const worldEntries = available.map((f) => ({ ...f, parents: f.causes.map((p) => p.id) }));
  const characterLimit = state.limits.dailyPicks;
  return { day, version: 2, characterLimit, lastOrder: available.at(-1)?.order ?? -1,
    characters: dailyObservations(state, actors)(day, characterLimit),
    world: picks(worldEntries, from, until, state.limits.dailyPicks), hooks: live.map((c) => c.latest).filter((id): id is string => id !== null), generated: [] };
}
