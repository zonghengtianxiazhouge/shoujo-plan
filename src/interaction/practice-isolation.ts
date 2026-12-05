import { json } from "../core/json.ts";
import type { HistoryEntry } from "../core/world.ts";
import { terminalAction } from "../life/types.ts";
import type { ActionResultView,Fact } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { activePracticeTrial,currentEvolution,evolutionNote,evolutionStateKey } from "./evolution-ledger.ts";
import type { PracticeEvolutionDecision,TrialEvidence } from "./evolution-ledger.ts";
import { practiceRoot } from "./practice-candidate.ts";
import type { PracticeCut } from "./practice-candidate.ts";
import { measuredPracticeShadows,practiceResultSources } from "./practice-shadow.ts";
import { recallBranchKey } from "./recollection.ts";
import { STATE } from "./state.ts";
import type { InteractionState } from "./types.ts";

export const isTrialTerminal=(trial:PracticeEvolutionDecision,action:Readonly<Fact>)=>
  trial.expected.method.action===action.action&&!action.route&&terminalAction(action);

/** Only terminal receipts settle the streak, in journal order. A different
 * version, excluded start, missing measure, or repeated preparation is not
 * an independent contradiction. A real support resets the streak. */
export function isolationPair(trial:PracticeEvolutionDecision,trigger:Readonly<Fact>,rows:readonly HistoryEntry[],story:StoryState,at:number):
    readonly [TrialEvidence,TrialEvidence]|undefined {
  const scored=measuredPracticeShadows(rows,story,at,story.nextObservation).records;
  const expected=new Map(scored.filter(({forecast:p})=>p.ruleRevision===trial.transactionId&&p.branch===trial.branch&&p.actor===trial.actor)
    .map(r=>[r.forecast.root,r]));
  const seen=new Set<string>();
  let first:TrialEvidence|undefined;
  for(const row of rows){
    if(row.kind!=="note"||row.id!=="life.action")continue;
    const fact=row.payload as Fact;
    if(fact.actor!==trial.actor||!isTrialTerminal(trial,fact))continue;
    const root=practiceRoot(fact), r=expected.get(root), p=r?.forecast;
    if(!r||!p?.predictedBefore||!p.preparation||r.outcomeAfter?.at!==row.atMs||
      (r.result!=="supports"&&r.result!=="counterexample")||seen.has(p.preparation.root))continue;
    seen.add(p.preparation.root);
    if(r.result==="supports"){first=undefined;continue;}
    const next={root:p.preparation.root,at:row.atMs,episode:p.episodeId};
    if(first&&root===practiceRoot(trigger))return [first,next];
    first=next;
  }
}

export function isolatePractice(trial:PracticeEvolutionDecision,scope:PracticeCut,isolation:NonNullable<PracticeEvolutionDecision["isolation"]>):PracticeEvolutionDecision {
  const revision=trial.revision+1;
  return {...trial,status:"quarantined",transactionId:JSON.stringify([trial.branch,trial.lineage,trial.actor,trial.target.id,revision]),
    parent:trial.transactionId,baseRevision:trial.revision,revision,scope,effectiveAt:scope.at,isolation};
}

/** Called within the original life settlement, after its terminal receipt.
 * No new timer, RNG draw or action. A same-instant next decision sees the
 * quarantined version; the just-settled action and its effects stay put. */
export function settleTrialOutcome(ctx:ActionResultView,fact:Readonly<Fact>) {
  const branch=ctx.getAttribute(recallBranchKey);
  if(typeof branch!=="string")return;
  const own=currentEvolution(ctx.getAttribute,fact.actor), trial=activePracticeTrial(own,branch,ctx.nowMs);
  if(!trial||!isTrialTerminal(trial,fact))return;
  const story=ctx.getAttribute(STORY) as StoryState;
  const pair=isolationPair(trial,fact,ctx.historyBetween(trial.effectiveAt,ctx.nowMs,practiceResultSources),story,ctx.nowMs);
  if(!pair)return;
  const scope={actor:fact.actor,branch,at:ctx.nowMs,journalCursor:ctx.journalCursor,
    memoryCursor:(ctx.getAttribute(STATE) as InteractionState).memories[fact.actor]!.length,observationCursor:story.nextObservation};
  const next=isolatePractice(trial,scope,pair);
  ctx.setAttribute(evolutionStateKey(fact.actor),json({...own,[trial.target.id]:next}));
  ctx.note(evolutionNote,json(next));
}
