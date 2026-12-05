import { json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { ActionWorld } from "../life/actions.ts";
import type { LifePreference } from "../life/decision.ts";
import { location } from "../life/places.ts";
import type { LifePlanning } from "../life/runtime.ts";
import { MINUTE } from "../life/types.ts";
import type { PracticeSample } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { activePracticeTrial,currentEvolution } from "./evolution-ledger.ts";
import { inspectSequenceStart,sequenceLookback,sequenceSources } from "./practice-sequence.ts";
import { recallBranchKey } from "./recollection.ts";

export const practiceChoiceNote="r5.action-trial-comparison";
const choiceDelta=6;

/** The rule can only weigh an existing willing local option. It cannot
 * start an action, spend resources, consume RNG, or grant new knowledge. */
export function practicePreference(ctx:SimulationContext,w:ActionWorld):LifePreference|undefined {
  const branch=ctx.getAttribute(recallBranchKey);
  if(typeof branch!=="string"||w.person.venueHold)return;
  const rule=activePracticeTrial(currentEvolution(ctx.getAttribute,w.actor),branch,w.now);
  if(!rule)return;
  const {method}=rule.expected, m=method.outcome, place=location(w.person);
  if(m?.kind!=="sequence"||!place||Object.values(w.config.attributes.needs).some(n=>
    w.config.attributes.rates[n.attribute]?.enabled!==false&&w.person.attributes[n.attribute]!<=n.urgent))return;
  const story=ctx.getAttribute(STORY) as StoryState, until=w.now+w.config.actions[method.action]!.minutes*MINUTE;
  if(Object.values(story.active).some(({slot})=>slot&&slot.actors.includes(w.actor)&&w.now<slot.end&&slot.depart<until&&
    (slot.stage!=="soft"||slot.commitment&&story.observations.some(o=>o.observer===w.actor&&o.fact===slot.commitment))))return;
  const lot=m.proof.kind==="batch"?w.person.supplies?.held[m.proof.item]?.[0]:undefined;
  const practice:PracticeSample|undefined=m.proof.kind==="batch"&&lot?
    {kind:"batch",item:m.proof.item,until:lot.until,maker:lot.maker??null}:undefined;
  const {preparation}=inspectSequenceStart(ctx.historyBetween(sequenceLookback(m,w.now),w.now,sequenceSources),
    {actor:w.actor,action:method.action,place,...(practice?{practice}:{})},w.now,m);
  if(!preparation)return;
  return {action:method.action,delta:choiceDelta,compared({baseScore,without,selected,serial}){
    ctx.note(practiceChoiceNote,json({actor:w.actor,branch,rule:rule.transactionId,action:method.action,place,preparation,
      at:w.now,delta:choiceDelta,baseScore,without,selected,serial}));
  }};
}

export function withPracticeChoice(planning:LifePlanning):LifePlanning {
  return (ctx,w,finished)=>{
    const plan=planning(ctx,w,finished), preference=practicePreference(ctx,w);
    return preference?{...plan,preference}:plan;
  };
}
