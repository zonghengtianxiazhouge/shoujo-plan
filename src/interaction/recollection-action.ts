import { json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { ActionWorld } from "../life/actions.ts";
import type { LifePreference } from "../life/decision.ts";
import { location, matches } from "../life/places.ts";
import { MINUTE } from "../life/types.ts";
import type { Action } from "../life/types.ts";
import type { StoryState } from "../story/types.ts";
import type { RecallEpisode } from "./recollection.ts";

export const recallActionNote="r4.ordinary-choice";
export const recallActionEdition="r4-ordinary-choice.v2";
export const recallActionLimit=6;
export const intentionChoiceCeiling=56;
export const recallActionDelta=(source:string,base:number)=>source.startsWith("r3-intent:")?
  Math.min(recallActionLimit,Math.max(0,intentionChoiceCeiling-base)):recallActionLimit;
export type RecallActionPolicy="ordinary-apply"|"ordinary-observe";
export const ordinaryRecall=(value:unknown):value is RecallActionPolicy=>value==="ordinary-apply"||value==="ordinary-observe";

// A memory can change the relative appeal of a discretionary activity, not
// create a need, a transaction, a conversation, or an appointment.
export function voluntaryRecallTarget(d:Action|undefined):boolean {
  return Boolean(d?.auto&&!d.auto.need&&!d.purchase&&!d.transfer&&!d.present&&!d.channels.includes("speech")&&
    d.phases?.some(p=>(p.mood?.joy??0)>0||(p.mood?.ease??0)>0));
}

export function recalledAction(ctx:SimulationContext,w:ActionWorld,story:StoryState,e:RecallEpisode,
  policy:RecallActionPolicy):LifePreference|undefined {
  const here=location(w.person);
  if(!here||w.person.venueHold||Object.values(w.config.attributes.needs).some(n=>
    w.config.attributes.rates[n.attribute]?.enabled!==false&&w.person.attributes[n.attribute]!<=n.urgent))return;
  const previous=e.selected.find(r=>{
    if(!r.action)return false;
    const d=w.config.actions[r.action]!;
    if(!voluntaryRecallTarget(d)||d.place&&!matches(w.config,here,d.place,d.exact))return false;
    const until=w.now+d.minutes*MINUTE;
    return !Object.values(story.active).some(({slot})=>slot&&slot.actors.includes(w.actor)&&w.now<slot.end&&slot.depart<until&&
      (slot.stage!=="soft"||slot.commitment&&story.observations.some(o=>o.observer===w.actor&&o.fact===slot.commitment)));
  });
  if(!previous?.action)return;
  const action=previous.action;
  return {action,delta:policy==="ordinary-apply"?recallActionLimit:0,intentionCeiling:intentionChoiceCeiling,compared(result){
    ctx.note(recallActionNote,json({actor:w.actor,branch:e.scope.branch,episode:e.id,memory:previous.ref,action,place:here,
      at:w.now,policy,wouldAdd:recallActionDelta(result.proposalSource,result.baseScore),...result}));
  }};
}
