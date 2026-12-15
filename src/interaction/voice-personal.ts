import { DAY_MS } from "../core/clock.ts";
import { heardDialogue } from "./recent-dialogue.ts";
import type { InteractionState, Turn } from "./types.ts";
import type { VoiceBook } from "./voice-book.ts";
import type { sharedMemory } from "./voice-memory.ts";
import type { Association } from "../model/voice-hearing.ts";
import { sharesSubject } from "./voice-recall.ts";
import { voiceWindowMs } from "./voice-window.ts";

export type Thought={text:string;from:string[];who?:Association["who"];remind?:string;quoteFrom?:string};
export type ReviewResult={
  at:number;after:number;cycle:boolean;keep:Thought[];impression:Thought|null;partial?:string[];
};
export type ReviewOutcome=ReviewResult|{skipped:"invalid"|"late"};
export type ReviewPage={v:1;outcome?:ReviewOutcome};
export type Fragment=Thought&{id:string;day:number;at:number;formerHandle?:true;theirWords?:string;discussed?:string};
// Project context without rewriting a private note or an original utterance.
export const remembered=(f:Fragment)=>f.formerHandle?"（称呼后来换过）"+f.text:f.text;
export type PersonalRecall={impression?:Fragment;echoes:Fragment[]};

export const belongs=(t:Turn,book:VoiceBook)=>t.actor===book.actor&&t.encounter?.v===2&&!t.pointedAt&&!t.choice&&
  !t.receipt?.chain&&!t.receipt?.scene&&(t.input===null?!!(t.encounter.occasion||t.encounter.confiding):
    t.receipt?.scope==="personal"||typeof t.receipt?.scope==="object"&&!t.receipt.scope.past?.length);
export const count=(turns:Turn[])=>turns.reduce((n,t)=>n+Number(!!t.encounter),0);

// Rebuild the personal book in date order. A week replaces the *selected*
// earlier pages, never the source history, a factual game receipt or the diary.
export function shelf(s:InteractionState,actor:string,at:number,before:number,
  {hidden,replacedHandles}:Pick<ReturnType<typeof sharedMemory>,"hidden"|"replacedHandles">){
  const days=new Set<number>();
  const partial=new Set<string>();
  let leaves:Fragment[]=[],changes:Fragment[]=[],impression:Fragment|undefined,lastCycle=-1;
  for(const page of Object.values(s.pages).sort((a,b)=>a.day-b.day)){
    const r=page.review?.outcome;
    if(page.actor!==actor||!r||"skipped" in r||r.at>at||r.after>before)continue;
    if(r.partial)for(const id of r.partial)partial.add(id);
    else days.add(page.day);
    if(r.cycle){
      lastCycle=page.day;
      leaves=[];changes=[];
    }
    const visible=(t:Thought)=>!t.from.some(id=>hidden.has(id));
    const fragment=(t:Thought,id:string):Fragment=>{
      // The reviewer can keep a line, not rewrite it. Resolve the heard
      // clauses only, never raw input, an answer or a superseded address.
      const source=t.quoteFrom&&!replacedHandles.has(t.quoteFrom)&&s.turns[t.quoteFrom];
      const theirWords=source&&heardDialogue(source,r.at);
      // A Sunday rewrite isn't a Sunday conversation. Project only dates
      // from this surviving thought's validated roots, never discarded lines.
      const days=[...new Set(t.from.map(k=>Math.floor((s.turns[k]!.receipt?.at??s.turns[k]!.at)/DAY_MS)))];
      const date=(day:number)=>new Date(day*DAY_MS).toISOString().slice(0,10);
      const discussed=days.length===1&&days[0]===page.day?undefined:
        (days.length>6?"多日":days.sort((a,b)=>a-b).map(date).join("、"))+
        (days.length>1&&theirWords&&source?"；原话在"+date(Math.floor(source.at/DAY_MS)):"");
      return {...t,id,day:page.day,at:r.at,...theirWords?{theirWords}:{},...discussed?{discussed}:{},
        ...t.from.some(k=>replacedHandles.has(k))?{formerHandle:true}:{}};
    };
    r.keep.forEach((t,i)=>{
      if(visible(t))leaves.push(fragment(t,"k"+page.day+"-"+i));
    });
    if(r.impression){
      impression=r.impression.text&&visible(r.impression)?fragment(r.impression,"v"+page.day):undefined;
      if(impression)changes.push(impression);
      else changes=[];
    }
  }
  return {days,partial,leaves,impression,lastCycle,changes};
}

export function personalBook(s:InteractionState,book:VoiceBook,prior:Turn[],at:number,memory:ReturnType<typeof sharedMemory>){
  const {days,partial,leaves,impression}=shelf(s,book.actor,at,count(prior),memory);
  const kept=new Set(leaves.flatMap(e=>e.from));
  const reviewed=(id:string)=>{
    const turn=s.turns[id];
    return !!turn&&belongs(turn,book)&&(partial.has(id)||days.has(Math.floor((turn.receipt?.at??turn.at)/DAY_MS)));
  };
  // The general evidence channel still must not quote a superseded name.
  const hidden=new Set([...memory.withdrawn,...memory.retired]);
  return {hidden,reviewed,leaves,impression,kept};
}

export function personalRecall(s:InteractionState,book:VoiceBook,prior:Turn[],at:number,line:string,
  memory:ReturnType<typeof sharedMemory>,anchor?:string,choice?:Association,confiding=false){
  const {reviewed,leaves,impression,kept}=personalBook(s,book,prior,at,memory);
  // The offline comparison uses word overlap only. Repeating a form of
  // address or “的那…” is not a reason to bring back someone's entire day.
  const cue=(memory.nickname?line.replaceAll(memory.nickname," "):line).replace(/时候|[的了着吗这那]/gu," ");
  const unrelated=(text:string)=>/神明|神仙|神力|看见我|看得见我|盯着我|偷窥/u.test(text)&&
    !/神明|神仙|神力|看见|看得见|盯着|隐私|偷看|声音|你是谁|我是谁|信我|下雨|那头是谁/u.test(line);
  const relevant=leaves.flatMap(item=>{
    if(choice){
      // One question can involve different people's experiences. Keep the
      // attribution of each memory, not the dominant subject of the question.
      const index=choice.recall.indexOf(item.id);
      return index<0?[]:[{item,score:2-index}];
    }
    if(item.from.includes(anchor??""))return [{item,score:3}];
    if(unrelated(item.text))return [];
    if(sharesSubject(item.text,cue))return [{item,score:2}];
    if(book.life.recall.test(line)&&item.from.some(k=>{
      const t=s.turns[k];
      return t&&sharesSubject(heardDialogue(t,at),cue);
    }))return [{item,score:1}];
    return [];
  });
  const echoes=relevant.sort((a,b)=>b.score-a.score||b.item.day-a.item.day).slice(0,2).map(r=>r.item);
  const projection:PersonalRecall={echoes,...impression&&(confiding||choice?.listening!==undefined||!unrelated(impression.text)||
    choice&&["identity","privacy","sight","weather"].includes(choice.topic))?{impression}:{}};
  // A considered decision not to keep ordinary chatter wins over keyword
  // search. A separate game receipt, an agreement or correction remains real.
  const canQuote=(id:string)=>!reviewed(id)||kept.has(id)&&!!s.turns[id]?.reaction?.remember||at-(s.turns[id]?.receipt?.at??0)<=voiceWindowMs;
  return {projection,canQuote,kept,reviewed,leaves};
}
