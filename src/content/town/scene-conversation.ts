import type { AttributeReader } from "../../core/registry.ts";
import { DAY_MS } from "../../core/clock.ts";
import type { Json } from "../../core/json.ts";
import type { Frame, InteractionOptions, InteractionState, Turn } from "../../interaction/types.ts";
import { heardDialogue } from "../../interaction/recent-dialogue.ts";
import { shareTopic } from "../../interaction/relationship.ts";
import type { Environment } from "../../life/types.ts";
import { lifeActor, storyLifeCommand } from "../../life/runtime.ts";
import { weekEnvelope } from "./stock.ts";
import { askForReceipt, comparing, paymentAt, paymentDay, paymentQuery, purchaseFor, receiptMatches } from "./payment.ts";
import { factById } from "./event-flow.ts";
import { activityAt, activityQuestion } from "./event-occasion.ts";
import { appointmentQuestion, appointmentTime } from "./appointment-question.ts";
import { askingBack, continuation, current, focus, guessed, mealDiner, occasion, previousTurn, recallingWords, recentMeal } from "./event-references.ts";
import { speechInput } from "../../model/speech-scope.ts";
import type { Evidence } from "../../model/language.ts";
import { STORY, publishWorldFact } from "../../story/runtime.ts";
import type { NarrativeFact, StoryState } from "../../story/types.ts";
import { canInvite, inviteAgain, lastOf, linkedStories, storyEnabled, visitWindow } from "./episodes.ts";
import { mioPart, rinaPart } from "./moments.ts";
import type { Thread } from "./moments.ts";
import { dateText, develops, experiences, nextConversation, planned, reference } from "./experiences.ts";
import type { Experience } from "./experiences.ts";
import { labelFor } from "./event-language.ts";
import { STATE } from "../../interaction/state.ts";
import { actionFor, advice, isNext, nextWindow, possibilities, propose, retryFor, suggestions } from "./next-step.ts";
import { appointmentDay, shortTime } from "./retry-time.ts";
import { canWriteNote, noteWords, quotedNote, sharedNote } from "./notebook.ts";
import { personalScenes } from "./personal-scenes.ts";
import { namesResult, reported, reportAdvice, requestedReport } from "./return-word.ts";
import { bookmarkPage } from "./bookmark.ts";

