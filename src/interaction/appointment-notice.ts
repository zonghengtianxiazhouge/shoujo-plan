import type { Json } from "../core/json.ts";
import { observe } from "../story/ledger.ts";
import type { NarrativeFact, Observation, StoryState } from "../story/types.ts";
import type { OfferTerms } from "./intention.ts";
import type { InteractionState } from "./types.ts";

export const spokenAppointmentNotice="spoken-appointment-adjusted";
type Adjustment={old:number;start:number;reason:string;recipient?:string};
const record=(f:NarrativeFact)=>f.data as Adjustment|null;
const worldFact=(story:StoryState,id:string|null)=>id?story.facts[Number(id.slice(2))]:undefined;
const turnFor=(s:InteractionState,chain:string|null)=>chain?.startsWith("offer-")?s.turns[chain.slice(6)]:undefined;

function moved(f:NarrativeFact,terms:OfferTerms,actor:string){
  const d=record(f);
  return f.tag==="appointment-adjusted"&&f.kind==="revised"&&f.chain===terms.chain&&f.place===terms.place&&
    f.actors.length===1&&f.actors[0]===actor&&d?.old===terms.start&&Number.isSafeInteger(d.start)&&
    d.start>d.old&&d.start>f.at?d:undefined;
}

/** A program calendar update is delivered to this appointment's sole,
 * previously consenting participant. No other actor acquires the notice. */
export function notifySpokenAdjustment(s:InteractionState,story:StoryState,f:NarrativeFact){
  const t=turnFor(s,f.chain), terms=t?.intentDelivery?.terms, slot=f.chain?story.active[f.chain]?.slot:undefined;
  if(!t?.reply||!terms||t.reply.at>f.at||!slot)return;
  const d=moved(f,terms,t.actor);
  if(!d||slot.stage!=="soft"||slot.changes!==1||slot.commitment!==terms.fact||slot.start!==d.start||
    slot.action!==terms.action||slot.place!==terms.place||slot.actors.length!==1||slot.actors[0]!==t.actor)return;
  f.data={...d,recipient:t.actor} as Json;
  return observe(story,f,{actor:t.actor,tag:spokenAppointmentNotice,channel:"notified"});
}

export function knownSpokenAdjustment(story:StoryState,own:readonly Observation[],terms:OfferTerms,actor:string){
  const heard=own.find(o=>o.chain===terms.chain&&o.tag===spokenAppointmentNotice&&o.observer===actor&&o.channel==="notified");
  const f=heard&&worldFact(story,heard.fact);
  return f&&f.at===heard!.at&&record(f)?.recipient===actor?moved(f,terms,actor):undefined;
}

const formatted=(n:number)=>new Date(n).toISOString().slice(0,16).replace("T"," ");
export function claimLabel(story:StoryState,o:Observation,labels:Readonly<Record<string,string>>){
  if(o.tag===spokenAppointmentNotice){
    let root=o;
    while(root.source)root=story.observations[Number(root.source.slice(2))]!;
    const f=worldFact(story,root.fact);
    const info=f&&record(f);
    if(info?.recipient===root.observer)
      return "原约 "+formatted(info.old)+" 已改到 "+formatted(info.start)+"，通知时尚未执行。";
  }
  return labels[o.tag]??o.tag;
}

/** Prior saves have no recipient marker and are not retroactively notified.
 * A recorded new delivery and its observation must both be present. */
export function assertSpokenAdjustmentNotices(story:StoryState,s:InteractionState){
  const actual=new Map<string,Observation>();
  const bad=()=>{throw Error("改期通知与已送达的本人约定不一致");};
  for(const o of story.observations)if(o.tag===spokenAppointmentNotice&&o.channel!=="told"){
    if(o.channel!=="notified"||!o.fact||actual.has(o.fact))bad();
    actual.set(o.fact!,o);
  }
  for(const f of story.facts)if(f.tag==="appointment-adjusted"){
    const person=record(f)?.recipient, sent=actual.get(f.id);
    if(person===undefined&&!sent)continue;
    const t=turnFor(s,f.chain),terms=t?.intentDelivery?.terms;
    if(!t||!terms||!t.reply||t.reply.at>f.at||person!==t.actor||!moved(f,terms,t.actor)||
      sent?.observer!==t.actor||sent.at!==f.at||sent.chain!==f.chain)bad();
    actual.delete(f.id);
  }
  if(actual.size)bad();
}
