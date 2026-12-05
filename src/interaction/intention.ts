import { sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { speakerText } from "./appraisal.ts";
import { speechInput } from "../model/speech-scope.ts";
import { shortText, voice } from "../model/language.ts";
import type { Voice } from "../model/language.ts";
import { readProgramVoice } from "../model/program-voice.ts";
import { definition, row } from "../story/schema.ts";
import { defaultLimits } from "../story/types.ts";
import type { StoryState } from "../story/types.ts";
import type { LifeConfig } from "../life/types.ts";
import type { InteractionOptions, Turn } from "./types.ts";

export const intentionEdition="r-series-intention.v1";
export const intentionAdmission="requested-activity.v2";
export const STAGE_OFFER="r-series.offer-stage";
export const DELIVER_INTENTION="r-series.intention-deliver";
export const intentionEffect="dialogue-intention";
export const SPEND_INTENTION_CALL="r-series.intention-call";
export const intentAttempt=["understand","express","verify","repair","repair_verify"] as const;

export type OfferOption={ref:string; actor:string; action:string; place:string; label:string};
export type OfferTerms={chain:string; fact:string; action:string; place:string; start:number; end:number};
export type OfferWindow=Readonly<{ref:string;start:number;end:number}>;
export type IntentionDecision="accept"|"decline"|"undecided"|"none";
export type Intention={decision:IntentionDecision;offerRef:string|null};
export type IntentionDraft={voice:Voice|null;intention:Intention};
export type IntentCheck={verdict:"match"|"conflict"|"unknown";decision:IntentionDecision;offerRef:string|null;quote:string|null};
export type IntentDelivery={intention:Intention;terms:OfferTerms|null};
export const screenedIntention={screen:"no_action_claim"} as const;

type Rejection="semantic_conflict"|"semantic_unknown"|"unwilling"|"infeasible"|"stale"|"storage";
export class IntentRejected extends Error {
  readonly reason:Rejection;
  constructor(reason:Rejection) { super(reason);this.reason=reason; }
}

export function managedIntention(config:InteractionOptions,t:Turn|undefined):t is Turn {
  return Boolean(config.rSeriesIntents && t?.frame && !t.choice && (t.hearing?.subject || t.input===null));
}

// A technical registration, not a language whitelist. The first adapter can
// only commit a solo activity; a two-person template is never admitted here.
export function offerOptions(life:LifeConfig,config:InteractionOptions):OfferOption[] {
  return Object.entries(config.rSeriesIntents??{}).map(([ref,{label}])=>{
    const d=definition(config.offers[ref]!,life,defaultLimits), n=d.nodes[d.entry]!, offer=n.offer;
    if(!offer || !n.score || n.kind!=="choice" || n.start!==0 || n.consents?.length ||
        offer.actors.length!==1 || n.score.actor!==offer.actors[0] || offer.places.length!==1)
      throw Error("自由邀约的能力必须先登记本人单独可做的活动");
    return {ref,actor:n.score.actor,action:offer.action,place:offer.places[0]!,label};
  });
}

function personalRequestQuotes(config:InteractionOptions,t:Turn):string[] {
  if(!managedIntention(config,t) || !t.input || !t.receipt?.scope) return [];
  const data=speechInput(t.input,t.receipt.scope);
  const personal=data.personalRemainder??data.input;
  if(data.outside || typeof personal!=="string") return [];
  const spoken=speakerText(personal,true);
  return t.receipt.meanings.filter(m=>["arrange","suggest","request"].includes(m.kind)&&spoken.includes(m.quote)).map(m=>m.quote);
}

/** For checking durable records written under the original admission rule.
 * This function is not used to stage a new slot or to choose a prompt menu. */
export function historicalOffers(life:LifeConfig,config:InteractionOptions,t:Turn):OfferOption[] {
  return personalRequestQuotes(config,t).length?offerOptions(life,config).filter(o=>o.actor===t.actor):[];
}

export function licensedOffers(life:LifeConfig,config:InteractionOptions,t:Turn):OfferOption[] {
  const quotes=personalRequestQuotes(config,t);
  if(!quotes.length)return [];
  // Match an actual activity in the identified request, not a mention elsewhere
  // in the turn. This only admits an offer; it never creates a commitment.
  const clauses=quotes.flatMap(q=>q.split(/[。！？!?；;\n]+/u))
    .filter(s=>!/^(?:我?听说|据说|(?:有人|他|她|他们|她们)说|[^,，：:\s]{1,6}跟我说)/u.test(s.trim()))
    .flatMap(s=>s.split(/[,，]+/u))
    .filter(q=>!/(?:别|不用|不必|(?<!要)不要|无需|不是让你|不请你).{0,12}(?:去|到|上|在|进)|不(?:去|到|上|在|进)/u.test(q));
  return offerOptions(life,config).filter(o=>o.actor===t.actor&&clauses.some(clause=>config.rSeriesIntents![o.ref]!.request.test(clause)));
}

function readChoice(o:ReturnType<typeof row>, allowed:readonly string[]):Intention {
  const {decision,offerRef}=o;
  if (decision!=="accept" && decision!=="decline" && decision!=="undecided" && decision!=="none" ||
      offerRef!==null && (typeof offerRef!=="string" || !allowed.includes(offerRef)) ||
      decision==="accept" && offerRef===null || decision==="none" && offerRef!==null) throw Error("意愿或能力引用不在本轮许可中");
  return {decision,offerRef};
}

export function intentionDraft(raw:Json,offers:readonly OfferOption[],refs:readonly string[]):IntentionDraft {
  if(raw && typeof raw==="object" && !Array.isArray(raw) && Object.hasOwn(raw,"silence")) {
    if(row(raw,"silence","本人选择沉默").silence!==true)throw Error("沉默标志无效");
    return {voice:null,intention:{decision:"none",offerRef:null}};
  }
  const o=row(raw,"say refs intention programVoice","自由意愿草稿");
  const line=voice({text:o.say!,refs:o.refs!},refs), intention=readChoice(row(o.intention,"decision offerRef","意愿侧车"),offers.map(o=>o.ref));
  if(o.programVoice!==undefined){
    if(intention.decision!=="none"||line.refs.length)throw new IntentRejected("semantic_conflict");
    line.programVoice=readProgramVoice(o.programVoice,line.text);
  }
  return {voice:line,intention};
}

export function approvedIntention(raw:Json,draft:IntentionDraft,offers:readonly OfferOption[]):IntentCheck {
  if(!draft.voice)throw new IntentRejected("semantic_conflict");
  const o=row(raw,"verdict decision offerRef quote reason","独立语义核对");
  if(o.verdict==="unknown") throw new IntentRejected("semantic_unknown");
  if(o.verdict!=="match") throw new IntentRejected("semantic_conflict");
  const meaning=readChoice(o,offers.map(o=>o.ref));
  const quote=o.quote===null ? null : shortText(o.quote,1000);
  if(!sameJson(meaning,draft.intention) || quote!==o.quote ||
      (meaning.decision!=="none" && quote===null) || (quote!==null && !draft.voice.text.includes(quote)))
    throw new IntentRejected("semantic_conflict");
  return {verdict:o.verdict,...meaning,quote};
}

// Risk screening determines whether to spend a second call, not what the
// speaker decided. Both sides matter: an unrelated inbound or a 'none'
// annotation doesn't exempt an outgoing promise or factual action claim.
const actionRisk=/邀约|约(?:定|好|好了|见|在|个|了|时间|地方)|(?:不|再|另|改)约|答应|赴约|承诺|说定|定了|保证|说好|一言为定|如期|到时候|届时|改期|改天|取消|失约|未能|一起|碰面|碰头|见面|见过|交给|转告|送给|归还|收下|拿给|已(?:经|完成|到|看|去|交|读)|刚(?:才|刚)|(?:看|读|做|交|给|去|来|见)(?:过|完|成|了)|(?:会|要|得|打算|别忘|记得|方便|能不能|可不可以)(?:去|来|看|读|见|等|把|给|做|还|带)|(?:今天|明天|下(?:周|次|午)|今晚|周[一二三四五六末日天]|\d+点|[一二三四五六七八九十]+点).{0,20}(?:到|去|来|等|拿|读|看|见|说|交|还)|你等我|不见不散/u;
export function needsIntentionCheck(heard:string|null,draft:IntentionDraft,offers:readonly OfferOption[]) {
  if(!draft.voice) return false;
  // A verified catalogue line cannot make a claim of action. It must still
  // stay on the ordinary check path if an eligible offer is on the table.
  if(draft.voice.programVoice&&draft.intention.decision==="none"&&!offers.length)return false;
  return offers.length>0 || draft.intention.decision!=="none" ||
    actionRisk.test(heard??"") || actionRisk.test(draft.voice.text);
}

export function intakeIntentionProof(raw:Json,draft:IntentionDraft,offers:readonly OfferOption[],heard:string|null) {
  if(sameJson(raw,screenedIntention)) {
    if(needsIntentionCheck(heard,draft,offers)) throw new IntentRejected("semantic_conflict");
    return screenedIntention;
  }
  return approvedIntention(raw,draft,offers);
}

export function intentionUnderstood(turn:Turn) {
  const local=speechInput(turn.input,turn.receipt?.scope);
  return local.outside===true ? null : typeof local.input==="string" ? local.input : null;
}

// Only a real choice acceptance with a hard-to-mistake, matching P3 receipt
// can authorize the delivery. The active slot is read again at commit time.
export function offeredTerms(story:StoryState, t:Turn, offer:OfferOption):OfferTerms {
  const id="offer-"+t.id, chain=story.active[id];
  const slot=chain?.slot;
  if(!slot) {
    const result=story.archive[id]?.decision??chain?.decision;
    if(result?.result==="decline" && !result.reasons.includes("no-feasible-slot")) throw new IntentRejected("unwilling");
    throw new IntentRejected("infeasible");
  }
  const accepted=slot.commitment && story.facts[Number(slot.commitment.slice(2))];
  if(!accepted || accepted.id!==slot.commitment || accepted.kind!=="accept" || accepted.chain!==id ||
      slot.action!==offer.action ||
      slot.place!==offer.place || slot.actors.length!==1 || slot.actors[0]!==offer.actor) throw new IntentRejected("stale");
  return {chain:id,fact:accepted.id,action:slot.action,place:slot.place,start:slot.start,end:slot.end};
}

export function approvedOffer(offers:readonly OfferOption[],want:Intention):OfferOption|undefined {
  if(want.decision!=="accept") return;
  const offer=offers.find(o=>o.ref===want.offerRef);
  if(!offer) throw new IntentRejected("semantic_conflict");
  return offer;
}

export function validateIntention(raw:Json|undefined,offers:readonly OfferOption[]) {
  return readChoice(row(raw,"decision offerRef","意愿侧车"),offers.map(o=>o.ref));
}
