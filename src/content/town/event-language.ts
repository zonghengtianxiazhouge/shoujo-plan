import { townLife } from "./life.ts";
import { townStoryPlanner } from "./story-planner.ts";
import { plannerClaims } from "../../interaction/story-planner.ts";
import { proposalTag } from "../../interaction/story-graph.ts";
import { MINUTE } from "../../life/types.ts";
import type { Thread } from "./moments.ts";

// The graph provides verbs, participants and evidence. Never use the name,
// description or branch tag of a submitted graph as dialogue or as a caption.
const life=townLife();
const planner=townStoryPlanner(life);
export const proposedWords=plannerClaims(planner);
export const readingWords:Record<string,string>={
  "reading-promised":"和神明约好读一会儿书","reading-declined":"这次没有应下读书的建议",
  "reading-done":"读了一会儿书","reading-blocked":"想读书但当时没能展开","reading-missed":"错过了之前的读书时间",
};

const families={
  sheet:"team-project compare-roles teacher-talk",
  book:"read buy-novel",
  lunch:"lunch-seat talk-old-friend",
  friends:"shared-reading",
  study:"prepare school-kit sort-notes morning-reading morning-class afternoon-class homework library-study tutoring",
  exam:"school-exam",school:"school-board",
  money:"make-budget family-call cook cook-fresh loaf eat-bread staples pantry fresh eat-home buy-bento buy-lunch eat-bento eat-lunch restock-soap",
};
const byAction=new Map<string,Thread>();
for(const [thread,actions] of Object.entries(families))
  for(const a of actions.split(" "))byAction.set(a,thread as Thread);
export const activityThread=(id:string):Thread=>byAction.get(id)??`life:${id}`;
export const activityName=(id:string)=>Object.hasOwn(life.actions,id)?life.actions[id]!.label:undefined;
// Intimate care and system movement don't become invitations, interruptions
// or something the player can surveil. Ordinary passing time stays quiet.
export const narratable=(id:string)=>!!activityName(id)&&!["walk","idle","sleep","wash","shower","drink","change-books","window-break","shelf-break"].includes(id)
  &&life.actions[id]!.facility!=="bath";
export const repeatable=(id:string)=>narratable(id)&&!life.actions[id]!.purchase&&!life.actions[id]!.transfer;
export const bought=(id:string)=>!!life.actions[id]?.purchase;
const consumers=new Set(Object.keys(life.actions).filter(id=>{
  const a=life.actions[id]!;
  return a.transfer?.direction==="retrieve"||a.phases?.some(p=>Object.entries(p.resources??{})
    .some(([key,n])=>key!==life.economy!.currency&&n<0));
}));
export const consumesProduct=(id:string)=>consumers.has(id);

// "Bought groceries, then cooked" needs a real output and a real use.
// The store may have mixed lots: never claim it was that particular item.
// Use the expiry window to keep last week's food out of this week's story.
export function usesResult(from:string,to:string,elapsed:number){
  const first=life.actions[from],next=life.actions[to];
  if(!first||!next||elapsed<=0||!narratable(to))return false;
  if(first.transfer?.direction==="store")
    return next.transfer?.direction==="retrieve"&&first.transfer.item===next.transfer.item;
  const offer=first.purchase?life.economy!.offers[first.purchase]:undefined;
  return next.phases?.some(p=>Object.entries(p.resources??{}).some(([key,n])=>{
    if(n>=0||key===life.economy!.currency)return false;
    const bought=offer?.item===key;
    if(!bought&&!first.phases?.some(a=>(a.resources?.[key]??0)>0))return false;
    const minutes=(bought&&offer.shelfMinutes)||life.economy!.items[key]?.shelfMinutes;
    return !minutes||elapsed<minutes*MINUTE;
  }))??false;
}
// A solo interest may borrow its own window and preferred place. An
// errand, class, weather condition or purchase cannot be turned into one.
export function leisure(id:string){
  const a=life.actions[id],auto=a?.auto;
  if(!a||!auto?.trait||!auto.window||!repeatable(id)||a.present||auto.need||auto.weather||auto.state||
    auto.minimumResource||auto.trait==="responsible"||a.phases?.some(p=>p.resources))return;
  const place=a.place??"room",venue=life.places[place];
  if(!venue||a.facility&&!venue.facilities?.includes(a.facility))return;
  const start=Math.max(960,auto.window[0],venue.opens?.[0]??0);
  const end=Math.min(auto.window[1],venue.opens?.[1]??1440);
  if(end-start<a.minutes)return;
  return {place,start,end,trait:auto.trait,requires:a.requires??{}};
}
export const missingFor=(id:string,item:string)=>Object.hasOwn(life.actions[id]?.requires??{},item)?life.economy!.items[item]?.label:undefined;

