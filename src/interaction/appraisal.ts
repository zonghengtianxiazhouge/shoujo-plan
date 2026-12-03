import type { Meaning } from "../model/language.ts";
import type { SpeechScope } from "../model/speech-scope.ts";
import { bound } from "../life/attributes.ts";
import { evaluateSubjective, subjectiveAppraisal, subjectiveCue, subjectiveImpact } from "./subjective-appraisal.ts";
import type { SubjectiveAppraisal, SubjectiveSubject } from "./subjective-appraisal.ts";
import type { SocialHearing } from "../model/social-hearing.ts";

export const experimentalAppraisal = "heard-appraisal.r1";
export type AppraisalRules = typeof experimentalAppraisal | typeof subjectiveAppraisal;
export type AppraisalFallback = "invalid" | "unavailable" | "timeout";
export type HearingSource = "program" | "model" | AppraisalFallback;
type Identity = { event: string; actor: string; timeline: string; at: number };
type AppraisalEvidence = Meaning & {via:"semantic" | "direct-speech"};
export type AppraisalSubject = { ease: number; trust: number; temperament: number; autonomy: number;
  goals: readonly string[] };
export type HeardEvent = Identity & { original: string; source: HearingSource;
  items: readonly Meaning[]; scope?: SpeechScope | undefined; social?: SocialHearing | undefined };
type Appraisal = Identity & {
  source: HearingSource; evidence: AppraisalEvidence[]; desirability: number; importance: number;
};
type Dimensions = { support: number; criticism: number; pressure: number; goal: -1 | 0 | 1;
  conflicting: boolean; threshold: number };
export type R1Appraisal = Appraisal & { rules: typeof experimentalAppraisal; dimensions: Dimensions;
  subject: Omit<AppraisalSubject,"goals"> & {goals:string[]} };
export type EnhancedAppraisal = R1Appraisal | SubjectiveAppraisal;
export type EventAppraisal = (Appraisal & { rules: "heard-appraisal.legacy" }) | EnhancedAppraisal;
const support = (kind: Meaning["kind"]) => kind === "care" || kind === "comfort" || kind === "praise";
const directive = (kind: Meaning["kind"]) => kind === "request" || kind === "arrange" || kind === "suggest";
const unit = (n: number) => Math.max(0,Math.min(1,n));
const signed = (n: number) => Math.max(-1,Math.min(1,n));
const pressureWords = /^(?:(?:不过|但是|但|而且)[，、\s]*)?(?:你(?:现在|今天|这次)?(?:必须|非得|不许|不准|没得选|不想也得)|不许拒绝|不准拒绝|照我说的做)/u;
const quoted = /“[^”]*(?:”|$)|「[^」]*(?:」|$)|『[^』]*(?:』|$)|"[^"]*(?:"|$)/gu;
const readingIntro = /^(?:我(?:给你|来|想)?(?:念|读)(?:一句|一段)|(?:我(?:只是(?:在)?|在)?)?(?:转述|复述|引用))/u;
const attributedIntro = /^(?:听说|据说|(?:他|她|他们|她们|有人|反派|(?:书|小说|剧)[里中].*)(?:说(?:过|道)?|写(?:着|道)?)(?:的(?:原)?话)?)$/u;
const hide = (text: string) => "\0".repeat(text.length);

// A reporting introduction also scopes an unquoted continuation after a
// comma or colon. Reset at an independent sentence, not at every clause.
// Keep offsets so a later literal match still refers to the exact original.
function speakerText(original: string): string {
  return original.replace(quoted,text=>/[。！？!?；;][”」』"]$/u.test(text) ? hide(text.slice(1))+"\n" : hide(text))
    .replace(/[^。！？!?；;\n]+/gu,sentence=>{
      for (const part of sentence.matchAll(/[^，,：:\0]+/gu)) {
        const clause = part[0].trim();
        if (readingIntro.test(clause) || attributedIntro.test(clause)) {
          const rest=sentence.slice(part.index);
          return sentence.slice(0,part.index)+hide(rest);
        }
      }
      return sentence;
    });
}

// Only this utterance's personal clauses are semantic evidence. The parser supplies
// semantic labels, never intensity, effects, actor identity, or world facts.
function personalEvidence(event: HeardEvent, spoken: string): Meaning[] {
  if (event.scope === "outside" || event.scope === "past") return [];
  const clauses = typeof event.scope === "object" ? event.scope.personal : [event.original];
  let next = 0;
  const available = clauses.flatMap(s=>{
    const start = event.original.indexOf(s,next);
    if (start < 0) return [];
    next = start + s.length;
    return [spoken.slice(start,next)];
  });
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
function directPressure(event: HeardEvent, spoken: string): string[] {
  if (event.scope === "past" || (event.source !== "model" && event.source !== "program")) return [];
  if (typeof event.scope === "object") for (const past of event.scope.past ?? []) {
    if (!past) continue;
    for (let i = event.original.indexOf(past); i >= 0; i = event.original.indexOf(past,i+past.length))
      spoken = spoken.slice(0,i) + hide(past) + spoken.slice(i+past.length);
  }
  return [...new Set(spoken.split(/[。！？!?；;，,\n\0]+/u)
    .map(s=>s.trim()).filter(s=>pressureWords.test(s)))].slice(0,6);
}

export function evaluateHeard(event: HeardEvent, subject: AppraisalSubject | SubjectiveSubject, rules?: AppraisalRules): EventAppraisal {
  if (rules === subjectiveAppraisal) {
    if (!("beliefs" in subject)) throw Error("主观评价缺少本人快照");
    return evaluateSubjective(event,subject,speakerText(event.original),event.source === "program" ? evaluateR1(event,{...subject,goals:[]}).evidence : []);
  }
  if (rules === experimentalAppraisal) return evaluateR1(event,subject);
  const {event:id,actor,timeline,at,source} = event;
  const identity = {event:id,actor,timeline,at,source};
  const desirability = Number(event.items.some(x=>support(x.kind))) - Number(event.items.some(x=>x.kind === "criticize"));
  return {...identity,rules:"heard-appraisal.legacy",evidence:event.items.map(x=>({...x,via:"semantic"})),desirability,importance:Math.abs(desirability)};
}

function evaluateR1(event:HeardEvent,subject:AppraisalSubject):R1Appraisal {
  const {event:id,actor,timeline,at,source} = event;
  const identity = {event:id,actor,timeline,at,source};
  const spoken = speakerText(event.original);
  const eligible = personalEvidence(event,spoken);
  const pressureEvidence = directPressure(event,spoken);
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
  return {...identity,rules:experimentalAppraisal,evidence,subject:{...subject,goals:[...subject.goals]},
    desirability,importance:unit(Math.max(warmth,criticism,pressure)+.08*Math.abs(goal)),
    dimensions:{support:warmth,criticism,pressure,goal,conflicting:s && (c || p),threshold}};
}

export function heardImpact(appraisal: EventAppraisal, subject: Pick<AppraisalSubject,"trust"|"ease">,
  scales: {moodScale:number; relationScale:number}) {
  if (appraisal.rules === subjectiveAppraisal) return subjectiveImpact(appraisal,subject.trust,scales);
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
  if (value.rules === subjectiveAppraisal) return subjectiveCue(value);
  const {pressure,conflicting} = value.dimensions;
  if (pressure > 0) return "好像对方想替自己决定；可以不接这一部分，也可以保留自己的选择。";
  if (conflicting) return "好意和责备都听到了，心情有些复杂。";
  if (value.desirability >= .28) return "听了稍微放松一些。";
  if (value.desirability <= -.25) return "听了不太舒服。";
  return undefined;
}