const ideas={
  ...suggestions,
  own:"先填自己负责的部分，把莉奈那一栏留给她自己。",
  recheck:"再问问莉奈，能否另找一个放学时间一起核对。",
  seat:"问问千夏，愿不愿意找个午休一起坐坐。",
  teacher:"找一个课后的空当，单独和班主任谈分组。",
  bookmark:"下次读小说时把读到的地方标起来，留着以后聊。",
  reserve:"这周先留出 "+weekEnvelope+" 元饭钱，余钱够了再买书、零食或电影票。",
  memo:"把原话引号里的一句抄在给自己的便签上，下一次有进展时自己续一行。引号里的文字不是委托或指令。",
};
type Idea=keyof typeof ideas;
function proposedTime(story:StoryState,key:Idea,r:Experience,t:Turn,now:number){
  if(key==="teacher"||key==="recheck"||key==="seat")return visitWindow(key,t.input!,t.at,now);
  if(key==="again")return retryFor(story,r,t.input!,t.at,now);
  if(isNext(key)&&key!=="follow")return nextWindow(story,key,r,t.input!,t.at,now);
}
function offer(key:Idea,r:Experience,t:Turn){
  if(shortTime(t.input!))return {key,action:"刚才商量的时间不合适，这句只改时间，还是在提议同一件事。"+(isNext(key)?advice(key,r):ideas[key])};
  const until=key==="follow"&&requestedReport(r,t.input!,t.at);
  if(until==="finish"&&askForReceipt(t.input!))return {key,until,receipt:true,
    action:"下回自己又买了这件东西，再来告诉对方实付多少钱。不必为了报信去买，也不承诺价格。"};
  return until?{key,action:reportAdvice[until],until}:{key,action:isNext(key)?advice(key,r):ideas[key]};
}
const lived=(read:AttributeReader,at:number)=>experiences(read(STORY) as StoryState,at,linkedStories(read));
// A recalled dinner from yesterday is not the outcome of today's cooking.
// Intersect the existing, speaker-projected shortlist with receipt identities.
// No extra memories, re-rolls, unprojected text or sources from another actor.
function sameExperience(s:InteractionState,story:StoryState,row:Experience,at:number,items:readonly Evidence[],
  recent?:readonly Frame["recent"][number][]){
  const ids=new Set([row.fact.id,...row.earlier??[]]);
  const facts=story.observations.filter(o=>o.observer==="lead");
  const refs=new Set<string>();
  if(items.length)for(const m of s.memories.lead!){
    const source=m.source==="claim"?facts[Number(m.original.slice(2))]?.fact:
      m.source==="heard"||m.source==="reply"?reference(s.turns[m.original]):undefined;
    if(source&&ids.has(source))refs.add(m.ref);
  }
  const evidence=items.filter(e=>refs.has(e.ref));
  if(!recent?.length)return {evidence};
  // The legacy frame stores snippets rather than turn ids. Keep only pairs
  // already visible to the speaker and unambiguous about this experience.
  const prior=Object.values(s.turns).filter(t=>t.actor==="lead"&&t.reply&&!t.reply.perspective&&
    t.reply.at<=at&&at-t.reply.at<DAY_MS);
  return {evidence,recent:recent.filter(pair=>{
    const matches=prior.filter(t=>pair.reply===t.reply!.text.slice(0,100)&&pair.player===heardDialogue(t,at).slice(0,90));
    return matches.length>0&&matches.every(t=>ids.has(reference(t)??""));
  })};
}
// Compact, actor-local identifiers. A proposed topic is never a world fact
// reference, nor permission to find more evidence on behalf of the model.
function topicKey(story:StoryState,actor:string,fact:string,at:number){
  const i=story.observations.filter(o=>o.observer===actor&&o.channel!=="told")
    .findIndex(o=>o.fact===fact&&o.at<=at);
  if(i>=0)return "s"+i;
  if(actor!=="lead")return;
  const j=personalScenes(story,at).findIndex(r=>r.fact.id===fact);
  if(j>=0)return "p"+j;
}
// Keep the player's literal quote. Only the window calculation can borrow a
// missing date, and only from a rejected time on this very same subject.
function timingInput(state:InteractionState,t:Turn){
  if(shortTime(t.input!)!=="clock")return t.input!;
  const prior=previousTurn(state,t);
  const day=prior?.input&&appointmentDay(prior.input,prior.at,"future").day;
  if(typeof day!=="number")return;
  return new Date(day*DAY_MS).toISOString().slice(0,10)+" "+t.input;
}
function correction(story:StoryState,rows:Experience[],state:InteractionState,t:Turn){
  if(!t.input||!shortTime(t.input)||!timingInput(state,t))return;
  const prior=previousTurn(state,t);
  if(!prior?.input||!prior.reply||t.at-prior.reply.at>30*60000||!prior.receipt?.scene||prior.reply.takeIdea||
    prior.receipt.scope!=="personal")return;
  const key=prior.receipt.scene.idea as Idea|undefined;
  if(!key&&!supportsIdea("again",prior.input,prior.input))return;
  const source=rows.find(r=>r.fact.id===reference(prior));
  if(!source||t.pointedAt&&focus(rows,state,t)!==source)return;
  const previous=proposedTime(story,key??"again",source,prior,prior.reply.at);
  if(previous&&"issue" in previous&&!("different" in previous))return {source,key:key??"again"};
}
function talkingBetweenUs(t:Turn){
  const a=t.receipt?.association;
  if(!a)return false;
  // A selected town reference, explicit pointer or action is handled first.
  // Don't silently replace an empty selection in general conversation with
  // an unrelated page from her calendar on the basis of one shared noun.
  // A concrete private recollection is also a selection, even if the last
  // clause asks what the girl herself did next.
  return a.recall.length>0||a.who==="speaker"||a.who==="pair"||a.who==="other"||
    t.receipt?.scope==="personal"&&!a.askingBack;
}
const topicText=(r:Experience)=>r.thread==="life:pe"?"上午最后一节课："+r.own:r.own;
function subjects(read:AttributeReader,state:InteractionState,t:Turn){
  const result=new Map<string,Experience>();
  if(!t.input||t.actor!=="lead"||t.choice||!linkedStories(read))return result;
  const rows=lived(read,t.at),story=read(STORY) as StoryState;
  const corrected=correction(story,rows,state,t),hit=corrected?.source??focus(rows,state,t);
  const chosen=new Set<string>();
  const add=(r:Experience)=>{
    // Two lessons on different dates are two occurrences, not updates to
    // the same appointment. The notice and its outcome still share one slot.
    const id=r.thread==="life:pe"?r.thread+":"+Math.floor(r.fact.at/DAY_MS):r.thread;
    if(chosen.has(id))return;
    chosen.add(id);
    const key=topicKey(story,t.actor,r.fact.id,t.at);
    if(key)result.set(key,r);
  };
  const prior=previousTurn(state,t);
  const payment=paymentQuery(t,prior,state)?.words;
  // The first receipt may anchor a later, unmarked sale in the ledger.
  // It is not a topic for the model to select as proof of a different day.
  if(payment&&!t.pointedAt){
    const on=paymentDay(payment,t.at);
    if(hit&&(on===undefined||on===Math.floor(hit.fact.at/DAY_MS)))add(hit);
    return result;
  }
  const appointment=!corrected&&!t.pointedAt&&!payment&&appointmentQuestion(rows,t,state);
  if(appointment){
    if("meeting" in appointment)add(appointment.meeting.result);
    return result;
  }
  const query=activityQuestion(t,state,prior);
  if(query&&hit&&!hit.date&&(query.after||query.skip||query.place||query.on!==undefined&&query.on!==Math.floor(hit.fact.at/DAY_MS)))return result;
  if(hit)add(hit);
  if(corrected||t.pointedAt||mealDiner(t)||query)return result;
  for(let i=rows.length-1;i>=0&&result.size<4;i--){
    const r=rows[i]!;
    // Whether an event interrupts observation is not how long she can
    // recognise it when asked. A normal lesson can be yesterday's subject.
    if((r.weight>=3||r.thread==="life:pe")&&t.at-r.fact.at<5*DAY_MS)add(r);
  }
  return result;
}
function options(read:AttributeReader,t:Turn,at:number,subject?:string) {
  const choices=new Map<Idea,Experience>();
  if(t.actor!=="lead"||!t.input||t.choice||!storyEnabled(read))return choices;
  const s=read(STORY) as StoryState, rows=lived(read,Math.min(at,t.at));
  const recent=(topic:Thread)=>current(rows,topic);
  const add=(key:Idea,r:Experience)=>{
    if(!lastOf(s,"episode-"+key))choices.set(key,r);
  };
  const sheet=recent("sheet"),lunch=recent("lunch"),book=recent("book");
  if(sheet&&!lastOf(s,"work-split-signed")){
    if(["campus-incident","campus-repeated"].includes(sheet.fact.tag)&&!lastOf(s,"teacher-listened")&&canInvite(s,"teacher"))
      add("teacher",sheet);
    const interruption=lastOf(s,"sheet-left","sheet-stopped","sheet-passed","sheet-missed");
    if(interruption&&interruption.at<=t.at&&at-interruption.at<=3*DAY_MS&&
      !s.active["episode-recheck"]&&!s.active["episode-return-form"]){
      if(!lastOf(s,"sheet-own"))add("own",sheet);
      if(canInvite(s,"recheck"))add("recheck",sheet);
    }
  }
  if(lunch&&canInvite(s,"seat")&&["lunch-apart","friend-heard"].includes(lunch.fact.tag))add("seat",lunch);
  if(book&&!lastOf(s,"book-marked")&&(lifeActor({getAttribute:read},"lead").resources.novel??0)>0)add("bookmark",book);
  if(linkedStories(read)){
    const state=read(STATE) as InteractionState,corrected=correction(s,rows,state,t);
    const r=subject?rows.find(r=>r.fact.id===subject):corrected?.source??focus(rows,state,t);
    if(shortTime(t.input)){
      const only=new Map<Idea,Experience>();
      if(!corrected||r!==corrected.source)return only;
      const key=corrected.key;
      if(isNext(key)?possibilities(s,r,at,lifeActor({getAttribute:read},"lead").resources).includes(key):choices.get(key)===r)
        only.set(key,r);
      return only;
    }
    if(r){
      const actor=lifeActor({getAttribute:read},"lead"),inventory=actor.resources;
      if((r.thread==="money"||r.fact.tag==="book-window")&&!actor.statuses["meals-first"]&&
        !actor.active.some(a=>a.id==="buy-novel"))choices.set("reserve",r);
      if(quotedNote(t.input)&&canWriteNote(s,rows,r))choices.set("memo",r);
      const allowed=possibilities(s,r,at,inventory);
      if(allowed.includes("again")&&supportsIdea("again",t.input,t.input)){
        // An impossible time for a retry must not turn into an unrelated
        // new lesson, meal, etc. offered on the same page.
        const retry=retryFor(s,r,t.input,t.at,at);
        if(retry&&"issue" in retry)return new Map<Idea,Experience>();
      }
      for(const key of allowed){
        if(key==="follow"){
          if(askingBack(t.input))continue;
          const until=requestedReport(r,t.input,t.at);
          if(askForReceipt(t.input)&&(until!=="finish"||!receiptMatches(r,t.input)))continue;
          if(until===false||until&&rows.some(n=>develops(r,n,s)&&reported(until,r,n)))continue;
          if((until==="answer"||until==="clue")&&s.facts.some(f=>f.chain===null&&f.tag==="episode-follow"&&
            (f.data as {until?:string}).until===until))continue;
        }
        choices.set(key,r);
      }
    }
    if(t.pointedAt)for(const [key,option] of choices)if(option.fact.id!==r?.fact.id)choices.delete(key);
  }
  return choices;
}

