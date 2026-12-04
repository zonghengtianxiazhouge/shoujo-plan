import { json, sameJson } from "../core/json.ts";
import type { AttributeReader, SimulationContext } from "../core/registry.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import type { LifeConfig } from "../life/types.ts";
import type { Frame, InteractionOptions, InteractionState } from "./types.ts";

export const dossierEdition = "r-series-dossier.v1";
export const dossierBindingNote = "r-series.dossier-bound";
export type PersonaOutlet = "dialogue" | "proactive_social" | "diary" | "reflection";
export type RelationRule = Readonly<{ peer:string; text:string }>;
type Canon = Readonly<{
  version:string;
  knownIdentity:string;
  peers:readonly RelationRule[];
  experiences?:Readonly<Record<string,RelationRule>>;
  narrative?:Readonly<{
    template:string;
    birthMonth:number; birthDate:number; startAge:number;
    beliefs:Readonly<Record<string,string>>;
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
};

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
  for (const chain of Object.values(story.active)) {
    const slot=chain.slot;
    if (!slot?.actors.includes(actor) || !accepted.has(chain.id) || !story.facts.some(f=>f.chain===chain.id && f.kind==="accept" && f.actors.includes(actor))) continue;
    commitments.push({key:chain.id,start:slot.start,place:life.places[slot.place]!.label,action:life.actions[slot.action]!.label,
      phase:slot.stage==="actual"?"进行中":slot.stage==="travel"?"在途中":"待赴约"});
  }
  const frozen:FrozenDossier={actor,lineage:s.timeline,at:ctx.nowMs,observationCursor:story.nextObservation,memoryCursor:s.memories[actor]!.length,
    authorVersion:canon.version,beliefVersion:canon.narrative?.selectBelief(ctx.getAttribute)??null,relations,commitments};
  ctx.note(dossierBindingNote,{owner,hash:materialFingerprint(frozen)});
  return frozen;
}

export function materialFingerprint(value:unknown) {
  // Identity for audit/diff only: permissions and commits do not trust a hash.
  let h=0xcbf29ce484222325n;
  for (const symbol of JSON.stringify(value)) h=BigInt.asUintN(64,(h^BigInt(symbol.codePointAt(0)!))*0x100000001b3n);
  return h.toString(16).padStart(16,"0");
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
  const source={actor:bound.actor,lineage:bound.lineage,cutoff:bound.at,observationCursor:bound.observationCursor,
    author:bound.authorVersion,belief:bound.beliefVersion,compiler:dossierEdition,
    relations:bound.relations.map(({ref,origin})=>({ref,origin})), evidence:evidence.map(x=>x.ref)};
  const projection={outlet,source,situation,relations:bound.relations,commitments:bound.commitments};
  return { ...projection,author,form:n?"natural":"structured",viewHash:materialFingerprint({projection,author,evidence}) };
}

export function validDossier(config:InteractionOptions, s:InteractionState, story:StoryState,
  frozen:FrozenDossier|undefined, actor:string, at:number) {
  if (!config.personaDossiers) return frozen===undefined;
  const canon=config.personaDossiers[actor]!;
  if (!frozen || frozen.actor!==actor || frozen.lineage!==s.timeline || frozen.at!==at || frozen.authorVersion!==canon.version ||
      !Number.isSafeInteger(frozen.observationCursor) || frozen.observationCursor<0 || frozen.observationCursor>story.nextObservation ||
      !Number.isSafeInteger(frozen.memoryCursor) || frozen.memoryCursor<0 || frozen.memoryCursor>s.memories[actor]!.length ||
      !(canon.narrative ? frozen.beliefVersion && Object.hasOwn(canon.narrative.beliefs,frozen.beliefVersion) : frozen.beliefVersion===null) ||
      !Array.isArray(frozen.relations) || !Array.isArray(frozen.commitments)) return false;
  const own=story.observations.filter(o=>o.observer===actor && o.at<=at && o.order<frozen.observationCursor);
  const authorRows=canon.peers.map((r,i)=>({...r,ref:`peer-${i}`,origin:"author"}));
  return sameJson(json(frozen.relations.filter(r=>r.origin==="author")),json(authorRows)) &&
    frozen.relations.filter(r=>r.origin!=="author").every(r=>{
      const o=own[Number(r.ref.slice(2))];
      const rule=o && canon.experiences?.[o.tag];
      const fact=o?.fact && story.facts[Number(o.fact.slice(2))];
      return r.origin==="experienced" && o?.channel==="experienced" && rule?.peer===r.peer && rule.text===r.text &&
        fact && fact.actors.includes(actor) && fact.actors.includes(r.peer);
    });
}
