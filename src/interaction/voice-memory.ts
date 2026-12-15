import { DAY_MS } from "../core/clock.ts";
import { MINUTE } from "../life/types.ts";
import type { StoryState } from "../story/types.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import type { InteractionState, Turn } from "./types.ts";
import type { Stage, VoiceBook } from "./voice-book.ts";
import { gestureNames, pickLine, motifNames, trialOf, type Motif, type Offer } from "./voice-scenes.ts";
import { sharesSubject, tasteSubject } from "./voice-recall.ts";
import { voiceWindowMs } from "./voice-window.ts";
import { personalRecall } from "./voice-personal.ts";
import { separateStatement, speech, updateAddress, type Address } from "./voice-speech.ts";

export type Sky="starts"|"stops"|"bright";
export type SkyMemory={promise:string;observation:string;at:number;expected:Sky;seen:Sky};
export const skyWord:Record<Sky,string>={starts:"下起了雨",stops:"雨停了",bright:"天放晴了"};
export type Occasion={why:"sight"|"return"|"visit"|"picture"|"weather"|"play"|"hello"|"draw"|"revisit"|"break"|"started";from:string};
export type Sketch={from:string;motif:Motif;completed:string;at:number};
export type Memento={kind:Offer|"weather"|"words"|"reply"|"firstHeard"|"sight"|"taste"|"later"|"picture";from:string;at:number;text:string;
  quote?:string;subject?:string;old?:true;chosen?:true;first?:true};
export type LifeWords={
  sky:Record<Sky,RegExp>; retractSky:RegExp; sketch:string;busy:readonly string[];
  preference:RegExp; dislike:RegExp; cancel:RegExp; quiet:RegExp; resume:RegExp;
  care:RegExp; press:RegExp; boundary:RegExp; askToLook:RegExp; ownBoundary:RegExp;
  play:RegExp; next:RegExp; sign:RegExp;
  forget:RegExp; recall:RegExp; activityCue:Readonly<Record<string,RegExp>>;
  reminders:Readonly<Record<string,string>>;
  tastes:Readonly<Record<string,RegExp>>;
  memory:Record<Memento["kind"],RegExp>;
};
const atOf=(t:Turn)=>t.reply?.at??t.silence?.at;
export const dayOf=(at:number)=>Math.floor(at/DAY_MS);
export const stamp=(at:number)=>new Date(at).toISOString().slice(0,16).replace("T"," ");
export function lastWhere<T>(rows:readonly T[],match:(row:T)=>boolean){
  for(let i=rows.length-1;i>=0;i--)if(match(rows[i]!))return rows[i]!;
}
const personal=(t:Turn)=>!!t.encounter&&!!t.input&&!t.choice&&!t.pointedAt&&!t.receipt?.chain&&!t.receipt?.scene&&
  (t.receipt?.scope==="personal"||typeof t.receipt?.scope==="object"&&!t.receipt.scope.past?.length);

// "Leave me alone for now" also covers the ordinary town's daily chat,
// not just invitations. It does not suspend world events, mail or powers.
export function quietRequested(book:VoiceBook,turns:Turn[],at:number){
  for(let i=turns.length-1;i>=0;i--){
    const t=turns[i]!;
    if(t.actor!==book.actor||!personal(t)&&!separateStatement(t))continue;
    const line=heardDialogue(t,at);
    if(!line)continue;
    const {quiet,resume}=speech(book,t,line);
    if(quiet||resume)return quiet;
  }
  return false;
}

