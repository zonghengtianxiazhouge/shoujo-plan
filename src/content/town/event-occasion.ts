import { DAY_MS } from "../../core/clock.ts";
import type { SimulationContext } from "../../core/registry.ts";
import type { InteractionState, Turn } from "../../interaction/types.ts";
import { speechInput } from "../../model/speech-scope.ts";
import { activityName, bought, labelFor, namedActivities, narratable, placeName, usesResult, wording } from "./event-language.ts";
import { dateText, type Experience } from "./experiences.ts";

// A precise object in a question ("牛奶", "阳台") is more useful than
// the broader subject. Only choose among activities she actually knows.
const cues:[RegExp,string[]][]=[
  [/面包|吐司/,["loaf","eat-bread"]],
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
  [/买(?:来|到|回|回来的?|的|了)?菜|刚买的.{0,12}(?:做|煮).{0,4}饭|食材|超市/,["fresh","staples","pantry"]],[/便当|便利店/,["buy-bento","eat-bento"]],
  [/煮饭|做饭|做的饭|开火|做了饭|做过饭/,["cook","cook-fresh","eat-home"]],
  [/电话|家里人/,["family-call"]],[/看书架|挑书|逛书店/,["browse-books"]],
];
export const acquiring=(w:string)=>/买|结账|付款/.test(w)&&!/后来|之后|然后|用上|读到|做了|煮了|吃完|喝完|看完|再看|在看|读完|说好/.test(w);
export const stopping=(w:string)=>/中途|半路|到一半|停(?:笔|手|下)|被打断/.test(w);
export const askingTime=(w:string)=>/几点|几号|哪天|哪一天|什么时候|什么时间/.test(w);
export const askingPlace=(w:string)=>/在哪[里儿]|哪儿[做吃喝买读看写画听跑]|在哪(?:[？?呀啊呢]|$)|什么地方|是在哪|在哪[做吃喝买读看写画听跑停完]/.test(w)&&
  !/写在|夹在|放在|藏在|卡在|约|见面|碰头|住在/.test(w);

export function namedAction(rows:Experience[],words:string){
  const match=cues.find(([cue])=>cue.test(words));
  const hits=rows.filter(r=>r.action&&(match?match[1].includes(r.action):
    [labelFor(r.action),activityName(r.action)].some(w=>w&&words.includes(w))));
  if(stopping(words))return hits.filter(r=>r.phase==="stopped").at(-1)??hits.at(-1);
  if(acquiring(words))return hits.filter(r=>bought(r.action!)).at(-1)??hits.at(-1);
  return hits.at(-1);
}

