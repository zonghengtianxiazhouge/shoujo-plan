import type { SimulationEngine } from "../core/engine.ts";
import { json, sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { approvedOffer, DELIVER_INTENTION, historicalOffers, intakeIntentionProof, intentionAdmission, intentionDraft, intentionEffect, intentionUnderstood,
  IntentRejected, licensedOffers, managedIntention, offeredTerms, STAGE_OFFER } from "../interaction/intention.ts";
import type { IntentDelivery, OfferOption, OfferTerms, OfferWindow } from "../interaction/intention.ts";
import { command } from "../interaction/runtime.ts";
import { interactionView, STATE } from "../interaction/state.ts";
import type { InteractionOptions, InteractionState, Mode } from "../interaction/types.ts";
import type { LifeConfig } from "../life/types.ts";
import { readRuntimeCache, writeRuntimeCache } from "../storage/schemas.ts";
import type { TimelineOrigin } from "../storage/timeline.ts";
import { STORY, storyView } from "../story/runtime.ts";
import { row } from "../story/schema.ts";
import type { StoryState } from "../story/types.ts";
import { commitRSeries, RECEIPT } from "./r-series-commit.ts";
import type { BoundTicket, Checkpoint, Receipt } from "./r-series-commit.ts";
import { assertSpokenAdjustmentNotices } from "../interaction/appointment-notice.ts";

type Restore=(snapshot:EngineSnapshot)=>SimulationEngine;
export type BoundIntention=Readonly<{
  checkpoint:string;
  ticket:BoundTicket;
  work:Readonly<{id:string; attempt:number; timeline:string}>;
  heard:string|null;
  offers:readonly OfferOption[];
  refs:readonly string[];
}>;

// The caller supplies the claimed turn from the running player's session.
// Neither an old/stale worker nor a response can choose the branch or actor.
export function bindIntention(store:Checkpoint,active:SimulationEngine,life:LifeConfig,config:InteractionOptions,
  owner:string, attempt:number):BoundIntention {
  const checkpoint=store.read();
  if(checkpoint===null) throw new IntentRejected("stale");
  return bindCheckpoint(checkpoint,active,life,config,owner,attempt);
}

// Inspect current availability while the world is running; this string is
// deliberately not persisted and cannot be used to publish the draft.
export function bindIntentionPreview(active:SimulationEngine,timeline:TimelineOrigin,life:LifeConfig,
  config:InteractionOptions,owner:string,attempt:number) {
  const checkpoint=writeRuntimeCache({checkpointWallMs:0,timeline,snapshot:active.snapshot()});
  return bindCheckpoint(checkpoint,active,life,config,owner,attempt);
}

function bindCheckpoint(checkpoint:string,active:SimulationEngine,life:LifeConfig,config:InteractionOptions,
  owner:string,attempt:number):BoundIntention {
  const saved=readRuntimeCache(checkpoint),s=interactionView(active),t=s.turns[owner],job=s.jobs["v-"+owner];
  if(!saved.timeline || !sameJson(json(saved.snapshot),json(active.snapshot())) || !managedIntention(config,t) || !job ||
      job.actor!==t.actor || job.status!=="running" || job.attempt!==attempt || job.until===null || active.nowMs>=job.until)
    throw new IntentRejected("stale");
  return {checkpoint,ticket:{identity:{branchId:saved.timeline.id,actorId:t.actor,sourceId:owner,effect:intentionEffect},
    attemptId:`${job.id}-${attempt}`,expiresAt:job.until,basedOn:{virtualTime:active.nowMs,journalCursor:active.historySize}},
    work:{id:job.id,timeline:s.timeline,attempt},heard:intentionUnderstood(t),
    offers:licensedOffers(life,config,t),refs:job.refs};
}

function stageTerms(engine:SimulationEngine,bound:BoundIntention,offer:OfferOption|undefined):OfferTerms|null {
  if(!offer) return null;
  command(engine,STAGE_OFFER,{...bound.work,offerRef:offer.ref});
  return offeredTerms(storyView(engine),interactionView(engine).turns[bound.ticket.identity.sourceId]!,offer);
}

export function previewIntention(restore:Restore,bound:BoundIntention,raw:Json) {
  const draft=intentionDraft(raw,bound.offers,bound.refs);
  const offer=approvedOffer(bound.offers,draft.intention);
  const terms=offer?stageTerms(restore(readRuntimeCache(bound.checkpoint).snapshot),bound,offer):null;
  return {draft,terms};
}

/** A calendar preview uses exactly the normal P3 choices on a disposable
 * snapshot. No preview fact, consent, slot or action can enter the live world. */
export function previewOfferWindows(restore:Restore,bound:BoundIntention):OfferWindow[] {
  if(!bound.offers.length)return [];
  const snapshot=readRuntimeCache(bound.checkpoint).snapshot;
  return bound.offers.flatMap(offer=>{
    try {
      const terms=stageTerms(restore(snapshot),bound,offer)!;
      return [{ref:offer.ref,start:terms.start,end:terms.end}];
    } catch(error) {
      // No publishable window was found at this instant; that is not a
      // refusal that the caller may send or attribute to the character.
      if(error instanceof IntentRejected&&(error.reason==="unwilling"||error.reason==="infeasible"))return [];
      throw error;
    }
  });
}

export function commitIntention(store:Checkpoint,restore:Restore,bound:BoundIntention,preview:ReturnType<typeof previewIntention>,
  checked:Json,mode:Mode,checkpointWallMs:number) {
  const {draft,terms}=preview,verdict=intakeIntentionProof(checked,draft,bound.offers,bound.heard);
  return commitRSeries(store,restore,bound.ticket,json({draft,terms,verdict,mode,admission:intentionAdmission}),checkpointWallMs,staged=>{
    if(store.read()!==bound.checkpoint) throw new IntentRejected("stale");
    const stagedTerms=stageTerms(staged,bound,approvedOffer(bound.offers,draft.intention));
    if(!sameJson(json(stagedTerms),json(terms))) throw new IntentRejected("stale");
    const work={...bound.work,op:"result",task:"express",mode,value:draft.voice??{silence:true}};
    command(staged,DELIVER_INTENTION,json({work,intention:draft.intention,terms,admission:intentionAdmission}));
    const t=interactionView(staged).turns[bound.ticket.identity.sourceId]!;
    return json({delivery:t.intentDelivery,reply:t.reply,...(t.silence?{silence:t.silence}:{})});
  });
}

export function assertDurableIntention(snapshot:EngineSnapshot,config:InteractionOptions,life:LifeConfig) {
  const s=snapshot.world.attributes[STATE] as InteractionState, story=snapshot.world.attributes[STORY] as StoryState;
  const settled=new Map<string,{receipt:Receipt; actor:string}>();
  const delivered=new Map<string,{at:number;data:ReturnType<typeof row>}>();
  const staged=new Map<string,{at:number;ref:Json|undefined}>();
  const invalid=():never=>{throw Error("交流存档无效：自由对白、排程与耐久收据不一致");};
  for(const h of snapshot.journal) {
    if(h.kind==="note" && h.id===RECEIPT) {
      const receipt=h.payload as Receipt;
      const key=JSON.parse(receipt.key) as [string,string,string,string];
      if(key[3]!==intentionEffect) continue;
      if(settled.has(key[2]) || receipt.version!==1 || h.atMs!==receipt.committedAt || typeof key[0]!=="string") invalid();
      settled.set(key[2],{receipt,actor:key[1]});
    } else if(h.kind==="behavior" && h.id===DELIVER_INTENTION) {
      const data=row(h.payload,"work intention terms admission","已送达的意愿"), work=row(data.work,"op task id attempt timeline value mode","交付任务");
      const owner=typeof work.id==="string" ? s.jobs[work.id]?.owner : undefined;
      if(!owner || delivered.has(owner)) return invalid();
      delivered.set(owner,{at:h.atMs,data});
    } else if(h.kind==="behavior" && h.id===STAGE_OFFER) {
      const data=row(h.payload,"id attempt timeline offerRef","暂存邀约");
      const owner=typeof data.id==="string" ? s.jobs[data.id]?.owner : undefined;
      if(!owner || staged.has(owner)) return invalid();
      staged.set(owner,{at:h.atMs,ref:data.offerRef});
    }
  }
  for(const t of Object.values(s.turns)) {
    const spoken=t.reply??t.silence;
    if(!t.intentDelivery && (!spoken || !managedIntention(config,t))) continue;
    const delivery=t.intentDelivery,entry=delivered.get(t.id),binding=settled.get(t.id),j=s.jobs["v-"+t.id];
    if(!delivery || !entry || !binding || !j || !spoken || !managedIntention(config,t) || t.receipt?.chain || binding.actor!==t.actor ||
        t.silence && delivery.intention.decision!=="none")
      return invalid();
    const {receipt}=binding, work=row(entry.data.work,"op task id attempt timeline value mode","交付任务");
    const voice=t.reply?{text:t.reply.text,refs:t.reply.refs,...(t.reply.programVoice?{programVoice:t.reply.programVoice}:{})}:null;
    const draft={voice,intention:delivery.intention};
    const cmd=row(receipt.command,"draft terms verdict mode admission","验证指令");
    const logged:IntentDelivery={intention:entry.data.intention as IntentDelivery["intention"],terms:entry.data.terms as OfferTerms|null};
    if(spoken.at!==receipt.committedAt || entry.at!==receipt.committedAt || work.timeline!==s.timeline || j.attempt!==work.attempt ||
        work.mode!==spoken.mode || cmd.mode!==work.mode || !sameJson(work.value,voice??{silence:true}) || !sameJson(cmd.draft,json(draft)) ||
        !sameJson(json(logged),json(delivery)) || !sameJson(cmd.terms,json(delivery.terms)) ||
        cmd.admission!==entry.data.admission || cmd.admission!==undefined&&cmd.admission!==intentionAdmission ||
        !sameJson(receipt.result,json({delivery,reply:t.reply,...(t.silence?{silence:t.silence}:{})}))) return invalid();
    const offers=cmd.admission===intentionAdmission?licensedOffers(life,config,t):historicalOffers(life,config,t);
    intakeIntentionProof(cmd.verdict!,draft,offers,intentionUnderstood(t));
    const offer=approvedOffer(offers,delivery.intention),terms=delivery.terms,stage=staged.get(t.id);
    if(offer && terms) {
      const chain=story.active[terms.chain]??story.archive[terms.chain];
      const fact=story.facts[Number(terms.fact.slice(2))];
      const proposed=fact?.causes.map(c=>story.facts[Number(c.id.slice(2))]).find(f=>f?.kind==="invitation" && f.chain===terms.chain);
      if(terms.chain!=="offer-"+t.id || !chain || !stage || stage.at!==entry.at || stage.ref!==offer.ref ||
          terms.action!==offer.action || terms.place!==offer.place || fact?.id!==terms.fact || fact.kind!=="accept" ||
          fact.chain!==terms.chain || fact.at!==entry.at || fact.place!==terms.place || proposed?.actors.length!==1 ||
          proposed.actors[0]!==t.actor || row(proposed.data,"node proposedSlot","当时排程").proposedSlot!==terms.start ||
          terms.end!==terms.start+life.actions[terms.action]!.minutes*60_000) return invalid();
    } else if (offer || terms || stage) return invalid();
    settled.delete(t.id); delivered.delete(t.id); staged.delete(t.id);
  }
  if(settled.size || delivered.size || staged.size) invalid();
  assertSpokenAdjustmentNotices(story,s);
}