// The actor's ordered receipts disambiguate two effects at the same paused
// instant. Neither the player's intent nor the technical weather operation is
// an observation. Read just the visible transition of a witnessed fact.
export function seenSince(book:VoiceBook,s:InteractionState,prior:Turn[],story:StoryState,at:number,through:number):SkyMemory|undefined{
  const list=s.memories[book.actor]!;
  let expected:Sky|undefined, source:Turn|undefined;
  for(let i=prior.length-1;i>=0;i--){
    const p=prior[i]!;
    if(!p.receipt||!personal(p)&&!separateStatement(p))continue;
    if(at-p.receipt.at>DAY_MS)break;
    const line=heardDialogue(p,at);
    if(!line)continue;
    const said=speech(book,p,line);
    if(said.retractSky)return;
    expected=said.sky;
    if(expected){source=p;break;}
  }
  if(!source||!expected||prior.some(p=>p.encounter?.sky?.promise===source!.id))return;
  const cursor=list.findIndex(m=>m.source==="heard"&&m.original===source!.id);
  if(cursor<0||cursor>=through)return;
  const own=story.observations.filter(o=>o.observer===book.actor);
  for(let i=cursor+1;i<through;i++){
    const m=list[i]!;
    if(m.at>at||m.at-source.receipt!.at>60*MINUTE)break;
    if(m.source!=="claim")continue;
    const o=own[Number(m.original.slice(2))];
    if(o?.channel!=="witnessed"||o.tag!=="divine-weather"||o.at!==m.at)continue;
    const f=story.facts.find(f=>f.id===o.fact);
    if(f?.kind!=="intervention"||f.tag!==o.tag||f.at!==o.at||!f.data||typeof f.data!=="object"||Array.isArray(f.data))continue;
    const seen=f.data.sky;
    if(seen==="starts"||seen==="stops"||seen==="bright")
      return {promise:source.id,observation:o.id,at:o.at,expected,seen};
  }
}
export const skyLine=(sky:SkyMemory)=>"那头先说"+({starts:"会让天下雨",stops:"会让雨停下来",bright:"能让天放晴"})[sky.expected]+
  "，后来你自己注意到"+skyWord[sky.seen]+"。";

export function pictureFor(book:VoiceBook,s:InteractionState,turns:Turn[],at:number,through:number){
  const page=lastWhere(turns,p=>p.encounter?.pick?.game==="sketch"&&p.encounter.pick.answer!=="pass");
  const pick=page?.encounter?.pick, stage=page?.encounter?.stage;
  if(!page?.receipt||!stage||stage.action!==book.life.sketch||pick?.game!=="sketch"||pick.answer==="pass")return;
  const m=s.memories[book.actor]!.find((m,i)=>i<through&&m.at>=page.receipt!.at&&m.at<=at&&
    m.source==="activity"&&m.original==="a-"+stage.serial);
  return m?{motif:pick.answer,from:page.id,completed:m.ref,at:m.at} satisfies Sketch:undefined;
}

export type Appointment={from:string;after:number;state:"planned"|"now"|"met"|"passed"|"cancelled";by?:string};
export function meeting(turns:Turn[],at:number):Appointment|undefined{
  const made=lastWhere(turns,t=>t.encounter?.pick?.game==="visit"&&t.encounter.pick.answer!=="pass");
  const pick=made?.encounter?.pick;
  if(!made||pick?.game!=="visit"||pick.answer==="pass")return;
  const after=pick.after, end=dayOf(after)*DAY_MS+22*60*MINUTE;
  const base={from:made.id,after};
  for(let i=turns.indexOf(made)+1;i<turns.length;i++){
    const t=turns[i]!;
    if(!t.receipt||t.receipt.at>at||t.receipt.at>=end)continue;
    if(t.encounter?.cancel===made.id)return {...base,state:"cancelled",by:t.id};
    if(t.receipt.at>=after&&heardDialogue(t,at))return {...base,state:"met",by:t.id};
  }
  return {...base,state:at<after?"planned":at<end?"now":"passed"};
}

