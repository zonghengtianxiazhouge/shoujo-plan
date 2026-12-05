import { materialFingerprint } from "../core/json.ts";
import { SeededRandom } from "../core/random.ts";
import type { StoryState } from "../story/types.ts";
import { programVoiceEdition,programVoiceLines } from "../model/program-voice.ts";
import type { ProgramVoiceReceipt,ProgramVoiceRequest,Situation } from "../model/program-voice.ts";
import { frozenAffect } from "./context.ts";
import { actorKeepsTopic,ownerOnly } from "./private-dialogue.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import type { InteractionState,Job,Turn } from "./types.ts";

type EvidenceKind="recall"|"not_read"|"not_seen"|"elsewhere"|"not_told";
const factTags:Record<EvidenceKind,string>={recall:"voice-own-recall",not_read:"voice-not-read",
  not_seen:"voice-not-seen",elsewhere:"voice-elsewhere",not_told:"voice-not-told"};
const past=(t:Turn)=>t.receipt?.scope==="past"||typeof t.receipt?.scope==="object"&&Boolean(t.receipt.scope.past?.length);

// Authors can provide a small factual witness for their own scenario. A
// missing row (or someone else's memory) proves no negative proposition.
function ownProof(s:InteractionState,t:Turn,j:Job,story:StoryState,heard:string,ref:string,kind:EvidenceKind) {
  if(!j.refs.includes(ref))return false;
  const m=s.memories[t.actor]?.find(x=>x.ref===ref&&x.source==="claim"&&x.at<=j.created);
  if(!m||!/^k-\d+$/u.test(m.original))return false;
  const cut=t.frame?.dossier?.observationCursor??0;
  const row=story.observations.filter(x=>x.observer===t.actor&&x.order<cut)[Number(m.original.slice(2))];
  if(!row||row.at!==m.at||row.tag!==factTags[kind]||row.channel!=="experienced"||!row.fact)return false;
  const fact=story.facts[Number(row.fact.slice(2))], data=fact?.data;
  return fact?.id===row.fact&&fact.actors.includes(t.actor)&&!ownerOnly(fact)&&data&&typeof data==="object"&&!Array.isArray(data)&&
    typeof data.subject==="string"&&data.subject.length>=2&&heard.includes(data.subject)&&
    (kind!=="not_told"||typeof data.speaker==="string"&&data.speaker.length>=2&&heard.includes(data.speaker));
}

function surprised(s:InteractionState,t:Turn,heard:string) {
  const m=t.receipt?.meanings??[];
  if(!t.frame||frozenAffect(t.frame.profile).relation!=="熟悉"||/[?？]/u.test(heard)||
    !/(?:没想到|原来|竟然|居然|刚听说|刚知道)/u.test(heard)||
    m.some(x=>["ask","arrange","request","suggest","promise"].includes(x.kind)))return false;
  const ids=Object.keys(s.turns), prior=ids.slice(0,ids.indexOf(t.id));
  return m.some(x=>(x.kind==="share"||x.kind==="inform")&&heard.includes(x.quote)&&
    !prior.some(id=>s.turns[id]!.actor===t.actor&&heardDialogue(s.turns[id]!,t.receipt!.at).includes(x.quote)));
}

function heardForProgram(t:Turn,j:Job) {
  const heard=heardDialogue(t,j.created);
  if(!heard||t.choice||t.receipt?.chain||!t.receipt?.scope||t.receipt.scope==="outside"||!t.frame)
    throw Error("本轮没有可交付的本人程序对白");
  return heard;
}

function situation(s:InteractionState,t:Turn,j:Job,story:StoryState,heard:string,request:ProgramVoiceRequest):{kind:Situation;ref:string|null} {
  if(request.kind==="recall")return request.ref&&past(t)&&ownProof(s,t,j,story,heard,request.ref,"recall")?
    {kind:"recall",ref:request.ref}:{kind:"unknown",ref:null};
  for(const kind of ["not_read","not_seen","elsewhere","not_told",...(past(t)?["recall" as const]:[])] as const){
    const ref=j.refs.find(key=>ownProof(s,t,j,story,heard,key,kind));
    if(ref)return {kind,ref};
  }
  return {kind:"unknown",ref:null};
}

function menu(s:InteractionState,t:Turn,j:Job,story:StoryState,request:ProgramVoiceRequest) {
  const heard=heardForProgram(t,j);
  if(actorKeepsTopic(t,story,heard))throw Error("本人是否愿意谈非公开话题只能由本人表达");
  const {kind,ref}=situation(s,t,j,story,heard,request), tone=frozenAffect(t.frame!.profile);
  const all=programVoiceLines.filter(x=>x.kind===kind&&(!("light" in x)||tone.emotion!=="低落"&&!tone.tired));
  const ids=Object.keys(s.turns), previous=ids.slice(0,ids.indexOf(t.id)).reverse()
    .map(id=>s.turns[id]!).find(old=>old.actor===t.actor&&old.reply?.at!==undefined&&old.reply.at<=j.created)?.reply?.programVoice?.id;
  const choices=(all.length>1?all.filter(line=>line.id!==previous):all).map(({id,text})=>({id,text}));
  return {kind,ref,choices};
}

export function programMenu(s:InteractionState,t:Turn,j:Job,story:StoryState) {
  return menu(s,t,j,story,{kind:"unknown",ref:null});
}

export function programAnswer(s:InteractionState,t:Turn,j:Job,story:StoryState,request:ProgramVoiceRequest,mayPick=false) {
  const {kind,choices}=menu(s,t,j,story,request);
  const seed=Number.parseInt(materialFingerprint([programVoiceEdition,s.timeline,t.actor,t.id,j.created]).slice(-8),16);
  const line=request.pick===undefined?choices[Math.floor(new SeededRandom(seed).next()*choices.length)]:
    mayPick?choices.find(x=>x.id===request.pick):undefined;
  if(!line)throw Error("程序对白候选不属于本轮本人知情情况");
  const programVoice:ProgramVoiceReceipt={edition:programVoiceEdition,id:line.id,kind,request};
  return {text:line.text,refs:[],programVoice};
}

export function recordedProgramSituation(s:InteractionState,t:Turn,j:Job,story:StoryState,receipt:ProgramVoiceReceipt) {
  if(receipt.edition===programVoiceEdition){
    // The source selector validates a new turn. Load verifies the committed
    // words and permissions, not a fresh draw or later selection preferences.
    const heard=heardForProgram(t,j);
    return !actorKeepsTopic(t,story,heard)&&situation(s,t,j,story,heard,receipt.request).kind===receipt.kind;
  }
  const heard=heardForProgram(t,j), r=receipt.request;
  return receipt.kind===(r.kind==="private"?"private":r.kind==="surprise"?
    (surprised(s,t,heard)?"surprise":"unknown"):situation(s,t,j,story,heard,r as ProgramVoiceRequest).kind);
}
