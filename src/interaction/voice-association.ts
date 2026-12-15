import type { Association } from "../model/voice-hearing.ts";
import { DAY_MS } from "../core/clock.ts";
import type { InteractionState, Turn } from "./types.ts";
import type { VoiceBook } from "./voice-book.ts";
import { dayOf, sharedMemory, stamp, type Memento } from "./voice-memory.ts";
import { personalRecall, remembered } from "./voice-personal.ts";
import { exchangeAt, voiceWindowMs } from "./voice-window.ts";
import { trialOf } from "./voice-scenes.ts";

type Cue={key:string;when:string;memory:string;who:Association["who"];old?:true;theirWords?:string};

// Stable, actor-local references, not positions within a ranked shortlist.
// Only validated sources can turn a selected key back into an actual memory.
export function episodeKey(e:Memento,index:ReadonlyMap<string,number>){
  return "e"+index.get(e.from)+"-"+e.kind;
}
export function sourceIndex(prior:Turn[]){
  return new Map(prior.map((t,i)=>[t.id,i]));
}

// Candidate generation does NOT inspect the new sentence. It covers the
// active private book, the real things done together and unrevised speech.
// No raw transcript for a deliberately discarded day, no hidden hands.
export function associationMenu(s:InteractionState,book:VoiceBook,t:Turn){
  const prior:Turn[]=[];
  for(const p of Object.values(s.turns)){
    if(p.id===t.id)break;
    if(p.actor===book.actor&&p.at<=t.at)prior.push(p);
  }
  const index=sourceIndex(prior),memory=sharedMemory(book,prior,t.at);
  const {leaves,canQuote}=personalRecall(s,book,prior,t.at,"",memory);
  const recent=prior.flatMap(p=>{
    const row=exchangeAt(p,t.at,t.at-voiceWindowMs,memory.withdrawn);
    if(!row)return [];
    const {input,say,silent}=row;
    // Recognize a game in progress without leaking which gesture to choose.
    const action=trialOf(p)&&say?"我做了一个动作，让那头猜。":row.action;
    return [{when:stamp(row.heardAt??row.at),input,...say?{say}:{},...action?{action}:{},...silent?{silent}:{}}];
  }).slice(-4);
  const memories:Cue[]=[];
  let room=7600;
  const add=(cue:Cue,day:number,discussed?:string)=>{
    const size=JSON.stringify(cue).length;
    if(memories.length===48||room<size)return;
    room-=size;
    // Annotate after the cutoff so the same keys remain valid on reload.
    const age=dayOf(t.at)-day;
    const relative=["今天","昨天","前天","大前天"][age]??age+"天前";
    memories.push({...cue,when:discussed?"谈起于"+discussed:cue.when+"（"+relative+"）"});
  };
  for(const leaf of [...leaves].reverse())add({key:leaf.id,when:stamp(leaf.day*DAY_MS).slice(0,10),
    who:leaf.who??"unclear",memory:"我回想："+remembered(leaf),...leaf.theirWords?{theirWords:leaf.theirWords}:{}},leaf.day,leaf.discussed);
  const seen=new Set<string>();
  const entries=memory.episodes.filter(e=>{
    if(memory.withdrawn.has(e.from)||!e.old&&memory.retired.has(e.from)||e.kind==="later")return false;
    if((e.kind==="words"||e.kind==="reply")&&!e.first&&(!canQuote(e.from)||t.at-e.at<=voiceWindowMs))return false;
    return true;
  }).reverse();
  // A long chat should not evict her first words, a specific shared sign
  // or a real appointment behind a wall of incidental single lines.
  const weight=(e:Memento)=>e.first||e.chosen||!["reply","words"].includes(e.kind)?1:0;
  for(const e of entries.sort((a,b)=>weight(b)-weight(a))){
    const key=episodeKey(e,index);
    if(seen.has(key))continue;
    seen.add(key);
    // Telling a story does not make the teller its subject.
    const who=e.kind==="words"||e.kind==="firstHeard"?s.turns[e.from]?.receipt?.association?.who??"unclear":
      e.kind==="reply"?"mio":e.kind==="taste"?"speaker":"pair";
    add({key,when:stamp(e.at),memory:e.text,who,...e.old?{old:true}:{}},dayOf(e.at));
  }
  const visit=memory.appointment;
  const meeting=visit&&(visit.state==="planned"||visit.state==="now")?
    (dayOf(visit.after)===dayOf(t.at)?"今晚":"明晚")+stamp(visit.after).slice(-5)+"以后":undefined;
  return {speaker:memory.nickname??"那道声音",listener:"女孩本人",
    ...memory.statedName?{statedName:memory.statedName}:{},...memory.pause?{quiet:true}:{},
    ...meeting?{meeting}:{},recent,memories,now:stamp(t.at)};
}

export function checkAssociation(s:InteractionState,book:VoiceBook|undefined,t:Turn,choice:Association|null){
  if(!book||book.actor!==t.actor||!t.input||t.choice||t.hearing)throw Error("这次交流没有私人联想");
  if(!choice?.recall.length)return;
  const {memories}=associationMenu(s,book,t);
  if(choice.recall.some(key=>!memories.some(m=>m.key===key)))throw Error("没有这条可用回忆");
}

export function selectedEpisodes(prior:Turn[],usable:Memento[],choice:Association){
  const index=sourceIndex(prior);
  return choice.recall.flatMap(k=>{
    const e=usable.find(item=>episodeKey(item,index)===k);
    if(!choice.askingBack&&(e?.kind==="firstHeard"||e?.kind==="reply"&&e.first))return [];
    return e?[e]:[];
  });
}
