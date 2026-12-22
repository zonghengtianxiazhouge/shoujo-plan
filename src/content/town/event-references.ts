import type { SimulationContext } from "../../core/registry.ts";
import { DAY_MS } from "../../core/clock.ts";
import { heardText } from "../../interaction/recent-dialogue.ts";
import type { InteractionState, Turn } from "../../interaction/types.ts";
import { speechInput } from "../../model/speech-scope.ts";
import { dateText, reference, type Experience } from "./experiences.ts";
import { activityName, bought, placeName, usesResult, wording } from "./event-language.ts";
import { acquiring, activityQuestion, activitySource, askingPlace, askingTime, namedAction, ownCompletions, stopping, wrongDay } from "./event-occasion.ts";
import { quotedNote } from "./notebook.ts";
import type { Thread } from "./moments.ts";
import { asksPuzzle, isBookmark, nextPage } from "./bookmark.ts";
import { namesResult } from "./return-word.ts";
import { askForReceipt, paymentQuery, purchaseFor } from "./payment.ts";
import { lifeWords } from "./voice-life.ts";
import { voiceWindowMs } from "../../interaction/voice-window.ts";

// A meal is not the same as an invitation to sit together. A quiet repeat
// can be in her ordinary action memories without a second story event.
export const askingMealStatus=(w:string)=>/吃了|吃过|吃完|在吃|吃着|吃饭[了没过]|吃好(?:了|没|吗|嘛|呀|呢|[？?]|$)/.test(w);
// Only a short status question inherits the meal. A named food, an
// invitation or "吃完了再告诉我" must keep its own subject and intent.
export function mealDiner(t:Turn){
  if(!t.input||t.choice||t.receipt?.chain)return;
  const words=heardText(t.input,t.receipt?.scope).replace(/[\s，,。！？!?…]/g,"");
  if(!askingMealStatus(words))return;
  const match=/^(?:那|所以)?(你|澪|她们?|千夏|莉奈|诗织)?(?:现在|[那这]顿|已经|是不是|[呢饭还也都正没在有]){0,6}吃[过着完好了饭没有吗么呢嘛呀啊啦吧]*$/.exec(words);
  if(match)return !match[1]||match[1]==="你"||match[1]==="澪"?"self":"other";
}
// A personal anecdote is not a request for the matching item on her
// calendar. A question back to her or pointing at an event still wins.
function ownActivity(words:string){
  return (/我(?:的)?(?:同桌|同学|室友|同事)/u.test(words)||
    /^(?:啊|诶|唉|说起来|对了|刚才|今天|昨天|今晚|昨晚|晚饭|午饭|[,， ])*(?:我(?:自己)?|刚)(?:[^，。？！,?!]{0,12})(?:吃|喝|读|翻|看完|画了|跑了|听了)/u.test(words))&&
    !/[?？]|你|澪|咱|我们|莉奈|千夏|诗织|要不|便签|纸条|书签|说好/u.test(words);
}
const mealQuestion=(words:string)=>!/(千夏|莉奈|诗织|一起|约|旁边|坐|打算|明天|想吃|要不|饭钱|伙食|便签|纸条)/.test(words)&&
  (!/我.{0,8}(吃|饭|餐)/u.test(words)||/(你|澪).{0,12}(饭|餐|吃|呢)/u.test(words))&&
  /((早饭|早餐|午饭|午餐|中午|晚饭|晚餐).{0,9}(吃|哪|什么)|吃.{0,5}(早饭|早餐|午饭|午餐|晚饭|晚餐))/.test(words);
