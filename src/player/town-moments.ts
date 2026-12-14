import type { SimulationEngine } from "../core/engine.ts";
import { DAY_MS } from "../core/clock.ts";
import type { HistoryEntry } from "../core/world.ts";
import type { StoryState } from "../story/types.ts";
import type { Thread,Paper } from "../content/town/moments.ts";
import { experiences,planned,reference,type Arrangement } from "../content/town/experiences.ts";
import { activityName } from "../content/town/event-language.ts";
import { canWriteNote, noteWords, sharedNote, type Slip } from "../content/town/notebook.ts";
import { interactionView } from "../interaction/state.ts";
import { townStats } from "../content/town/simulation.ts";
import { storyView } from "../story/runtime.ts";
import type { Observation } from "../observation/types.ts";
import { archiveFactTitle } from "./town-evidence.ts";

const facts=new Set(["story.fact"]);
export type Beat={at:number;tag:string;thread:Thread;line:string;archive:string;paper?:Paper;weight?:number;decision?:string;phase?:string;point?:string;answered?:true};
type LiveLine={line:string;paper?:Paper|Slip|Arrangement;peer?:string;point?:string};
type SceneBeat=Beat&{slip?:Slip|Arrangement};
// Same receipt check for the live caption and the player's book. A quiet
// afternoon can have a page without warranting an interruption on screen.
export function* witnessed(story:StoryState,entries:HistoryEntry[],at:number,linked:boolean){
  const index=new Map(experiences(story,at,linked).map(r=>[r.fact.id,r]));
  for(const e of entries){
    const p=e.payload;
    if(e.id!=="story.fact"||e.kind!=="note"||!p||typeof p!=="object"||Array.isArray(p)||typeof p.id!=="string")continue;
    const f=story.facts[Number(p.id.slice(2))];
    if(!f||f.id!==p.id||f.at!==e.atMs||f.tag!==p.tag)continue;
    const moment=index.get(f.id);
    if(moment?.line)yield {moment,line:moment.line};
  }
}
function decode(engine:SimulationEngine,entries:HistoryEntry[],privateView=false,fromMe?:(id:string)=>boolean):SceneBeat[]{
  if(!entries.length)return [];
  const edition=townStats(engine).storyEdition;
  if(!edition)return [];
  const story=storyView(engine),result:SceneBeat[]=[];
  for(const {moment,line} of witnessed(story,entries,engine.nowMs,edition===2)){
    // A small moment can matter to the player without becoming a public
    // highlight, or a reason for the character to speak out of turn.
    if(moment.weight<(edition===2?2:1)&&!(moment.action&&fromMe?.(moment.fact.id)))continue;
    const {fact:f,thread,paper,decision,phase,weight}=moment;
    const slip=privateView?(moment.note?sharedNote(interactionView(engine),moment):planned(story,moment)):undefined;
    result.push({at:f.at,tag:f.tag,thread,line,archive:archiveFactTitle(f,line)!,...(slip?{slip}:{}),
      ...(moment.promised||moment.note?{answered:true as const}:{}),
      ...(edition===2?{point:f.id}:{}),
      ...(paper?{paper}:{}),...(decision?{decision}:{}),...(phase?{phase}:{}),...(edition===2?{weight}:{})});
  }
  return result;
}
export const publicBeats=(engine:SimulationEngine,from:number,to:number):Beat[]=>decode(engine,engine.historyBetween(from,to,facts));

// A pencil beside the conversation is just an input aid. It must not
// disclose a private thought, turn a refusal into a note, or write a fact.
export function notePoint(engine:SimulationEngine,source:{id:string}|{turn:string}){
  if(townStats(engine).storyEdition!==2)return;
  const turn="turn" in source?interactionView(engine).turns[source.turn]:undefined;
  const id="id" in source?source.id:turn?.reply&&turn.actor==="lead"?reference(turn):undefined;
  if(!id)return;
  const story=storyView(engine),rows=experiences(story,engine.nowMs);
  const r=rows.find(a=>a.fact.id===id);
  if(r?.line&&canWriteNote(story,rows,r))return {id,line:r.line};
}

