import { json, materialFingerprint, sameJson } from "../core/json.ts";
import type { AttributeReader, SimulationContext } from "../core/registry.ts";
import { localRevisionTags,localSocialArranged,localSocialPrefix,localSocialRebookingRules,STORY } from "../story/runtime.ts";
import type { AppointmentRevision } from "../story/runtime.ts";
import type { Observation,StoryState } from "../story/types.ts";
import { lifeActor } from "../life/runtime.ts";
import type { LifeConfig } from "../life/types.ts";
import type { Frame, InteractionOptions, InteractionState } from "./types.ts";
import type { AppraisalBelief, BeliefWeight } from "./subjective-appraisal.ts";
import { currentEvolution,currentPersonaRevision } from "./evolution-ledger.ts";
import type { PersonaRevision } from "./evolution-ledger.ts";
import { personaEvolutionTarget } from "./persona-evolution.ts";
import { knownSpokenAdjustment } from "./appointment-notice.ts";

export const dossierEdition = "r-series-dossier.v1";
export const dossierBindingNote = "r-series.dossier-bound";
export type PersonaOutlet = "dialogue" | "proactive_social" | "diary" | "reflection" | "planning";
export type RelationRule = Readonly<{ peer:string; text:string }>;
type Canon = Readonly<{
  version:string;
  knownIdentity:string;
  peers:readonly RelationRule[];
  experiences?:Readonly<Record<string,RelationRule>>;
  appraisalBeliefs?:readonly AppraisalBelief[];
  narrative?:Readonly<{
    template:string;
    birthMonth:number; birthDate:number; startAge:number;
    beliefs:Readonly<Record<string,string>>;
    beliefWeight?:BeliefWeight;
    selectBelief:(read:AttributeReader)=>string;
  }>;
}>;
export type PersonaCatalog = Readonly<Record<string,Canon>>;
type Claim = { peer:string; text:string; origin:"author"|"experienced"; ref:string };
type Commitment = { key:string; start:number; place:string; action:string; phase:"待赴约" | "在途中" | "进行中" };
export type FrozenDossier = {
  actor:string; lineage:string; at:number; observationCursor:number; memoryCursor:number;
  authorVersion:string; beliefVersion:string|null;
  relations:Claim[]; commitments:Commitment[];
  growth?:PersonaRevision[];
};
const isRevisedAppointment=(key:string)=>key.startsWith(localSocialPrefix)&&key.endsWith("-v2");
const isLocalBooking=(life:LifeConfig,key:string)=>life.id.endsWith(localSocialRebookingRules)&&key.startsWith(localSocialPrefix);
function receivedRevision(story:StoryState,source:readonly Observation[],chain:string) {
  const heard=source.find(o=>o.chain===chain && o.tag===localRevisionTags.revised && o.channel==="notified");
  const fact=heard?.fact?story.facts[Number(heard.fact.slice(2))]:undefined;
  const revision=(fact?.data as {revision?:AppointmentRevision}|null|undefined)?.revision;
  return fact?.kind==="accept"&&fact.tag===localRevisionTags.revised&&fact.actors.includes(heard!.observer)&&revision?
    {fact,revision}:undefined;
}
function receivedLocalBooking(story:StoryState,source:readonly Observation[],chain:string) {
  const heard=source.find(o=>o.chain===chain&&o.tag===localSocialArranged&&o.channel==="notified");
  const fact=heard?.fact?story.facts[Number(heard.fact.slice(2))]:undefined;
  if(fact?.kind!=="accept"||fact.chain!==chain||fact.tag!==localSocialArranged||!fact.actors.includes(heard!.observer))return;
  const offer=fact.causes.map(c=>story.facts[Number(c.id.slice(2))]).find(f=>f?.chain===chain&&f.tag==="choice-presented");
  const start=(offer?.data as {proposedSlot?:number}|null|undefined)?.proposedSlot;
  if(typeof start==="number"&&Number.isSafeInteger(start))return {fact,start};
}

/** Statements come from the actor's own observation rows or the actor-known
 * author catalog. The presence of a fact elsewhere does not grant access. */