const mealActions=["eat-bread","eat-lunch","eat-bento","eat-home"];
function mealsOf(s:InteractionState,t:Turn){
  return s.memories[t.actor]!.filter(m=>m.source==="activity"&&m.at<=t.at&&m.timeline===s.timeline)
    .flatMap(m=>{
      const action=mealActions.find(id=>m.text==="亲历：完成了"+activityName(id));
      return action?[{at:m.at,action}]:[];
    });
}
// In the measured town a lunchbox can be opened anywhere with a seat.
// Query her own completed activities at the time the question was heard,
// not the kitchen where it was made or where she happens to be now.
function mealAt(history:SimulationContext["historyBetween"],t:Turn,words:string,since:number){
  if(t.actor!=="lead")return;
  const daysAgo=Number(/昨[天晚]|昨早/.test(words));
  const day=(Math.floor(t.at/DAY_MS)-daysAgo)*DAY_MS;
  const [from,to]=/早饭|早餐/.test(words)?[5,10.5]:/晚饭|晚餐/.test(words)?[16,24]:[10.5,15.5];
  const first=day+from*3600000,end=day+to*3600000;
  const asksWhere=askingPlace(words)||/哪里|哪儿|在哪/.test(words);
  if(t.at>=first&&t.at<end&&mealActions.some(id=>activityName(id)===t.frame?.profile[10])){
    const here=t.frame?.profile[9];
    return {own:(asksWhere&&here?"在"+here+"。":"")+"还在吃呢。",daysAgo};
  }
  const meal=ownCompletions(history,first,Math.min(t.at,end-1)).find(a=>mealActions.includes(a.action));
  if(!meal)return {own:first<since?"那一顿我记不清了。":t.at>=end?"那一顿我没吃上。":"这顿我还没吃呢。",daysAgo};
  const h=Math.floor(meal.at%DAY_MS/3600000);
  const clock=(h<11?"上午":h<13?"中午":h<18?"下午":"晚上")+(h>12?h-12:h)+
    (meal.at%3600000<60000?"点":"点多");
  const place=meal.where==="room"?"家里":meal.where==="bakery"?"面包店门口的长椅上":meal.where==="rooftop"?"天台上":
    meal.where==="classroom"?"教室里":meal.where==="canteen"?"食堂":meal.where&&placeName(meal.where);
  const where=place&&asksWhere?"在"+place+"。":"";
  const food=meal.action==="eat-bread"?"一片厚切面包":meal.action==="eat-home"?"自己做的饭":meal.action==="eat-bento"?"便利店的便当":"食堂的午餐";
  return {own:where+food+"，"+clock+"吃完的。",daysAgo};
}
export function recentMeal(s:InteractionState,t:Turn,history?:SimulationContext["historyBetween"]){
  if(!t.input||t.choice||!t.receipt||t.receipt.scope==="outside"||t.receipt.chain)return;
  const words=String(speechInput(t.input,t.receipt.scope).input);
  // She needn't have talked about her groceries for the player to see
  // her eating. A quiet meal has no page: use her frozen action, then her
  // own completion memory within the same 90-minute scene window.
  if(mealDiner(t)==="self"){
    if(mealActions.some(id=>activityName(id)===t.frame?.profile[10]))return {own:"正吃着呢。还没吃完。",daysAgo:0};
    const last=history&&t.actor==="lead"?
      ownCompletions(history,t.at-90*60000,t.at).filter(a=>mealActions.includes(a.action)).at(-1):mealsOf(s,t).at(-1);
    if(last&&t.at-last.at<=90*60000&&Math.floor(last.at/DAY_MS)===Math.floor(t.at/DAY_MS))
      return {own:wording(last.action,"tried").own,daysAgo:0};
    return {own:"你说的是哪一顿呀？",daysAgo:0};
  }
  if(!mealQuestion(words))return;
  if(history)return mealAt(history,t,words,s.since);
  const day=Math.floor(t.at/DAY_MS)-(/昨天|昨晚/.test(words)?1:0);
  const hour=/早饭|早餐/.test(words)?8:/晚饭|晚餐/.test(words)?19:12;
  const meals=mealsOf(s,t).filter(m=>Math.floor(m.at/DAY_MS)===day);
  const time=(at:number)=>Math.floor(at%DAY_MS/3600000);
  const meal=meals.sort((a,b)=>Math.abs(time(a.at)-hour)-Math.abs(time(b.at)-hour))[0];
  if(!meal?.action||Math.abs(time(meal.at)-hour)>5)return {own:"那一顿呀……我一时想不起来了。",daysAgo:0};
  const h=time(meal.at),clock=(h<5?"凌晨":h<12?"上午":h===12?"中午":h<18?"下午":"晚上")+
    (h>12?h-12:h)+((meal.at%3600000)<60000?"点":"点多");
  const where=/(哪里|哪儿|在哪)/.test(words)&&meal.action!=="eat-lunch"?"在哪儿我倒记不清了。":"";
  const line=wording(meal.action,"tried").own.replace(/^我/,"");
  return {own:where+"我记得是"+clock+"，"+line,daysAgo:Math.floor(t.at/DAY_MS)-day};
}

