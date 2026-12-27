import type { SimulationEngine } from "../core/engine.ts";
import { COMMIT } from "../divine/protocol.ts";
import { DAY_MS } from "../core/clock.ts";
import { interactionView, WORK } from "../interaction/state.ts";
import type { Turn } from "../interaction/types.ts";
import { storyView } from "../story/runtime.ts";
import { townStats } from "../content/town/simulation.ts";
import { labelFor, placeName } from "../content/town/event-language.ts";
import { factById } from "../content/town/event-flow.ts";
import { actualStart } from "../content/town/appointment-question.ts";
import { shortTime } from "../content/town/retry-time.ts";
import { counterSlip, recentPayments, type CounterSlip } from "../content/town/counter-slip.ts";
import { planned, reference, type Arrangement, type Experience } from "../content/town/experiences.ts";
import { noteWords, sharedNote, type Slip } from "../content/town/notebook.ts";
import type { Paper } from "../content/town/moments.ts";
import { eventReceipts } from "./town-evidence.ts";
import { playerReply } from "./offline-dialogue-copy.ts";
import { keepsakes, opportunities, type Keepsake, type Parcel, type Opportunity, type Retry } from "./scrapbook-gifts.ts";

// A player's book, never a timeline export or material for a model. Only
// completed, explicitly linked conversations belong alongside an event.
export type Recollection = {
  at:number; question:string|null; reply:string; speaker:string;
};
export type Illustration = "after-school"|"in-class"|"book-bought"|"book-wait"|"mystery"|"retake"|"lunch"|"library"|"checkout";
export type Clipping = {
  id:string; at:number; began?:number; title:string; line:string; site?:string; place?:string;
  paper?:Paper|Arrangement; note?:Slip; art?:Illustration; heard?:true;
  revisit?:"mio"|"player"; purchase?:CounterSlip; gift?:Keepsake; opportunityAt?:number; retry?:true;
  previousPurchase?:{at:number;paid:number;leaf:string;id:string};
  past?:{leaf:string; id?:string; at:number; text:string; speaker:"你"|"当时"; exchange?:number; leadIn?:string;leadSpeaker?:string};
  conversations:Recollection[]; point?:string; quiet:boolean;
};
export type Ribbon={
  origin:string; id:string; at:number; words:string; memo?:string; report?:true;
  kind:"有了下文"|"约了时间"|"等回音"|"那天说好"|"没能成行"|"中途停了"|"没约成";
  next?:{leaf:string;id:string;at:number;title:string};
};
type Destination={leaf:string;id:string};
type Placed={leaf:Leaf;item:Clipping};
export type Leaf = {
  key:string; subject:string; day:string; items:Clipping[];
  // Only real receipts connect separate pages. A shared topic is an
  // index entry, not evidence that one occasion led to the next.
  before:Destination[]; after:Destination[];
  // Like the bookmark, this live index can change after the paper was written.
  agenda?:Record<string,"later"|"now">;
  ribbons?:Ribbon[];
  retries?:{origin:string;next:NonNullable<Ribbon["next"]>}[];
};
const subjects:Record<string,string>={
  sheet:"班里的分组",lunch:"澪和千夏",money:"生活费",book:"推理小说",
  study:"练习本上",exam:"阶段测验",friends:"读书笔记",school:"学校的通知",
  "life:sketch":"速写本","life:listen-music":"耳机里的歌","life:listen-rain":"窗外的雨",
  "life:library-read":"在图书馆","life:rooftop":"天台的风","life:riverside":"沿着河走",
  "life:park-bench":"公园长椅","life:track":"操场上","life:street-walk":"家附近的小路",
  "life:milk":"草莓牛奶","life:drink-milk":"草莓牛奶","life:read-note":"旧便笺","life:store-note":"旧便笺",
  "life:pudding":"布丁","life:eat-pudding":"布丁",
  "life:buy-ticket":"电影院","life:movie":"电影院","life:sit-cafe":"咖啡厅","life:buy-coffee":"咖啡厅",
};
function subjectOf(r:Experience){
  if(r.label.startsWith("sheet-")||r.action==="compare-roles"||r.paper==="both"||r.label==="work-split-signed")return "那张分工表";
  if(r.thread==="money"&&r.action==="restock-soap")return "日用品";
  if(r.thread==="money"&&["cook","cook-fresh","staples","pantry","fresh","eat-home","buy-bento","buy-lunch","eat-bento","eat-lunch"].includes(r.action??"")&&r.label.startsWith("happening-"))return "一日三餐";
  if(["morning-reading","morning-class","afternoon-class","prepare"].includes(r.action??""))return "每天的课";
  if(r.label==="book-gift")return "同学送的书";
  return subjects[r.thread]??(r.action?labelFor(r.action):"小镇偶遇");
}
const titles:Record<string,string>={
  "campus-incident":"分组时落了单","teacher-agreed":"找老师单独谈谈","teacher-listened":"和班主任谈过了",
  "teacher-missed":"没能和老师谈上","class-roster-held":"名单上有了澪的位置","class-peer-held":"交换笔记以后",
  "sheet-agreed":"放学后的约定","sheet-passed":"这回没约成","sheet-missed":"没能见面",
  "sheet-left":"莉奈先走了","sheet-stopped":"没对完的分工表","sheet-draft":"另写了一张草稿",
  "sheet-own":"空着的那一栏","sheet-shown":"拿给莉奈看","sheet-return":"这回是莉奈先问的",
  "work-split-signed":"两个人的笔迹","pact-in-class":"上课时，又翻开了","class-pact-held":"接连几堂课",
  "lunch-agreed":"约好了午休见","lunch-apart":"对面没坐着千夏","lunch-sat":"坐在同一张桌旁",
  "lunch-return":"千夏问起下一次","lunch-short":"只坐了一小会儿","lunch-twice":"又一次午休",
  "friend-heard":"坐下来聊了聊","friend-returned":"公园里见面","shared-notes":"两本笔记",
  "book-window":"去书店的路上","book-wait":"这次先不买了","book-bought":"把书买回来了",
  "book-opened":"读了一会儿","book-marked":"夹在书里的便签","book-gift":"同学递来的小说",
  "book-hint":"问号下多了一行","book-answer":"折起来的书签",
  "study-outline":"题目旁的记号","study-interrupted":"没写完的练习","study-help":"跟着老师补课",
  "study-retried":"自己再算一次","study-independent":"跟上了课堂","study-tutor-return":"用上了老师讲的那几步",
  "exam-notice":"下周要测验","exam-finished":"交卷了","teacher-notice":"上午停课",
  "family-help":"给家里打了电话","meal-from-plan":"吃上了自己做的饭","budget-plan":"算一算下周的饭钱",
};
const phaseNames:Record<string,string>={changed:"换了时间",missed:"错过了",stopped:"中途停下了",passed:"没定下来",
  agreed:"留了时间",back:"又试了一次",later:"接着上次的",done:"如约做完了"};