// Reconstruct only from this branch, from accepted experience and this
// person's speech. Keep attribution even for an attractive interpretation.
export function sharedMemory(book:VoiceBook,turns:Turn[],at:number){
  const words=book.life, episodes:Memento[]=[], days=new Set<number>();
  const firstReply=turns.find(t=>t.reply&&t.reply.at<=at);
  const firstHeard=turns.find(t=>heardDialogue(t,at));
  const retired=new Set<string>(),withdrawn=new Set<string>(),tasteHistory:Memento[]=[];
  const attributions=new Map<string,string>();
  let pause:Turn|undefined,lastContact:Turn|undefined,currentSignal:Turn|undefined;
  let deferred:Turn|undefined,preferenceChange:Turn|undefined,previous:Turn|undefined;
  const address:Address={},replacedHandles=new Set<string>();
  let claimed:string|undefined;
  for(const t of turns){
    const done=atOf(t), line=heardDialogue(t,at);
    // A bare answer can name something BOTH people like. Preserve who
    // originally said it alongside that answer, even after the topic turns.
    if(done!==undefined&&done<=at&&t.reply&&!t.reply.perspective&&line&&words.memory.taste.test(line)&&
        (personal(t)||t.receipt?.scope==="past"&&!t.receipt.scene&&!t.pointedAt&&!t.choice&&!t.receipt.chain)){
      const heard=lastWhere(tasteHistory,e=>!e.old&&!withdrawn.has(e.from)&&t.reply!.text.includes(e.quote!));
      if(heard&&done-heard.at>voiceWindowMs)attributions.set(t.id,stamp(heard.at)+" · "+heard.text);
    }
    const own=line&&separateStatement(t);
    const said=line&&(personal(t)||own)?speech(book,t,own||line):undefined;
    if(said){
      updateAddress(address,said,t.id,(id,replaced)=>{
        // Replacing a handle ends its use, not the whole memory of that
        // evening. Explicit removals and legacy tapes keep the old boundary.
        if(replaced&&t.receipt?.association!==undefined)replacedHandles.add(id);
        else retired.add(id);
      });
      if(said.denyDivine){
        if(claimed)retired.add(claimed);
        claimed=undefined;
      }else if(said.divine)claimed=t.id;
      if(!own&&t===firstHeard){
        const quote=line.slice(0,90)+(line.length>90?"……":"");
        episodes.push({kind:"firstHeard",from:t.id,at:t.receipt!.at,quote,text:"你头一回听见的是：「"+quote+"」"});
      }
      const {like:what,unlike:no}=said;
      const subject=tasteSubject(own||line);
      if(what||no){
        const old=lastWhere(tasteHistory,e=>!e.old&&(!no||e.quote===no)&&(!subject||!e.subject||e.subject===subject));
        if(old){
          old.old=true;retired.add(old.from);
          old.text="那头以前说过喜欢「"+old.quote+"」，后来改了口。";
        }
        if(what||old)preferenceChange=t;
        const category=subject??Object.keys(words.tastes).find(k=>words.tastes[k]!.test(what??""));
        if(what)tasteHistory.push({kind:"taste",from:t.id,at:t.receipt!.at,quote:what,...category?{subject:category}:{},
          text:"那头当时的原话：「"+(own||line)+"」"});
      }
      const forget=!own&&words.forget.exec(line);
      if(forget){
        // Hiding the original but replaying “don't bring up X” would still
        // disclose X on the next turn. The current input itself is heard.
        if(forget[1])withdrawn.add(t.id);
        const candidates=new Map([...episodes,...tasteHistory].filter(e=>(e.kind==="words"||e.kind==="taste")&&
          !retired.has(e.from)&&(!forget[1]||sharesSubject(e.quote!,forget[1]))).map(e=>[e.from,e]));
        const subject=lastWhere(turns,p=>candidates.has(p.id));
        const last=subject&&candidates.get(subject.id);
        if(last){
          // Do not immediately reintroduce the subject via an intervening
          // "do you remember …?" / quoted answer. Never erase the save log.
          withdrawn.add(last.from);retired.add(last.from);
          for(const other of turns){
            if(other.id===t.id)break;
            if(!personal(other)&&!attributions.has(other.id)||other.at<last.at)continue;
            const asked=heardDialogue(other,at);
            if((attributions.has(other.id)||words.recall.test(asked)||/[?？]/u.test(asked))&&
                sharesSubject(last.quote!,asked+" "+(other.reply?.text??""))){
              withdrawn.add(other.id);retired.add(other.id);
            }
          }
        }
      }
      if(said.quiet)pause=t;
      else if(said.resume)pause=undefined;
      if(pause||said.stop||forget)deferred=undefined;
      if(!own&&t.reply&&done!==undefined&&done<=at){
        days.add(dayOf(done));lastContact=t;
      }
    }
    if(t.encounter?.occasion?.why==="return")deferred=undefined;
    const p=t.encounter?.pick, sky=t.encounter?.sky,answer=t.encounter?.answer;
    if(p&&t.receipt&&t.receipt.at<=at&&p.answer!=="pass"){
      episodes.push({kind:p.game,from:t.id,at:t.receipt.at,text:pickLine(p,true)});
      if(p.game==="signal")currentSignal=t;
    }
    if(answer&&answer.guess!=="pass"&&t.receipt&&t.receipt.at<=at&&previous?.id===answer.to){
      const did=trialOf(previous);
      if(did)episodes.push({kind:"sight",from:t.id,at:t.receipt.at,
        text:"我"+gestureNames[did]+"。那头说我"+gestureNames[answer.guess]+"。"});
    }
    previous=t;
    if(sky&&sky.at<=at)episodes.push({kind:"weather",from:t.id,at:sky.at,text:skyLine(sky)});
    if(t.encounter?.cancel)episodes.push({kind:"visit",from:t.id,at:t.receipt!.at,text:"那头后来取消了这次碰头。"});
    if(done===undefined||done>at)continue;
    // Her own words can be remembered as speech, not as proof about the
    // other person or a silent change of permissions.
    if(t.reply&&!t.reply.perspective&&((line&&personal(t)&&!words.forget.test(line))||t.encounter?.occasion)){
      const quote=t.reply.text.slice(0,90)+(t.reply.text.length>90?"……":"");
      const first=t===firstReply;
      episodes.push({kind:"reply",from:t.id,at:done,quote,...first?{first:true}:{},
        text:(first?"你头一回开口对那头说":"你当时自己说过")+"：「"+quote+"」"});
    }
    if(t.reaction?.show&&t.encounter?.picture)episodes.push({kind:"picture",from:t.id,at:done,text:"你给那头看过自己画的"+motifNames[t.encounter.picture.motif]+"。"});
    if(line&&personal(t)&&t.reaction?.remember){
      // Exact wording stays a separate source from the private reflection.
      const own=t.reply?"你当时答：「"+t.reply.text.slice(0,90)+"」":"你当时没出声。";
      episodes.push({kind:"words",from:t.id,at:done,quote:line,chosen:true,text:"你特意记过那头的话：「"+line+"」"+own});
    }else if(!own&&said&&!p&&!answer&&!words.forget.test(line)&&!said.statement&&!/[?？]/u.test(line)){
      // Use an extract only if the subject comes up later. The complete
      // exchange is already available while it is in the short-term window.
      const quote=line.slice(0,90);
      episodes.push({kind:"words",from:t.id,at:done,quote,text:"那头当时说过：「"+quote+(line.length>90?"……":"")+"」"});
    }
    if(line&&personal(t)&&t.reaction?.later){
      deferred=t;
      episodes.push({kind:"later",from:t.id,at:done,text:"你想晚点再接这句话：「"+line.slice(0,90)+"」"});
    }
  }
  const taste=lastWhere(tasteHistory,e=>!e.old&&!withdrawn.has(e.from));
  episodes.push(...tasteHistory);
  const appointment=meeting(turns,at);
  if(appointment?.state==="met")episodes.push({kind:"visit",from:appointment.by!,at:turns.find(t=>t.id===appointment.by)!.receipt!.at,text:"你们说好晚上碰头，那头后来真的来了。"});
  const hidden=new Set([...withdrawn,...retired]);
  for(const id of replacedHandles)retired.add(id); // No longer a current claim or raw quote.
  return {episodes,days,taste,preferenceChange,pause,lastContact,retired,withdrawn,hidden,replacedHandles,
    attributions,appointment,currentSignal,deferred,nickname:address.requested?.name,statedName:address.stated?.name};
}