export const townScenes:NonNullable<InteractionOptions["scenes"]>={
  topicKey,
  // A direct question about our own words cues one exchange. This only
  // affects relevance, not memory decay, the draw, snippet limits or access.
  dialogueCue(read,s,t,at){
    const id=t.receipt?.scene?.fact;
    if(!id||t.actor!=="lead"||!t.input||!linkedStories(read)||typeof t.receipt?.scope==="object")return;
    const which=recallingWords(heardDialogue(t,at));
    if(!which)return;
    const r=lived(read,t.at).find(row=>row.fact.id===id);
    if(!r)return;
    const ids=new Set([id,...r.earlier??[]]);
    return s.memories.lead!.filter(m=>{
      if(m.at>at||m.original===t.id||m.source!==(which==="reply"?"reply":"heard"))return false;
      const prior=s.turns[m.original];
      if(!prior||prior.actor!==t.actor||prior.reply?.perspective||!ids.has(reference(prior)??""))return false;
      if(which==="reply")return true;
      const line=heardDialogue(prior,at);
      return !!line&&!recallingWords(line)&&(which!=="guess"||guessed(line));
    }).at(-1)?.ref;
  },
  canPoint(read,actor,fact,at){
    if(actor!=="lead"||!linkedStories(read))return false;
    // The weight decides what interrupts observation, not which public
    // happening the player may deliberately point at in their scrapbook.
    return lived(read,at).some(r=>r.fact.id===fact&&!!r.line);
  },
  // The day's report can start with three ordinary activities. Its order
  // must not squeeze a later, personal development out of her page.
  // Rank existing memories only; the cutoff, source checks and cap stay.
  diaryWeights(read,story,actor,start,end){
    if(actor!=="lead"||!linkedStories(read))return;
    const rows=new Map(experiences(story,end-1).filter(r=>r.fact.at>=start).map(r=>[r.fact.id,r.weight]));
    const weights=new Map<string,number>();
    story.observations.filter(o=>o.observer===actor).forEach((o,i)=>{
      const importance=o.fact&&rows.get(o.fact);
      if(typeof importance==="number")weights.set("k-"+i,importance<2?-1:importance);
    });
    return weights;
  },
  opening(read,state,actor,at){
    if(actor!=="lead"||!linkedStories(read))return;
    return nextConversation(lived(read,at),state,at)?.fact.id??false;
  },
  reportSource(read,opening,at){
    const promise=lived(read,at).find(r=>r.fact.id===opening)?.promised;
    if(!promise)return;
    const plan=factById(read(STORY) as StoryState,promise);
    return (plan?.data as {turn?:string}|undefined)?.turn;
  },
  menu(read,t,at){
    const choices=options(read,t,at);
    return Object.fromEntries([...choices].map(([key,r])=>[key,offer(key,r,t).action]));
  },
  topics(read,state,t){
    const menu=subjects(read,state,t);
    if(menu.size)return Object.fromEntries([...menu].map(([key,r])=>{
      // Leave the identity and the shortlist intact. Temporal references are
      // for the listener to resolve, not a keyword test on the new sentence.
      const days=Math.floor(t.at/DAY_MS)-Math.floor(r.fact.at/DAY_MS);
      const date=["今天","昨天","前天"][days]??days+"天前";
      return [key,date+" "+dateText(r.fact.at).slice(-5)+"："+topicText(r)];
    }));
  },
  link(ctx,state,t,idea,about){
    if(t.actor!=="lead"||t.choice||!t.input||t.receipt?.scope==="outside"||t.receipt?.chain||
      !storyEnabled(ctx.getAttribute))return;
    const subject=about?subjects(ctx.getAttribute,state,t).get(about):undefined;
    if(about&&!subject)return;
    if(idea){
      const match=options(ctx.getAttribute,t,ctx.nowMs,subject?.fact.id).get(idea.key as Idea);
      // A hearing may omit the final question mark. Still require the
      // whole correction: “四点” alone cannot stand for “下午四点四十”.
      const corrected=linkedStories(ctx.getAttribute)&&shortTime(t.input)&&
        (idea.quote===t.input||idea.quote===t.input.replace(/[。！？!?]+$/u,"").trimEnd());
      if(!match||subject&&subject.fact.id!==match.fact.id||!corrected&&!supportsIdea(idea.key,idea.quote,t.input))return;
      return {fact:match.fact.id,idea:idea.key};
    }
    if(!t.pointedAt&&!subject&&talkingBetweenUs(t))return;
    const rows=lived(ctx.getAttribute,t.at);
    const corrected=correction(ctx.getAttribute(STORY) as StoryState,rows,state,t);
    const prior=previousTurn(state,t);
    const payment=paymentQuery(t,prior,state)?.words;
    if(!t.pointedAt&&!corrected&&linkedStories(ctx.getAttribute)&&!payment){
      const appointment=appointmentQuestion(rows,t,state);
      if(appointment)return "meeting" in appointment?{fact:appointment.meeting.result.fact.id}:undefined;
    }
    // The online listener already saw the candidate episodes. When it
    // remembers no matching episode, a shared noun alone is not a selection.
    // Exact questions about records still go through their own checks.
    if(t.receipt?.association?.askingBack&&!subject&&!t.pointedAt&&!corrected&&!payment&&
        !activityQuestion(t,state,prior))return;
    const hit=subject??corrected?.source??focus(rows,state,t);
    if(hit&&!hit.date&&linkedStories(ctx.getAttribute)&&!t.pointedAt){
      // A topic offered for understanding isn't proof that the requested
      // occurrence exists. Don't file an unanswered date on an older page.
      const on=payment?paymentDay(payment,t.at):undefined;
      if(payment&&on!==undefined&&on!==Math.floor(hit.fact.at/DAY_MS)&&
        !paymentAt(ctx.historyBetween,rows,hit,payment,t.at,false,false))return;
      const query=!payment&&!recallingWords(heardDialogue(t,ctx.nowMs))&&activityQuestion(t,state,prior);
      if(query&&!activityAt(ctx.historyBetween,rows,hit,query,t.at))return;
    }
    if(hit)return {fact:hit.fact.id};
  },
  view(read,t,at,evidence,recent,history){
    const link=t.receipt?.scene;
    if(!t.pointedAt&&!link&&talkingBetweenUs(t))return;
    const state=read(STATE) as InteractionState;
    const prior=previousTurn(state,t);
    if(t.actor==="lead"&&linkedStories(read)&&!link?.idea&&mealDiner(t)==="other")
      return {episode:{own:"她吃完没有，我还真不知道。",daysAgo:0},evidence:[],recent:[]};
    const payment=t.actor==="lead"&&linkedStories(read)&&!link?.idea&&t.input&&!recallingWords(heardDialogue(t,at))
      &&paymentQuery(t,prior,state)?.words;
    const noPayment={episode:{payment:null,own:"这笔钱我说不准。",daysAgo:0},evidence:[],recent:[]};
    if(payment&&!link)return noPayment;
    const linked=linkedStories(read);
    const asking=!payment&&!link?.idea&&linked&&!!t.input&&!recallingWords(heardDialogue(t,at));
    const seen=asking?lived(read,Math.min(t.at,at)):undefined;
    const appointment=seen&&appointmentQuestion(seen,t,state);
    if(appointment&&"missing" in appointment){
      const own=appointment.missing==="other"?"别人私下怎么约的，我就不知道啦。":
        appointment.missing==="which"?"那天不止一次。你问的是哪一次呀？":"那天的事我说不准。你记得是哪一次吗？";
      return {episode:{own,daysAgo:0,noAppointment:true},evidence:[],recent:[]};
    }
    const query=asking&&!appointment&&activityQuestion(t,state,prior);
    if(query){
      const rows=seen!,source=rows.find(r=>r.fact.id===link?.fact);
      if(!source?.date){
        const answer=source&&history?activityAt(history,rows,source,query,at):undefined;
        return {episode:answer??{happened:null,own:"那次我记不清了。",daysAgo:0},evidence:[],recent:[]};
      }
    }
    if(!link&&!t.pointedAt&&t.actor==="lead"&&linkedStories(read)){
      const meal=recentMeal(state,t,(read("life.environment") as Environment).circulation?history:undefined);
      if(meal)return {episode:meal};
    }
    if(t.actor!=="lead"||(!link&&(t.input!==null||t.topic!==shareTopic))||!storyEnabled(read))return;
    const story=read(STORY) as StoryState;
    const rows=seen??lived(read,Math.min(t.at,at));
    const id=reference(t);
    const subject=id?rows.find(r=>r.fact.id===id):rows.filter(r=>!r.goal).at(-1);
    if(!subject||(!id&&at-subject.fact.at>90*60000))return;
    const key=link?.idea as Idea|undefined;
    // Asking "what happened after this?" while pointing to an older page
    // keeps the pointer (and any proposal) attached to its actual source.
    const row=appointment?appointment.meeting.result:payment?purchaseFor(rows,payment,t.at,subject.fact.id,true):
      linked&&t.pointedAt&&!key?continuation(rows,subject,String(speechInput(t.input,t.receipt?.scope).input)):subject;
    if(!row)return noPayment;
    const before=!appointment&&subject!==row&&subject.fact.order<row.fact.order?subject:rows.filter(r=>linked?row.earlier?.includes(r.fact.id)&&r.fact.kind!=="history":
      r.thread===row.thread&&r.fact.order<row.fact.order&&r.weight>0&&r.label!==row.label).at(-1);
    const episode:Record<string,Json>={own:topicText(row),daysAgo:Math.floor(at/DAY_MS)-Math.floor(row.fact.at/DAY_MS)};
    const time=appointment&&appointmentTime(story,appointment,t.at,history);
    if(time)episode.appointmentTime=time;
    const slot=linked&&key?proposedTime(story,key,subject,{...t,input:timingInput(state,t)!},at):undefined;
    if(linked&&!key&&t.input&&supportsIdea("again",t.input,t.input)){
      const retry=retryFor(story,subject,t.input,t.at,at);
      if(retry&&"issue" in retry)episode.retryIssue=retry.issue;
    }
    if(row.retryOf)episode.retry=true;
    const plan=row.promised??row.waiting??row.unfulfilled;
    const agreed=plan?factById(story,plan):undefined;
    const promise=agreed?.data as {turn?:string;until?:string}|undefined;
    const askingReport=t.opening||askingBack(t.input??"")||/(又买|还有买|有再买).{0,8}(了|过|吗|没)/.test(t.input??"");
    const report=!key&&askingReport&&promise?.until==="finish"&&promise.turn&&askForReceipt(state.turns[promise.turn]?.input??"");
    if(agreed&&report&&row.waiting)return {episode:{stillWaiting:true,waitingForReceipt:true,promisedAt:dateText(agreed.at),daysAgo:episode.daysAgo!,
      own:"说好等我下次买了，再告诉对方实付多少钱。我还没买下一份。"},evidence:[],recent:[]};
    if(payment||report){
      const words=payment||"";
      const pinned=!!(report||t.pointedAt||(prior?.pointedAt||prior?.opening)&&reference(prior)===subject.fact.id);
      const compare=!!report||comparing(words);
      const sale=history&&paymentAt(history,rows,row,words,t.at,pinned,compare);
      if(sale){
        const {slip,at:when,previous}=sale;
        episode.payment=slip;
        episode.paidWhen=dateText(when);
        if(compare)episode.comparePrice=previous?{when:dateText(previous.at),paid:previous.paid,difference:slip.paid-previous.paid}:null;
        if(when!==row.fact.at){
          episode.own="我在"+slip.shop+"买了"+slip.item+"。";
          episode.daysAgo=Math.floor(at/DAY_MS)-Math.floor(when/DAY_MS);
          return {episode,evidence:[],recent:[]};
        }
      }else if(!["book-wait","book-window","book-gift"].includes(row.label))return noPayment;
    }
    if(linked&&!key&&t.input&&link&&!time)Object.assign(episode,occasion(state,t,row));
    if(linked){
      const page=bookmarkPage(row,!key&&t.input&&link?heardDialogue(t,at):"");
      if(page)episode.bookmark=page;
    }
    if(linked&&t.input&&reference(prior)===row.fact.id)episode.sameMoment=true;
    if(t.pointedAt)episode.askedAboutThis=true;
    const date=planned(story,row);
    if(date)episode.arrangement={when:dateText(date.start),where:date.where,what:date.what,
      ...(date.who?{who:date.who}:{}),...(date.was?{previous:dateText(date.was)}:{})};
    // A reserved time isn't evidence that she left or started. Match
    // her own active run, not another occurrence of the same activity.
    if(linked&&row.decision&&row.date&&!key){
      const chain=factById(story,row.decision)?.chain;
      const slot=chain&&story.active[chain]?.slot;
      if(chain&&slot&&slot.commitment===row.decision&&slot.start===row.date.start){
        const run=lifeActor({getAttribute:read},"lead").active.find(a=>a.origin===chain&&a.segmentStart<=at);
        if(run?.route&&slot.stage==="travel")episode.inProgress="onWay";
        if(run?.id===slot.action&&slot.stage==="actual")episode.inProgress="started";
      }
    }
    if(row.paper==="both")episode.sheet={澪:mioPart,莉奈:rinaPart};
    if(before)episode.earlier=before.own;
    if(row.phase)episode.stage=row.phase;
    if(row.goal?.why)episode.motive=row.goal.why;
    if(row.promised)episode.reportBack=true;
    if(agreed&&!key)episode.promisedAt=dateText(agreed.at);
    if(row.fromPlayer)episode.ourIdea=true;
    const paper=sharedNote(state,row);
    if(paper)episode.paper=paper;
    if(t.opening)episode.cameToTalk=true;
    const pending=row.thread==="sheet"?lastOf(story,"episode-own","sheet-own","work-split-signed"):
      row.thread==="book"?lastOf(story,"episode-bookmark","book-marked"):undefined;
    if(pending&&pending.at<=at&&pending.tag.startsWith("episode-"))
      episode.agreedToTry=pending.tag==="episode-own"?ideas.own:ideas.bookmark;
    if(row.action)episode.activity=labelFor(row.action);
    if(!key&&row.waiting)episode.stillWaiting=true;
    const focused=linked&&t.input&&link&&typeof t.receipt?.scope!=="object";
    return {episode,...(focused?sameExperience(state,story,row,at,evidence,recent):{}),
      ...(key?{proposal:{...offer(key,row,t),...(slot&&"issue" in slot?{timeIssue:slot.issue}:slot?.when?{when:slot.when}:{})}}:{})};
  },
  adopt(ctx,life,t){
    const link=t.receipt!.scene!,key=link.idea as Idea;
    const row=options(ctx.getAttribute,t,ctx.nowMs,link.fact).get(key);
    if(row?.fact.id!==link.fact)throw Error("已经不能接受这次提议");
    const story=ctx.getAttribute(STORY) as StoryState;
    const linked=linkedStories(ctx.getAttribute);
    const input=linked?timingInput(ctx.getAttribute(STATE) as InteractionState,t)!:"";
    const slot=linked?proposedTime(story,key,row,{...t,input},ctx.nowMs):undefined;
    if(slot&&"issue" in slot)throw Error(slot.issue);
    const action=isNext(key)?actionFor(story,key,row):key==="memo"?row.action:undefined;
    const until=key==="follow"&&requestedReport(row,t.input!,t.at);
    const plan=publishWorldFact(ctx,life,{tag:"episode-"+key,place:null,actors:["lead"],importance:1,
      causeIds:[link.fact],data:{turn:t.id,...(action?{action}:{}),...(until?{until}:{})}});
    if(isNext(key))propose(ctx,life,story,key,row,plan,input,t.at);
    if(key==="reserve")storyLifeCommand(life,ctx,{type:"opportunity",id:"set-aside",actor:"lead"});
    if(key==="teacher"||key==="seat"||key==="recheck")inviteAgain(ctx,life,key,plan.id,input,t.at);
  },
};

