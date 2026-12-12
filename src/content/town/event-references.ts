import { DAY_MS } from "../../core/clock.ts";
import type { InteractionState, Turn } from "../../interaction/types.ts";
import { speechInput } from "../../model/speech-scope.ts";
import { reference, type Experience } from "./experiences.ts";
import { activityName, labelFor, wording } from "./event-language.ts";
import { quotedNote } from "./notebook.ts";
import type { Thread } from "./moments.ts";

// A precise object in a question ("牛奶", "阳台") is more useful than
// the broader subject. Only choose among activities she actually knows.
const cues:[RegExp,string[]][]=[
  [/牛奶|草莓奶/,["milk","drink-milk"]],[/布丁/,["pudding","eat-pudding"]],
  [/电影|影院|影票/,["buy-ticket","movie"]],[/咖啡|饮料/,["buy-coffee","sit-cafe"]],
  [/洗漱用品|香皂|肥皂/,["restock-soap"]],
  [/洗碗|餐具|烧水|杯子/,["cups"]],[/晾|晒衣|衣服/,["laundry"]],
  [/收拾|房间|整理桌|书桌/,["tidy"]],[/阳台|天色/,["balcony-view"]],
  [/家门口|街道|街上|散步/,["street-walk"]],[/天台|吹风/,["rooftop"]],
  [/长椅|公园.{0,4}坐/,["park-bench"]],[/操场/,["track"]],
  [/公园.{0,6}跑/,["park-run"]],[/旧便[笺签]|柜子/,["store-note","read-note"]],
  [/校门|公告|通知栏/,["school-board"]],[/明天的课|预习/,["prepare"]],
  [/晨读|早读/,["morning-reading"]],[/上午的?课/,["morning-class"]],[/下午的?课/,["afternoon-class"]],
  [/买菜|食材|超市/,["fresh","staples"]],[/便当|便利店/,["buy-bento","eat-bento"]],
  [/煮饭|做饭|做的饭|开火|做了饭|做过饭/,["cook","cook-fresh","eat-home"]],
  [/电话|家里人/,["family-call"]],[/看书架|挑书|逛书店/,["browse-books"]],
];
const namedAction=(rows:Experience[],words:string)=>{
  const match=cues.find(([cue])=>cue.test(words));
  if(match)return rows.filter(r=>r.action&&match[1].includes(r.action)).at(-1);
  return rows.filter(r=>r.action&&[labelFor(r.action),activityName(r.action)].some(w=>w&&words.includes(w))).at(-1);
};

// A meal is not the same as an invitation to sit together. A quiet repeat
// can be in her ordinary action memories without a second story event.
const mealQuestion=(words:string)=>!/(千夏|莉奈|诗织|一起|约|旁边|坐|打算|明天|想吃|要不|饭钱|伙食|便签|纸条)/.test(words)&&
  /((早饭|早餐|午饭|午餐|中午|晚饭|晚餐).{0,9}(吃|哪|什么)|吃.{0,5}(早饭|早餐|午饭|午餐|晚饭|晚餐))/.test(words);
export function recentMeal(s:InteractionState,t:Turn){
  if(!t.input||t.choice||!t.receipt||t.receipt.scope==="outside"||t.receipt.chain)return;
  const words=String(speechInput(t.input,t.receipt.scope).input);
  if(!mealQuestion(words))return;
  const day=Math.floor(t.at/DAY_MS)-(/昨天|昨晚/.test(words)?1:0);
  const hour=/早饭|早餐/.test(words)?8:/晚饭|晚餐/.test(words)?19:12;
  const ate=["eat-lunch","eat-bento","eat-home"];
  const meals=s.memories[t.actor]!.filter(m=>m.source==="activity"&&m.at<=t.at&&Math.floor(m.at/DAY_MS)===day)
    .map(m=>({at:m.at,action:ate.find(id=>m.text==="亲历：完成了"+activityName(id))})).filter(m=>m.action);
  const time=(at:number)=>Math.floor(at%DAY_MS/3600000);
  const meal=meals.sort((a,b)=>Math.abs(time(a.at)-hour)-Math.abs(time(b.at)-hour))[0];
  if(!meal?.action||Math.abs(time(meal.at)-hour)>5)return {own:"那一顿呀……我一时想不起来了。",daysAgo:0};
  const h=time(meal.at),clock=(h<5?"凌晨":h<12?"上午":h===12?"中午":h<18?"下午":"晚上")+
    (h>12?h-12:h)+((meal.at%3600000)<60000?"点":"点多");
  const where=/(哪里|哪儿|在哪)/.test(words)&&meal.action!=="eat-lunch"?"在哪儿我倒记不清了。":"";
  const line=wording(meal.action,"tried").own.replace(/^我/,"");
  return {own:where+"我记得是"+clock+"，"+line,daysAgo:Math.floor(t.at/DAY_MS)-day};
}

