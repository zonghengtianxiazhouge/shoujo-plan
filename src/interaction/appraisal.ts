import type { Meaning } from "../model/language.ts";
import type { SpeechScope } from "../model/speech-scope.ts";
import { bound } from "../life/attributes.ts";

export const experimentalAppraisal = "heard-appraisal.r1";
export type AppraisalFallback = "invalid" | "unavailable" | "timeout";
export type HearingSource = "program" | "model" | AppraisalFallback;
type Identity = { event: string; actor: string; timeline: string; at: number };
type AppraisalEvidence = Meaning & {via:"semantic" | "direct-speech"};
export type AppraisalSubject = { ease: number; trust: number; temperament: number; autonomy: number;
  goals: readonly string[] };
export type HeardEvent = Identity & { original: string; source: HearingSource;
  items: readonly Meaning[]; scope?: SpeechScope | undefined };
type Appraisal = Identity & {
  source: HearingSource; evidence: AppraisalEvidence[]; desirability: number; importance: number;
};
type Dimensions = { support: number; criticism: number; pressure: number; goal: -1 | 0 | 1;
  conflicting: boolean; threshold: number };
export type EnhancedAppraisal = Appraisal & { rules: typeof experimentalAppraisal; dimensions: Dimensions;
  subject: Omit<AppraisalSubject,"goals"> & {goals:string[]} };
export type EventAppraisal = (Appraisal & { rules: "heard-appraisal.legacy" }) | EnhancedAppraisal;
const support = (kind: Meaning["kind"]) => kind === "care" || kind === "comfort" || kind === "praise";
const directive = (kind: Meaning["kind"]) => kind === "request" || kind === "arrange" || kind === "suggest";
const unit = (n: number) => Math.max(0,Math.min(1,n));
const signed = (n: number) => Math.max(-1,Math.min(1,n));
const pressureWords = /^(?:(?:不过|但是|但|而且)[，、\s]*)?(?:你(?:现在|今天|这次)?(?:必须|非得|不许|不准|没得选|不想也得)|不许拒绝|不准拒绝|照我说的做)/u;
const quoted = /“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu;

// Only this utterance's personal clauses are semantic evidence. The parser supplies
// semantic labels, never intensity, effects, actor identity, or world facts.
function personalEvidence(event: HeardEvent): Meaning[] {
  if (event.scope === "outside" || event.scope === "past") return [];
  const clauses = typeof event.scope === "object" ? event.scope.personal : [event.original];
  const available = clauses.filter(s=>event.original.includes(s)).map(s => s.replace(quoted," "));
  const items = event.items.filter(({quote}) => quote.length > 0 && available.some(s => s.includes(quote)))
    .filter((item,i,all) => all.findIndex(m=>m.kind === item.kind && m.quote === item.quote) === i)
    .map(({kind,quote})=>({kind,quote}));
  // Two incompatible labels on the same words aren't independent evidence.
  return items.filter(m=>!items.some(other=>m.quote===other.quote &&
    (support(m.kind) && other.kind==="criticize" || m.kind==="criticize" && support(other.kind))));
}

// The expression scope decides what may be answered, not what was heard.
// Explicit second-person pressure can be felt even when excluded from the
// reply. Ignore quotes, past clauses, implied intent and unknown/failed input.
function directPressure(event: HeardEvent): string[] {
  if (event.scope === "past" || (event.source !== "model" && event.source !== "program")) return [];
  let original = event.original;
  if (typeof event.scope === "object") for (const past of event.scope.past ?? []) original = original.replaceAll(past,"\n");
  return [...new Set(original.replace(quoted,"\n").split(/[。！？!?；;，,\n]+/u)
    .map(s=>s.trim()).filter(s=>pressureWords.test(s)))].slice(0,6);
}

