import { ordinaryVoice, voiceView } from "./voice-book.ts";
import type { Json } from "../core/json.ts";
import { DAY_MS } from "../core/clock.ts";
import type { Meaning, ModelInput } from "../model/language.ts";
import type { CharacterCard } from "./persona.ts";
import { frozenAffect } from "./context.ts";
import type { CorpusCue, LanguageSample, Motive } from "./language-corpus.ts";
import { retrieveLanguageSamples } from "./language-corpus.ts";
import { shareTopic } from "./relationship.ts";
import type { InteractionOptions, InteractionState, Job, Turn } from "./types.ts";
import { subjectiveAppraisal } from "./subjective-appraisal.ts";
import { managedIntention } from "./intention.ts";
import type { StoryState } from "../story/types.ts";
import { actorKeepsTopic } from "./private-dialogue.ts";
import { heardDialogue } from "./recent-dialogue.ts";

export const expressionModes = ["profile","context","intent"] as const;
export type ExpressionMode = typeof expressionModes[number];
export type LanguageDossier = Readonly<{
  version:string; identity:CharacterCard; native:string; learned:string; boundaries:string; voice:string;
  knowledge:string; beliefs:Readonly<{contact:string; disagreement:string; sharing:string}>;
}>;
export type LanguageEdition = Readonly<{version:string; contextVersion:1|2; dossier:LanguageDossier; samples:readonly LanguageSample[]}>;

// The scheduled reason is not evidence. Only eligible claim IDs that were
// actually recalled in this frame can become an opening clue.
export function initiativeRefs(s:InteractionState, turn:Turn, at:number) {
  if (turn.input!==null || turn.topic!==shareTopic) return [];
  const claims = new Set(s.memories[turn.actor]!.filter(m=>m.actor===turn.actor && m.timeline===s.timeline &&
    m.source==="claim" && m.at<=at && at-m.at<DAY_MS).map(m=>m.ref));
  return (turn.frame?.evidence ?? []).flatMap(e=>claims.has(e.ref)?[e.ref]:[]);
}

export function canKeepSilent(config: InteractionOptions, turn: Turn, s?:InteractionState, job?:Job, story?:StoryState) {
  if(config.voiceBook?.actor===turn.actor&&turn.encounter&&
    (turn.encounter.confiding||ordinaryVoice(turn)||s&&job&&turn.receipt?.scope==="past"&&
      voiceView(config.voiceBook,s,turn,job.created).prompt.life?.readback))return true;
  if(config.rSeriesNaturalBoundary&&job&&story&&!turn.choice&&!turn.receipt?.chain&&
    actorKeepsTopic(turn,story,heardDialogue(turn,job.created)))return true;
  if(config.rSeriesIntents && managedIntention(config,turn)) {
    const scope=turn.receipt?.scope;
    return !turn.receipt?.chain && (turn.input===null || scope!==undefined &&
      scope!=="outside" && scope!=="past" && (typeof scope==="string" || !scope.past?.length));
  }
  const edition = config.languageEditions?.[turn.actor];
  if (config.languageRules!=="intent" || !edition) return false;
  if (turn.input===null) return edition.contextVersion===2 && Boolean(s && job &&
    !initiativeRefs(s,turn,job.created).some(ref=>job.refs.includes(ref)));
  const scope = turn.receipt?.scope;
  return !turn.choice && !turn.receipt?.chain && scope!==undefined &&
    scope!=="outside" && scope!=="past" && (typeof scope==="string" || !scope.past?.length);
}

function reliableSignals(turn:Turn, data:ModelInput["data"]): Meaning[] {
  const receipt = turn.receipt, appraisal = receipt?.appraisal, input = data.input;
  if (!appraisal || typeof input!=="string" || !receipt.scope ||
      (appraisal.source!=="model" && appraisal.source!=="program")) return [];
  const heard = receipt.meanings.filter(m=>input.includes(m.quote));
  // A question relabeled "personal" can still be a recollection probe. Don't
  // retrieve fiction from ambiguous asking, unclassified input or a failed call.
  if (heard.some(m=>m.kind==="ask")) return [];
  const eligible=appraisal.rules===subjectiveAppraisal ? appraisal.evidence.signals
    .filter(m=>m.kind==="praise" || m.kind==="pressure")
    .map(({kind,quote}):Meaning=>({kind:kind==="praise"?"praise":"request",quote})) :
    appraisal.evidence.filter(m=>m.via==="direct-speech" || appraisal.source==="model" && m.kind==="praise");
  return [
    ...eligible.filter(m=>input.includes(m.quote)),
    ...(appraisal.source==="model" ? heard.filter(m=>m.kind==="chat" || m.kind==="share" || m.kind==="promise") : []),
  ];
}