export function freezeDossier(life:LifeConfig, config:InteractionOptions, ctx:SimulationContext,
  s:InteractionState, actor:string, owner:string):FrozenDossier {
  const canon=config.personaDossiers![actor]!;
  const story=ctx.getAttribute(STORY) as StoryState;
  const own=story.observations.filter(o=>o.observer===actor && o.at<=ctx.nowMs);
  const relations:Claim[]=canon.peers.map((r,i)=>({...r,origin:"author",ref:`peer-${i}`}));
  const latest=new Map<string,Claim>();
  for (const [i,o] of own.entries()) {
    const rule=canon.experiences?.[o.tag];
    if (o.channel!=="experienced" || !rule || !o.fact) continue;
    const fact=story.facts[Number(o.fact.slice(2))];
    if (!fact?.actors.includes(actor) || !fact.actors.includes(rule.peer)) continue;
    latest.set(rule.peer,{...rule,origin:"experienced",ref:`k-${i}`});
  }
  relations.push(...latest.values());
  const commitments:Commitment[]=[];
  const accepted=new Set(Object.values(s.turns).flatMap(t=>t.actor===actor && t.receipt?.chain && t.receipt.at<=ctx.nowMs ? [t.receipt.chain] : []));
  const delivered=new Map(Object.values(s.turns).flatMap(t=>t.actor===actor && t.intentDelivery?.terms && t.reply &&
    t.reply.at<=ctx.nowMs ? [[t.intentDelivery.terms.chain,t.intentDelivery.terms] as const] : []));
  for (const chain of Object.values(story.active)) {
    const slot=chain.slot;
    if (!slot?.actors.includes(actor)) continue;
    const word=delivered.get(chain.id);
    const wordUpdate=word&&knownSpokenAdjustment(story,own,word,actor);
    const changed=isRevisedAppointment(chain.id),revision=changed?receivedRevision(story,own,chain.id):undefined;
    const local=!changed&&isLocalBooking(life,chain.id), booking=local?receivedLocalBooking(story,own,chain.id):undefined;
    // A reschedule not yet acknowledged by this person is not a new known date.
    const known=changed ? revision&&slot.commitment===revision.fact.id&&slot.start===revision.revision.start&&slot.place===revision.fact.place :
      local ? booking&&slot.commitment===booking.fact.id&&slot.start===booking.start&&slot.place===booking.fact.place :
      word ? slot.commitment===word.fact && (slot.start===(wordUpdate?.start??word.start) || !wordUpdate&&slot.stage==="actual") :
      accepted.has(chain.id) && story.facts.some(f=>f.chain===chain.id && f.kind==="accept" && f.actors.includes(actor));
    if(!known) continue;
    const travelling=slot.stage==="travel"&&(!revision&&!booking||lifeActor(ctx,actor).active.some(r=>r.origin===chain.id&&r.route));
    commitments.push({key:chain.id,start:slot.start,place:life.places[slot.place]!.label,action:life.actions[slot.action]!.label,
      phase:slot.stage==="actual"?"进行中":travelling?"在途中":"待赴约"});
  }
  const frozen:FrozenDossier={actor,lineage:s.timeline,at:ctx.nowMs,observationCursor:story.nextObservation,memoryCursor:s.memories[actor]!.length,
    authorVersion:canon.version,beliefVersion:canon.narrative?.selectBelief(ctx.getAttribute)??null,relations,commitments,
    ...(config.personaGrowth?{growth:currentPersonaRevision(currentEvolution(ctx.getAttribute,actor))}:{})};
  ctx.note(dossierBindingNote,{owner,hash:materialFingerprint(frozen)});
  return frozen;
}

export function dossierGrowthVersion(bound:FrozenDossier) {
  return bound.growth&&JSON.stringify([bound.authorVersion,bound.beliefVersion,...bound.growth.map(r=>r.transaction)]);
}

export function personaTaskView(config:InteractionOptions, frame:Frame, profile:readonly string[],
  evidence:readonly {ref:string;text:string}[], outlet:PersonaOutlet, since:number) {
  const bound=frame.dossier!;
  const canon=config.personaDossiers![bound.actor]!;
  const goals=profile[15]!.slice("个人目标：".length).split("；").filter(Boolean);
  const situation={time:profile.at(-1)!,place:profile[9]!,action:profile[10]!,body:profile[5]!,comfort:profile[6]!,mood:profile[7]!,
    relationshipWithVoice:profile[8]!,goals};
  const n=canon.narrative;
  const relationText=bound.relations.map(r=>`${config.cards?.[r.peer]?.name??r.peer}：${r.text}`).join("\n");
  const pending=bound.commitments.map(c=>`${new Date(c.start).toISOString().slice(0,16)}，${c.place}，${c.action}（${c.phase}）`).join("\n");
  const sinceDate=new Date(since), at=new Date(bound.at);
  const birthday=(d:Date)=>n && Number(d.getTime()>=Date.UTC(d.getUTCFullYear(),n.birthMonth-1,n.birthDate));
  const currentAge=n && n.startAge+at.getUTCFullYear()-sinceDate.getUTCFullYear()+birthday(at)!-birthday(sinceDate)!;
  const where=situation.place==="正在路上"?situation.place:`在${situation.place}`;
  const nowText=`## 05. 此刻的你\n\n${situation.time}。你${where}；${situation.action}。${situation.body}，${situation.comfort}，${situation.mood}。`+
    (goals.length?`\n眼下自己的目标：${goals.join("；")}。`:"")+(pending?`\n已排定的本人事项：\n${pending}`:"");
  const author=n ? n.template.replace(/\{\{(age|relationships|now|helpBelief|exactQuote)\}\}/gu,(_slot,key:string)=>({
    age:String(currentAge),relationships:`## 04. 你与其他人的关系\n\n${relationText}\n${situation.relationshipWithVoice}`,
    now:nowText,helpBelief:n.beliefs[bound.beliefVersion!]!,
    // There is no exact private source in the current world catalog. A recall
    // or player repeating a string is not authority to open this slot.
    exactQuote:"",
  })[key]!) : canon.knownIdentity;
  const growth=bound.growth?.map(({slot})=>{
    const rule=personaEvolutionTarget(config.personaGrowth,bound.actor,slot)!;
    return {domain:rule.domain,text:rule.text};
  });
  const growthVersion=dossierGrowthVersion(bound);
  const source={actor:bound.actor,lineage:bound.lineage,cutoff:bound.at,observationCursor:bound.observationCursor,
    author:bound.authorVersion,belief:bound.beliefVersion,compiler:dossierEdition,
    relations:bound.relations.map(({ref,origin})=>({ref,origin})), evidence:evidence.map(x=>x.ref),...(growthVersion?{growthVersion}:{})};
  const projection={outlet,source,situation,relations:bound.relations,commitments:bound.commitments,...(growth?.length?{growth}:{})};
  return { ...projection,author,form:n?"natural":"structured",viewHash:materialFingerprint({projection,author,evidence}) };
}