function heading(r:Experience,line:string){
  if(Object.hasOwn(titles,r.fact.tag)&&r.fact.chain===null)return titles[r.fact.tag]!;
  if(Object.hasOwn(titles,r.label))return titles[r.label]!;
  if(r.phase==="agreed"&&r.action==="shared-reading"&&r.date?.who)return "约好和"+r.date.who+"换笔记";
  if(r.phase==="later"&&r.action==="read")return "又读了几页";
  if(r.phase==="later"&&r.action==="drink-milk")return "这次喝完了";
  if(r.phase&&phaseNames[r.phase]&&r.action)return labelFor(r.action)+" · "+phaseNames[r.phase];
  return line.replace(/[。！]$/,"");
}
const dayOf=(at:number)=>new Date(at).toISOString().slice(0,10);
const facts=new Set(["story.fact",COMMIT]);
// Illustrate the observed act, never the topic, intention, time slot or
// current location. An unillustrated receipt still gets an ordinary page.
function illustration(r:Experience,item:Clipping,previous:(id:string)=>Clipping|undefined):Illustration|undefined{
  const f=r.fact;
  const {note}=item;
  if(f.kind!=="objective"||f.chain!==null||!f.actors.includes("lead"))return;
  const hour=(f.at%DAY_MS)/3600000;
  if(f.place==="classroom"&&r.paper==="both"){
    if(f.tag==="work-split-signed"&&f.actors.includes("rina")&&hour>=15&&hour<19)return "after-school";
    if(f.tag==="pact-in-class"&&f.causes.some(c=>previous(c.id)?.paper==="both"))return "in-class";
  }
  if(f.place==="bookstore"&&hour>=17&&hour<21){
    if(f.tag==="book-bought"&&r.action==="buy-novel")return "book-bought";
    if(f.tag==="book-wait"&&r.paper==="budget")return "book-wait";
  }
  if(f.place==="room"&&f.tag==="book-marked"&&hour>=19&&hour<24&&r.paper==="bookmark"&&
    f.causes.some(c=>previous(c.id)?.art==="book-bought"))return "mystery";
  if(f.place==="room"&&f.tag==="study-retried"&&hour>=17&&hour<23&&r.usedNote&&note?.postscript)return "retake";
  if(f.place==="canteen"&&f.tag==="lunch-sat"&&hour>=11&&hour<14&&f.actors.includes("chinatsu"))return "lunch";
  if(f.place==="library"&&f.tag==="shared-notes"&&hour>=15&&hour<18&&f.actors.includes("shiori"))return "library";
  if(f.place==="convenience"&&r.action==="milk"&&r.promised&&item.previousPurchase&&hour>=9&&hour<17)return "checkout";
}
// Open near the latest development, preferring a reply, an agreed idea or
// a keepsake over a routine errand. Never let an old high score pin the book.
export function bookmark(book:Leaf[]){
  const end=book.at(-1)?.items.at(-1)?.at;
  if(end===undefined)return;
  let best=-Infinity,pick:Leaf|undefined;
  for(const leaf of book)for(const item of leaf.items){
    const age=(end-item.at)/DAY_MS;
    const value=(item.quiet?0:item.note?.myLine||item.art?5:item.gift||item.opportunityAt!==undefined||item.conversations.length||item.past?.speaker==="你"?4:
      item.note||item.paper?3:2)-age*4;
    if(value>=best){pick=leaf;best=value;}
  }
  return pick;
}
// A single afternoon can have two identical meetings or a purchase after
// a reading. Never substitute that day's cover for the actual destination.
function join(from:Placed|undefined,to:Placed){
  if(!from||from.leaf===to.leaf)return;
  function add(links:Destination[],{leaf,item}:Placed){
    if(!links.some(link=>link.id===item.id))links.push({leaf:leaf.key,id:item.id});
  }
  add(from.leaf.after,to);add(to.leaf.before,from);
}
export function scrapbook(engine:SimulationEngine):Leaf[]{
  return collect(engine,[],[]);
}
// The player's own gifts sit in a separate pocket. They never stand in
// for a witnessed experience, even on a day when she hasn't used one.
function collect(engine:SimulationEngine,parcels:Parcel[],offers:Opportunity[]):Leaf[]{
  const edition=townStats(engine).storyEdition;
  if(!edition)return [];
  const linked=edition===2,story=storyView(engine),state=interactionView(engine);
  const pages=new Map<string,Leaf>(),byFact=new Map<string,Placed>(),slots=new Map<string,Placed&{moment:Experience}>();
  const followUps=new Map<string,Placed[]>();
  const progress=new Map<string,{next:NonNullable<Ribbon["next"]>;kind:Ribbon["kind"]}>();
  function page(subject:string,at:number){
    const day=dayOf(at),key=day+"/"+subject;
    let leaf=pages.get(key);
    if(!leaf){leaf={key,subject,day,items:[],before:[],after:[]};pages.set(key,leaf);}
    return leaf;
  }
  const entries=engine.historyBetween(state.since,engine.nowMs,facts);
  const history=engine.historyBetween.bind(engine);
  const fromMe=linked?keepsakes(history,entries,engine.nowMs,parcels):undefined;
  const offered=linked&&entries.some(e=>e.id===COMMIT)?opportunities(engine,story,offers):undefined;
  const completed=new Map<string,Parcel|Opportunity>();
  const missed=new Map<string,Opportunity>(),retries=new Map<string,Retry>();
  const lastReceipt=new Map<string,Experience>();
  const receipt=eventReceipts(story,engine.nowMs,edition);
  for(const entry of entries){
    const caption=receipt(entry)?.caption;
    if(!caption)continue;
    const {moment:r,line,quiet}=caption;
    const f=r.fact,leaf=page(subjectOf(r),f.at);
    const item:Clipping={id:f.id,at:f.at,title:heading(r,line),line,conversations:[],quiet};
    const here={leaf,item};
    if(linked)item.point=f.id;
    const gift=fromMe?.(r);
    const chance=offered?.(r),retry=r.retryOf&&missed.get(r.retryOf);
    const step={leaf:leaf.key,id:item.id,at:item.at,title:item.line};
    if(r.retryOf&&byFact.has(r.retryOf))item.retry=true;
    if(gift||chance||retry){
      item.quiet=false;
      if(chance){item.opportunityAt=chance.at;chance.steps.push(step);}
      if(retry&&r.fromPlayer){
        let attempt=retries.get(r.fromPlayer);
        if(!attempt){
          const t=r.planTurn&&state.turns[r.planTurn];
          if(t&&t.input&&t.reply?.takeIdea&&t.receipt?.scene?.idea==="again"&&reference(t)===r.retryOf&&
            t.reply.at===factById(story,r.fromPlayer)?.at){
            attempt={at:t.at,words:t.input,steps:[]};
            (retry.retries??=[]).push(attempt);
            retries.set(r.fromPlayer,attempt);
          }
        }
        attempt?.steps.push(step);
      }
      const source=chance||retry;
      if(source&&(r.phase==="missed"||r.phase==="stopped"))missed.set(item.id,source);
      if(gift){
        item.gift={at:gift.at,item:gift.item};gift.uses.push(step);
        completed.set(item.id,gift);
      }else if(source&&r.phase==="done")completed.set(item.id,source);
    }else if(completed.size&&r.earlier){
      // A later lesson she practised on her own is not another lesson
      // the player gave her. Only follow an explicit link one step out.
      const sources=new Set<Parcel|Opportunity>();
      for(const id of r.earlier){
        const source=completed.get(id);
        if(source)sources.add(source);
      }
      const [only]=sources;
      if(only&&sources.size===1)(only.later??=[]).push(step);
    }
    const slip=linked&&counterSlip(history,r);
    if(slip&&r.action){
      item.purchase=slip;
      const last=lastReceipt.get(r.action);
      lastReceipt.set(r.action,r);
      if(last){
        // No automatic peek into unrecorded errands: both slips must be
        // in this book and adjacent at the till, not just on the page.
        const pair=recentPayments(history,last,f.at),source=byFact.get(last.fact.id);
        if(source&&pair?.latest.at===f.at&&pair.previous?.at===last.fact.at){
          item.previousPurchase={...pair.previous,leaf:source.leaf.key,id:last.fact.id};
          if(r.action==="milk")item.title="又一张草莓牛奶的小票";
          join(source,here);
        }
      }
    }
    const where=f.place&&placeName(f.place);
    if(where&&f.place){item.place=where;item.site=f.place;}
    if(r.paper||r.date)item.paper=r.paper??r.date!;
    if(r.note){
      const note=sharedNote(state,r,r.note);
      if(note)item.note=note;
    }
    const decision=r.decision??r.endOf;
    if(linked&&decision&&r.phase==="done"){
      const last=slots.get(decision);
      const start=last&&actualStart(story,last.moment,r,f.at,history);
      if(start!==undefined&&start<f.at)item.began=start;
    }
    if(r.decision){join(slots.get(r.decision),here);slots.set(r.decision,{...here,moment:r});}
    for(const id of r.earlier??[]){
      const source=byFact.get(id);
      if(!source)continue;
      join(source,here);
      if(source.leaf!==leaf)item.past={leaf:source.leaf.key,id,at:source.item.at,text:source.item.line,speaker:"当时"};
    }
    for(const plan of [r.fromPlayer,r.promised,r.note?.id,r.unfulfilled]){
      if(!plan)continue;
      const again=plan===r.fromPlayer&&r.retryOf;
      const kind=again&&r.phase==="passed"?"没约成":
        plan===r.unfulfilled||again&&(r.phase==="missed"||r.phase==="stopped")?(r.phase==="stopped"?"中途停了":"没能成行"):
        r.phase==="agreed"||r.phase==="changed"?"约了时间":"有了下文";
      progress.set(plan,{next:{leaf:leaf.key,id:f.id,at:f.at,title:item.title},kind});
    }
    // The invitation can live on a later conversation slip. Resolve it
    // once that slip exists and the corresponding plan is verified.
    const planId=r.fromPlayer??r.promised;
    if(planId){
      if(!followUps.has(planId))followUps.set(planId,[]);
      followUps.get(planId)!.push(here);
    }
    const art=illustration(r,item,id=>byFact.get(id)?.item);
    if(art)item.art=art;
    leaf.items.push(item);
    byFact.set(f.id,here);
  }
  // Index only the latest public slip for a still-live commitment. A
  // calendar entry is not a promise to the player, nor proof of attendance.
  if(linked&&!engine.ended)for(const [decision,{leaf,item,moment:r}] of slots){
    if(!r.date||typeof item.paper!=="object")continue;
    if(planned(story,r)){(leaf.agenda??={})[item.id]="later";continue;}
    const chain=factById(story,decision)?.chain;
    const slot=chain&&story.active[chain]?.slot;
    if(slot&&slot.stage==="actual"&&slot.commitment===decision&&slot.start===r.date.start&&
      !slot.done.includes("lead")&&actualStart(story,r,r,engine.nowMs,history)!==undefined)(leaf.agenda??={})[item.id]="now";
  }
  // A memo is a new sheet at the time of writing. Completing it next
  // week must never fill in that first blank, even when revisiting a save.
  const memos=new Map<string,Clipping>(),accepted=new Map<string,string>();
  if(linked)for(const f of story.facts){
    if(!f.tag.startsWith("episode-")||f.at>engine.nowMs||f.chain!==null)continue;
    const turn=(f.data as {turn?:string}|null)?.turn,t=turn&&state.turns[turn];
    if(!t||!t.reply?.takeIdea||!t.receipt?.scene?.idea||t.reply.at!==f.at||
      f.tag!=="episode-"+t.receipt.scene.idea||reference(t)!==f.causes[0]?.id)continue;
    accepted.set(t.id,f.id);
    if(f.tag!=="episode-memo")continue;
    const parent=byFact.get(f.causes[0]?.id??""),yourWords=noteWords(state,f);
    if(!parent||!yourWords)continue;
    const leaf=page(parent.leaf.subject,f.at),item:Clipping={id:f.id,at:f.at,title:"写给下次",line:"",
      note:{yourWords},conversations:[],quiet:false};
    leaf.items.push(item);join(parent,{leaf,item});
    memos.set(t.id,item);
  }
  const revisits=new Map<string,Clipping>();
  let previous:Turn|undefined;
  for(const t of Object.values(state.turns)){
    const prior=previous;
    if(t.actor==="lead"&&t.reply)previous=t;
    const ref=reference(t),source=ref&&byFact.get(ref);
    if(!source||t.actor!=="lead"||!t.reply||t.reply.at>engine.nowMs||t.at<source.item.at)continue;
    const at=t.reply.at,leaf=page(source.leaf.subject,at);
    let item=memos.get(t.id)??source.item;
    if(dayOf(item.at)!==leaf.day){
      // Keep the later conversation on the day it arrived. A return
      // link points to one specific receipt, not just its subject or day.
      const key=leaf.day+"/"+source.item.id;
      const earlier=revisits.get(key);
      if(earlier)item=earlier;
      else{
        const first=t.input===null;
        item={id:t.id,at,title:first?"澪先开了口":"我又提了一句",line:"",conversations:[],quiet:false,
          revisit:first?"mio":"player",
          past:{leaf:source.leaf.key,at:source.item.at,text:source.item.line,speaker:"当时",
            ...(source.item.point?{id:source.item.point}:{})}};
        revisits.set(key,item);leaf.items.push(item);join(source,{leaf,item});
      }
    }
    item.quiet=false;
    const spoken=playerReply(t.input,t.reply);
    item.conversations.push({at,question:t.input,reply:spoken.text,speaker:spoken.speaker});
    const plan=accepted.get(t.id);
    if(plan&&t.input){
      // “那四点四十呢？” only makes sense beside the preceding answer.
      // Preserve the two actual voices, even when other turns share the minute.
      const leadIn=shortTime(t.input)&&prior?.reply&&prior.input&&reference(prior)===ref&&
        prior.reply.at<=t.at&&t.at-prior.reply.at<=30*60000&&!prior.reply.takeIdea?playerReply(prior.input,prior.reply):undefined;
      for(const result of followUps.get(plan)??[]){
        if(result.item===item||result.item.at<at)continue;
        // No second copy on the slip just made, or over an existing
        // keepsake. A later outcome can sit further down this very page.
        if(result.leaf===leaf&&(result.item.at===at||result.item.past||result.item.note))continue;
        join({leaf,item},result);
        result.item.past={leaf:leaf.key,id:item.id,at:t.at,text:t.input,speaker:"你",
          exchange:item.conversations.length-1,...(leadIn?{leadIn:leadIn.text,leadSpeaker:leadIn.speaker}:{})};
      }
      const step=progress.get(plan),memo=memos.get(t.id)?.note?.yourWords;
      const ribbon:Ribbon={origin:source.item.id,id:item.id,at,words:t.input,
        kind:step?.kind??(memo||t.receipt?.scene?.idea==="follow"?"等回音":"那天说好")};
      if(step)ribbon.next=step.next;
      if(memo)ribbon.memo=memo;
      if(t.receipt?.scene?.idea==="follow")ribbon.report=true;
      if(t.receipt?.scene?.idea==="again"&&step)
        (source.leaf.retries??=[]).push({origin:source.item.id,next:step.next});
      (leaf.ribbons??=[]).push(ribbon);
    }
  }
  const result=[...pages.values()];
  const order=(i:Clipping)=>factById(story,i.id)?.order??Infinity;
  for(const leaf of result)leaf.items.sort((a,b)=>a.at-b.at||order(a)-order(b));
  return result.sort((a,b)=>a.items.at(-1)!.at-b.items.at(-1)!.at);
}

