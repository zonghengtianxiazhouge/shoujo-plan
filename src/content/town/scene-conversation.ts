import type { AttributeReader } from "../../core/registry.ts";
import { DAY_MS } from "../../core/clock.ts";
import type { Json } from "../../core/json.ts";
import type { InteractionOptions, InteractionState, Turn } from "../../interaction/types.ts";
import { shareTopic } from "../../interaction/relationship.ts";
import { lifeActor, storyLifeCommand } from "../../life/runtime.ts";
import { weekEnvelope } from "./stock.ts";
import { speechInput } from "../../model/speech-scope.ts";
import { STORY, publishWorldFact } from "../../story/runtime.ts";
import type { NarrativeFact, StoryState } from "../../story/types.ts";
import { canInvite, inviteAgain, lastOf, linkedStories, storyEnabled } from "./episodes.ts";
import { mioPart, publicMoment, rinaPart } from "./moments.ts";
import type { Thread } from "./moments.ts";
import { dateText, experiences, nextConversation, planned, reference } from "./experiences.ts";
import type { Experience } from "./experiences.ts";
import { activityName, labelFor } from "./event-language.ts";
import { STATE } from "../../interaction/state.ts";
import { actionFor, advice, isNext, possibilities, propose, suggestions } from "./next-step.ts";
import { noteWords, quotedNote, sharedNote } from "./notebook.ts";
import { personalScenes } from "./personal-scenes.ts";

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
export const whenAsked=(words:string)=>/几点|几号|哪天|哪一天|在哪[里儿]?(?:[见碰等]|会合)|约(?:的|好)?(?:是|在)?哪|约.{0,4}时间|什么时候|什么地方|有什么(约|安排)|有约吗/.test(words)&&
  !/再约|改天|换个时间|另找|再找|什么时候再|以前|之前|上回|上次/.test(words);
const lived=(read:AttributeReader,at:number)=>experiences(read(STORY) as StoryState,at,linkedStories(read));
const current=(rows:Experience[],thread:Thread)=>rows.filter(r=>r.thread===thread&&r.phase!=="tried").at(-1)
  ??rows.filter(r=>r.thread===thread).at(-1);