export const whenAsked=(words:string)=>/几点|几号|哪天|哪一天|在哪[里儿]?(?:[见碰等]|会合)|约(?:的|好)?(?:是|在)?哪|约.{0,4}时间|什么时候|什么地方|有什么(约|安排)|有约吗/.test(words)&&
  !/再约|改天|换个时间|另找|再找|什么时候再|以前|之前|上回|上次/.test(words);
export const current=(rows:Experience[],thread:Thread)=>rows.filter(r=>r.thread===thread&&r.phase!=="tried").at(-1)
  ??rows.filter(r=>r.thread===thread).at(-1);
export function focus(rows:Experience[],state:InteractionState,t:Turn) {
  // While the player was typing, the same appointment may have moved,
  // failed or finished. Only its own newer receipt can carry the focus on.
  if(t.pointedAt){
    const selected=rows.find(r=>r.fact.id===t.pointedAt);
    return selected?.decision?rows.filter(r=>r.decision===selected.decision).at(-1):selected;
  }
  const previous=Object.values(state.turns).filter(p=>p.actor===t.actor&&p.reply&&p.id!==t.id&&p.reply.at<=t.at&&
    t.at-p.reply.at<=2*DAY_MS&&reference(p)).at(-1);
  const words=String(speechInput(t.input!,t.receipt?.scope).input);
  const result=previous?.reply?.takeIdea?rows.filter(r=>r.planTurn===previous.id).at(-1):undefined;
  const referenceId=result?.fact.id??reference(previous);
  if(whenAsked(words)){
    const named=/莉奈|千夏|诗织|班主任|老师|补课|分工|午饭|食堂|午休|小说|买书|音乐|饭钱|预算|复习|笔记|测验|考试|速写|画画|跑步|河边|看书|图书馆/.test(words)||!!namedAction(rows,words);
    const about=named?referent(rows,words,referenceId,t.at):rows.find(r=>r.fact.id===referenceId);
    const times=rows.filter(r=>r.date&&r.date.start>=t.at&&!rows.some(n=>n.fact.order>r.fact.order&&n.decision===r.decision))
      .sort((a,b)=>a.date!.start-b.date!.start);
    const exact=times.find(r=>about?.decision?r.decision===about.decision:r.thread===about?.thread);
    if(exact)return exact;
    if(about?.phase==="passed"||about?.phase==="missed")return about;
    if(!named&&times.length)return times[0];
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
  return referent(rows,words,referenceId,t.at);
}
function referent(rows:Experience[],words:string,previous:string|undefined,at:number){
  const recent=(topic:Thread)=>current(rows,topic);
  const detail=(label:string)=>rows.filter(r=>r.label===label).at(-1);
  if(mealQuestion(words))return;
  if(/书谜|图书馆.{0,8}(谜|线索)/.test(words))return recent("story:reading-focus");
  if(previous&&/^(后来呢|然后呢|结果呢|有消息|有进展|有下文|那后来|上次说的|那件事)/.test(words)){
    const answer=rows.filter(r=>r.earlier?.includes(previous)&&(r.note||r.promised||r.label.startsWith("class-"))).at(-1);
    if(answer)return answer;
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
  if(/买.{0,6}书|书.{0,8}买|买.{0,4}小说|那本|书店/.test(words))return recent("book")??recent("life:browse-books");
  if(/(饭钱|伙食|生活费)/.test(words)&&/(留|放一边|搁着)/.test(words)&&recent("book")?.fact.tag==="book-window")
    return recent("book");
  if(/截图|传言|流言|谣言|断章取义|聊天记录|起哄/.test(words))return detail("rumour-in-class");
  if(/考试|考卷|测验|小测|试卷/.test(words))return recent("exam");
  if(/检查校舍|校舍|停课|取消了课/.test(words))return recent("school");
  if(/生活费|伙食费?|开支|省钱|手头|饭钱|记账|账本|预算|给家里|食材|买菜|做饭|煮饭|便当|做顿|做一顿/.test(words))return recent("money");
  if(/复习|功课|补习|补课|落下的课|成绩|作业本|[那这]道?题|习题|练习册|补笔记|笔记.{0,3}补|答疑|去问老师|课本/.test(words))return recent("study");
  if(/交换.{0,2}笔记|诗织|读书笔记/.test(words))return recent("friends");
  if(/速写|画画|画了|画的|画一会|画几笔|素描/.test(words))return recent("life:sketch");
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