export function validDossier(life:LifeConfig,config:InteractionOptions, s:InteractionState, story:StoryState,
  frozen:FrozenDossier|undefined, actor:string, at:number) {
  if (!config.personaDossiers) return frozen===undefined;
  const canon=config.personaDossiers[actor]!;
  if (!frozen || frozen.actor!==actor || frozen.lineage!==s.timeline || frozen.at!==at || frozen.authorVersion!==canon.version ||
      !Number.isSafeInteger(frozen.observationCursor) || frozen.observationCursor<0 || frozen.observationCursor>story.nextObservation ||
      !Number.isSafeInteger(frozen.memoryCursor) || frozen.memoryCursor<0 || frozen.memoryCursor>s.memories[actor]!.length ||
      !(canon.narrative ? frozen.beliefVersion && Object.hasOwn(canon.narrative.beliefs,frozen.beliefVersion) : frozen.beliefVersion===null) ||
      !Array.isArray(frozen.relations) || !Array.isArray(frozen.commitments)) return false;
  if(config.personaGrowth?(!Array.isArray(frozen.growth)||frozen.growth.some(r=>!r||typeof r.transaction!=="string"||
    !personaEvolutionTarget(config.personaGrowth,actor,r.slot))):frozen.growth!==undefined)return false;
  const own=story.observations.filter(o=>o.observer===actor && o.at<=at && o.order<frozen.observationCursor);
  const authorRows=canon.peers.map((r,i)=>({...r,ref:`peer-${i}`,origin:"author"}));
  return frozen.commitments.every(c=>{
    const revised=isRevisedAppointment(c.key);
    if(c.key.startsWith("offer-")){
      const t=s.turns[c.key.slice(6)], terms=t?.intentDelivery?.terms;
      const moved=terms&&t.actor===actor&&t.reply&&t.reply.at<=at?knownSpokenAdjustment(story,own,terms,actor):undefined;
      if(moved)return c.start===moved.start&&c.place===life.places[terms!.place]?.label&&c.action===life.actions[terms!.action]?.label;
    }
    if(!revised&&!isLocalBooking(life,c.key))return true;
    const change=revised?receivedRevision(story,own,c.key):undefined;
    const receipt=change?{fact:change.fact,start:change.revision.start}:revised?undefined:receivedLocalBooking(story,own,c.key);
    const chain=story.active[c.key]??story.archive[c.key];
    const offer=chain&&story.definitions[chain.definition+"@"+chain.version]?.nodes.invite?.offer;
    return receipt&&offer?.actors.includes(actor)&&c.start===receipt.start&&
      c.place===life.places[receipt.fact.place??""]?.label&&c.action===life.actions[offer.action]?.label;
  }) && sameJson(json(frozen.relations.filter(r=>r.origin==="author")),json(authorRows)) &&
    frozen.relations.filter(r=>r.origin!=="author").every(r=>{
      const o=own[Number(r.ref.slice(2))];
      const rule=o && canon.experiences?.[o.tag];
      const fact=o?.fact && story.facts[Number(o.fact.slice(2))];
      return r.origin==="experienced" && o?.channel==="experienced" && rule?.peer===r.peer && rule.text===r.text &&
        fact && fact.actors.includes(actor) && fact.actors.includes(r.peer);
    });
}