function focus(rows:Experience[],state:InteractionState,t:Turn) {
  const previous=Object.values(state.turns).filter(p=>p.actor===t.actor&&p.reply&&p.id!==t.id&&p.reply.at<=t.at&&
    t.at-p.reply.at<=2*DAY_MS&&reference(p)).at(-1);
  const words=String(speechInput(t.input!,t.receipt?.scope).input);
  if(whenAsked(words)){
    const named=/莉奈|千夏|诗织|班主任|老师|补课|分工|午饭|食堂|午休|小说|买书|音乐|饭钱|预算|复习|笔记|测验|考试/.test(words);
    const about=named?referent(rows,words,reference(previous),t.at):rows.find(r=>r.fact.id===reference(previous));
    const times=rows.filter(r=>r.date&&r.date.start>=t.at&&!rows.some(n=>n.fact.order>r.fact.order&&n.decision===r.decision))
      .sort((a,b)=>a.date!.start-b.date!.start);
    const exact=times.find(r=>r.thread===about?.thread);
    if(exact)return exact;
    if(!named&&times.length)return times[0];
  }
  if(quotedNote(words)){
    const mention=referent(rows,words.split(/[「“"]/u)[0]!,reference(previous),t.at);
    return mention??rows.find(r=>r.fact.id===reference(previous))??rows.filter(r=>r.weight>=3&&t.at-r.fact.at<3*3600000).at(-1);
  }
  if(/(?:咱们|我们|我写|我留|当时|那张|下次).{0,5}(便签|小纸条|纸条)|你(添|补|续).{0,3}(一行|什么|哪句)/.test(words)){
    const last=rows.filter(r=>r.note||r.pendingNote).sort((a,b)=>
      (a.pendingNote??a.note)!.order-(b.pendingNote??b.note)!.order).at(-1);
    if(last)return last;
  }
  return referent(rows,words,reference(previous),t.at);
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
function subjects(read:AttributeReader,state:InteractionState,t:Turn){
  const result=new Map<string,Experience>();
  if(!t.input||t.actor!=="lead"||t.choice||!linkedStories(read))return result;
  const rows=lived(read,t.at),hit=focus(rows,state,t);
  const story=read(STORY) as StoryState;
  const chosen=new Set<Thread>();
  const add=(r:Experience)=>{
    if(chosen.has(r.thread))return;
    chosen.add(r.thread);
    const key=topicKey(story,t.actor,r.fact.id,t.at);
    if(key)result.set(key,r);
  };
  if(hit)add(hit);
  for(let i=rows.length-1;i>=0&&result.size<4;i--){
    const r=rows[i]!;
    if(r.weight>=3&&t.at-r.fact.at<5*DAY_MS)add(r);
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
    const r=subject?rows.find(r=>r.fact.id===subject):focus(rows,read(STATE) as InteractionState,t);
    if(r){
      const actor=lifeActor({getAttribute:read},"lead"),inventory=actor.resources;
      if((r.thread==="money"||r.fact.tag==="book-window")&&!actor.statuses["meals-first"]&&
        !actor.active.some(a=>a.id==="buy-novel"))choices.set("reserve",r);
      if(!r.goal?.finished&&quotedNote(t.input)&&!rows.some(a=>a.pendingNote&&a.decision&&a.decision===r.decision)&&
        !s.facts.some(f=>f.chain===null&&f.tag==="episode-memo"&&f.causes[0]?.id===r.fact.id))
        choices.set("memo",r);
      for(const key of possibilities(s,r,at,inventory))choices.set(key,r);
    }
  }
  return choices;
}

function referent(rows:Experience[],words:string,previous:string|undefined,at:number){
  const recent=(topic:Thread)=>current(rows,topic);
  const detail=(label:string)=>rows.filter(r=>r.label===label).at(-1);
  if(!/千夏|诗织|莉奈|她们|同学/.test(words)){
    if(/给自己定|小目标|最近.{0,5}(打算|坚持|想做什么|在试什么)|这几天.{0,4}(想做|坚持)|你的目标|自己想做的事/.test(words)){
      const which=/做饭|开火|热饭/.test(words)?"home-meals":/速写|画画/.test(words)?"sketch-pages":
        /读书|看书|小说/.test(words)?"book-notes":undefined;
      return rows.filter(r=>r.goal&&(!which||which===r.goal.key)).at(-1);
    }
    const prior=rows.find(r=>r.fact.id===previous);
    if(prior?.goal&&/^(为什么|怎么想的|怎么突然|什么让你|后来|这件事|然后呢|再后来|是因为|那坚持|坚持下来|还差|做到了|做到哪|怎么样了|接着呢)/.test(words))
      return recent(prior.thread);
  }
  if(/买.{0,6}书|书.{0,8}买|买.{0,4}小说|那本|书店/.test(words))return recent("book");
  if(/(饭钱|伙食|生活费)/.test(words)&&/(留|放一边|搁着)/.test(words)&&recent("book")?.fact.tag==="book-window")
    return recent("book");
  if(/截图|传言|流言|谣言|断章取义|聊天记录|起哄/.test(words))return detail("rumour-in-class");
  if(/考试|考卷|测验|小测|试卷/.test(words))return recent("exam");
  if(/检查校舍|校舍|停课|取消了课/.test(words))return recent("school");
  if(/生活费|伙食费?|开支|省钱|手头|饭钱|记账|账本|预算|给家里|食材|买菜|做饭|煮饭|便当/.test(words))return recent("money");
  if(/复习|功课|补习|补课|落下的课|成绩|作业本|[那这]道?题|习题|练习册|补笔记|笔记.{0,3}补|答疑|去问老师|课本/.test(words))return recent("study");
  if(/交换.{0,2}笔记|诗织|读书笔记/.test(words))return recent("friends");
  if(/速写|画画|画了|画的|素描/.test(words))return recent("life:sketch");
  if(/听.{0,4}歌|耳机|音乐/.test(words))return recent("life:listen-music");
  if(/雨声|听雨/.test(words))return recent("life:listen-rain");
  if(/天气|变天|下雨/.test(words))return recent("life:weather");
  if(/开门|关门|营业/.test(words))return recent("life:venue");
  if(/河边|河岸/.test(words))return recent("life:riverside");
  if(/跑步|慢跑/.test(words))return rows.filter(r=>r.action==="park-run"||r.action==="track").at(-1);
  if(/图书馆/.test(words))return rows.filter(r=>r.action==="library-read"||r.action==="library-study").at(-1);
  if(/公园/.test(words)&&!/千夏/.test(words))return rows.filter(r=>r.fact.place==="park").at(-1);
  const byVerb=rows.filter(r=>r.action&&[labelFor(r.action),activityName(r.action)].some(w=>w&&words.includes(w))).at(-1);
  if(byVerb)return byVerb;
  if(/(走|离开|跑掉|没等|先回).{0,5}(了|的|吗|啊|呢)|为什么走/.test(words)&&!/千夏|诗织/.test(words)){
    const exit=rows.filter(r=>r.fact.tag==="sheet-left").at(-1);
    if(exit&&(/莉奈/.test(words)||at-exit.fact.at<DAY_MS))return exit;
  }
  if(/莉奈|分工|分组|班主任|那一?栏|表格|那张表|草稿|小组/.test(words))return recent("sheet");
  if(/午饭|午餐|午休|千夏|食堂|同桌/.test(words))return recent("lunch");
  if(/小说|那本书|翻了几页|书签|读到哪|看书|书店|夹.{0,3}便签/.test(words))return recent("book");
  if(/门铃|停电|电池|备用电源/.test(words)&&recent("book")?.fact.tag==="book-marked")return recent("book");
  if(/今天.{0,3}(发生|怎么样)|有什么事|发生什么|最近.{0,3}(还好|怎么样|有什么)/.test(words)){
    return rows.filter(r=>at-r.fact.at<=2*DAY_MS&&r.weight>1).sort((a,b)=>a.weight-b.weight).at(-1);
  }
  if(/^(?:那[就你]?|你|你就|以后|到时候|要不|这件事|那件事|到时|下次|记得|回头|等|好[呀啊的]?[,，]?)?(?:有了?.{0,3}(消息|下文|进展|变化|结果|新动静)|再告诉我|跟我说一声|改天再|再试一次|换个时间|没成也|先歇|先休息)|^(?:今天|今晚|回家|要不|你).{0,4}(?:歇一会|休息|缓一缓)/.test(words)){
    const prior=rows.find(r=>r.fact.id===previous);
    if(prior)return prior;
    const fresh=rows.filter(r=>r.weight>=2&&at-r.fact.at<3*3600000);
    return fresh.at(-1);
  }
  if(/^(这件|有了|下回|下次|再试|回头|有消息|有进展|有下文|记得|那|然后|后来|结果|她呢|怎么办|怎么样|再后来|之后|所以|还没|要不|先写|咱们练|我陪你练|我们练|你还好|现在呢|还好吗|你会试|试了吗|还记得吗)/.test(words)){
    const prior=rows.find(r=>r.fact.id===previous);
    if(prior)return rows.filter(r=>r.thread===prior.thread&&r.fact.order>=prior.fact.order&&(!r.action||!prior.action||r.action===prior.action)).at(-1);
    const r=rows.filter(r=>r.weight>=2).at(-1);
    if(r&&at-r.fact.at<3*3600000)return r;
  }
}

export const townScenes:NonNullable<InteractionOptions["scenes"]>={
  topicKey,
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
  menu(read,t,at){
    const choices=options(read,t,at);
    return Object.fromEntries([...choices].map(([key,r])=>[key,isNext(key)?advice(key,r):ideas[key]]));
  },
  topics(read,state,t){
    const menu=subjects(read,state,t);
    if(menu.size)return Object.fromEntries([...menu].map(([key,r])=>[key,r.own]));
  },
  link(ctx,state,t,idea,about){
    if(t.actor!=="lead"||t.choice||!t.input||t.receipt?.scope==="outside"||t.receipt?.chain||
      !storyEnabled(ctx.getAttribute))return;
    const subject=about?subjects(ctx.getAttribute,state,t).get(about):undefined;
    if(about&&!subject)return;
    if(idea){
      const match=options(ctx.getAttribute,t,ctx.nowMs,subject?.fact.id).get(idea.key as Idea);
      if(!match||subject&&subject.fact.id!==match.fact.id||!supportsIdea(idea.key,idea.quote,t.input))return;
      return {fact:match.fact.id,idea:idea.key};
    }
    const hit=subject??focus(lived(ctx.getAttribute,t.at),state,t);
    if(hit)return {fact:hit.fact.id};
  },
  view(read,t,at){
    const link=t.receipt?.scene;
    if(t.actor!=="lead"||(!link&&(t.input!==null||t.topic!==shareTopic))||!storyEnabled(read))return;
    const story=read(STORY) as StoryState;
    const rows=lived(read,Math.min(t.at,at));
    const id=reference(t);
    const row=id?rows.find(r=>r.fact.id===id):rows.filter(r=>!r.goal).at(-1);
    if(!row||(!id&&at-row.fact.at>90*60000))return;
    const before=rows.filter(r=>r.thread===row.thread&&r.fact.order<row.fact.order&&r.weight>0&&r.label!==row.label).at(-1);
    const episode:Record<string,Json>={own:row.own,daysAgo:Math.floor(at/DAY_MS)-Math.floor(row.fact.at/DAY_MS)};
    const date=planned(story,row);
    if(date)episode.arrangement={when:dateText(date.start),where:date.where,what:date.what,
      ...(date.who?{who:date.who}:{}),...(date.was?{previous:dateText(date.was)}:{})};
    if(publicMoment(row.fact)?.paper==="both")episode.sheet={澪:mioPart,莉奈:rinaPart};
    if(before)episode.earlier=before.own;
    if(row.phase)episode.stage=row.phase;
    if(row.goal?.why)episode.motive=row.goal.why;
    if(row.promised)episode.reportBack=true;
    if(row.fromPlayer)episode.ourIdea=true;
    const paper=sharedNote(read(STATE) as InteractionState,row);
    if(paper)episode.paper=paper;
    if(t.opening)episode.cameToTalk=true;
    const pending=row.thread==="sheet"?lastOf(story,"episode-own","sheet-own","work-split-signed"):
      row.thread==="book"?lastOf(story,"episode-bookmark","book-marked"):undefined;
    if(pending&&pending.at<=at&&pending.tag.startsWith("episode-"))
      episode.agreedToTry=pending.tag==="episode-own"?ideas.own:ideas.bookmark;
    const key=link?.idea as Idea|undefined;
    if(row.action)episode.activity=labelFor(row.action);
    if(!key&&story.facts.some(f=>f.tag==="episode-follow"&&f.chain===null&&f.at<=t.at&&
      f.causes[0]?.id===row.fact.id&&!rows.some(r=>r.promised===f.id)))
      episode.stillWaiting=true;
    return {episode,...(key?{proposal:{key,action:isNext(key)?advice(key,row):ideas[key]}}:{})};
  },
  adopt(ctx,life,t){
    const link=t.receipt!.scene!,key=link.idea as Idea;
    const row=options(ctx.getAttribute,t,ctx.nowMs,link.fact).get(key);
    if(row?.fact.id!==link.fact)throw Error("已经不能接受这次提议");
    const story=ctx.getAttribute(STORY) as StoryState;
    const action=isNext(key)?actionFor(story,key,row):key==="memo"?row.action:undefined;
    const plan=publishWorldFact(ctx,life,{tag:"episode-"+key,place:null,actors:["lead"],importance:1,
      causeIds:[link.fact],data:{turn:t.id,...(action?{action}:{})}});
    if(isNext(key))propose(ctx,life,story,key,row,plan);
    if(key==="reserve")storyLifeCommand(life,ctx,{type:"opportunity",id:"set-aside",actor:"lead"});
    if(key==="teacher"||key==="seat"||key==="recheck")inviteAgain(ctx,life,key,plan.id);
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
  if(key==="reserve"&&(!/留|预留|搁着|放一边/.test(quote)||/别留|不留|不必留|留过|留了吗|留够了吗/.test(text)))return false;
  if(isNext(key)&&/不用|别|没有让|不是要|不准|不想|不需要|别再|不必|不许|记得吗|有没有|要不要告诉我|说过|假设|如果|演练/.test(text))return false;
  if(key==="follow"&&!/有了?|再|下次|之后|以后|后来|结果|等|到时候|回头|完了/.test(text))return false;
  if(key==="again"&&!/再试|再去|再来|再做|再约|再听|再算|改天|换个时间|再找|另找|重约|重新/.test(text))return false;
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
    if(!from||from.fact.at>t.at||t.actor!=="lead"||link.idea&&(!Object.hasOwn(ideas,link.idea)||!linked&&isNext(link.idea)))
      throw Error("来话引用了不属于当时的经历");
    if(!t.reply?.takeIdea)continue;
    const plan=plans.get(t.id);
    if(!plan||plan.tag!=="episode-"+link.idea||plan.at!==t.reply.at||plan.actors.length!==1||plan.actors[0]!=="lead"||
      plan.causes.length!==1||plan.causes[0]!.id!==from.fact.id)
      throw Error("做法与本人答应尝试的内容不一致");
    if(link.idea==="memo"&&(!linked||!noteWords(state,plan)||(plan.data as {action?:string}).action!==from.action))
      throw Error("便签与两人当时的原话不符");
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
