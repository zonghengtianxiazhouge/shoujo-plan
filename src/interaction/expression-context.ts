import type { Json } from "../core/json.ts";
import type { ModelInput } from "../model/language.ts";
import type { CharacterCard } from "./persona.ts";
import { frozenAffect } from "./context.ts";
import type { CorpusCue, LanguageSample, Motive } from "./language-corpus.ts";
import { retrieveLanguageSamples } from "./language-corpus.ts";
import type { InteractionOptions, Turn } from "./types.ts";

export const expressionModes = ["profile","context","intent"] as const;
export type ExpressionMode = typeof expressionModes[number];
export type LanguageDossier = Readonly<{
  version:string; identity:CharacterCard; native:string; learned:string; boundaries:string; voice:string;
  knowledge:string; beliefs:Readonly<{contact:string; disagreement:string; sharing:string}>;
}>;
export type LanguageEdition = Readonly<{version:string; dossier:LanguageDossier; samples:readonly LanguageSample[]}>;

export function canKeepSilent(config: InteractionOptions, turn: Turn) {
  const scope = turn.receipt?.scope;
  return config.languageRules==="intent" && Boolean(config.languageEditions?.[turn.actor]) &&
    turn.input!==null && !turn.choice && !turn.receipt?.chain && scope!==undefined &&
    scope!=="outside" && scope!=="past" && (typeof scope==="string" || !scope.past?.length);
}

function cueFor(turn:Turn, data:ModelInput["data"]): CorpusCue {
  const affect = frozenAffect(turn.frame!.profile);
  const original = typeof data.personalRemainder==="string" ? data.personalRemainder : data.input;
  const meanings = data.outside===true || typeof original!=="string" ? [] :
    (turn.receipt?.meanings ?? []).filter(m=>original.includes(m.quote));
  const dimensions = turn.receipt?.appraisal?.dimensions;
  const pressure = (dimensions?.pressure ?? 0)>0;
  const disagreement = pressure || meanings.some(m=>["criticize","arrange","request","suggest"].includes(m.kind));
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
export function compileExpression(config:InteractionOptions, turn:Turn, data:ModelInput["data"]): ModelInput["data"] {
  const edition = config.languageEditions?.[turn.actor], mode = config.languageRules;
  if (!edition || !mode) return data;
  const d = edition.dossier;
  const corePersona = {native:d.native, learned:d.learned, boundaries:d.boundaries, voice:d.voice, knowledge:d.knowledge};
  if (mode==="profile") return {...data,r2Context:1,corePersona,personalBeliefs:[...Object.values(d.beliefs)]};
  const cue = cueFor(turn,data);
  const p = [...data.profile as Json[]];
  // Keep physical availability, immediate mood, interlocutor, place, action
  // and time. Diary and scene details do not crowd a normal chat turn.
  for (const i of [6,11,12,13,14,16]) p[i] = "";
  if (cue.situation==="分歧") p[1]="";
  if (cue.situation==="好意") p[2]="";
  if (cue.situation==="闲聊" || cue.situation==="好意") p[15]="";
  const belief = cue.situation==="分歧" ? d.beliefs.disagreement :
    cue.situation==="主动" ? d.beliefs.sharing : cue.relation==="戒备" ? d.beliefs.contact : undefined;
  // Memory probes and non-personal tasks get no fictional precedent.
  const personal = data.outside!==true && !Object.hasOwn(data,"personalRemainder") && !turn.choice && !turn.receipt?.chain;
  const examples = personal ? retrieveLanguageSamples(edition.samples,cue)
    .map(s=>({scene:s.scene,dialogue:s.dialogue})) : [];
  return {...data,profile:p,r2Context:1,corePersona,
    ...(belief ? {personalBeliefs:[belief]} : {}),
    ...(examples.length ? {fictionalExamples:examples} : {}),
    ...(mode==="intent" && personal ? {expressionIntent:cue.motives.map(m=>({motive:m,guidance:guidance[m]})),
      ...(canKeepSilent(config,turn) ? {mayKeepSilent:true} : {})} : {})};
}