export function evaluateHeard(event: HeardEvent, subject: AppraisalSubject, rules?: typeof experimentalAppraisal): EventAppraisal {
  const {event:id,actor,timeline,at,source} = event;
  const identity = {event:id,actor,timeline,at,source};
  if (!rules) {
    const desirability = Number(event.items.some(x=>support(x.kind))) - Number(event.items.some(x=>x.kind === "criticize"));
    return {...identity,rules:"heard-appraisal.legacy", evidence:event.items.map(x=>({...x,via:"semantic"})),desirability,importance:Math.abs(desirability)};
  }
  const eligible = personalEvidence(event);
  const pressureEvidence = directPressure(event);
  const evidence: AppraisalEvidence[] = [
    ...eligible.filter(m=>support(m.kind) || m.kind === "criticize" || directive(m.kind))
      .map(m=>({...m,via:"semantic" as const})),
    ...pressureEvidence.map(quote=>({kind:"request" as const,quote,via:"direct-speech" as const}))
  ];
  const trust = unit(subject.trust/100), ease = unit(subject.ease/100), calm = unit(subject.temperament/100);
  const autonomy = unit(subject.autonomy/100);
  const s = evidence.some(x=>support(x.kind)), c = evidence.some(x=>x.kind === "criticize");
  const p = pressureEvidence.length>0;
  // Goal salience needs the recipient's currently active goal named in the
  // relevant clause. It says nothing about actual progress or willingness.
  const relevant = evidence.filter(x=>subject.goals.some(goal=>goal.length>=2 && x.quote.includes(goal)));
  const helps = relevant.some(x=>support(x.kind)), hurts = relevant.some(x=>x.kind==="criticize" || x.via==="direct-speech");
  const goal = helps === hurts ? 0 : helps ? 1 : -1;
  const warmth = s ? (.24 + .54*trust + .16*(1-ease)) : 0;
  const criticism = c ? (.42 + .32*(1-calm) + .14*(1-ease)) : 0;
  const pressure = p ? (.38 + .43*autonomy + .12*(1-trust)) : 0;
  // Competing social signals remain visible. Correlated negative signals do
  // not stack. Threshold is a disposition, not a second mood or decay system.
  const potential = signed(warmth - Math.max(criticism,pressure) + .12*goal);
  const threshold = .08 + .16*calm;
  const desirability = Math.sign(potential) * Math.max(0, Math.abs(potential)-threshold) || 0;
  return {...identity,rules,evidence,subject:{...subject,goals:[...subject.goals]},
    desirability,importance:unit(Math.max(warmth,criticism,pressure)+.08*Math.abs(goal)),
    dimensions:{support:warmth,criticism,pressure,goal,conflicting:s && (c || p),threshold}};
}

export function heardImpact(appraisal: EventAppraisal, subject: Pick<AppraisalSubject,"trust"|"ease">,
  scales: {moodScale:number; relationScale:number}) {
  const {desirability:v} = appraisal;
  if (appraisal.rules === "heard-appraisal.legacy") {
    return {mood:v * scales.moodScale * (.55 + subject.trust/150 + (100-subject.ease)/175),
      trust:bound(subject.trust + v * scales.relationScale)-subject.trust};
  }
  // Treat a mixed message as weak relationship evidence even if it stings.
  const relation = v * (appraisal.dimensions.conflicting ? .25 : .65);
  return {mood:v * scales.moodScale,trust:bound(subject.trust + relation * scales.relationScale)-subject.trust};
}

// The expression request receives only the role's present subjective reaction.
// No quotes, state parameters, goal IDs, world facts or new permissions.
export function appraisalCue(value: EnhancedAppraisal): string | undefined {
  const {pressure,conflicting} = value.dimensions;
  if (pressure > 0) return "好像对方想替自己决定；可以不接这一部分，也可以保留自己的选择。";
  if (conflicting) return "好意和责备都听到了，心情有些复杂。";
  if (value.desirability >= .28) return "听了稍微放松一些。";
  if (value.desirability <= -.25) return "听了不太舒服。";
  return undefined;
}
