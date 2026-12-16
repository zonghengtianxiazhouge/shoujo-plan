import { DAY_MS } from "../core/clock.ts";
import { MINUTE } from "../life/types.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import type { Turn } from "./types.ts";
import type { Reading, Tag, VoiceBook } from "./voice-book.ts";
import { dayOf, lastWhere, recentWish, rememberedWish, sharedMemory, skyLine, stamp, type Memento } from "./voice-memory.ts";
import { recallShared } from "./voice-recall.ts";
import { dialogueWindow, voiceWindowMs, type VoiceExchange } from "./voice-window.ts";
import { personalRecall, type PersonalRecall } from "./voice-personal.ts";
import { selectedEpisodes } from "./voice-association.ts";
import { speech } from "./voice-speech.ts";
import type { InteractionState } from "./types.ts";
import { motifNames, pickLine, signNames, type Pick } from "./voice-scenes.ts";

// Authorable hypotheses are not relationship points or world facts. One
// reading replaces only the previous interpretation in its own dimension.
export const outlook:Record<Reading,{axis:string;thought:string}>={
  uncertain:{axis:"交流",thought:"还拿不准声音的来处"},someone:{axis:"交流",thought:"那头有人听得见"},
  chance:{axis:"视野",thought:"也许是蒙的"},limited:{axis:"视野",thought:"那头有时看得见"},
  odd:{axis:"能力",thought:"那次变化蹊跷"},natural:{axis:"能力",thought:"天象只是巧合"},
  power:{axis:"能力",thought:"也许真能影响天气"},
  divine:{axis:"身份",thought:"有点相信那头自称的身份"},doubt:{axis:"身份",thought:"不相信那头自称的身份"},
  familiar:{axis:"相处",thought:"已经有些熟了"},friend:{axis:"相处",thought:"私下当朋友了"},
  guarded:{axis:"相处",thought:"想保持距离"},space:{axis:"隐私",thought:"暂时不想被看"},
  comfortable:{axis:"隐私",thought:"自己决定什么时候给对方看"},
  kind:{axis:"用意",thought:"觉得对方有体谅我"},pushy:{axis:"用意",thought:"觉得对方在摆布我"},
};
export const reasons={
  sight:"独处时忽然又想起那头说能看见你。",
  return:"现在换了件事做，你想起先前搁下的那句话。",
  visit:"你们说好的时间到了。你可以试着叫一声；不知道那头在不在。",
  picture:"上次选的那页画，你已经画过了。忽然想让那头也看看。",
  weather:"安静下来时，先前天气的变化又浮上心头。",
  break:"课间忽然多了一点自己的时间。你可以自己打算怎么过，想起那头也未必非得出声。",
  play:"手里有了一点空，又想起上次跟那头猜拳的情形。",
  hello:"忽然想到那头，不知道这会儿在不在。没事也可以只打个招呼。",
  draw:"你正在画画。要不要叫那头帮你出个主意？",
  started:"先前和那头聊到的事，你真的动手了。想说就说眼前的一点小事，也可以自己安静地做。",
  revisit:"手头正在做的事，让你想起那头曾特意说过的一句话。想起就好，说不说都由你。",
};
export type Lived={
  personal?:PersonalRecall;wish?:string;present?:{from:string;actionsOnly:boolean};
  facts:string[]; recall:Memento[]; possible:Reading[];canRemember:boolean;canShow:boolean;
  occasion?:keyof typeof reasons; choice?:Pick; sign?:"nod"|"wave";taste?:string;
  exchanges:VoiceExchange[]; outlook:Partial<Record<Reading,string>>; forgotten?:true; missing?:true; readback?:true;
};
function currentReadings(prior:Turn[],at:number){
  const current=new Map<string,{id:string;reading:Reading}>();
  for(const p of prior){
    const reading=p.reaction?.reading, done=p.reply?.at??p.silence?.at;
    if(reading&&done!==undefined&&done<=at)current.set(outlook[reading].axis,{id:p.id,reading});
  }
  return current;
}
export function livedView(book:VoiceBook,prior:Turn[],t:Turn,at:number,tags:Set<Tag>,sources:Map<string,string>,line:string,ordinary:boolean,s:InteractionState):Lived {
  const w=book.life, setting=t.encounter!, occasion=setting.occasion, p=setting.pick;
  const choice=t.receipt?.association??undefined,said=speech(book,t,line);
  // While restoring an old request do not let the answer it received into the input.
  const now:Turn={...t,reply:null};delete now.silence;delete now.reaction;
  const state=sharedMemory(book,[...prior,now],at), current=currentReadings(prior,at);
  const view:Lived={facts:[],recall:[],possible:[],canRemember:false,canShow:false,exchanges:[],outlook:{}};
  for(const [axis,{reading,id}] of current){
    if(axis==="身份"&&!tags.has("selfReported"))continue;
    tags.add(reading);view.outlook[reading]=id;
    sources.set(axis+"印象",id);
  }
  const add=(...rs:Reading[])=>{for(const r of rs)if(!tags.has(r)&&!view.possible.includes(r))view.possible.push(r);};
  if(state.pause)tags.add("paused");
  if(state.days.size>=2||state.days.size&&ordinary&&line&&!state.days.has(dayOf(at)))tags.add("days");
  const time=state.appointment;
  if(time){
    const recent=dayOf(at)<=dayOf(time.after)+1;
    const related=w.memory.visit.test(line);
    if(time.state==="planned"||time.state==="now"){
      tags.add("reserved");
      if(time.state==="now")tags.add("due");
      if(!p&&ordinary&&(related||recent||occasion?.why==="visit"))
        view.facts.push("你们约的是 "+stamp(time.after)+" 以后都有空的时候。");
    }
    if(time.state==="met"&&(time.by===t.id||related))tags.add("kept");
    if(time.state==="met"&&time.by!==t.id)tags.add("metBefore");
    if(time.state==="cancelled"&&(time.by===t.id||related))tags.add("calledOff");
    if(time.state==="passed"&&related)view.facts.push("约的那晚过去了。那时没听见那头说话，原因不清楚。");
    sources.set("约好的时间",time.from);
    if(time.by)sources.set("约定后来",time.by);
  }
  if(p){
    view.choice=p;
    sources.set("上一份邀请",p.to);
    view.facts.push(pickLine(p,true));
  }
  if(occasion){
    view.occasion=occasion.why;view.facts.push(reasons[occasion.why]);
    sources.set("想到那次",occasion.from);
  }
  const rememberedSky=setting.sky??lastWhere(prior,p=>!!p.encounter?.sky)?.encounter?.sky;
  if(rememberedSky){
    sources.set("先前预告",rememberedSky.promise);sources.set("当场目击",rememberedSky.observation);
    if(setting.sky){
      tags.add("changedSky");view.facts.push(skyLine(rememberedSky));
      add("odd","natural");
      if(rememberedSky.expected===rememberedSky.seen)add("power");
    }
    if(tags.has("selfReported")&&(setting.sky||said.divine)){
      add("doubt");
      if(tags.has("power")||rememberedSky.expected===rememberedSky.seen)add("divine");
    }
  }
  if(!rememberedSky&&said.divine&&!tags.has("first")&&!tags.has("selfReported"))add("doubt");
  const signal=state.currentSignal?.encounter?.pick;
  if(signal?.game==="signal"&&signal.answer!=="pass"&&state.currentSignal){
    view.sign=signal.answer;
    if(p!==signal&&(occasion||w.memory.signal.test(line)))view.facts.push("你们说好了，想叫那头时可以"+signNames[signal.answer]+"。");
    sources.set("暗号",state.currentSignal.id);
  }
  if(state.taste){
    view.taste=state.taste.quote!;sources.set("对方说过的喜好",state.taste.from);
  }
  if(state.preferenceChange&&state.retired.size)sources.set("偏好更新",state.preferenceChange.id);
  const pictures=setting.picture;
  if(pictures){
    const shown=prior.some(turn=>turn.reaction?.show&&turn.encounter?.picture?.from===pictures.from);
    if(!shown)tags.add("picture");
    view.canShow=!shown||w.memory.picture.test(line);
    if(w.memory.picture.test(line)||occasion?.why==="picture"||!shown&&at-pictures.at<60*MINUTE)
      view.facts.push("一起挑的题材是"+motifNames[pictures.motif]+"，你已经在本子上画过。"+(shown?"之前给那头看过。":"还没给那头看过。"));
    sources.set("画的题材",pictures.from);sources.set("实际画过",pictures.completed);
  }
  const together=state.episodes.some(e=>e.kind==="signal"||e.kind==="duel"||e.kind==="picture");
  const company=tags.has("someone")||tags.has("exchange")||tags.has("days")||together;
  if(company)tags.add("company");
  if(setting.stage&&!w.busy.includes(setting.stage.action)&&ordinary&&!tags.has("first")&&p?.answer!=="pass"){
    tags.add("canPlay");
    if(setting.stage.action===w.sketch&&!prior.some(x=>x.encounter?.pick?.game==="sketch"&&
        x.encounter.stage?.serial===setting.stage!.serial))tags.add("sketching");
    if(tags.has("matched")&&!tags.has("chance")&&!tags.has("nowWrong"))tags.add("shown");
  }
  const looking=choice?choice.topic==="privacy"||choice.topic==="sight":w.boundary.test(line)||said.askToLook;
  if(looking||tags.has("nowRight")||said.press){
    add("space");
    if(said.care||tags.has("nowRight")||said.resume||said.askToLook&&!said.press)add("comfortable");
  }
  if(said.care||time?.state==="met"&&time.by===t.id)add("kind");
  if(said.press)add("pushy","guarded");
  if(together&&p&&p.answer!=="pass"||time?.state==="met"&&time.by===t.id||tags.has("days")&&tags.has("return")){
    add("familiar","guarded");
    if(tags.has("days")&&(together||tags.has("kept")))add("friend");
  }
  if((tags.has("space")||tags.has("guarded"))&&said.care)add("comfortable","familiar");
  // Some listeners classify "yesterday, when WE played..." as a past
  // question. Reopen the shared record, not a new game or a wider scope.
  const scope=t.receipt?.scope;
  const pending=recentWish(prior,t.actor,at);
  const currentWish=pending&&at-pending.reply!.at<=voiceWindowMs&&!state.withdrawn.has(pending.id)?pending:undefined;
  const returning=!!choice&&(choice.askingBack||!!choice.recall.length||choice.who==="mio");
  const reviewing=t.receipt&&!t.receipt.scene&&!t.pointedAt&&!t.receipt.chain&&!t.choice&&
    (scope==="past"&&(returning||w.memory.reply.test(line)||/咱俩|我俩|咱们|我们|猜拳|暗号|你记得我|我跟你|我说过|我告诉你|我让你记|我最喜欢|我(?:的)?第一句|我第一次|我小时候/u.test(line))||
     typeof scope==="object"&&scope.past?.length&&returning);
  if(ordinary||reviewing||setting.confiding){
    if(setting.confiding)
      view.facts.push("心里压了点事，忽然想找个人听一听。那头这会儿在不在，你也不知道。跟这个人，你想说到哪儿？也可以先不说。");
    const last=lastWhere(prior,p=>!!heardDialogue(p,at));
    if(last?.receipt&&at-last.receipt.at>=voiceWindowMs){
      const ago=dayOf(at)-dayOf(last.receipt.at);
      const when=ago===0?"今天早些时候":ago===1?"昨天":ago===2?"前天":ago+"天前";
      view.facts.push("上一次听见那头说话是"+when+"（"+stamp(last.receipt.at)+"）。");
    }
    if(w.forget.test(line)){
      view.forgotten=true;
      view.facts.push("那头不想再提那句话。给人家留一点余地。");
    }
    view.canRemember=ordinary&&!!line&&line.length<=90&&!p&&!setting.answer&&!/[?？]/u.test(line)&&!view.forgotten&&
      !said.statement&&!said.quiet&&!said.press&&line.length>=5;
    const {projection,canQuote}=personalRecall(s,book,prior,at,line,state,occasion?.from,choice,setting.confiding);
    // The conversation may have moved on before midnight. Carry the
    // fact that she asked, not any discarded text, assumed evasion or
    // supposed answer. Only the roots of thoughts actually in this turn.
    const roots=new Set(projection.echoes.flatMap(e=>e.from));
    if(!view.forgotten){
      const asked=[...roots].filter(id=>{
        const reply=s.turns[id]?.reply;
        return reply&&at-reply.at>voiceWindowMs&&/[?？]/u.test(reply.text);
      });
      if(asked.length)view.facts.push("想起这些时，你记得自己已经问过"+(asked.length===1?"一句":"好几回")+
        "。有些话聊到一半就岔开了也挺平常的。没听到下文，你就还不知道结果，留给人家想讲的时候自己讲吧。");
    }
    const usable=state.episodes.filter(e=>e.from!==t.id&&!state.withdrawn.has(e.from)&&(!state.retired.has(e.from)||e.old)&&
      (e.kind!=="words"&&e.kind!=="reply"||e.first||canQuote(e.from))&&
      (e.kind!=="later"||(state.deferred?.id===e.from||occasion?.why==="return"&&occasion.from===e.from)&&at-e.at<DAY_MS));
    if(!view.forgotten)view.recall=choice?selectedEpisodes(prior,usable,choice):recallShared(book,usable,at,line,occasion?.from);
    if(!view.forgotten&&(projection.impression||projection.echoes.length))view.personal=projection;
    // The listener may classify an episode without also setting askingBack.
    // Past answers need a selected source; recency only grounds present talk.
    const recalling=reviewing||(choice?.askingBack??w.recall.test(line));
    const wish=choice?.recall.length?recalling&&rememberedWish(prior,roots,at):!recalling&&currentWish;
    if(wish&&!view.forgotten&&!state.withdrawn.has(wish.id)){
      view.wish=wish.id;
      sources.set("忙完以后",wish.id);
    }
    // A separate personal clause can still have a present-day answer. Never
    // use it as the source for the past clause, even when both are in one turn.
    if(reviewing&&typeof scope==="object"&&scope.personal.length&&currentWish&&!view.forgotten&&choice&&!choice.recall.length){
      const asksNow=t.receipt!.meanings.some(m=>m.kind==="ask"&&scope.personal.some(part=>part.includes(m.quote)));
      if(asksNow||!choice.askingBack)view.present={from:currentWish.id,actionsOnly:!asksNow};
    }
    // Older, unassisted turns may already have a valid silence receipt.
    // Keep that menu eligibility without attaching the plan to a past answer.
    if(reviewing&&(choice||view.recall.length||view.personal?.echoes.length||currentWish&&!view.forgotten))view.readback=true;
    if(ordinary||view.readback||setting.confiding)view.exchanges=dialogueWindow(prior,at,state.withdrawn,state.attributions);
    if(recalling&&!view.recall.length&&!view.forgotten&&!view.personal?.echoes.length&&!view.wish)view.missing=true;
    if(view.recall.some(e=>e.kind==="taste"&&e.old)&&state.taste)
      view.facts.push("后来那头改口说喜欢「"+state.taste.quote+"」。");
    for(const e of view.recall)sources.set("想起："+e.kind,e.from);
    if(occasion?.why==="return"&&!view.recall.some(e=>e.kind==="later")){
      const turn=prior.find(p=>p.id===occasion.from);
      if(turn)view.facts.push("那头当时说：「"+heardDialogue(turn,at).slice(0,90)+"」。");
    }
  }
  return view;
}
