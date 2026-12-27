import { DAY_MS } from "../core/clock.ts";
import { rates, project } from "../life/attributes.ts";
import { ancestors } from "../life/places.ts";
import { lifeActor } from "../life/runtime.ts";
import { HOUR, MINUTE } from "../life/types.ts";
import { chooseSlot, queryValue } from "./queries.ts";
import type { QueryWorld } from "./queries.ts";
import type { Appointment, Check, Lock, Node, Query, Slot } from "./types.ts";

export type Proposal = { kind: "wait"; at: number; reasons: string[] }
  | { kind: "branch"; on: string; reasons: string[]; evidence: string[]; score?: number; slot?: Slot }
  | { kind: "roll"; reasons: string[]; evidence: string[]; check: Check; chance: number; value: number | null; fingerprint: string | null };
const time = (w: QueryWorld, offset: number) => w.chain.windowOrigin + offset * MINUTE;

export function nodeEnd(w: QueryWorld, n: Node): number { return Math.min(w.chain.deadline, time(w, n.end)); }

function nextFor(w: QueryWorld, q: Query, now: number): number {
  if (q.type === "time") return time(w, q.minute) > now ? time(w, q.minute) : Infinity;
  if (q.type === "attribute" && q.op !== "eq") {
    const p = lifeActor(w.ctx, q.actor);
    const value = project(w.life, p, now).attributes[q.key]!;
    const slope = rates(w.life, p)[q.key] ?? 0;
    if (q.op === "gte" && value < q.value && slope > 0 || q.op === "lte" && value > q.value && slope < 0)
      return now + Math.max(1, Math.ceil((q.value - value) * HOUR / slope));
  }
  if (q.type === "open" || q.type === "reachable") {
    const day = Math.floor(now / DAY_MS) * DAY_MS;
    return Math.min(...ancestors(w.life, q.place).flatMap((id) => {
      const opens = w.life.places[id]!.opens;
      if (!opens) return [];
      return opens.map((minute) => {
        const at = day + minute * MINUTE;
        return at > now ? at : at + DAY_MS;
      });
    }));
  }
  return Infinity;
}

function nextOffer(w:QueryWorld, offer:Appointment, perform:Node):Appointment {
  const {actors,action,places,earliest,latest,intervalDays} = offer;
  let shift=0;
  if (intervalDays!==undefined) {
    const period=intervalDays*1440;
    const now=Math.max((w.ctx.nowMs-w.chain.windowOrigin)/MINUTE,perform.start);
    const lastStart=latest-w.life.actions[action]!.minutes;
    shift=Math.max(0,Math.ceil((now-lastStart)/period))*period;
  }
  // The slot saves this one occurrence. A blocked commitment never rolls over into next week's offer.
  return {actors,action,places,earliest:earliest+shift,latest:Math.min(latest+shift,perform.end-1)};
}

export type ChoiceGate=(w:QueryWorld,slot:Slot|null)=>Proposal|undefined;
export function evaluate(w: QueryWorld, node: Node, gate?:ChoiceGate): Proposal {
  const now = w.ctx.nowMs;
  const end = nodeEnd(w, node);
  const reasons: string[] = [];
  const evidence: string[] = [];
  if (now >= end) return { kind: "branch", on: "timeout", reasons: ["window-ended"], evidence };
  const opens = time(w, node.start);
  if (now < opens) return { kind: "wait", at: Math.min(opens, end), reasons: ["before-window"] };
  let next = end;
  for (const q of node.conditions) {
    const r = queryValue(w, q);
    if (r.evidence) evidence.push(r.evidence);
    if (!r.ok) {
      reasons.push(`condition:${q.type}:${"key" in q ? q.key : "tag" in q ? q.tag : "place" in q ? q.place : ""}`);
      next = Math.min(next, nextFor(w, q, now));
    }
  }
  if (reasons.length) return { kind: "wait", at: next, reasons };
  if (node.routes) {
    // Same-tick facts can arrive together. Authored order breaks the tie and only the chosen proof is recorded.
    for (const route of node.routes) {
      const result = queryValue(w, {type:"fact", tag:route.tag});
      if (result.evidence) return {kind:"branch", on:route.on, reasons:[], evidence:[...evidence, result.evidence]};
    }
    return {kind:"wait", at:end, reasons:node.routes.map(r => "condition:fact:" + r.tag)};
  }
  if (node.kind === "objective") return { kind: "branch", on: "done", reasons, evidence };
  if (node.kind === "choice") {
    const s = node.score!;
    const accepted = node.branches.find((b) => b.on === "accept")!;
    const target = w.story.definitions[`${w.chain.definition}@${w.chain.version}`]!.nodes[accepted.next];
    const proposal = node.offer && target ? chooseSlot(w, nextOffer(w,node.offer,target), Math.max(now, time(w, target.start))) : null;
    if(proposal&&gate){
      const decision=gate(w,proposal.slot);
      if(decision)return decision;
    }
    const ratings = [s, ...(node.consents ?? [])].map((rule) => {
      const person = lifeActor(w.ctx, rule.actor);
      const value = rule.base + (person.traits[rule.trait] ?? 0) * rule.weight +
        (rule.other ? (w.story.relationships[rule.actor]?.[rule.other] ?? 0) * (rule.relationWeight ?? 0) : 0) -
        (proposal?.slot?.cost ?? 0);
      return { actor: rule.actor, value, willing: value >= rule.threshold };
    });
    const score = ratings[0]!.value;
    const accept = ratings.every((r) => r.willing) && (!proposal || proposal.slot);
    return { kind: "branch", on: accept ? "accept" : "decline", reasons: [
      ...(proposal?.reason ?? []), ...ratings.slice(1).filter((r) => !r.willing).map((r) => "willingness:" + r.actor), ...(!accept ? [proposal && !proposal.slot ? "no-feasible-slot" : "willingness"] : [])],
      evidence, score, ...(accept && proposal?.slot ? { slot: proposal.slot } : {}) };
  }

  const check = node.check!;
  const p = lifeActor(w.ctx, check.actor);
  const previous = w.chain.locks[check.id];
  const current = check.unlock ? queryValue(w, check.unlock.query) : null;
  const fingerprint = current ? current.evidence ?? String(current.ok) : null;
  if (previous) {
    const changed = current && check.unlock && (current.value === null
      ? current.ok && fingerprint !== previous.fingerprint
      : previous.value !== null && Math.abs(current.value - previous.value) >= check.unlock.delta && current.ok);
    if (previous.attempts >= check.maximum || !changed) {
      return { kind: "wait", at: end, reasons: [`check-locked:${check.id}`] };
    }
  }
  if (current?.evidence) evidence.push(current.evidence);
  const chance = Math.max(0, Math.min(1, check.base + check.weight * project(w.life, p, now).attributes[check.attribute]! / 100));
  return { kind: "roll", check, chance, value: current?.value ?? null, fingerprint, reasons, evidence };
}

export function resolveRoll(proposal: Extract<Proposal, {kind:"roll"}>, previous: Lock | undefined, draw: number,
  node: Node): { lock: Lock; on: string } {
  const pass = draw < proposal.chance;
  const attempts = (previous?.attempts ?? 0) + 1;
  const retry = !pass && attempts < proposal.check.maximum && node.branches.some((b) => b.on === "retry");
  return {
    lock: { attempts, draw, pass, chance: proposal.chance, value: proposal.value, fingerprint: proposal.fingerprint, locked: true },
    on: pass ? "pass" : retry ? "retry" : "fail",
  };
}
