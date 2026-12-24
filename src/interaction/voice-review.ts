import { DAY_MS } from "../core/clock.ts";
import type { HistoryEntry } from "../core/world.ts";
import { outcome } from "./voice-plans.ts";
import type { Json } from "../core/json.ts";
import { shortText } from "../model/language.ts";
import { subjects } from "../model/voice-hearing.ts";
import { row } from "../story/schema.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import type { InteractionState } from "./types.ts";
import { freeMoment,type VoiceBook } from "./voice-book.ts";
import type { StoryState } from "../story/types.ts";
import { dayOf, sharedMemory, skyLine, stamp } from "./voice-memory.ts";
import { exchangeAt } from "./voice-window.ts";
import { belongs, count, remembered, shelf, type Fragment, type ReviewOutcome, type Thought } from "./voice-personal.ts";
export type { ReviewPage, ReviewOutcome } from "./voice-personal.ts";
const week=7;
const isCycle=(s:InteractionState,day:number)=>(day-dayOf(s.since)+1)%week===0;

// Source keys are local to this actor and this branch. The comparison with
// 'after' also disambiguates an answer saved at the same paused millisecond.
export function reviewCount(s:InteractionState,actor:string){
  return count(Object.values(s.turns).filter(t=>t.actor===actor));
}
export function needsReview(s:InteractionState,book:VoiceBook,day:number){
  const end=(day+1)*DAY_MS;
  return Object.values(s.turns).some(t=>belongs(t,book)&&dayOf(t.receipt?.at??t.at)===day&&
    (!!heardDialogue(t,end-1)||!!t.reply||!!t.silence))||
    isCycle(s,day)&&Object.values(s.pages).some(p=>p.actor===book.actor&&p.day<day&&p.day>day-week&&p.review?.outcome);
}

// A daily job can finish late or be resumed after a load. Always reconstruct
// the material at the day's cutoff, not from the character's present outlook.
export function reviewForDay(s:InteractionState,book:VoiceBook,day:number,story?:StoryState,actions?:()=>readonly HistoryEntry[]){
  const start=day*DAY_MS,at=start+DAY_MS-1;
  const turns=Object.values(s.turns).filter(t=>t.actor===book.actor&&t.at<=at);
  const memory=sharedMemory(book,turns,at);
  const old=shelf(s,book.actor,at,count(turns),memory);
  const later=story&&freeMoment(book,s,at,story);
  const pivot=later?.follows&&turns.slice().reverse().find(t=>belongs(t,book)&&t.encounter?.free?.id===later.follows);
  const wishes=turns.filter(t=>t.reaction?.after&&t.reply&&t.reply.at>=start&&t.reply.at<=at&&!memory.withdrawn.has(t.id));
  const events=wishes.length&&actions?.();
  const today=turns.flatMap(t=>{
    if(!belongs(t,book)||!t.encounter||s.jobs["v-"+t.id]!.created>at)return [];
    const x=exchangeAt(t,at,start,memory.withdrawn);
    if(!x||x.impression||x.input&&book.life.forget.test(x.input))return [];
    const {at:time,heardAt:heard,...event}=x;
    if(t.encounter.sky&&t.encounter.sky.at<=at)event.action=(event.action??"")+skyLine(t.encounter.sky);
    if(events&&t.reaction?.after){
      const result=outcome(book,t,at,events,wishes[wishes.indexOf(t)+1]);
      if(result)event.action=(event.action??"")+result;
    }
    const free=t.encounter.free;
    if(free){
      const intended=t.reaction?.useTime&&free.options?.[t.reaction.useTime];
      event.action=(event.action??"")+free.text+(intended?"我当时想"+intended+"。":"");
      if(t===pivot&&later)event.action+="后来："+later.text;
    }
    return [{id:t.id,when:stamp(time),...heard?{heard:stamp(heard)}:{},...event,
      ...t.reaction?.remember?{marked:true}:{}}];
  });
  // Normal days fit intact. On exceptional days keep complete turns and
  // deliberate keeps before the newest other lines. Never count a missing row
  // as something the actor chose to forget.
  let room=10000;
  const sent=new Set<string>();
  const ranked=[...today].reverse().sort((a,b)=>Number(!!b.marked)-Number(!!a.marked));
  for(const item of ranked){
    const size=JSON.stringify(item).length;
    if(size>room)continue;
    sent.add(item.id);room-=size;
  }
  const earlier=old.leaves;
  const changes=old.changes.filter(f=>f.day>old.lastCycle&&f.day>day-week&&f!==old.impression);
  // A player may regularly spend the seventh evening offline. Fold an
  // unfinished week into the next real review, not a new background job.
  const boundary=day-(day-dayOf(s.since)+1)%week;
  const pending=old.lastCycle<boundary&&earlier.some(e=>e.day>old.lastCycle&&e.day<=boundary);
  const cycle=pending||isCycle(s,day)&&(changes.length>0||today.length>0);
  if(!today.length&&!cycle)return;
  const papers=cycle?earlier:earlier.slice(-3);
  const shown=today.filter(t=>sent.has(t.id)),refs=new Map<string,string[]>();
  // One short line may travel with a keep. On later days only a line
  // already kept with that fragment is eligible, not all its root turns.
  const quotes=new Map<string,string>();
  for(const {id,input} of shown){
    refs.set(id,[id]);
    if(input&&input.length<=90)quotes.set(id,id);
  }
  for(const f of papers)if(f.quoteFrom&&f.theirWords)quotes.set(f.id,f.quoteFrom);
  const excerpt=(f:Fragment)=>{
    refs.set(f.id,f.from);
    return {id:f.id,date:stamp(f.day*DAY_MS).slice(0,10),...f.discussed?{discussed:f.discussed}:{},text:remembered(f),...f.who?{who:f.who}:{},
      ...f.theirWords?{theirWords:f.theirWords}:{},...f.remind?{remind:f.remind}:{}};
  };
  const packet={period:cycle?"week":"day",today:shown,activities:book.life.reminders,
    ...sent.size!==today.length?{partial:true}:{},
    earlier:papers.map(excerpt),previous:old.impression?excerpt(old.impression):null,
    ...(cycle&&changes.length?{changes:changes.map(excerpt)}:{}),quoteChoices:[...quotes.keys()]};
  return {packet,refs,sent,cycle,quotes};
}

