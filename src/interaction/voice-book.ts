import { sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import { MINUTE, type Person } from "../life/types.ts";
import { row } from "../story/schema.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import type { OwnTime, OwnTimePolicy } from "./voice-plans.ts";
import { confideTopic } from "./relationship.ts";
import type { StoryState } from "../story/types.ts";
import { attempts, openOffer, pickFor, trialOf, type Games, type Offer, type Pick, type Hand } from "./voice-scenes.ts";
import { meeting, nextOccasion, pictureFor, quietRequested, recentWish, seenSince, type LifeWords, type Occasion, type SkyMemory, type Sketch } from "./voice-memory.ts";
import { livedView, type Lived } from "./voice-outlook.ts";
import { readChapter, type Chapter, type Chapters } from "./voice-chapters.ts";
import { cancelsVisit, separateStatement, speech, updateAddress, type Address } from "./voice-speech.ts";
import type { InteractionState, Turn } from "./types.ts";

// The entries are authored prose, not save data. A save keeps only the observed
// setting, the answer source, and what the actor actually chose in this timeline.
export type Gesture = "look" | "wave" | "nod" | "shake" | "heart" | Hand;
export type VisualReply = boolean|{gesture:Gesture;silent:boolean};
export { attempts,trialOf };
export type Move = Exclude<Gesture,Hand> | keyof typeof attempts;
export type Guess = typeof attempts[keyof typeof attempts] | "pass";
export type Reading = "uncertain"|"someone"|"chance"|"limited"|"odd"|"natural"|"power"|"divine"|"doubt"|
  "familiar"|"friend"|"guarded"|"space"|"comfortable"|"kind"|"pushy";
export type Reaction = {move?:Move; reading?:Reading;offer?:Offer;later?:true;remember?:true;show?:true;useTime?:string;after?:string};
export type FreeMoment={id:string;text:string;at:number;follows?:string;place?:string;until?:number;options?:Record<string,string>};
export type Stage = {action:string;serial:number;start:number};
export type Encounter = {v:1|2; stage:Stage|null; answer?:{to:string;guess:Guess};
  through?:number;sky?:SkyMemory;occasion?:Occasion;pick?:Pick;cancel?:string;picture?:Sketch;free?:FreeMoment;confiding?:true;ownTime?:OwnTime};
export type Tag = "first"|"again"|"exchange"|"unanswered"|"claim"|"selfReported"|"observed"|"matched"|"missed"|"varied"|
  "days"|"canPlay"|"company"|"shown"|"paused"|"reserved"|"kept"|"due"|"calledOff"|"sketching"|"picture"|"changedSky"|
  "nowRight"|"nowWrong"|"passed"|"initiative"|"return"|"leftOpen"|"twice"|"metBefore"|Reading;
export type VoiceEntry = {
  id:string; slot:string; priority:number; text:string;
  need?:readonly Tag[]; exclude?:readonly Tag[]; words?:RegExp; offers?:readonly Offer[];
};
export type VoiceBook = {
  ownTime?:OwnTimePolicy;
  freeMoment?:(story:StoryState,own:ReadonlySet<string>,at:number)=>FreeMoment|undefined;
  actor:string; place:string; actions:Readonly<Record<string,RegExp>>; entries:readonly VoiceEntry[];
  life:LifeWords; games:Games;self:string; chapters:Chapters;
  literal:Record<"name"|"call"|"drop"|"ambiguous"|"quiet"|"resume"|"cancel"|"decline"|"demand"|"today"|"tomorrow",RegExp>;
  introduction:RegExp; retract:RegExp; callMe:RegExp; dropName:RegExp;
  claim:RegExp; inviteTest:RegExp; repeat:RegExp; stop:RegExp; guesses:Readonly<Record<Guess,RegExp>>;
};
export const encounterNote="voice.encounter.v1";
export const voiceTopic="想弄清那道声音看得见什么";
export const trialWindow=4*MINUTE;
const completion=(t:Turn)=>t.reply?.at??t.silence?.at;
export function gestureOf(move?:Move):Gesture|undefined {
  return move && Object.hasOwn(attempts,move) ? attempts[move as keyof typeof attempts] : move as Gesture|undefined;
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
export function liveOffer(s:InteractionState,book:VoiceBook,p:Person,at:number){
  return openOffer(before(s,book.actor).at(-1),stageFor(book,p),at);
}
function trialGuess(book:VoiceBook,previous:Turn|undefined,inputAt:number,line:string){
  if(!previous?.reply||inputAt<previous.reply.at)return;
  const guess=(Object.keys(book.guesses) as Guess[]).find(k=>book.guesses[k].test(line.trim()));
  if(guess)return {to:previous.id,guess};
}
// Exact answers to an open invitation already have a meaning. Don't ask a
// listener to classify “you waved” as a historical inquiry, or to grade it.
// This check grants no action: the encounter validates the live stage again.
export function directGameAnswer(book:VoiceBook,s:InteractionState,t:Turn,p:Person,at:number){
  if(!t.input||t.actor!==book.actor||t.choice||t.hearing||t.pointedAt)return false;
  const last=before(s,t.actor,t).at(-1),stage=stageFor(book,p);
  return !!(trialGuess(book,open(last,stage,at),t.at,t.input)||pickFor(book.games,last,stage,t.at,at,t.input));
}
export function ordinaryVoice(t:Turn) {
  if(t.input===null)return t.topic===voiceTopic;
  const scope=t.receipt?.scope;
  return !!t.receipt&&!t.choice&&!t.pointedAt&&!t.receipt.scene&&!t.receipt.chain&&
    (scope==="personal"||typeof scope==="object"&&!scope.past?.length)&&!!heardDialogue(t,t.receipt.at);
}
// A later, quiet activity can bring the last unresolved observation back to
// mind. A change of subject, refusal or previous test closes that opportunity.
export function voiceOccasion(book:VoiceBook,s:InteractionState,p:Person,at:number,story:StoryState) {
  const stage=stageFor(book,p), prior=before(s,book.actor);
  if(!prior.some(t=>heardDialogue(t,at)))return;
  const through=s.memories[book.actor]!.length;
  if(!stage){
    const free=freeMoment(book,s,at,story,through);
    if(free?.place!==p.place||p.active.some(r=>r.route))return;
    return onBreak(book,prior,free,at);
  }
  return nextOccasion(book,s,prior,stage,at,through,seenSince(book,s,prior,story,at,through));
}
// A new, witnessed opening can prompt a thought without the player sending
// another sentence. The same notice is spent by either kind of encounter.
function onBreak(book:VoiceBook,prior:Turn[],free:FreeMoment|undefined,at:number):Occasion|undefined {
  if(!free?.until||!free.options||at>=free.until||prior.some(p=>p.encounter?.free?.id===free.id)||
    quietRequested(book,prior,at))return;
  const last=prior.at(-1);
  if(last?.reply&&last.reply.at<=free.at&&free.at-last.reply.at<24*60*MINUTE&&heardDialogue(last,at))
    return {why:"break",from:last.id};
}
export function freeMoment(book:VoiceBook,s:InteractionState,at:number,story:StoryState,through=s.memories[book.actor]!.length){
  if(!book.freeMoment)return;
  const own=new Set<string>(),heard=story.observations.filter(o=>o.observer===book.actor);
  for(const m of s.memories[book.actor]!.slice(0,through))if(m.source==="claim"&&m.at<=at){
    const o=heard[Number(m.original.slice(2))];
    if(o?.fact&&o.channel!=="told"&&o.at===m.at)own.add(o.fact);
  }
  return book.freeMoment(story,own,at);
}
export function encounter(book:VoiceBook,s:InteractionState,t:Turn,stage:Stage|null,at:number,story?:StoryState,
  through=s.memories[t.actor]!.length,slot?:OwnTime):Encounter {
  const prior=before(s,t.actor,t), last=prior.at(-1);
  const previous=open(last,stage,at);
  const setting:Encounter=story?{v:2,stage,through}:{v:1,stage};
  if(story){
    if(slot&&book.ownTime&&t.input&&ordinaryVoice(t))setting.ownTime=slot;
    const sky=seenSince(book,s,prior,story,at,through);
    if(sky)setting.sky=sky;
    // Keep old openings and their already-reviewed days intact. Only a
    // voice she's actually heard can bring their shared history to mind.
    if(t.topic===confideTopic&&t.input===null&&(!t.encounter||t.encounter.confiding)&&prior.some(p=>heardDialogue(p,at)))
      setting.confiding=true;
    const free=freeMoment(book,s,at,story,through);
    if(free)setting.free=free;
    if(t.topic===voiceTopic&&t.input===null){
      const occasion=stage?nextOccasion(book,s,prior,stage,at,through,sky):onBreak(book,prior,free,at);
      if(!occasion)throw Error("没有主动交流的经历");
      setting.occasion=occasion;
    }
    if(ordinaryVoice(t)&&t.input){
      const line=heardDialogue(t,at),pick=pickFor(book.games,last,stage,t.at,at,line);
      if(pick)setting.pick=pick;
    }
    if(t.input&&(ordinaryVoice(t)||separateStatement(t))){
      const planned=meeting(prior,at);
      if(planned&&["planned","now"].includes(planned.state)&&cancelsVisit(book,t,heardDialogue(t,at),planned.after))
        setting.cancel=planned.from;
    }
    const picture=pictureFor(book,s,prior,at,through);
    if(picture)setting.picture=picture;
  }
  if(previous&&ordinaryVoice(t)&&t.input){
    const answer=trialGuess(book,previous,t.at,heardDialogue(t,at));
    if(answer)setting.answer=answer;
  }
  return setting;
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

export type VoiceMenu={moves:Move[];readings:Reading[];offers?:Offer[];later?:boolean;remember?:boolean;show?:boolean;
  useTime?:Record<string,string>;after?:Record<string,string>};
export type VoicePrompt={
  chapter?:Chapter;
  nearby?:string;
  notes:Record<string,string>; menu?:VoiceMenu;
  requestedName?:string;statedName?:string;life?:Lived;self?:string; invitations?:Partial<Record<Offer,string>>;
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
  const address:Address={};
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
      const own=separateStatement(turn),heardLine=speech(book,turn,own||line);
      if(ordinaryVoice(turn)||own){
        updateAddress(address,heardLine,turn.id);
        if(heardLine.denyDivine){tags.delete("selfReported");sources.delete("对方的自称");}
        else if(turn!==t&&heardLine.divine){tags.add("selfReported");sources.set("对方的自称",turn.id);}
      }
      if(heardLine.claimSight){tags.add("claim");sources.set("对方的说法",turn.id);}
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
  if(address.requested)sources.set("对方希望的称呼",address.requested.id);
  if(address.stated)sources.set("对方自报的名字",address.stated.id);
  if(!heard&&words)tags.add("first");
  if(heard)tags.add("again");
  if(heard&&!replied)tags.add("unanswered");
  if(follows)tags.add("exchange");
  if(contact)tags.add(contact);
  if(sight)tags.add(sight);
  if(t.topic===voiceTopic&&(!t.encounter?.occasion||t.encounter.occasion.why==="sight"))tags.add("initiative");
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
  const free=t.encounter?.free;
  const sameEvent=!!free&&t.receipt?.scene?.fact===free.id&&!t.receipt.scene.idea&&!t.pointedAt;
  // Naming the very notice that made this time available should not strip
  // her of the conversation (or of her chance to decide what to do).
  const deciding=sameEvent&&!!free.options&&!!free.until&&at<free.until;
  const life=t.encounter?.v===2?livedView(book,prior,t,at,tags,sources,words,ordinaryVoice(t)||deciding,s):undefined;
  const selected=heard||words?selectEntries(book.entries,tags,words):[];
  const prompt:VoicePrompt={notes:Object.fromEntries(selected.map(e=>[e.id,e.text])),
    ...(life?{life}:{}),
    ...(address.requested?{requestedName:address.requested.name}:{}),
    ...(address.stated?{statedName:address.stated.name}:{}),
    ...(lastMove?{lastMove}:{}),...(lastTest?{lastTest}:{})};
  if(life?.readback||deciding||t.encounter?.confiding){
    prompt.self=book.self;
    prompt.menu={moves:[],readings:[]};
  }
  if(ordinaryVoice(t)){
    const said=speech(book,t,words);
    const moves:Move[]=[],readings:Reading[]=["uncertain"];
    if(follows)readings.push("someone");
    if(lastTest&&lastTest.result!=="pass"||tags.has("observed"))readings.push("chance");
    if(lastTest?.result==="right")readings.push("limited");
    if(lastTest?.now&&lastTest.result!=="pass")prompt.newImpression=readings.filter(k=>k==="chance"||k==="limited");
    else if(firstExchange)prompt.newImpression=["uncertain","someone"];
    else if(tags.has("first"))prompt.newImpression=["uncertain"];
    if(t.encounter?.stage&&!book.life.busy.includes(t.encounter.stage.action)){
      moves.push("look","nod","shake");
      if(heard)moves.push("wave");
      if(matched.size&&lastTest?.result==="right"&&!lastTest.now&&sight!=="chance")moves.push("heart");
      const invitation=!!life&&said.inviteTest;
      const ready=!lastAsk||at-lastAsk.reply!.at>=10*MINUTE||said.repeatTest||invitation;
      const interested=invitation||!life||tags.has("initiative")||said.repeatTest||said.claimSight||
        book.actions[t.encounter.stage.action]?.test(words);
      if(interested&&ready&&heard&&!lastTest?.now&&!said.stop&&
          (invitation||tags.has("claim")||tags.has("observed")||!!lastAsk))
        moves.push("testWave","testNod","testShake");
    }
    prompt.menu={moves,readings};
    if(life){
      prompt.self=book.self;
      const extra=life.possible.filter(k=>!readings.includes(k));
      readings.push(...extra);
      if(extra.length)prompt.newImpression=[...prompt.newImpression??[],...extra];
      const allowed=selected.flatMap(e=>e.offers??[]).filter(k=>k==="sketch"&&!life.choice&&
          (life.occasion==="draw"||said.draw)||
        k==="duel"&&(said.play||life.occasion==="play"||life.choice?.game==="duel"&&life.choice.answer!=="pass")||
        k==="visit"&&(said.next||!!prompt.notes["收声"]||life.occasion==="hello")||
        k==="signal"&&!life.choice&&(!life.sign||said.changeSign)&&
          (said.sign||life.occasion==="visit"));
      if(allowed.length&&!said.stop&&!t.encounter?.answer&&!t.encounter?.cancel){
        prompt.menu.offers=[...new Set(allowed)];
        prompt.invitations=Object.fromEntries(prompt.menu.offers.map(k=>[k,book.games[k].help]));
      }
      if(t.input&&!t.encounter?.pick&&!t.encounter?.answer&&!tags.has("paused")&&!life.forgotten&&!said.stop){
        prompt.menu.later=true;
        if(life.canRemember)prompt.menu.remember=true;
      }
      if(life.canShow&&moves.length&&!tags.has("space"))prompt.menu.show=true;
      if(tags.has("space")||tags.has("paused")||tags.has("guarded"))
        prompt.menu.moves=moves.filter(m=>m==="look"||m==="shake"||m==="nod");
    }
  }
  const unpinned=t.input!==null&&!t.choice&&!t.pointedAt&&!t.receipt?.chain&&!t.receipt?.scene&&!!heardDialogue(t,at);
  if(free&&life&&(sameEvent||at-free.at<90*MINUTE&&(unpinned||t.topic===voiceTopic))){
    prompt.nearby="今天"+new Date(free.at).toISOString().slice(11,16)+"，"+free.text;
    const previous=prior.slice().reverse().find(p=>p.encounter?.free?.id===free.id&&p.reaction?.useTime);
    if(previous&&free.options)prompt.nearby+="你刚才打算"+free.options[previous.reaction!.useTime!]+"，还没开始。";
    if(prompt.menu&&free.options&&free.until&&at<free.until&&!tags.has("paused")&&!life.forgotten)
      prompt.menu.useTime=free.options;
  }
  const slot=t.encounter?.ownTime,policy=book.ownTime;
  if(slot&&policy&&prompt.menu&&!prompt.menu.useTime&&life&&!life.choice&&!life.forgotten&&!t.encounter?.answer&&
      !tags.has("first")&&!tags.has("paused")&&!t.receipt?.association?.askingBack){
    const previous=recentWish(prior,t.actor,at);
    prompt.menu.after=Object.fromEntries(slot.options.map(key=>[key,policy.choices[key]!.want]));
    if(previous?.encounter?.ownTime?.serial===slot.serial&&previous.reaction?.after!=="drop")
      prompt.menu.after.drop="先放下刚才的打算";
  }
  const active=selected.filter(e=>!e.offers||e.offers.some(k=>prompt.menu?.offers?.includes(k)));
  if(active.length!==selected.length)prompt.notes=Object.fromEntries(active.map(e=>[e.id,e.text]));
  const conversation=!!words&&!t.choice&&!t.pointedAt&&!t.receipt?.chain&&!!t.receipt?.scene;
  if(life&&(prompt.menu||conversation)){
    // Keep the actor's whole observation set for the local simulator. Only
    // the active page and its topical subset reach the language model.
    const {chapter,subset}=readChapter(book,prior,t,at,tags,prompt.menu?active:[],words,!!life.personal?.impression);
    prompt.chapter=chapter;
    if(conversation)prompt.self=book.self;
    return {tags,sources,selected:subset,prompt};
  }
  return {tags,sources,selected:active,prompt};
}

export function parseReaction(raw:Json,menu:VoiceMenu|undefined,spoken:Json|undefined):Reaction {
  const r=row(raw,"move reading offer later remember show useTime after","声音反应");
  if(!menu||!Object.keys(r).length||
      r.useTime!==undefined&&(typeof r.useTime!=="string"||!menu.useTime||!Object.hasOwn(menu.useTime,r.useTime))||
      r.after!==undefined&&(typeof r.after!=="string"||!menu.after||!Object.hasOwn(menu.after,r.after)||
        typeof spoken!=="string"||!spoken.trim())||
      r.offer!==undefined&&!menu.offers?.includes(r.offer as Offer)||
      r.later!==undefined&&(!menu.later||r.later!==true)||
      r.remember!==undefined&&(!menu.remember||r.remember!==true)||
      r.show!==undefined&&(!menu.show||r.show!==true)||
      r.move!==undefined&&!menu.moves.includes(r.move as Move)||
      r.reading!==undefined&&!menu.readings.includes(r.reading as Reading))
    throw Error("当下没有这个动作或认知依据");
  const trial=r.move&&Object.hasOwn(attempts,String(r.move));
  if([r.offer,r.later,r.show,trial,r.useTime,r.after].filter(Boolean).length>1)throw Error("一次只能发起一件事");
  if(r.offer&&(typeof spoken!=="string"||!spoken.trim()))throw Error("邀请需要说给对方听");
  if(r.offer==="duel"&&/我(?:就|会|要)?出(?:的是|了)?(?:石头|剪刀|布)/u.test(String(spoken)))throw Error("猜拳不能提前报出手势");
  if((r.reading==="space"||r.reading==="guarded")&&(r.offer||r.show||trial||r.move==="heart"))
    throw Error("选择保留距离时不能同时发起亲近互动");
  if(r.move&&Object.hasOwn(attempts,String(r.move))){
    if(typeof spoken!=="string"||!spoken.trim())throw Error("试探需要本人开口询问");
    if(/(?:挥|招|摆).{0,3}手|(?:点|摇).{0,3}头|test(?:Wave|Nod|Shake)/iu.test(spoken))
      throw Error("试探不能在提问中报动作");
  }
  return r as Reaction;
}