// This is the place and end (or interruption) of a witnessed activity,
// not the scheduled start, her current location or another person's plans.
export function occasion(s:InteractionState,t:Turn,r:Experience){
  const f=r.fact,action=r.action;
  if(!action||!f.actors.includes(t.actor)||!["objective","activity"].includes(f.kind)||
    r.phase&&!["tried","back","later","done","stopped"].includes(r.phase))return;
  const w=String(speechInput(t.input,t.receipt?.scope).input??"");
  if(!w||/明天|下次|改天|打算|预约|约的|约好|几(?:点|号)再/.test(w))return;
  if(r.phase!=="stopped"&&askingMealStatus(w)&&["cook","cook-fresh"].includes(action)){
    // A repeat dinner doesn't make a second story row. Her own completion
    // memory can still place it after cooking. Never assert a specific lot.
    const after=mealsOf(s,t).find(m=>usesResult(action,m.action,m.at-f.at));
    if(after)return {afterCooking:{when:dateText(after.at),own:wording(after.action,"tried").own}};
    return;
  }
  if(!askingTime(w)&&!askingPlace(w))return;
  if(wrongDay(w,t.at,f.at))return {happened:null};
  const where=f.place&&placeName(f.place);
  return {happened:{when:dateText(f.at),...(where?{where}:{})}};
}

export const checkingTime=(words:string)=>/(不是说|[之以]前说|原[本来]|刚才说).{0,6}(?:[两一二三四五六七八九十\d]+点|\d\d?:\d\d)/.test(words);
export const whenAsked=(words:string)=>(checkingTime(words)||/几点|几号|哪天|哪一天|在哪[里儿]?(?:[见碰等]|会合)|约(?:的|好)?(?:是|在)?哪|约.{0,4}时间|什么时候|什么地方|有什么(约|安排)|有约吗/.test(words))&&
  !/再约|改天|换个时间|另找|再找|什么时候再|以前|之前|上回|上次/.test(words);
export const current=(rows:Experience[],thread:Thread)=>rows.filter(r=>r.thread===thread&&r.phase!=="tried").at(-1)
  ??rows.filter(r=>r.thread===thread).at(-1);
// A pronoun can refer to a conversation, never to the most recent
// unrelated item in a diary. A new, unrelated exchange ends this shortcut.
export const previousTurn=(state:InteractionState,t:Turn)=>Object.values(state.turns)
  .filter(p=>p.actor===t.actor&&p.reply&&p.id!==t.id&&p.reply.at<=t.at&&t.at-p.reply.at<=2*DAY_MS).at(-1);