type Material=NonNullable<ReturnType<typeof reviewForDay>>;
function thought(value:Json|undefined,material:Material,allowClear=false):Thought{
  const o=row(value,allowClear?"text from who remind":"text from who remind quoteFrom","私下的回顾");
  const remind=o.remind;
  if(remind!=null&&(allowClear||typeof remind!=="string"||!Object.hasOwn(material.packet.activities,remind)))
    throw Error("没有这样的联想时机");
  const who=subjects.find(key=>key===o.who);
  if(o.who!==undefined&&!who)throw Error("回忆归属不明");
  if(!Array.isArray(o.from)||o.from.length<1||o.from.length>6||new Set(o.from).size!==o.from.length)
    throw Error("回顾需要本次给出的不同出处");
  const roots=o.from.flatMap(id=>{
    if(typeof id!=="string"||!material.refs.has(id))throw Error("回顾越过当天所见");
    return material.refs.get(id)!;
  });
  if(!o.from.some(id=>material.sent.has(String(id))||material.cycle&&(
    material.packet.earlier.some(e=>e.id===id)||allowClear&&material.packet.changes?.some(e=>e.id===id))))
    throw Error("过去的印象不能自己证实自己");
  const text=allowClear&&o.text===""?"":shortText(o.text,160);
  const quoteFrom=typeof o.quoteFrom==="string"?material.quotes.get(o.quoteFrom):undefined;
  if(o.quoteFrom!=null&&(!quoteFrom||!o.from.includes(o.quoteFrom)))throw Error("原话不在这段回忆的出处里");
  return {text,from:[...new Set(roots)],...who?{who}:{},...remind?{remind}:{},...quoteFrom?{quoteFrom}:{}};
}

// Optional, independent of the public diary. A broken proposal cannot poison
// the next prompt, erase earlier keeps, award trust or discard a valid diary.
export function settleReview(raw:Json|undefined,material:Material|undefined,day:number,at:number,after:number):ReviewOutcome {
  if(at>=(day+2)*DAY_MS)return {skipped:"late"};
  if(!material)return {skipped:"invalid"};
  try{
    const {keep,impression}=row(raw,"keep impression","私人回顾");
    if(!Array.isArray(keep)||keep.length>(material.cycle?5:3))throw Error("回顾片段过多");
    const notes=keep.map(k=>thought(k,material));
    if(new Set(notes.map(n=>n.text)).size!==notes.length)throw Error("重复记下同一句话");
    return {at,after,cycle:material.cycle,...material.packet.partial?{partial:[...material.sent]}:{},
      keep:notes,impression:impression===null?null:thought(impression,material,true)};
  }catch{return {skipped:"invalid"};}
}