export function recentWish(turns:readonly Turn[],actor:string,at:number){
  return lastWhere(turns,t=>t.actor===actor&&!!t.reaction?.after&&!!t.encounter?.ownTime&&
    t.reply?.mode==="model"&&t.reply.at<=at&&dayOf(t.reply.at)===dayOf(at));
}

// A review may group multiple evenings, or include the first of two
// decisions about the same break. Don't resolve ambiguity by array order.
export function rememberedWish(turns:Turn[],roots:Set<string>,at:number){
  if(!roots.size)return;
  const latest=new Map<number,Turn>();
  for(const t of turns){
    const slot=t.encounter?.ownTime;
    if(slot&&t.reaction?.after&&t.reply?.mode==="model"&&t.reply.at<=at)latest.set(slot.serial,t);
  }
  const found=[...latest.values()].filter(p=>p.reaction!.after!=="drop"&&roots.has(p.id));
  if(found.length===1)return found[0];
}

export function nextOccasion(book:VoiceBook,s:InteractionState,prior:Turn[],stage:Stage,at:number,through:number,sky?:SkyMemory):Occasion|undefined{
  const last=prior.at(-1), done=last&&atOf(last);
  if(!last||done===undefined||done>=stage.start||!last.encounter||book.life.busy.includes(stage.action))return;
  const past=sharedMemory(book,prior,at);
  if(past.pause)return;
  const opened=(id:string,why:Occasion["why"])=>prior.some(t=>t.encounter?.occasion?.from===id&&t.encounter.occasion.why===why);
  const appointment=past.appointment;
  if(appointment?.state==="now"&&!opened(appointment.from,"visit"))return {why:"visit",from:appointment.from};
  const held=past.deferred;
  if(held&&at-atOf(held)!<DAY_MS&&!past.retired.has(held.id))return {why:"return",from:held.id};
  if(sky)return {why:"weather",from:sky.promise};
  const picture=pictureFor(book,s,prior,at,through);
  if(picture&&!opened(picture.from,"picture")&&at-picture.at<2*DAY_MS&&!prior.some(t=>t.reaction?.show&&t.encounter?.picture?.from===picture.from))
    return {why:"picture",from:picture.from};
  const line=heardDialogue(last,at), old=last.encounter.stage, said=speech(book,last,line);
  if(stage.action!==book.life.sketch&&at-done<DAY_MS&&personal(last)&&!last.encounter.answer&&!last.reaction?.offer&&
      !last.reaction?.move?.startsWith("test")&&!said.stop&&
      (said.claimSight||old&&book.actions[old.action]?.test(line)))return {why:"sight",from:last.id};
  // One new opening per shared experience. Absence never counts as rejection.
  if(!last.input||!past.lastContact||at-done>5*DAY_MS||said.stop)return;
  const connection=lastWhere(prior,t=>["someone","uncertain"].includes(t.reaction?.reading??""))?.reaction?.reading;
  const boundary=lastWhere(prior,t=>["space","comfortable"].includes(t.reaction?.reading??""))?.reaction?.reading;
  if(boundary==="space"||(!past.currentSignal&&connection!=="someone"&&past.days.size<2))return;
  const wish=recentWish(prior,book.actor,at);
  if(wish&&wish.reaction?.after===stage.action&&wish.reply!.at<stage.start&&at-wish.reply!.at<=voiceWindowMs&&!past.withdrawn.has(wish.id)&&
      !opened(wish.id,"started"))return {why:"started",from:wish.id};
  const cue=book.life.activityCue[stage.action];
  if(cue||Object.hasOwn(book.life.reminders,stage.action)){
    const {kept,reviewed,leaves}=personalRecall(s,book,prior,at,"",past);
    // A reflection can suggest a connection without a single keyword in
    // common. It can't start an activity, lift a boundary or force a reply.
    for(const leaf of [...leaves].reverse()){
      const from=leaf.from[0];
      if(leaf.remind===stage.action&&from&&!opened(from,"revisit")&&leaf.at<=stage.start)
        return {why:"revisit",from};
    }
    const reminder=cue&&lastWhere(past.episodes,e=>e.kind==="words"&&!!e.chosen&&(!reviewed(e.from)||kept.has(e.from))&&!!e.quote&&cue.test(e.quote)&&
      at-e.at>voiceWindowMs&&at-e.at<=5*DAY_MS&&!past.retired.has(e.from)&&!opened(e.from,"revisit"));
    if(reminder)return {why:"revisit",from:reminder.from};
  }
  if(stage.action===book.life.sketch)return {why:"draw",from:last.id};
  const game=lastWhere(past.episodes,e=>e.kind==="duel"||e.kind==="signal");
  if(game){
    const why=game.kind==="duel"?"play":"hello";
    if(!opened(game.from,why))return {why,from:game.from};
  }
  if(dayOf(done)<dayOf(at)&&past.days.size>=2)return {why:"hello",from:last.id};
}