// These handwritten words belong only in the player's conversation and on
// the right page. The shared history and return summaries get publicBeats.
export function replySlip(engine:SimulationEngine,turnId:string):Slip|Arrangement|undefined{
  if(townStats(engine).storyEdition!==2)return;
  const state=interactionView(engine),t=state.turns[turnId],id=reference(t);
  if(!t?.reply||!id||t.actor!=="lead")return;
  const story=storyView(engine);
  if(t.receipt?.scene?.idea==="memo"&&t.reply.takeIdea){
    const plan=story.facts.find(f=>f.chain===null&&f.tag==="episode-memo"&&(f.data as {turn:string}).turn===turnId);
    const yourWords=noteWords(state,plan);
    if(yourWords)return {yourWords};
  }
  const r=experiences(story,t.at).find(a=>a.fact.id===id);
  if(r&&!t.receipt?.scene?.idea)return r.note||r.pendingNote?sharedNote(state,r):planned(story,r);
}
export function diaryPapers(engine:SimulationEngine,start:number):(Paper|Slip)[]{
  const edition=townStats(engine).storyEdition;
  if(!edition)return [];
  const end=Math.min(engine.nowMs,start+DAY_MS-1),story=storyView(engine);
  const keepsakes=new Map<string,{order:number;paper:Paper|Slip}>();
  if(edition===2){
    const state=interactionView(engine);
    for(const f of story.facts){
      if(f.at<start||f.at>end||f.tag!=="episode-memo")continue;
      const yourWords=noteWords(state,f);
      if(yourWords)keepsakes.set(f.id,{order:f.order,paper:{yourWords}});
    }
  }
  for(const r of experiences(story,end,edition===2)){
    if(r.fact.at<start)continue;
    if(r.paper)keepsakes.set(r.paper==="budget"?"budget":r.thread,{order:r.fact.order,paper:r.paper});
    if(r.note){
      // A second note started during this conversation has its own blank
      // line above. Don't let it replace the one she just finished.
      const slip=sharedNote(interactionView(engine),r,r.note);
      if(slip)keepsakes.set(r.note.id,{order:r.fact.order,paper:slip});
    }
  }
  return [...keepsakes.values()].sort((a,b)=>a.order-b.order).map(k=>k.paper);
}

// A live action can point back to the public agreement it belongs to.
// The start is not a new page and must never be mistaken for the outcome.
function ongoing(engine:SimulationEngine,a:NonNullable<NonNullable<Observation["town"]>["action"]>,place:string|null){
  const start=engine.historyBetween(a.started,a.started,facts).find(e=>{
    const p=e.payload;
    return e.kind==="note"&&p&&typeof p==="object"&&!Array.isArray(p)&&p.tag==="appointment-started";
  });
  if(!start||townStats(engine).storyEdition!==2)return;
  const story=storyView(engine);
  for(const f of story.facts){
    if(f.at!==a.started||f.kind!=="activity"||f.tag!=="appointment-started"||!f.chain||
      f.place!==place||!f.actors.includes("lead"))continue;
    const slot=story.active[f.chain]?.slot;
    if(!slot?.commitment||slot.action!==a.id||slot.stage!=="actual")continue;
    const row=experiences(story,engine.nowMs).filter(r=>r.line&&r.decision===slot.commitment).at(-1);
    if(row?.date&&row.date.start===slot.start)return row;
  }
}

/** Only a visible crossing can introduce a caption. Pausing, loading a
 * timeline, reopening the HUD or returning from sleep cannot replay the result. */
export function liveMoments(engine:SimulationEngine) {
  let time=engine.nowMs,revision=engine.historySize;
  let skips=engine.historyBetween(time,time,facts).length;
  let line:SceneBeat|undefined,expires=0;
  let serial:number|undefined,meeting:ReturnType<typeof ongoing>;
  return (view:Observation,visible:boolean,wall:number,fromMe?:(id:string)=>boolean):LiveLine|undefined=>{
    let next:SceneBeat|undefined;
    const now=view.time;
    if(engine.historySize!==revision){
      const rows=engine.historyBetween(time,now,facts);
      if(visible){
        const recent=rows.slice(skips).filter(row=>now-row.atMs<=20*60000);
        next=decode(engine,recent,true,fromMe).sort((a,b)=>(a.weight??1)-(b.weight??1)).at(-1);
      }
      skips=rows.filter(row=>row.atMs===now).length;
      revision=engine.historySize;
    }else if(time!==now)skips=0;
    time=now;
    if(!visible){line=undefined;return;}
    if(next){line=next;expires=wall+12500;}
    const m=view.town,a=m?.action;
    const together=(person:string)=>a?.partners.includes(person)&&m?.present.some(p=>p.id===person);
    if(m?.id==="lead"&&a&&!m.journey){
      if(serial!==a.serial){serial=a.serial;meeting=ongoing(engine,a,m.location);}
      const point=meeting?{point:meeting.fact.id}:{};
      if(a.id==="compare-roles"&&together("rina"))return {...point,line:"分工表摊在课桌上。澪和莉奈正一项一项地对。"};
      if(a.id==="lunch-seat"&&together("chinatsu"))return {...point,line:"午休的食堂里，千夏坐在澪对面。"};
      if(a.id==="shared-reading"&&together("shiori"))return {...point,line:"澪和诗织坐在同一张桌子前，正翻着彼此的读书笔记。"};
      if(meeting){
        if(a.id==="teacher-talk"&&together("teacher"))return {...point,line:"在图书馆，澪正和班主任说起班里分组的事。"};
        if(a.id==="tutoring"&&together("teacher"))return {...point,line:"澪翻开练习本，正跟着老师过那道题。"};
        if(a.id==="family-call")return {...point,line:"澪正跟家里通电话，话题转到了伙食费上。"};
        if(a.id==="make-budget")return {...point,line:"澪在算下周的饭钱。"};
        if(meeting.retryOf&&!meeting.date?.who&&activityName(a.id))return {...point,line:"这回，澪正"+activityName(a.id)+"。"};
      }
    }
    if(line&&wall<expires&&now-line.at<35*60000&&
      (!line.slip||!("start" in line.slip)||now<line.slip.start))return {
      line:line.line,...(line.point?{point:line.point}:{}),...(line.slip||line.paper?{paper:line.slip??line.paper}:{}),
      ...(line.tag==="sheet-shown"&&m?.location==="classroom"&&m.present.some(p=>p.id==="rina")?{peer:"rina"}:{})};
  };
}