// A date question needs a completed act. "Reading at the library" isn't
// private reading at home, nor is cooking the same thing as eating.
const specific:[RegExp,string[]][]=[
  [/速写|画画|画了|画的|画完|素描/,["sketch"]],
  [/图书馆.{0,7}(读|看).{0,2}书/,["library-read"]],[/图书馆.{0,6}(笔记|自习)/,["library-study"]],
  [/买.{0,5}(小说|书)|小说.{0,5}买/,["buy-novel"]],[/小说/,["read"]],[/看书|读书|读完/,["read","library-read"]],
  [/煮饭|做饭|开火|做了饭|做过饭|做完饭/,["cook","cook-fresh"]],
  [/作业/,["homework"]],[/听雨|雨声/,["listen-rain"]],[/听歌|耳机|音乐/,["listen-music"]],
  [/河岸|河边/,["riverside"]],[/休息|歇了/,["rest"]],
];
const wordsOf=(t:Turn)=>String(speechInput(t.input,t.receipt?.scope).input??"").trim();
const dateCue=/今天|今早|昨天|昨晚|前天|刚才|(?:\d{1,2}月)?\d{1,2}[号日]/;
const past=/上(?:一?[次回]|上次)|最近|最后|画完|喝完|做完|读完|结束|刚才|[买做写画喝吃看][的过]/;
const another=/上上次|再上(?:一)?[次回]|再往前|前一次|再早|更早/;
const exclude=/下[次回]|打算|要不|改天|约|再去|改到|挪到|提醒|见面|说好|原定|答应|假如|如果|打断|后来|纸条|便签|书签|谜底|线索|[「“"]/;
const day=(at:number)=>Math.floor(at/DAY_MS);
function askedDay(w:string,at:number){
  const literal=/(?:(\d{1,2})月)?(\d{1,2})[号日]/.exec(w);
  if(literal){
    const d=new Date(at),mo=literal[1]?Number(literal[1])-1:d.getUTCMonth();
    const time=Date.UTC(d.getUTCFullYear(),mo,Number(literal[2]));
    return new Date(time).getUTCMonth()===mo?day(time):-1;
  }
  return dateCue.test(w)?day(at)-(/前天/.test(w)?2:/昨天|昨晚/.test(w)?1:0):undefined;
}
export function wrongDay(w:string,at:number,then:number){
  const target=askedDay(w,at);
  return target!==undefined&&day(then)!==target;
}
export const idsFor=(w:string)=>{
  const direct=namedActivities(w);
  const match=specific.find(([cue])=>cue.test(w))??cues.find(([cue])=>cue.test(w));
  let ids=direct.length?direct:match?.[1];
  if(!ids)return;
  if(/新鲜/.test(w))ids=ids.filter(id=>id==="fresh"||id==="cook-fresh");
  if(!direct.length){
    if(acquiring(w))return ids.filter(bought);
    if(/喝|吃|看完/.test(w))return ids.filter(id=>!bought(id));
  }
  return ids;
};
// Pointing at a previous plan does not turn a different named activity
// into permission to repeat it. Use the same vocabulary as a question.
export function namesOtherActivity(action:string,words:string){
  const ids=idsFor(words);
  return !!ids&&!ids.includes(action);
}
type Window={ids:string[];on?:number;through:number;skip:number;place?:string;pin?:string};
type Question=Window&{after?:Window;maybePlan?:boolean};
const locations:[RegExp,string][]=[
  [/在家|家里|公寓/,"room"],[/教室/,"classroom"],[/图书馆/,"library"],[/天台/,"rooftop"],
  [/食堂/,"canteen"],[/便利店/,"convenience"],[/书店/,"bookstore"],[/超市/,"supermarket"],[/小麦之家|面包房|面包店/,"bakery"],
];
const short=/^(那|所以|是|你|在|当时|呢|里|儿|啊|来着|更早|再早|的|再往前|前一次|再上(?:一)?[次回]|个|一次|时候|几[点号]|哪天|哪|什么时间|什么时候|[呀哎，。！？? ])+$/;
const dayOnly=/^那?(?:在)?(?:今天|昨天|前天|(?:\d{1,2}月)?\d{1,2}[号日])呢[？?。]?$/;
const useOf:[RegExp,string[]][]=[[/喝/,["drink-milk","sit-cafe"]],[/吃/,["eat-bread","eat-pudding","eat-bento","eat-lunch","eat-home"]],
  [/做饭|煮饭|开火/,["cook","cook-fresh"]],[/取出|拿出/,["read-note"]]];
function question(t:Turn,previous?:Question):Question|undefined{
  if(!t.input||t.choice||t.actor!=="lead"||t.pointedAt||t.receipt?.scope==="outside"||t.receipt?.chain)return;
  const w=wordsOf(t);
  if(previous&&dayOnly.test(w))return {ids:previous.ids,on:askedDay(w,t.at)!,through:t.at,skip:0};
  if(!askingTime(w)&&!askingPlace(w)&&!another.test(w)||exclude.test(w)||stopping(w))return;
  // “今天几点画画” asks about the plan. “今天几点画完的” asks
  // about an observed finish. Do not turn the first into the second.
  const maybePlan=/今天/.test(w)&&!past.test(w)&&!/[了过完]|的[呢吗呀啊来？?。]/.test(w);
  const pastAct=dateCue.test(w)||past.test(w)||another.test(w);
  if(/明天|后天|下周/.test(w)&&!(/明天的课|下周的饭钱/.test(w)&&pastAct))return;
  const ids=idsFor(w);
  if(/千夏|莉奈|诗织|她|同学|我[买画吃喝做读]|洗完?澡|洗漱(?!用品)|睡觉/.test(w)){
    if(!pastAct||/见|一[起块]|交换|分工|午饭|碰头/.test(w))return;
    return {ids:[],through:t.at,skip:0};
  }
  if(previous&&!dateCue.test(w)){
    const use=useOf.find(([re])=>re.test(w));
    if(use&&!previous.after&&!/上[次回]|最近|最后/.test(w)){
      const next=use[1].filter(id=>(!ids||ids.includes(id))&&previous.ids.some(old=>usesResult(old,id,1)));
      if(next.length)return {ids:next,through:t.at,skip:0,after:previous};
    }
    const same=use&&use[1].some(id=>previous.ids.includes(id))&&!ids;
    const sameNamed=/^(那|当时|是在哪|在哪)/.test(w)&&!/最近|最后|上一?[次回]/.test(w)&&ids?.some(id=>previous.ids.includes(id));
    if(same||short.test(w)||sameNamed)
      return {...previous,skip:previous.skip+Number(another.test(w))};
  }
  if(!ids||!pastAct||/早饭|早餐|晚饭|晚餐|午餐|午饭/.test(w)&&!namedActivities(w).length)return;
  const on=askedDay(w,t.at),place=locations.find(([re])=>re.test(w))?.[1];
  return {ids,...(on!==undefined?{on}:{}),through:t.at,skip:Number(another.test(w)),...(place?{place}:{}),maybePlan};
}
// Carry a date through "那在哪儿？再往前一次呢？". A topic switch,
// pointing at a specific page or an unrelated exchange ends the shortcut.
// Reconstruct only from delivered turns, never from generated reply text.
export function activityQuestion(t:Turn,state:InteractionState,prior?:Turn){
  const w=wordsOf(t);
  if(prior?.pointedAt&&!dateCue.test(w)&&!another.test(w)&&/^(那|当时|这张|那张)/.test(w)){
    const q=question(t);
    return q?{...q,pin:prior.pointedAt}:undefined;
  }
  if(!prior?.receipt||!dayOnly.test(w)&&(dateCue.test(w)||!askingTime(w)&&!askingPlace(w)&&!another.test(w)))return question(t);
  let last:Question|undefined;
  for(const p of Object.values(state.turns)){
    if(p.id===t.id)break;
    if(p.actor!==t.actor||!p.reply||p.reply.at>t.at||t.at-p.reply.at>2*DAY_MS)continue;
    last=p.receipt&&!p.receipt.scene?.idea?question(p,last):undefined;
  }
  return question(t,last);
}
const finished=(r:Experience)=>r.line&&r.action&&narratable(r.action)&&r.fact.actors.includes("lead")&&
  r.fact.kind==="objective"&&r.fact.chain===null&&(!r.phase||["tried","done","back","later"].includes(r.phase));
export function activitySource(rows:Experience[],q:Question){
  if(q.maybePlan){
    const plan=rows.filter(r=>r.action&&q.ids.includes(r.action)&&r.date&&r.date.start>=q.through&&
      day(r.date.start)===q.on&&(!q.place||placeName(q.place)===r.date.where)&&
      !rows.some(n=>n.fact.order>r.fact.order&&n.decision===r.decision)).sort((a,b)=>a.date!.start-b.date!.start)[0];
    if(plan)return plan;
  }
  return rows.filter(r=>finished(r)&&r.fact.at<=q.through&&(!q.pin||r.fact.id===q.pin)&&
    (q.on===undefined||day(r.fact.at)<=q.on)&&q.ids.includes(r.action!)).at(-1);
}

const kinds=new Set(["life.action"]);
type History=SimulationContext["historyBetween"];
export function ownCompletions(history:History,from:number,through:number){
  if(through<from)return [];
  return history(from,through,kinds).flatMap(({id,kind,payload:p,atMs:at})=>{
    if(id!=="life.action"||kind!=="note"||at<from||at>through||!p||typeof p!=="object"||Array.isArray(p)||
      p.actor!=="lead"||typeof p.action!=="string"||p.phase!=="complete"||!Number.isSafeInteger(p.serial))return [];
    return [{at,action:p.action,where:typeof p.place==="string"?p.place:undefined}];
  });
}
// A first, witnessed completion opens only that activity. Repetitions
// don't need another headline. Count backwards only over her completed
// actions, never a classmate's, a plan or an unfinished attempt.
function latest(history:History,rows:Experience[],source:Experience,q:Window){
  const first=q.skip||q.place?rows.find(r=>r.action===source.action&&finished(r)):source;
  if(!first)return;
  const start=Math.max(first.fact.at,q.on===undefined?first.fact.at:q.on*DAY_MS);
  const end=q.pin?source.fact.at:q.on===undefined?q.through:Math.min(q.through,(q.on+1)*DAY_MS-1);
  return ownCompletions(history,start,end).filter(p=>p.action===source.action&&(!q.place||p.where===q.place)).at(-1-q.skip);
}
// "那是在哪喝完的？" starts after that purchase. A second purchase
// breaks the link. Don't imply that we can identify a particular lot.
function nextUse(history:History,rows:Experience[],action:string,q:Question){
  const source=q.after&&activitySource(rows,q.after);
  const earlier=source&&q.after&&latest(history,rows,source,q.after);
  if(!earlier||q.skip)return;
  const next=ownCompletions(history,earlier.at+1,q.through).find(p=>p.action===action||p.action===earlier.action);
  if(next?.action===action&&usesResult(earlier.action,action,next.at-earlier.at))return next;
}
export function activityAt(history:History,rows:Experience[],source:Experience,q:Question,now:number){
  const action=source.action;
  if(!action||!q.ids.includes(action)||!finished(source))return;
  const point=q.after?nextUse(history,rows,action,q):latest(history,rows,source,q);
  if(!point)return;
  const where=point.where&&placeName(point.where);
  if(!where)return;
  return {own:wording(action,"tried").own,daysAgo:day(now)-day(point.at),activity:labelFor(action),
    happened:{when:dateText(point.at),where}};
}