const aboutNow=(words:string)=>/后来|然后呢|再后来|之后呢|有消息|有进展|有下文|结果呢|现在呢|用上|怎么样了|谁先|轮到谁|这(?:次|回)|自己.{0,3}(做|算|写)|做到了吗|成了没|有回音|还记得吗/.test(words);
const shortReply=(words:string)=>/^(?:[哎诶欸嗯噢哦咦唔啊呀哈…，,。\s]*)(?:这次|这回|那(?![本张个道])|后来|然后呢|再然后|所以|她呢|你呢|怎么样|轻松|好多了|松了口气|还好|还成|有结果|有消息|有进展|有下文|有回音|谁先|你俩|你们俩|还差多少|现在呢|成了没|是不是好|试过没|自己算|上次说的)/.test(words);
export const askingBack=(words:string)=>/(?:上次|上回|之前|不是|答应|说好|说要).{0,13}(?:告诉我|跟我说|和我说|报个信|回音|有消息|有结果|有下文)|答应我(?:的|那).{0,6}(?:呢|怎么样)/.test(words);
// Remembering a sentence is distinct from confirming its content, asking
// what somebody wrote on a form, or asking for the outcome of a promise.
export function recallingWords(words:string){
  const match=/(我|你)(?:刚才|刚刚|方才|刚|之前|前面|当时|上回|上次|那时|原来|最初|一开始)?(?:怎么)?(说|讲|猜|回|答|问)(?:过|了|的|我|你|是|来着|道)?(?:的|是|过|了)?(?:哪句|什么|啥|哪个|哪一个)/.exec(words)
    ??/(我|你)(?:刚才|刚刚|之前|当时|上回|上次|那时|原来|一开始)(?:是)?怎么(说|讲|猜|回|答|问)(?:的|来着)/.exec(words);
  if(!match||/帮我|让(?:你|我)|要(?:你|我)|想(?:你|我)|要不|不如|建议|别人|她说|跟她|对她|转告|代我|演一遍|排练/.test(words))return;
  if(!/记得|记不记得|刚|方才|之前|前面|当时|上回|上次|那时|原来|最初|一开始|来着/.test(words))return;
  return match[1]==="你"?"reply":match[2]==="猜"?"guess":"player";
}
export const guessed=(line:string)=>/我猜|电池|电源|门铃|停电|按铃|可能|估计|没准|说不定|兴许|会不会|也许|我押|我觉得/.test(line)&&
  !/你猜|先猜|猜猜|猜呢|猜对|谜底|答案|告诉我|怎么还会|谁按的|提醒我|记得吗|便签|纸条/.test(line);