function cueFor(turn:Turn, data:ModelInput["data"], revision:1|2): CorpusCue {
  const affect = frozenAffect(turn.frame!.profile);
  const original = typeof data.personalRemainder==="string" ? data.personalRemainder : data.input;
  const meanings = data.outside===true || typeof original!=="string" ? [] :
    (turn.receipt?.meanings ?? []).filter(m=>original.includes(m.quote));
  const appraisal=turn.receipt?.appraisal;
  const dimensions=appraisal?.dimensions;
  const pressure = (dimensions?.pressure ?? 0)>0;
  const disagreement = pressure || (revision===1 ?
    meanings.some(m=>["criticize","arrange","request","suggest"].includes(m.kind)) :
    (appraisal?.rules===subjectiveAppraisal ? appraisal.evidence.signals : appraisal?.evidence??[])
      .some(m=>m.kind==="criticize" && typeof original==="string" && original.includes(m.quote)));
  const warmth = meanings.some(m=>["care","praise","comfort","promise"].includes(m.kind));
  const curious = meanings.some(m=>m.kind==="ask");
  const initiative = turn.input===null;
  const desired = new Set<Motive>(initiative ? ["分享","探询"] : ["回应"]);
  if (curious && affect.emotion!=="低落" && !disagreement) desired.add("探询");
  if (!disagreement && affect.emotion==="轻松" && affect.relation!=="戒备" && !affect.tired) desired.add("分享");
  if (disagreement || warmth && affect.relation==="戒备") desired.add("掩饰");
  if (disagreement || affect.tired || affect.emotion==="低落") desired.add("回避");
  if (!initiative && (pressure || affect.emotion==="低落" && (affect.tired || affect.relation==="戒备"))) desired.add("沉默");
  return {actor:turn.actor,relation:affect.relation,emotion:affect.emotion,
    situation:initiative?"主动":disagreement?"分歧":warmth?"好意":"闲聊",motives:[...desired]};
}

const guidance: Record<Motive,string> = {
  回应:"接想接的那一部分，不必句句接。",
  分享:"有兴致就主动提自己此刻在意的一点，不为填空编事。",
  探询:"真想知道才问，不用例行抛回问题。",
  掩饰:"可以把情绪留一点在心里，不必交全盘底。",
  回避:"可以直说不同意、转开或收住话题。",
  沉默:"不想继续时可以不说，不用补偿性地安慰对方。",
};

// Only takes the already isolated speaker packet. The v1 profile is a freeze,
// not a second copy of character/world state. No independent memory lookup.
export function compileExpression(config:InteractionOptions, turn:Turn, data:ModelInput["data"],
  openingRefs:readonly string[]): ModelInput["data"] {
  const edition = config.languageEditions?.[turn.actor], mode = config.languageRules;
  if (!edition || !mode) return data;
  const d = edition.dossier;
  const corePersona = {native:d.native, learned:d.learned, boundaries:d.boundaries, voice:d.voice, knowledge:d.knowledge};
  if (mode==="profile") return {...data,r2Context:1,corePersona,personalBeliefs:[...Object.values(d.beliefs)]};
  const revision = edition.contextVersion;
  const opening = turn.input===null && revision===2;
  const cue = cueFor(turn,data,revision);
  if (opening) cue.motives = ["分享"];
  const p = [...data.profile as Json[]];
  // Keep physical availability, immediate mood, interlocutor, place, action
  // and time. Diary and scene details do not crowd a normal chat turn.
  for (const i of [6,11,12,13,14,16]) p[i] = "";
  if (opening && p[10]!=="暂时空闲") p[10]=`此刻正在做：${p[10]}`;
  if (cue.situation==="分歧") p[1]="";
  if (cue.situation==="好意") p[2]="";
  if (cue.situation==="闲聊" || cue.situation==="好意") p[15]="";
  const belief = cue.situation==="分歧" ? d.beliefs.disagreement :
    cue.situation==="主动" ? d.beliefs.sharing : cue.relation==="戒备" ? d.beliefs.contact : undefined;
  // Memory probes and non-personal tasks get no fictional precedent.
  const personal = data.outside!==true && !Object.hasOwn(data,"personalRemainder") && !turn.choice && !turn.receipt?.chain;
  const examples = personal && !opening ? retrieveLanguageSamples(edition.samples,cue,revision===2 ? reliableSignals(turn,data) : undefined)
    .map(s=>({scene:s.scene,dialogue:s.dialogue})) : [];
  const compiled = {...data};
  if (opening) {
    delete compiled.topic;
    compiled.evidence = (data.evidence as {ref:string;text:string}[]).filter(e=>openingRefs.includes(e.ref));
  }
  return {...compiled,profile:p,r2Context:revision,corePersona,
    ...(opening ? {r2Initiative:{refs:[...openingRefs],silence:mode==="intent"}} : {}),
    ...(belief ? {personalBeliefs:[belief]} : {}),
    ...(examples.length ? {fictionalExamples:examples} : {}),
    ...(mode==="intent" && personal ? {expressionIntent:cue.motives.map(m=>({motive:m,guidance:guidance[m]})),
      ...(canKeepSilent(config,turn) ? {mayKeepSilent:true} : {})} : {})};
}