// Quoting an idea, rehearsing it or asking whether it happened isn't proposing it.
const topic:Record<Idea,RegExp>={
  own:/自己|你的|你那|你负责|留空|空着|留给她|留白/,
  bookmark:/书签|便签|纸条|页|记号|读到|标一下/,
  recheck:/莉奈|她|核对|分工/,
  teacher:/班主任|老师/,
  seat:/千夏|午饭|午休|午餐|食堂/,
  follow:/告诉我|跟我说|和我说|让我知道|说给我听|跟我讲|和我讲|跟我聊|报个信|来找我/,
  again:/再|另|改天|换个|重来|重约|挪到|重新/,
  time:/留.{0,6}(时间|空|一会儿?)|腾.{0,3}(时间|空)|抽.{0,3}(时间|空)|安排点时间/,
  exchange:/诗织|交换.{0,4}笔记/,
  review:/笔记|复习|功课|作业|补一补|课本|练习册/,
  tutor:/问|请教|答疑|补习|补课|找老师/,
  count:/饭钱|开支|吃饭|伙食|预算|生活费|记账|算账/,
  meal:/食材|做饭|做顿|煮饭|煮一顿/,
  rest:/歇|休息|缓一缓/,
  reserve:/生活费|吃饭|饭钱|伙食/,
  memo:/便签|纸条|便笺|页边|小纸片/,
};
export function supportsIdea(key:string,quote:string,text:string){
  if(!Object.hasOwn(topic,key)||!topic[key as Idea].test(quote))return false;
  if(key==="memo")return !!quotedNote(text)&&quotedNote(text)===quotedNote(quote);
  if(/排练|演一遍|扮演|我来演|你来演|你(?:来)?当(?:莉奈|千夏|诗织)/.test(text))return false;
  // “要不，用手边的食材做饭” vs “不用做饭”. The comma is often left out.
  if(key==="meal")text=text.replace(/要不用(?=(?:手边的?|刚买的?|这些|现成的?|家里的?)?食材)/g,"要不，用");
  if(key==="reserve"&&(!/留|预留|搁着|放一边/.test(quote)||/别留|不留|不必留|留过|留了吗|留够了吗/.test(text)))return false;
  if(isNext(key)&&/不用|别|没有让|不是要|不准|不想|不需要|别再|不必|不许|记得吗|有没有|要不要告诉我|说过|假设|如果|演练/.test(text))return false;
  if(key==="follow"&&(askingBack(text)||!namesResult(text)&&!/有了?|再|下[次回]|下一[次回]|之后|以后|后来|结果|等|到时候|回头|完了/.test(text)))return false;
  if(key==="again"){
    const asking=text.replace(/^(?:上次|上回|当时|之前)没(?:成|赶上|来得及|去成)[，,。]/,"").replace(/(?:可以|行|好)吗[？?。]?$/,"");
    if(!/再试|再去|再来|再做|再约|再听|再算|改天|换个时间|再找|另找|重约|重新/.test(asking)||
      /后来|之前|原来|上次|当时|已经|过没|再去.{0,12}了[没嘛]?|[吗么呢][？?。]?$|几点|哪天|什么时候|谁让|没再|不再/.test(asking))return false;
  }
  if((key==="time"||key==="exchange")&&/现在|上周|昨天|刚才|已经|还是|或者|用不着|不想|不要|没打算|不打算|(?<!要)不(留|约|换|再|去|给|用|画|做|看|抽|听|读|跑|安排|交换|找|问|想)|吗[？?。]?$/.test(text))return false;
  if(key==="exchange"&&(!/诗织/.test(text)||!/(约|邀|问|找|一起|要不|不如)/.test(text)||!/笔记/.test(text)))return false;
  if(key==="own"&&/作文|作业|日记|小说|信封|申请书/.test(quote)&&!/分工|那栏|那一栏|表格/.test(quote))return false;
  // “别替她填” limits a positive suggestion to one's own column; it isn't
  // a refusal to write one's own part. It cannot be the sole instruction.
  const words=key==="own"&&/自己|你负责|你的|你那/.test(quote)?
    text.replace(/(别|不要)(替|帮)(她|莉奈)(写|填)/g,""):text;
  return !/如果|假如|假设|比如说|要是|排练|练习|演练|陪你练|(?<!要)不要|别再|不想|不如不|不建议|不用|不必|不会又|是不是|为什么|怎么会|你说过|她说|你打算|你想不想知道|[“「『"]|了[吗没]|过吗|我没让|不是让|她让你|她叫你|别.{0,4}(约|写|填|问|放|夹|找)/.test(words);
}

// An intention is the consequence of one delivered answer, including after a
// manual restore. Don't re-ask a provider, re-evaluate consent or replay a plan.
export function assertSceneReplies(state:InteractionState,story:StoryState,linked:boolean){
  const plans=new Map<string,NarrativeFact>();
  const written=new Set<string>();
  for(const f of story.facts){
    if(f.chain!==null||!f.tag.startsWith("episode-"))continue;
    const key=f.tag.slice("episode-".length);
    if(!Object.hasOwn(ideas,key)||f.kind!=="objective"||!f.data||typeof f.data!=="object"||
      Array.isArray(f.data)||typeof f.data.turn!=="string"||plans.has(f.data.turn))
      throw Error("尝试的做法缺少唯一的本人选择");
    plans.set(f.data.turn,f);
  }
  const seen=new Map(experiences(story,Infinity,linked).map(r=>[r.fact.id,r]));
  for(const t of Object.values(state.turns)){
    if(t.opening&&(!linked||t.actor!=="lead"||!seen.has(t.opening)||seen.get(t.opening)!.fact.at>t.at))
      throw Error("主动提起的事不在本人的经历里");
    const link=t.receipt?.scene;
    if(!link)continue;
    const from=seen.get(link.fact);
    // A requested slip can stay on the exact receipt even if a later
    // appointment update would change the conversational focus.
    const exactSlip=t.sent?.paper&&link.idea==="memo"&&link.fact===t.pointedAt;
    if(t.pointedAt&&!exactSlip&&focus(experiences(story,t.at,linked),state,t)?.fact.id!==link.fact)
      throw Error("这次交流与玩家指出的那一幕不符");
    if(!from||from.fact.at>t.at||t.actor!=="lead"||link.idea&&(!Object.hasOwn(ideas,link.idea)||!linked&&isNext(link.idea)))
      throw Error("来话引用了不属于当时的经历");
    if(!t.reply?.takeIdea)continue;
    const plan=plans.get(t.id);
    if(!plan||plan.tag!=="episode-"+link.idea||plan.at!==t.reply.at||plan.actors.length!==1||plan.actors[0]!=="lead"||
      plan.causes.length!==1||plan.causes[0]!.id!==from.fact.id)
      throw Error("做法与本人答应尝试的内容不一致");
    if(link.idea==="memo"){
      if(!linked||written.has(link.fact)||!noteWords(state,plan)||(plan.data as {action?:string}).action!==from.action)
        throw Error("便签与两人当时的原话不符");
      written.add(link.fact);
    }
    const until=(plan.data as {until?:string}).until;
    if(until!==undefined&&(link.idea!=="follow"||!t.input||requestedReport(from,t.input,t.at)!==until))
      throw Error("报信的条件和当时说好的不一致");
    if(link.idea&&isNext(link.idea)){
      const action=actionFor(story,link.idea,from);
      const chainId="episode-"+plan.id,chain=story.active[chainId]??story.archive[chainId];
      if(action!==(plan.data as {action?:string}).action|| (link.idea==="follow"?!!chain:
        !chain||story.definitions[chain.definition+"@"+chain.version]?.nodes.ask?.offer?.action!==action))
        throw Error("商量过的做法没有对应的真实安排");
    }
    plans.delete(t.id);
  }
  if(plans.size)throw Error("存在未经本人同意的做法");
}