export function continuation(rows:Experience[],from:Experience,words:string){
  if(from.retryOf||from.phase==="missed"||from.phase==="stopped"){
    // An agreed retry has its own decision and its own possible failure.
    // Keep a question about the original promise on the original attempt.
    if(askingBack(words)||recallingWords(words))return from;
    if(!/后来|之后呢|然后呢/.test(words)&&/当时|那时候|原来|最初|第一次|头一回|一开始|上回为|上次为/.test(words)){
      let first=from;
      for(let i=rows.length-1;i>=0&&first.retryOf;i--)if(rows[i]!.fact.id===first.retryOf)first=rows[i]!;
      return first;
    }
    if(aboutNow(words)||/再约|重约|重新约|再去.{0,10}[了吗没]|谈上|聊上/.test(words)){
      let attempt=from;
      for(const row of rows){
        if(row.retryOf===attempt.fact.id||attempt!==from&&row.decision===attempt.decision)attempt=row;
      }
      if(attempt!==from)return attempt;
    }
  }
  // On an unfinished entry, “喝完了吗” follows its own resumption, not
  // the newest drink in town. “当时” and “停下” still mean the earlier page.
  if(from.phase==="stopped"&&from.action&&(namesResult(words)||/用上|用掉|散场/.test(words))&&
    !/当时|那时候|停下|打断|中断/.test(words)){
    const later=rows.find(r=>r.phase==="later"&&r.action===from.action&&r.earlier?.includes(from.fact.id));
    if(later)return later;
  }
  if(from.thread==="book"&&(aboutNow(words)||nextPage(words))&&!recallingWords(words)&&
    !/当时|那时候|那时|原来|当初|一开始|那天|以前|几点|时候买/.test(words)){
    let page=from;
    for(const r of rows)if(isBookmark(r)&&r.earlier?.includes(page.fact.id))page=r;
    if(page!==from)return page;
  }
  if(acquiring(words)||stopping(words)){
    const exact=(r:Experience)=>stopping(words)?r.phase==="stopped":r.action&&bought(r.action);
    if(exact(from))return from;
    const before=rows.filter(r=>from.earlier?.includes(r.fact.id)&&exact(r));
    if(before.length===1)return before[0]!;
  }
  // A specific question can mean the use of a purchase, not the purchase
  // itself. Follow only the actual consumption receipts, in order.
  if(askingMealStatus(words)||/喝完|喝了|看完|用掉|用上|用过|(?:取|拿|翻)出(?:来|去)/.test(words)){
    let item=from;
    for(const r of rows){
      if(!r.action||!item.action||!r.earlier?.includes(item.fact.id)||
        !usesResult(item.action,r.action,r.fact.at-item.fact.at))continue;
      item=r;
    }
    if(item!==from)return item;
  }
  if(!(aboutNow(words)||checkingTime(words)))return from;
  // An unqualified "后来呢？" just after her promised report is still
  // about that report. A quieter use can be requested explicitly above.
  const quietUse=(r:Experience)=>from.promised&&!r.promised&&!r.note&&from.action&&r.action&&
    usesResult(from.action,r.action,r.fact.at-from.fact.at);
  // Only receipt-linked observations count. If a lead reaches two different
  // undertakings, keep it on the named one rather than choosing at random.
  const next=rows.filter(r=>r.earlier?.includes(from.fact.id)&&r.fact.order>from.fact.order&&!quietUse(r)&&
    (r.thread===from.thread||r.promised||r.note||r.fromPlayer&&r.action!=="rest"||r.label.startsWith("class-")||
      from.action&&r.action&&usesResult(from.action,r.action,r.fact.at-from.fact.at)));
  if(!next.length)return from;
  const marked=next.filter(r=>r.note||r.promised);
  const pick=marked.at(-1)??next.at(-1)!;
  if(from.decision&&next.some(r=>r.decision===from.decision)){
    const status=rows.filter(r=>r.decision===from.decision).at(-1)!;
    if(!status.date||status.fact.order>=pick.fact.order)return status;
  }
  if(!marked.length&&next.some(r=>r.thread!==pick.thread&&r.action!==pick.action))return from;
  return pick.decision?rows.filter(r=>r.decision===pick.decision).at(-1)!:pick;
}
export function focus(rows:Experience[],state:InteractionState,t:Turn) {
  // While the player was typing, the same appointment may have moved,
  // failed or finished. Only its own newer receipt can carry the focus on.
  if(t.pointedAt){
    const selected=rows.find(r=>r.fact.id===t.pointedAt);
    return selected?.decision?rows.filter(r=>r.decision===selected.decision).at(-1):selected;
  }
  const previous=previousTurn(state,t);
  const words=String(speechInput(t.input!,t.receipt?.scope).input).trim();
  // A preference of the speaker is not a query about her own most recent
  // purchase of that item. A deliberately pointed-at event above still wins.
  if(lifeWords.preference.test(words)||lifeWords.dislike.test(words)||lifeWords.forget.test(words)||ownActivity(words))return;
  const result=previous?.reply?.takeIdea?rows.filter(r=>r.planTurn===previous.id).at(-1):undefined;
  const referenceId=result?.fact.id??reference(previous);
  const prior=rows.find(r=>r.fact.id===referenceId);
  const diner=mealDiner(t);
  if(diner){
    if(diner==="other"||!prior)return;
    const meal=continuation(rows,prior,words);
    if(meal.action&&(mealActions.includes(meal.action)||["cook","cook-fresh","eat-pudding"].includes(meal.action))&&
      Math.floor(meal.fact.at/DAY_MS)===Math.floor(t.at/DAY_MS))return meal;
    return;
  }
  if(recallingWords(words))return referent(rows,words,referenceId,t.at)??rows.find(r=>r.fact.id===referenceId);
  const inquiry=paymentQuery(t,previous,state),payment=inquiry?.words;
  if(payment&&askingBack(words)){
    const reports=rows.filter(r=>r.waiting||r.promised);
    const id=reports.length===1?reports[0]!.fact.id:referenceId;
    const due=purchaseFor(reports,payment,t.at,id);
    if(due)return due;
  }
  if(inquiry)return purchaseFor(rows,inquiry.words,t.at,inquiry.source?reference(inquiry.source):referenceId,false,inquiry.items);
  if(askForReceipt(words))return purchaseFor(rows,words,t.at,referenceId);
  const activity=activityQuestion(t,state,previous);
  if(activity)return activitySource(rows,activity);
  const pastDay=/昨天|昨晚|前天/.test(words);
  if(!checkingTime(words)&&(pastDay||(askingTime(words)||askingPlace(words))&&
    /刚才|那天|上次|那回|那会儿|当时|完的|做完|画完|读完|停下|吃完|喝完|买的|买到|结束/.test(words))){
    const day=Math.floor(t.at/DAY_MS)-(/前天/.test(words)?2:/昨天|昨晚/.test(words)?1:0);
    const then=pastDay||/今天|刚才/.test(words)?rows.filter(r=>Math.floor(r.fact.at/DAY_MS)===day):rows;
    const hit=referent(then,words,referenceId,t.at)??(!pastDay&&then.find(r=>r.fact.id===referenceId));
    if(hit)return continuation(rows,hit,words);
  }
  if(whenAsked(words)){
    const named=/莉奈|千夏|诗织|班主任|老师|补课|分工|午饭|食堂|午休|小说|买书|音乐|饭钱|预算|复习|笔记|测验|考试|速写|画画|跑步|河边|看书|图书馆/.test(words)||!!namedAction(rows,words);
    const about=named?referent(rows,words,referenceId,t.at):rows.find(r=>r.fact.id===referenceId);
    const times=rows.filter(r=>r.date&&r.date.start>=t.at&&!rows.some(n=>n.fact.order>r.fact.order&&n.decision===r.decision))
      .sort((a,b)=>a.date!.start-b.date!.start);
    const exact=times.find(r=>about?.decision?r.decision===about.decision:r.thread===about?.thread);
    if(exact)return exact;
    if(about?.phase==="passed"||about?.phase==="missed")return about;
    if(about?.decision)return rows.filter(r=>r.decision===about.decision).at(-1);
    if(!named&&times.length&&!checkingTime(words))return times[0];
  }
  if(quotedNote(words)){
    const mention=referent(rows,words.split(/[「“"]/u)[0]!,referenceId,t.at);
    return mention??rows.find(r=>r.fact.id===referenceId)??rows.filter(r=>r.weight>=3&&t.at-r.fact.at<3*3600000).at(-1);
  }
  if(/(?:咱们|我们|我写|我留|当时|那张|下次).{0,5}(便签|小纸条|纸条)|你(添|补|续).{0,3}(一行|什么|哪句)|(便签|纸条|便笺).{0,8}(添|补|续|写|下文|空着|后来|第二行)|写的那一行/.test(words)){
    const notes=rows.filter(r=>r.note||r.pendingNote);
    const named=referent(notes,words,undefined,t.at);
    if(named)return named;
    const last=notes.sort((a,b)=>
      (a.pendingNote??a.note)!.order-(b.pendingNote??b.note)!.order).at(-1);
    if(last)return last;
  }
  // An explicit reminder survives a longer absence than a pronoun. A
  // promise to report back is different from a proposal to go and do it.
  if(askingBack(words)){
    const reports=rows.filter(r=>r.promised||r.waiting||r.unfulfilled);
    const named=referent(reports,words,undefined,t.at);
    if(named)return named;
    const active=reports.find(r=>r.fact.id===referenceId||referenceId&&r.earlier?.includes(referenceId));
    if(active)return active;
    if(reports.length===1)return reports[0];
  }
  if(prior&&isBookmark(prior)&&nextPage(words)&&!/图书馆|功课|题目|作业|老师|那道题/.test(words))
    return continuation(rows,prior,words);
  if(askingMealStatus(words)&&/布丁|便当/.test(words)){
    const food=namedAction(rows,words);
    return food&&continuation(rows,food,words);
  }
  const chatting=previous?.encounter?.v===2&&!referenceId&&t.at-previous.reply!.at<=voiceWindowMs;
  const found=referent(rows,words,referenceId,t.at,!chatting);
  if(found)return continuation(rows,found,words);
  if((shortReply(words)||askingTime(words)||askingPlace(words)||namesResult(words)||
    prior?.retryOf&&/当时|原来|最初|第一次|头一回|上回|上次/.test(words))&&!mealQuestion(words)){
    if(prior)return continuation(rows,prior,words);
    // Her new report can arrive days after the last question. From that
    // scene, before either has spoken again, "这回…" can mean this one.
    if(!previous){
      const fresh=rows.filter(r=>r.promised&&t.at-r.fact.at<3*3600000);
      if(fresh.length===1)return fresh[0];
    }
  }
}
function referent(rows:Experience[],words:string,previous:string|undefined,at:number,allowFresh=true){
  const recent=(topic:Thread)=>current(rows,topic);
  const detail=(label:string)=>rows.filter(r=>r.label===label).at(-1);
  if(mealQuestion(words))return;
  if(/书谜|图书馆.{0,8}(谜|线索)/.test(words))return recent("story:reading-focus");
  if(asksPuzzle(words)){
    const bookmark=rows.filter(isBookmark).at(-1);
    if(bookmark)return bookmark;
  }
  if(/分组|进组|一组|落单/.test(words)&&/诗织|换笔记/.test(words)&&detail("class-peer-held"))return detail("class-peer-held");
  if(!/千夏|诗织|莉奈|她们|同学/.test(words)){
    if(/给自己定|小目标|最近.{0,5}(打算|坚持|想做什么|在试什么)|这几天.{0,4}(想做|坚持)|你的目标|自己想做的事/.test(words)){
      const which=/做饭|开火|热饭/.test(words)?"home-meals":/速写|画画/.test(words)?"sketch-pages":
        /读书|看书|小说/.test(words)?"book-notes":undefined;
      return rows.filter(r=>r.goal&&(!which||which===r.goal.key)).at(-1);
    }
    const prior=rows.find(r=>r.fact.id===previous);
    if(prior&&/^(?:那|要不|不如|咱们|你)?(?:明天|改天|下回)?.{0,3}(给自己留点时间|再抽点时间|留个空当|腾点时间再试)/.test(words))return prior;
    if(prior?.goal&&/^(为什么|怎么想的|怎么突然|什么让你|后来|这件事|然后呢|再后来|是因为|那坚持|坚持下来|还差|做到了|做到哪|怎么样了|接着呢)/.test(words))
      return recent(prior.thread);
  }
  if(/(约|找|邀|问).{0,7}诗织.{0,10}(读书|换|看|笔记)|和诗织.{0,6}(交换|读书)|交换.{0,4}(读书|阅读)笔记/.test(words)){
    if(/换过|换完|换好|换了|了吗|怎么样|后来|那次/.test(words)){
      const meeting=rows.filter(r=>r.action==="shared-reading").at(-1);
      if(meeting)return meeting;
    }
    const latest=rows.filter(r=>r.action==="shared-reading"||r.action==="read"||r.action==="library-read").at(-1);
    if(latest)return latest;
  }
  if(!/莉奈|千夏|诗织|分工|饭钱|生活费|伙食|校舍|[那这]道题|预约|书签|[那这]本|问老师/.test(words)){
    const detail=namedAction(rows,words);
    if(detail)return detail;
  }
  if(/买.{0,6}书|书.{0,8}买|买.{0,4}小说|小说.{0,8}买|那本|书店/.test(words)){
    if(acquiring(words)&&detail("book-bought"))return detail("book-bought");
    return recent("book")??recent("life:browse-books");
  }
  if(/(饭钱|伙食|生活费)/.test(words)&&/(留|放一边|搁着)/.test(words)&&recent("book")?.fact.tag==="book-window")
    return recent("book");
  if(/截图|传言|流言|谣言|断章取义|聊天记录|起哄/.test(words))return detail("rumour-in-class");
  if(/考试|考卷|测验|小测|试卷/.test(words))return recent("exam");
  if(/检查校舍|校舍|停课|取消了课/.test(words))return recent("school");
  if(/生活费|伙食费?|开支|省钱|手头|饭钱|记账|账本|预算|给家里|食材|买菜|做饭|煮饭|便当|做顿|做一顿/.test(words))return recent("money");
  if(/复习|功课|补习|补课|落下的课|成绩|作业本|[那这]道?题|习题|练习册|补笔记|笔记.{0,3}补|答疑|去问老师|课本/.test(words))return recent("study");
  if(/交换.{0,2}笔记|诗织|读书笔记/.test(words))return recent("friends");
  if(/班主任/.test(words)&&!/莉奈|千夏|诗织|停课|通知|核对名单/.test(words))
    return rows.filter(r=>r.action==="teacher-talk").at(-1)??recent("sheet");
  if(/速写|画画|画了|画的|画完|画一会|画几笔|素描/.test(words))return recent("life:sketch");
  if(/听.{0,4}歌|耳机|音乐|听歌/.test(words))return recent("life:listen-music");
  if(/雨声|听雨/.test(words))return recent("life:listen-rain");
  if(/天气|变天|下雨/.test(words))return recent("life:weather");
  if(/开门|关门|营业/.test(words))return recent("life:venue");
  if(/河边|河岸/.test(words))return recent("life:riverside");
  if(/跑步|慢跑/.test(words))return rows.filter(r=>r.action==="park-run"||r.action==="track").at(-1);
  if(/图书馆/.test(words))return rows.filter(r=>r.action==="library-read"||r.action==="library-study").at(-1);
  if(/公园/.test(words)&&!/千夏/.test(words))return rows.filter(r=>r.fact.place==="park").at(-1);
  if(/(走|离开|跑掉|没等|先回).{0,5}(了|的|吗|啊|呢)|为什么走/.test(words)&&!/千夏|诗织/.test(words)){
    const exit=rows.filter(r=>r.fact.tag==="sheet-left").at(-1);
    if(exit&&(/莉奈/.test(words)||at-exit.fact.at<DAY_MS))return exit;
  }
  if(/莉奈|分工|分组|班主任|那一?栏|表格|那张表|草稿|小组/.test(words))return recent("sheet");
  if(/午饭|午餐|午休|千夏|食堂|同桌/.test(words))return recent("lunch");
  if(/小说|那本书|书签|夹.{0,3}便签/.test(words))return recent("book");
  if(/翻了几页|读到哪|看书|读书/.test(words))return rows.filter(r=>r.action==="read"||r.action==="library-read").at(-1)??recent("book");
  if(/今天.{0,3}(发生|怎么样)|有什么事|发生什么|最近.{0,3}(还好|怎么样|有什么)/.test(words)){
    return rows.filter(r=>at-r.fact.at<=2*DAY_MS&&r.weight>1).sort((a,b)=>a.weight-b.weight).at(-1);
  }
  // “那你信我是神明了吗” and “那再来一局” address the listener.
  // The initial 那 alone must not point at an unrelated recent town event.
  if(/神明|我是谁|看得见你|能看见你|猜拳|再来一局|暗号|比个?心|我(?:以前|现在|更|最)*喜欢|我让你记|那句话|明晚.{0,6}聊天/u.test(words))return;
  if(/^(?:那[就你]?|你|你就|以后|到时候|要不|这件事|那件事|到时|下次|记得|回头|等|好[呀啊的]?[,，]?)?(?:有了?.{0,3}(消息|下文|进展|变化|结果|新动静)|再告诉我|跟我说一声|改天再|再试一次|换个时间|没成也|先歇|先休息)|^(?:今天|今晚|回家|要不|你).{0,4}(?:歇一会|休息|缓一缓)/.test(words)){
    const prior=rows.find(r=>r.fact.id===previous);
    if(prior)return prior;
    const fresh=rows.filter(r=>r.weight>=2&&at-r.fact.at<3*3600000);
    return fresh.at(-1);
  }
  if(/^(这件|有了|下回|下次|再试|回头|有消息|有进展|有下文|记得|那|然后|后来|结果|她呢|怎么办|怎么样|再后来|之后|所以|还没|要不|先写|咱们练|我陪你练|我们练|你还好|现在呢|还好吗|你会试|试了吗|还记得吗)/.test(words)){
    const prior=rows.find(r=>r.fact.id===previous);
    if(prior)return prior;
    if(!allowFresh)return;
    const r=rows.filter(r=>r.weight>=2).at(-1);
    if(r&&at-r.fact.at<3*3600000)return r;
  }
}
