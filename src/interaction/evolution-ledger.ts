import type { AttributeReader } from "../core/registry.ts";
import type { Interval } from "../life/types.ts";
import type { evaluatePractice,PracticeCut,PracticeMethod } from "./practice-candidate.ts";
import type { MeasureLabel } from "./practice-measure.ts";
import type { ClosingEvidence } from "./practice-prediction.ts";

export const evolutionEdition="r6-evolution.v1";
export const personaGrowthEdition="r6-persona-evolution.v1";
export const practiceTrialEdition="r5-practice-action-trial.v2";
export const evolutionCommand="r6.evolve";
export const evolutionNote="r6.evolution-decision";
export const evolutionStateKey=(actor:string)=>"r6.evolution."+actor;
export type EvolutionOperation="propose"|"shadow"|"narrow"|"activate"|"withdraw";
export type EvolutionRequest=Readonly<{op:EvolutionOperation;actor:string;target:string;baseRevision:number}>;
export type EvolutionEnvelope=Readonly<{
  policyVersion:typeof evolutionEdition; engineRuleset:string; lineage:string; actor:string; branch:string;
  transactionId:string; proposalId:string; parent:string|null; baseDossierVersion:string; baseRevision:number;
  revision:number; effectiveAt:number; expiresAt:number; approval:"program"; scope:PracticeCut;
}>;
type PracticeCandidate=NonNullable<ReturnType<typeof evaluatePractice>["candidate"]>;
export type TrialEvidence=Readonly<{root:string;at:number;episode:string}>;
export type PracticeEvolutionDecision=EvolutionEnvelope&Readonly<{
  target:{domain:"practice";id:string};status:"candidate"|"shadow"|"active"|"quarantined"|"revoked";
  expected:{measure:MeasureLabel;method:PracticeMethod;nearActions:readonly string[];announcedHours?:readonly Interval[]};
  evidence:PracticeCandidate["evidence"];counterEvidence?:NonNullable<PracticeCandidate["counterEvidence"]>;amendment?:ClosingEvidence;
  activation?:Readonly<{shadow:string;supports:readonly TrialEvidence[];near:TrialEvidence}>;
  isolation?:readonly [TrialEvidence,TrialEvidence];
}>;
type PersonaDomain="habit"|"relationship";
export type PersonaEvidence=Readonly<{root:string;at:number;place?:string;forecast?:string}>;
export type PersonaEvolutionDecision=EvolutionEnvelope&Readonly<{
  target:{domain:PersonaDomain;id:string};status:"candidate"|"shadow"|"active"|"revoked";
  dependence:{target:string;revision:string};evidence:readonly PersonaEvidence[];
  activation?:{at:number;shadow:string;supports:readonly PersonaEvidence[];near:PersonaEvidence};
  counterEvidence?:readonly PersonaEvidence[];
}>;
export type EvolutionDecision=PracticeEvolutionDecision|PersonaEvolutionDecision;
export type EvolutionDecisions=Record<string,EvolutionDecision>;
export type PersonaRevision=Readonly<{slot:string;transaction:string}>;
export const isPracticeEvolution=(d:EvolutionDecision|undefined):d is PracticeEvolutionDecision=>d?.target?.domain==="practice";
export const isPersonaEvolution=(d:EvolutionDecision|undefined):d is PersonaEvolutionDecision=>d?.target?.domain==="habit"||d?.target?.domain==="relationship";
export const currentEvolution=(read:AttributeReader,actor:string):Readonly<EvolutionDecisions>=>read(evolutionStateKey(actor)) as unknown as EvolutionDecisions;
export const activePracticeTrial=(own:Readonly<EvolutionDecisions>,branch:string,at:number)=>Object.values(own).filter(isPracticeEvolution)
  .find(d=>d.status==="active"&&d.branch===branch&&d.effectiveAt<=at&&at<d.expiresAt);

/** Only active scoped edits are compiled. The state is reconstructed from
 * this branch's own prefix; an inherited active revision is not a sibling's
 * proposal. Replacing/withdrawing its pinned source stops the derived edit. */
export function currentPersonaRevision(own:Readonly<EvolutionDecisions>):PersonaRevision[] {
  return Object.values(own).flatMap(d=>{
    if(!isPersonaEvolution(d)||d.status!=="active")return [];
    const prior=own[d.dependence.target];
    return isPracticeEvolution(prior)&&(prior.status==="shadow"&&prior.transactionId===d.dependence.revision||
      prior.status==="active"&&prior.activation?.shadow===d.dependence.revision)?
      [{slot:d.target.id,transaction:d.transactionId}]:[];
  }).sort((a,b)=>a.slot<b.slot?-1:a.slot>b.slot?1:0);
}