// Only events inside the absence can be joined. Never infer a signature from
// an empty column, a reconciliation from a seat, or a purchase from a gift.
export function episodeHighlights(beats:readonly Beat[]) {
  const groups=new Map<Thread,Beat[]>();
  for(const beat of beats){
    if(!groups.has(beat.thread))groups.set(beat.thread,[]);
    groups.get(beat.thread)!.push(beat);
  }
  return [...groups.values()].map(group=>{
    // An answer to "tell me later" or a shared note belongs to that event.
    // Another unfinished exercise next week must not inherit its priority,
    // its question target, or become a supposed cause of the earlier result.
    const answer=group.filter(b=>b.answered).at(-1);
    const rows=answer?group.slice(0,group.indexOf(answer)+1):group;
    const relevant=rows.filter(b=>b.tag!=="campus-incident"&&(b.phase!=="tried"||(b.weight??1)>=6)&&
      !(b.phase==="later"&&!b.decision&&(b.weight??1)<4&&rows.some(n=>(n.weight??1)>=5)));
    const last=answer??relevant.at(-1)??rows.at(-1)!;
    const prior=(tag:string)=>rows.some(b=>b.at<=last.at&&b.tag===tag);
    let line=last.line;
    if(last.tag==="work-split-signed"&&prior("sheet-return"))
      line="莉奈主动约澪再看一次。那张分工表上，终于有了两个人的笔迹。";
    else if(last.tag==="sheet-return"&&prior("sheet-shown"))
      line="澪把还空着一栏的表给莉奈看了。后来，莉奈主动约她再一起对一遍。";
    else if(last.tag==="lunch-return"&&prior("lunch-sat"))
      line="这次午饭，两人又坐在一起。后来，千夏先问起了下一次。";
    else if(last.tag==="study-retried"&&prior("study-help"))
      line="澪跟着老师补了课。后来，她又自己算了一遍。";
    else if(last.tag==="meal-from-plan"&&prior("budget-plan"))
      line="澪算了算下周的饭钱。这一顿，吃的是她自己做的饭。";
    else if(last.tag==="lunch-twice"&&prior("lunch-return"))
      line="这回是千夏先开口。下一次午休，两人又坐到了一起。";
    else if(last.tag==="sheet-shown"&&prior("sheet-own"))
      line="澪只填了自己的部分。后来，她把那张留着空栏的表给莉奈看了。";
    else if(last.tag==="work-split-signed"&&prior("sheet-left"))
      line="上次莉奈先走了。这一回，她们终于一起填完了分工表。";
    else if(["sheet-own","sheet-draft"].includes(last.tag)&&prior("sheet-left"))
      line="分工没对完，莉奈先走了。"+line;
    else if(last.tag==="lunch-sat"&&prior("lunch-apart"))
      line="上回澪吃午饭时，千夏不在旁边。后来两人又坐到了一起。";
    else if(["book-bought","book-opened"].includes(last.tag)&&prior("book-wait"))
      line="上一趟为留饭钱没买的书，澪这次带回来了。";
    else if(last.tag==="book-marked"&&prior("book-bought"))
      line="书店买来的小说里，多了张标着阅读进度的便签。";
    else if(last.tag==="book-opened"&&prior("book-bought"))
      line="澪买下了那本小说，后来坐下来读了好一会儿。";
    else if(last.decision&&["stopped","missed","done"].includes(last.phase??"")&&
      rows.some(b=>b.phase==="changed"&&b.decision===last.decision))
      line="时间往后挪过一次。"+last.line;
    const weight=Math.max(...rows.map(b=>b.weight??1));
    return {at:last.at,line,weight,answered:!!answer,...(last.point?{point:last.point}:{})};
  }).sort((a,b)=>Number(b.answered)-Number(a.answered)||b.weight-a.weight||b.at-a.at)
    .slice(0,3).sort((a,b)=>a.at-b.at).map(({weight,...entry})=>entry);
}
