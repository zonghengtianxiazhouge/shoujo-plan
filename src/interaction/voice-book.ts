import { sameJson } from "../core/json.ts";
import { DAY_MS } from "../core/clock.ts";
import type { Json } from "../core/json.ts";
import { MINUTE, type Person } from "../life/types.ts";
import { row } from "../story/schema.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import type { InteractionState, Turn } from "./types.ts";

// The entries are authored prose, not save data. A save keeps only the observed
// setting, the answer source, and what the actor actually chose in this timeline.
export type Gesture = "look" | "wave" | "nod" | "shake" | "heart";
export type VisualReply = boolean|{gesture:Gesture;silent:boolean};
export const attempts = {testWave:"wave",testNod:"nod",testShake:"shake"} as const;
export type Move = Gesture | keyof typeof attempts;
export type Guess = typeof attempts[keyof typeof attempts] | "pass";
export type Reading = "uncertain" | "someone" | "chance" | "limited";
export type Reaction = {move?:Move; reading?:Reading};
type Stage = {action:string;serial:number;start:number};
export type Encounter = {v:1; stage:Stage|null; answer?:{to:string;guess:Guess}};
type Tag = "first"|"again"|"exchange"|"unanswered"|"claim"|"selfReported"|"observed"|"matched"|"missed"|"varied"|
  "nowRight"|"nowWrong"|"passed"|"initiative"|"return"|"leftOpen"|"twice"|Reading;
export type VoiceEntry = {
  id:string; slot:string; priority:number; text:string;
  need?:readonly Tag[]; exclude?:readonly Tag[]; words?:RegExp;
};
export type VoiceBook = {
  actor:string; place:string; actions:Readonly<Record<string,RegExp>>; entries:readonly VoiceEntry[];
  introduction:RegExp; retract:RegExp; callMe:RegExp; dropName:RegExp;
  claim:RegExp; repeat:RegExp; stop:RegExp; guesses:Readonly<Record<Guess,RegExp>>;
};
export const encounterNote="voice.encounter.v1";
export const voiceTopic="想弄清那道声音看得见什么";
export const trialWindow=4*MINUTE;
const completion=(t:Turn)=>t.reply?.at??t.silence?.at;
export function gestureOf(move?:Move):Gesture|undefined {
  return move && Object.hasOwn(attempts,move) ? attempts[move as keyof typeof attempts] : move as Gesture|undefined;
}
export function trialOf(t:Turn) {
  const move=t.reaction?.move;
  return move && Object.hasOwn(attempts,move) ? attempts[move as keyof typeof attempts] : undefined;
}
export function stageFor(book:VoiceBook,p:Person):Stage|null {
  if(p.place!==book.place||p.active.length!==1)return null;
  const run=p.active[0]!;
  return !run.counterpart&&!run.route&&Object.hasOwn(book.actions,run.id)?
    {action:run.id,serial:run.serial,start:run.segmentStart}:null;
}
function before(s:InteractionState,actor:string,current?:Turn) {
  const prior:Turn[]=[];
  for(const t of Object.values(s.turns)){
    if(t.id===current?.id)break;
    if(t.actor===actor)prior.push(t);
  }
  return prior;
}
function open(previous:Turn|undefined,stage:Stage|null,at:number) {
  const asked=previous?.reply?.at;
  return previous&&asked!==undefined&&trialOf(previous)&&at>=asked&&at-asked<trialWindow&&stage&&
    sameJson(previous.encounter?.stage,stage)?previous:undefined;
}
export function liveTrial(s:InteractionState,book:VoiceBook,p:Person,at:number) {
  return open(before(s,book.actor).at(-1),stageFor(book,p),at);
}
export function ordinaryVoice(t:Turn) {
  if(t.input===null)return t.topic===voiceTopic;
  const scope=t.receipt?.scope;
  return !!t.receipt&&!t.choice&&!t.pointedAt&&!t.receipt.scene&&!t.receipt.chain&&
    (scope==="personal"||typeof scope==="object"&&!scope.past?.length)&&!!heardDialogue(t,t.receipt.at);
}
// A later, quiet activity can bring the last unresolved observation back to
// mind. A change of subject, refusal or previous test closes that opportunity.
export function curiousAboutVoice(book:VoiceBook,s:InteractionState,p:Person,at:number) {
  const stage=stageFor(book,p), last=before(s,book.actor).at(-1);
  if(!stage||!last?.input||!last.encounter||!ordinaryVoice(last)||trialOf(last)||last.encounter.answer)return false;
  const done=completion(last);
  if(done===undefined||done>=stage.start||at-done>=DAY_MS)return false;
  const line=heardDialogue(last,at), observed=last.encounter.stage;
  return book.claim.test(line)||!!observed&&book.actions[observed.action]!.test(line);
}
export function encounter(book:VoiceBook,s:InteractionState,t:Turn,stage:Stage|null,at:number):Encounter {
  const previous=open(before(s,t.actor,t).at(-1),stage,at);
  if(previous&&ordinaryVoice(t)&&t.input&&previous.reply!.at<=t.at){
    const words=heardDialogue(t,at).trim();
    const guess=(Object.keys(book.guesses) as Guess[]).find(k=>book.guesses[k].test(words));
    if(guess)return {v:1,stage,answer:{to:previous.id,guess}};
  }
  return {v:1,stage};
}