const words:Record<string,[string,string]>={
  "make-budget":["理一理下周的饭钱","把下周吃饭的钱算过一遍了。"],
  "family-call":["给家里打电话","跟家里通完电话了。"],
  "school-exam":["去参加测验","把测验卷交了。"],
  "warm-up":["跑前热身","跑步前活动了一下身体。"],
  "cool-down":["跑完缓一缓","在跑道旁把呼吸慢慢缓过来了。"],
  "school-kit":["核对课表","对着明天的课表，把课本理好了。"],
  "run-notes":["记训练笔记","把今天练跑步的事记在了本子上。"],
  "phone-time":["翻翻手机","坐着看了一会儿手机。"],
  "sort-notes":["整理课本","把桌上的课本和笔记理好了。"],
  "library-study":["去图书馆补笔记","在图书馆把笔记补了几页。"],
  "library-read":["去图书馆读书","在图书馆看了会儿书，记了几句。"],
  "browse-books":["去书店挑书","在书架间转了一会儿。"],
  "homework":["整理作业","理完了手头的笔记和作业。"],
  "tutoring":["去找老师补课","跟老师一道把落下的课补了补。"],
  "loaf":["去小麦之家买面包","在小麦之家买了一袋面包，里面有四片。"],
  "eat-bread":["吃一片面包","吃了一片厚切面包。"],
  "pantry":["去买三餐份的食材","在超市买了一包够做三顿饭的食材。"],
  "staples":["去买食材","拎着买好的食材出了超市。"],
  "cook":["做饭","做了一顿饭。"],"cook-fresh":["做饭","用新鲜食材做了一顿饭。"],
  "read":["读小说","又读了几页推理小说。"],
  "sketch":["画画","在速写本上添了几笔。"],
  "listen-music":["听音乐","戴着耳机听完了一段音乐。"],
  "listen-rain":["听雨","在窗边听了会儿雨。"],
  "balcony-view":["去阳台看看","在阳台上看了会儿天色。"],
  "field-stroll":["去操场散步","沿着操场慢慢走了一会儿。"],
  "riverside":["去河边走走","沿河岸慢慢走了一段。"],
  "park-run":["去公园跑步","在公园慢跑了一圈。"],
  "shared-reading":["一起交换读书笔记","交换了读书笔记。"],
  "talk-old-friend":["一起聊聊那次疏远","坐在一起，谈了谈上回的事。"],
  "lunch-seat":["一起过午休","在食堂坐了一会儿。"],
  "teacher-talk":["去找班主任谈分组","跟班主任谈了分组的事。"],
  "compare-roles":["一起核对分工","一起对完了分工表。"],
  "rest":["休息一会儿","在沙发上歇了一会儿。"],
  "prepare":["准备明天的课","把明天的课准备好了。"],
  "morning-reading":["参加晨读","读完了今天的晨读。"],
  "morning-class":["上上午的课","上完了上午的课。"],
  "afternoon-class":["上下午的课","上完了下午的课。"],
  "school-board":["看校门口的通知","在校门口看了通知。"],
  "team-project":["整理小组分工","把手头的分工记录理了一遍。"],
  "buy-novel":["买本小说","买下了一本小说。"],
  "tidy":["收拾房间","把房间和书桌收拾好了。"],
  "laundry":["晾衣服","把洗好的衣服晾到了阳台。"],
  "cups":["烧水洗餐具","烧了水，把餐具也洗了。"],
  "eat-home":["吃自己做的饭","吃完了自己做的饭。"],
  "eat-lunch":["在食堂吃午饭","在食堂吃过午饭了。"],
  "eat-bento":["吃便当","吃完了便利店的便当。"],
  "buy-lunch":["去食堂买午饭","在食堂买了午饭。"],
  "buy-bento":["买便当","在便利店买了份便当。"],
  "fresh":["挑新鲜食材","买了些新鲜食材。"],
  "restock-soap":["补点洗漱用品","补齐了洗漱用品。"],
  "milk":["买草莓牛奶","买了盒草莓牛奶。"],
  "pudding":["买布丁","买了个布丁。"],
  "drink-milk":["喝草莓牛奶","喝完了草莓牛奶。"],
  "eat-pudding":["吃布丁","吃完了布丁。"],
  "buy-coffee":["点杯喝的","在咖啡厅点了杯喝的。"],
  "sit-cafe":["在咖啡厅坐坐","在咖啡厅慢慢喝完了饮料。"],
  "buy-ticket":["买电影票","买到了电影票。"],
  "movie":["去看电影","看完了一场电影。"],
  "street-walk":["出去散步","在家附近散了会儿步。"],
  "track":["去操场跑步","在操场跑了几圈。"],
  "rooftop":["去天台吹吹风","在天台吹了会儿风。"],
  "park-bench":["去公园坐会儿","在公园的长椅上坐了一会儿。"],
  "store-note":["收好旧便笺","把旧便笺收进了柜子。"],
  "read-note":["取出旧便笺","从柜子里取出了旧便笺。"],
  "shop-display":["帮忙摆书","帮忙把几本新书摆好了。"],
};
const names:Record<string,string>={rina:"莉奈",chinatsu:"千夏",shiori:"诗织",lead:"澪"};
export const classmateName=(actor:string)=>Object.hasOwn(names,actor)?names[actor]:undefined;
export const placeName=(id:string)=>Object.hasOwn(life.places,id)?life.places[id]!.label:undefined;
export const phases=["agreed","passed","changed","missed","stopped","done","tried","back","later"] as const;
export type Phase=typeof phases[number];
export const labelFor=(id:string)=>words[id]?.[0]??activityName(id)!;
export const voiceKey=(action:string,phase:Phase,peer?:string)=>"happening-"+phase+"-"+action+(peer?"-"+peer:"");
export type Wording={thread:Thread;own:string;line:string;action:string;phase:Phase;peer?:string};
export function wording(action:string,phase:Phase,peer?:string):Wording {
  const who=peer&&names[peer]?"和"+names[peer]:"", verb=labelFor(action);
  const tell=(me:string)=>{
    if(action==="make-budget"){
      if(phase==="agreed")return me+"打算抽空算一算，下周吃饭得花多少钱。";
      if(phase==="passed"&&me==="澪"&&!who)return "要不要先算算下周的饭钱，澪还没拿定主意。";
      if(phase==="changed")return me+"把算饭钱的事往后挪了挪。";
      if(phase==="missed")return me+"原本留了时间算饭钱，到头来连账本都没翻开。";
      if(phase==="stopped")return me+"算了几笔饭钱，还没算完就停下来了。";
    }
    if(action==="school-exam"&&phase==="stopped")return me+"参加了测验，卷子没做完就停下了。";
    if(action==="sketch"&&phase==="stopped")return me+"画到一半，先把笔搁下了。";
    if(action==="read"&&phase==="stopped")return me+"读到一半就合上了小说。";
    if(me==="澪"){
      if(phase==="stopped"&&action==="drink-milk")return "草莓牛奶还没喝完，澪就放下了。";
      if(phase==="later"&&words[action])return (action==="read"?"":"这回，")+me+words[action][1];
    }
    switch(phase){
      case "agreed":return me+who+(who?"约好了，":"留了时间，打算")+verb+"。";
      case "passed":return who?me+who+"没能约好"+verb+"。":me+"这次没定下来要不要"+verb+"。";
      case "changed":return me+who+"原定要"+verb+"，时间往后挪了挪。";
      case "missed":return me+who+"原本要"+verb+"，这回没能腾出时间。";
      case "stopped":return me+who+verb+"，中途停了下来。";
      case "back":return "上回半途停下的事，"+me+"这次接着做完了。"+(words[action]?.[1]??verb+"的事办好了。");
      case "later":return "上回没做完。这次"+me+(words[action]?.[1]??verb+"的事办好了。");
      case "tried":case "done":return me+who+(words[action]?.[1]??("刚忙完"+verb+"的事。"));
    }
  };
  return {thread:activityThread(action),action,phase,...(peer?{peer}:{}),own:tell("我"),line:tell("澪")};
}
// Build the same vocabulary for the memory writer and for rendering. Only
// these approved sentences can be replayed into a sealed first-person page.
export const eventWords:Record<string,string>={};
const registry=new Map<string,Wording>();
const publicActions=Object.keys(life.actions).filter(narratable);
export const namedActivities=(w:string)=>publicActions.filter(id=>w.includes(labelFor(id))||w.includes(life.actions[id]!.label));
for(const id of publicActions){
  for(const phase of phases){
    const peers=["tried","back","later"].includes(phase)?[undefined]:[undefined,"rina","chinatsu","shiori","lead"];
    for(const peer of peers){
      const tag=voiceKey(id,phase,peer), text=wording(id,phase,peer);
      registry.set(tag,text);
      eventWords[tag]=text.own;
    }
  }
}
export const activityWords=(tag:string)=>registry.get(tag);
export const purchaseOffer=(action:string)=>life.actions[action]?.purchase;
export const plannerActivities=new Map<string,string>();
for(const [key,a] of Object.entries(planner.activities))
  for(const phase of ["accept","decline","done"])
    plannerActivities.set(proposalTag("activity",key,phase),a.action);
export const encounters=new Map<string,Thread>();
for(const key of Object.keys(planner.encounters))
  for(const outcome of ["pass","fail"])
    encounters.set(proposalTag("encounter",key,outcome),`story:${key}`);