// The bookmark is a live index, not a change to yesterday's paper. Coalesce
// writing a note and asking to hear back only if both point to the very
// same occurrence and result. Prefer the player's handwritten line.
export function promises(book:Leaf[]){
  const picks=new Map<string,{leaf:Leaf;ribbon:Ribbon}>();
  for(const leaf of book)for(const ribbon of leaf.ribbons??[]){
    const key=JSON.stringify([leaf.key,ribbon.origin,ribbon.kind,ribbon.next?.id,ribbon.memo||ribbon.report?"":ribbon.words]);
    if(!picks.get(key)?.ribbon.memo)picks.set(key,{leaf,ribbon});
  }
  return [...picks.values()].sort((a,b)=>(b.ribbon.next?.at??b.ribbon.at)-(a.ribbon.next?.at??a.ribbon.at));
}

export function appointments(book:Leaf[]){
  return book.flatMap(leaf=>leaf.items.flatMap(item=>{
    const appointment=leaf.agenda?.[item.id];
    return appointment&&typeof item.paper==="object"?[{leaf,item:{...item,appointment},date:item.paper}]:[];
  })).sort((a,b)=>a.date.start-b.date.start);
}

// A reader belongs to one loaded engine. No cache lookup by fact number,
// which a different game or another save branch can legitimately reuse.
export function scrapbookReader(engine:SimulationEngine){
  let size=-1,book:Leaf[]=[],parcels:Parcel[]=[],offers:Opportunity[]=[];
  function read(){
    const delta=engine.historySize-size;
    if(!delta)return book;
    if(size===-1||delta>64||engine.historyTail(delta).some(e=>e.id==="story.fact"||e.id===WORK||e.id===COMMIT)){
      parcels=[];offers=[];book=collect(engine,parcels,offers);
    }
    size=engine.historySize;
    return book;
  }
  read.parcels=()=>{read();return parcels;};
  read.opportunities=()=>{read();return offers;};
  return read;
}