export function selectEntries(entries:readonly VoiceEntry[],tags:ReadonlySet<Tag>,words:string) {
  const slots=new Set<string>();
  return entries.filter(e=>!e.need?.some(k=>!tags.has(k))&&!e.exclude?.some(k=>tags.has(k))&&
      (!e.words||e.words.test(words)))
    .sort((a,b)=>b.priority-a.priority).filter(e=>{
      if(slots.has(e.slot))return false;
      slots.add(e.slot);
      return true;
    });
}

export type VoiceMenu={moves:Move[];readings:Reading[]};
export type VoicePrompt={
  notes:Record<string,string>; menu?:VoiceMenu;
  requestedName?:string;
  // Only a new observation can invite an optional change of mind. A question
  // about a prior encounter is ordinary conversation, never another vote.
  newImpression?:Reading[];
  lastMove?:{did:Gesture;silent:boolean;asked:boolean};
  lastTest?:{did:typeof attempts[keyof typeof attempts];heard:Guess;result:"right"|"wrong"|"pass";now:boolean;recent:boolean};
};
// Only use this actor's heard clauses and delivered moves. Earlier sentences,
// including model prose, cannot manufacture a test, a success or an identity.
export function voiceView(book:VoiceBook,s:InteractionState,t:Turn,at:number) {
  const prior=before(s,t.actor,t), tags=new Set<Tag>(), sources=new Map<string,string>();
  const matched=new Set<Gesture>();
  let heard=0, lastHeard:number|undefined, replied=false, follows=false,firstExchange=false;
  let contact:Reading|undefined, sight:Reading|undefined;
  let requestedName:string|undefined;
  let lastMove:VoicePrompt["lastMove"];
  let lastTest:VoicePrompt["lastTest"], lastAsk:Turn|undefined;
  const words=heardDialogue(t,at);
  for(const turn of [...prior,t]){
    const line=heardDialogue(turn,at), done=completion(turn);
    if(line){
      if(turn!==t){
        heard++;
        lastHeard=turn.receipt!.at;
        sources.set("上次听见",turn.id);
      }
      if(replied&&!follows){follows=true;firstExchange=turn===t;}
      // Only explicit requests for a form of address. A handle is not a true
      // name, nor proof of the identity that the speaker claims.
      if(ordinaryVoice(turn)){
        const name=book.callMe.exec(line)?.[1], drop=book.dropName.exec(line)?.[1];
        if(drop===""||drop&&drop===requestedName){requestedName=undefined;sources.delete("对方希望的称呼");}
        else if(name){requestedName=name;sources.set("对方希望的称呼",turn.id);}
        if(book.retract.test(line)){tags.delete("selfReported");sources.delete("对方的自称");}
        else if(turn!==t&&book.introduction.test(line)){tags.add("selfReported");sources.set("对方的自称",turn.id);}
      }
      if(book.claim.test(line)){tags.add("claim");sources.set("对方的说法",turn.id);}
      const stage=turn.encounter?.stage;
      if(stage&&book.actions[stage.action]?.test(line)){tags.add("observed");sources.set("说中当时活动",turn.id);}
    }
    const answer=turn.encounter?.answer;
    if(answer&&turn.receipt&&turn.receipt.at<=at){
      const did=trialOf(s.turns[answer.to]!);
      if(!did)throw Error("试探缺少动作来源");
      const result=answer.guess==="pass"?"pass":did===answer.guess?"right":"wrong";
      lastTest={did,heard:answer.guess,result,now:turn===t,recent:at-turn.receipt.at<15*MINUTE};
      sources.set("试探",answer.to);sources.set("听到的回答",turn.id);
      if(result==="right"){matched.add(did);tags.add("matched");sources.set("说中动作",turn.id);}
      if(result==="wrong")tags.add("missed");
      if(turn===t)tags.add(result==="right"?"nowRight":result==="wrong"?"nowWrong":"passed");
    }
    if(turn===t||done===undefined||done>at)continue;
    const did=gestureOf(turn.reaction?.move);
    if(did&&at-done<15*MINUTE){
      lastMove={did,silent:!!turn.silence,asked:!!trialOf(turn)};
      sources.set("最近的动作",turn.id);
    }
    if(turn.reply&&(line||turn.topic===voiceTopic))replied=true;
    if(trialOf(turn))lastAsk=turn;
    const reading=turn.reaction?.reading;
    if(reading==="someone"||reading==="uncertain"){contact=reading;sources.set("声音判断",turn.id);}
    if(reading==="chance"||reading==="limited"){sight=reading;sources.set("视野判断",turn.id);}
  }
  if(!heard&&words)tags.add("first");
  if(heard)tags.add("again");
  if(heard&&!replied)tags.add("unanswered");
  if(follows)tags.add("exchange");
  if(contact)tags.add(contact);
  if(sight)tags.add(sight);
  if(t.input===null)tags.add("initiative");
  // Two fresh questions are a cue about her own speech, not a finding that
  // the other person evaded either one. Never count a request to guess.
  if(t.input&&prior.length>=2&&prior.slice(-2).every(p=>ordinaryVoice(p)&&p.input&&!trialOf(p)&&
      p.reply&&p.reply.at<=at&&at-p.reply.at<15*MINUTE&&/[？?]/u.test(p.reply.text))){
    tags.add("twice");
    sources.set("上一次问话",prior.at(-1)!.id);
    sources.set("前一次问话",prior.at(-2)!.id);
  }
  if(lastHeard!==undefined&&at-lastHeard>=6*60*MINUTE)tags.add("return");
  if(matched.size>1)tags.add("varied");
  if(lastAsk&&lastAsk.id!==sources.get("试探"))tags.add("leftOpen");
  const selected=selectEntries(book.entries,tags,words);
  const prompt:VoicePrompt={notes:Object.fromEntries(selected.map(e=>[e.id,e.text])),
    ...(requestedName?{requestedName}:{}),
    ...(lastMove?{lastMove}:{}),...(lastTest?{lastTest}:{})};
  if(ordinaryVoice(t)){
    const moves:Move[]=[],readings:Reading[]=["uncertain"];
    if(follows)readings.push("someone");
    if(lastTest&&lastTest.result!=="pass"||tags.has("observed"))readings.push("chance");
    if(lastTest?.result==="right")readings.push("limited");
    if(lastTest?.now&&lastTest.result!=="pass")prompt.newImpression=readings.filter(k=>k==="chance"||k==="limited");
    else if(firstExchange)prompt.newImpression=["uncertain","someone"];
    else if(tags.has("first"))prompt.newImpression=["uncertain"];
    if(t.encounter?.stage){
      moves.push("look","nod","shake");
      if(heard)moves.push("wave");
      if(matched.size&&lastTest?.result==="right"&&!lastTest.now&&sight!=="chance")moves.push("heart");
      const ready=!lastAsk||at-lastAsk.reply!.at>=10*MINUTE||book.repeat.test(words);
      if(ready&&heard&&!lastTest?.now&&!book.stop.test(words)&&(tags.has("claim")||tags.has("observed")||!!lastAsk))
        moves.push("testWave","testNod","testShake");
    }
    prompt.menu={moves,readings};
  }
  return {tags,sources,selected,prompt};
}

export function parseReaction(raw:Json,menu:VoiceMenu|undefined,spoken:Json|undefined):Reaction {
  const r=row(raw,"move reading","声音反应");
  if(!menu||r.move===undefined&&r.reading===undefined||
      r.move!==undefined&&!menu.moves.includes(r.move as Move)||
      r.reading!==undefined&&!menu.readings.includes(r.reading as Reading))
    throw Error("当下没有这个动作或认知依据");
  if(r.move&&Object.hasOwn(attempts,String(r.move))){
    if(typeof spoken!=="string"||!spoken.trim())throw Error("试探需要本人开口询问");
    if(/(?:挥|招|摆).{0,3}手|(?:点|摇).{0,3}头|test(?:Wave|Nod|Shake)/iu.test(spoken))
      throw Error("试探不能在提问中报动作");
  }
  return r as Reaction;
}
