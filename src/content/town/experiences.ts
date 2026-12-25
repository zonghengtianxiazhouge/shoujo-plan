import { DAY_MS } from "../../core/clock.ts";
import type { Json } from "../../core/json.ts";
import type { InteractionState, Turn } from "../../interaction/types.ts";
import type { NarrativeFact, Observation, StoryState } from "../../story/types.ts";
import { claims } from "./stories.ts";
import { publicMoment } from "./moments.ts";
import type { Paper, Thread } from "./moments.ts";
import { activityWords, classmateName, encounters, labelFor, missingFor, placeName, plannerActivities, proposedWords, readingWords, usesResult, wording } from "./event-language.ts";
import type { Phase } from "./event-language.ts";
import { factById, meeting } from "./event-flow.ts";
import { personalScenes, type Aim } from "./personal-scenes.ts";
import { classSupport } from "./crisis-review.ts";
import { finished, reported } from "./return-word.ts";
import { schoolCaptions,schoolWords } from "./school.ts";

// The two lenses share an identity, never a sentence. No caption is inferred
// from a private claim; no character can read the narrator or a debug payload.
export type Experience={
  fact:NarrativeFact; thread:Thread; own:string; weight:number; label:string;
  line?:string; paper?:Paper; action?:string; phase?:Phase; decision?:string; date?:Arrangement; goal?:Aim;
  earlier?:string[]; retryOf?:string; endOf?:string;
  fromPlayer?:string; planTurn?:string; promised?:string; waiting?:string; unfulfilled?:string; missing?:string; note?:NarrativeFact; pendingNote?:NarrativeFact; usedNote?:Experience;
};
export type Arrangement={start:number;was?:number;who?:string;where:string;what:string};
// Use the time agreed then, not today's current/final slot. A correction
// has its own receipt. A mere offer has neither a date nor a peer.
function dateOf(s:StoryState,r:Experience){
  if(r.phase&&r.phase!=="agreed"&&r.phase!=="changed")return;
  const source=r.fact.chain?r.fact:factById(s,r.fact.causes[0]?.id??"");
  if(!source||(source.kind!=="accept"&&source.kind!=="revised"))return;
  const d=source.kind==="accept"?source:r.decision&&factById(s,r.decision);
  if(!d||d.kind!=="accept"||d.chain!==source.chain||!d.place)return;
  const m=meeting(s,d);
  if(!m)return;
  const change=source.kind==="revised"?data(source):undefined;
  const start=change?change.start:data(s.facts[d.order-1]!)?.proposedSlot;
  const where=placeName(source.place??d.place),other=m.offer.actors.find(a=>a!=="lead");
  if(typeof start!=="number"||!where)return;
  const who=other&&classmateName(other);
  r.decision=d.id;
  r.phase=change?"changed":"agreed";
  r.action=m.offer.action;
  r.date={start,where,what:labelFor(r.action),...(who?{who}:{}),...(typeof change?.old==="number"?{was:change.old}:{})};
}
export function planned(s:StoryState,r:Experience){
  if(!r.date||!r.decision)return;
  const chain=factById(s,r.decision)?.chain;
  const slot=chain&&s.active[chain]?.slot;
  if(slot&&slot.commitment===r.decision&&slot.start===r.date.start&&slot.stage!=="actual")return r.date;
}
export function dateText(at:number){
  const d=new Date(at);
  return (d.getUTCMonth()+1)+"月"+d.getUTCDate()+"日 "+d.toISOString().slice(11,16);
}
const topics=new Map<string,Thread>();
for(const [thread,keys] of Object.entries({
  sheet:"project-overload private-chat-mio rumour-in-class opening-exclusion campus-incident campus-repeated class-pact-held class-roster-held class-peer-held campus-safe teacher-listened work-split-mio",
  lunch:"old-friend-days chi-distance-mio lunch-apart friend-heard friend-own-time friend-returned friend-contact-chosen friend-distance-kept",
  money:"parent-transfer opening-budget budget-plan family-help budget-tight budget-steady meal-from-plan budget-list-short budget-week-planned budget-week-family budget-week-reserve",
  study:"opening-grades studies-steady school-lag study-outline study-interrupted study-retried study-help study-tutor-return study-independent",
  friends:"shared-notes peer-study-circle mutual-confidence-established",
  book:"real-book-gift real-book-given",exam:"exam-notice exam-finished",school:"teacher-notice",
}))for(const key of keys.split(" "))topics.set(key,thread as Thread);
const visible:Record<string,string>={
  "class-pact-held":"一起填好的那张表，接连几堂课都派上了用场。",
  "class-roster-held":"班主任核过名单后，接连几次分组都有了澪的位置。",
  "class-peer-held":"交换笔记之后，接连几次分组，澪都没再落单。",
  "study-tutor-return":"那回问过老师的几步，澪自己做题时也用上了。",
  "study-independent":"课后补过的几页笔记，终于和课上讲的接上了。",
  "shared-notes":"澪和同学交换了读书笔记。",
  "peer-study-circle":"澪又和同学摊开了各自的笔记。",
  "friend-returned":"隔了几天，澪和千夏又在公园见了一面。",
  "study-outline":"合上作业本前，澪在一道题旁边画了个小记号。",
  "study-interrupted":"今天，那页没做完的练习又被合上了。",
  "study-retried":"老师讲过的那道题，澪又自己算了一遍。",
  "study-help":"澪跟着老师补了补最近的课。",
  "exam-notice":"老师通知，下周有一次阶段测验。",
  "exam-finished":"澪做完了这次阶段测验。",
  "teacher-notice":"校舍要检查，今天上午的课取消了。",
  "budget-plan":"澪在桌前算了算下周吃饭要花的钱。",
  "family-help":"澪跟家里通了电话。家里又给她转了一笔伙食费。",
  "meal-from-plan":"算过一周的伙食费，澪把自己做的饭吃完了。",
};
const emphasis:Record<string,number>={
  "pact-in-class":10,
  "class-pact-held":10,"class-roster-held":9,"class-peer-held":10,"study-tutor-return":9,"study-independent":8,
  "sheet-left":9,"sheet-shown":9,"sheet-draft":7,"sheet-own":9,"work-split-signed":10,"lunch-sat":8,
  "book-marked":9,"book-hint":8,"book-answer":9,"lunch-apart":5,"book-bought":6,"book-opened":5,"campus-incident":3,"campus-repeated":7,
  "study-interrupted":7,"study-outline":5,"study-retried":7,"exam-notice":5,"budget-tight":8,"friend-returned":8,
  "sheet-return":9,"lunch-return":8,"lunch-twice":9,"book-wait":8,
};
const hardToMiss=new Set(["sketch","listen-rain","riverside","movie","park-run","library-read","browse-books","listen-music","rooftop","track"]);
const asText=(table:Record<string,string>,key:string)=>Object.hasOwn(table,key)?table[key]:undefined;
const data=(f:NarrativeFact)=>f.data as Record<string,Json>|null;
const successActions:Record<string,string>={
  "budget-plan":"make-budget","family-help":"family-call","study-help":"tutoring","exam-finished":"school-exam",
  "teacher-listened":"teacher-talk","shared-notes":"shared-reading","friend-heard":"talk-old-friend","work-split-signed":"compare-roles",
  "lunch-sat":"lunch-seat","book-opened":"read","book-marked":"read","book-hint":"read","book-answer":"read",
  "book-bought":"buy-novel","meal-from-plan":"eat-home",
};

function experience(s:StoryState,f:NarrativeFact,o:Observation,linked:boolean):Experience|undefined {
  if(o.channel==="told"||o.observer!=="lead")return;
  const m=publicMoment(f),label=o.tag;
  const own=asText(claims,label);
  if(!linked){
    if(o.channel!=="experienced"||f.kind!=="objective"||f.chain!==null||!f.actors.includes("lead")||!own)return;
    const thread=m?.thread??(f.tag==="campus-repeated"?"sheet":undefined);
    if(thread)return {fact:f,thread,own,weight:1,label,...m};
    return;
  }
  if(f.chain===null&&f.kind==="objective"&&f.tag===label&&f.actors.includes("lead")&&Object.hasOwn(schoolWords,label))
    return {fact:f,label,thread:"life:pe",own:schoolWords[label]!,line:schoolCaptions[label]!,
      weight:label==="pe-next"||label==="pe-ran"?2:4};
  const activity=activityWords(label);
  if(activity&&f.chain===null&&f.kind==="objective"&&f.tag===label&&f.actors.includes("lead")){
    const {phase,action}=activity, d=data(f)?.decision;
    const weight=phase==="tried"?(hardToMiss.has(action)?3:0):phase==="changed"?2:phase==="later"?(hardToMiss.has(action)?3:1):
      typeof d==="string"?(phase==="agreed"?4:6):hardToMiss.has(action)?4:1;
    const result:Experience={fact:f,label,weight,...activity,...(typeof d==="string"?{decision:d}:{})};
    if(phase==="agreed"&&action==="shared-reading"&&activity.peer==="shiori"&&typeof d==="string"&&
      factById(s,d)?.chain==="episode-return-notes"){
      result.own="诗织问下次还要不要换笔记。我说好呀，还是图书馆见。";
      result.line="这回诗织先开了口。她和澪约好，再去图书馆换一次读书笔记。";
      result.weight=8;
    }
    if(phase==="passed"&&action==="shared-reading"&&activity.peer==="shiori"){
      result.own="跟诗织换笔记的事，这次没约成。";
      result.line="澪和诗织这次没约成。";
    }
    if(phase==="missed"&&f.causes.length===1){
      const source=factById(s,f.causes[0]!.id);
      const reasons=source&&data(source)?.reasons;
      const reason=Array.isArray(reasons)&&reasons[0];
      const key=typeof reason==="string"&&/^lead:needs-item:([a-z-]+)$/.exec(reason)?.[1];
      const item=key&&missingFor(action,key);
      if(reason==="travel:lead"){
        result.own="我没来得及赶过去，没能"+labelFor(action)+"。";
        result.line="澪原本要"+labelFor(action)+"，没来得及赶过去。";
      }else if(item&&key){
        result.missing=key;
        result.own="我手边没有"+item+"，没能"+labelFor(action)+"。";
        result.line="澪没能按原来的打算"+labelFor(action)+"。";
      }
    }
    return result;
  }
  if(f.kind==="intervention"&&o.channel==="witnessed"&&f.tag===label&&f.place){
    if(label==="divine-weather")return {fact:f,label,thread:"life:weather",own:"我注意到那边的天气变了。",weight:1};
    if(label==="divine-environment")return {fact:f,label,thread:"life:venue",own:"我看到那边的开放情况变了。",weight:1};
  }
  if(f.chain!==null){
    const act=plannerActivities.get(label), proposed=asText(proposedWords,label);
    if(act&&proposed){
      const result=meeting(s,f);
      if(!result||result.offer.action!==act)return;
      const {phase,offer,decision}=result;
      const peer=offer.actors.find(a=>a!=="lead");
      return {fact:f,label,weight:phase==="agreed"?4:6,...wording(act,phase,peer),decision:decision.id};
    }
    const encounter=encounters.get(label);
    if(encounter&&proposed&&o.channel==="experienced"&&["pass","fail"].includes(f.kind))
      return {fact:f,label,thread:encounter,own:proposed,weight:6,line:"澪"+proposed+"。"};
    const reading=label==="reading-promised"?"和对方约好读一会儿书":asText(readingWords,label);
    if(reading)return {fact:f,label,thread:"life:library-read",own:reading,weight:4,action:"library-read"};
    if(label!=="exam-notice"&&label!=="teacher-notice")return;
  }
  if(!own)return;
  const thread=m?.thread??topics.get(label)??`story:${label}`;
  if(label==="lunch-apart"&&m&&(f.place==="rooftop"||f.place==="classroom")){
    const where=f.place==="rooftop"?"天台":"教室";
    return {fact:f,label,thread,own:"那天我在"+where+"吃完了午饭。以前，千夏经常还在旁边慢慢挑最后那一口。",
      line:m.line,weight:emphasis[label]!};
  }
  if(label==="shared-notes"&&f.actors.includes("shiori")&&f.actors.includes("lead")){
    const where=f.kind==="objective"&&f.place&&placeName(f.place);
    const who=where?"我在"+where+"和诗织见了面，":"我和诗织";
    return {fact:f,thread:"friends",label,action:"shared-reading",weight:7,
      own:who+"换了读书笔记。我们各自挑了觉得有意思的地方，给对方看。",
      line:"澪和诗织把各自的读书笔记换了过来。"};
  }
  const line=m?.line??asText(visible,label);
  const weight=f.kind==="history"?0:emphasis[f.tag]??(m||line?5:Math.min(6,f.importance+1));
  const action=asText(successActions,f.tag);
  return {fact:f,thread,own,label,weight,...(line?{line}:{}),...(m?.paper?{paper:m.paper}:{}),...(action?{action}:{})};
}

// Some town outcomes require several real days. The intermediate counters
// are never subjects of conversation. Traverse only those bookkeeping facts,
// stopping at the first experience Mio actually had on each path.
const bridges=new Set<string>([...Object.values(classSupport).map(c=>c.used),"peer-study-circle",
  "pantry-cooked","meal-after-call","meal-with-reserve"]);
function antecedents(s:StoryState,f:NarrativeFact,seen:Map<string,Experience>):string[]{
  return f.causes.flatMap(({id})=>{
    if(seen.has(id))return [id];
    const c=factById(s,id);
    return c?.chain===null&&c.kind==="objective"&&c.order<f.order&&bridges.has(c.tag)?antecedents(s,c,seen):[];
  });
}
function connect(r:Experience,from:Experience|undefined){
  if(from&&from.fact.order<r.fact.order&&!r.earlier?.includes(from.fact.id))
    (r.earlier??=[]).push(from.fact.id);
}
// A return invitation, a revised time and a town-specific ending sometimes
// have one or two scheduling receipts between the visible moments. Follow
// those receipts only, never an arbitrary earlier event with the same verb.
function connectMeetings(s:StoryState,rows:Experience[],seen:Map<string,Experience>){
  const slots=new Map<string,Experience>();
  const originals=new Map<string,Experience>();
  for(const row of rows){
    let decision=row.decision;
    if(!decision)for(const c of row.fact.causes){
      const end=factById(s,c.id);
      if(!end?.chain||!["blocked","timeout","done","decline"].includes(end.kind))continue;
      const start=end.causes.find(a=>slots.has(a.id)&&factById(s,a.id)?.chain===end.chain);
      if(start){decision=start.id;row.endOf=decision;break;}
    }
    if(!decision)continue;
    const prior=slots.get(decision);
    if(prior){
      const first=originals.get(decision)!;
      connect(row,first);connect(row,prior);
      for(const cause of first.earlier??[])connect(row,seen.get(cause));
    }else{
      originals.set(decision,row);
      const accepted=factById(s,decision);
      const invitation=accepted&&s.facts[accepted.order-1];
      if(invitation?.kind==="invitation"&&invitation.chain===accepted?.chain)
        for(const cause of invitation.causes)connect(row,seen.get(cause.id));
    }
    slots.set(decision,row);
  }
}
// A follow-up is about the particular undertaking, not any event involving
// the same student. An interruption cannot be "resolved" by an unrelated meal.
export function develops(prior:Experience,next:Experience,s:StoryState){
  if(prior.fact.order>=next.fact.order)return false;
  if(prior.goal)return !!next.goal&&prior.thread===next.thread&&!prior.goal.finished;
  if(next.phase==="changed"||next.phase==="agreed")return false;
  // A plan can take a story somewhere else (her book -> a classmate's
  // notes). Its actual outcome, including a refusal, still answers her
  // promise when it was made about that exact earlier conversation.
  if(next.decision){
    const chain=factById(s,next.decision)?.chain;
    const plan=chain?.startsWith("episode-f-")&&factById(s,chain.slice(8));
    if(plan&&plan.causes[0]?.id===prior.fact.id&&
      (prior.thread===next.thread||plan.tag==="episode-exchange"))return true;
  }
  if(next.earlier?.includes(prior.fact.id))return true;
  // A time was agreed: a separate draft, a different appointment or a
  // chance encounter cannot settle it. A specific town ending (e.g. a
  // seat at lunch) has already been joined through the actual decision.
  if(prior.decision&&(prior.phase==="agreed"||prior.phase==="changed"))return next.decision===prior.decision;
  if(finished(prior)&&finished(next)&&usesResult(prior.action!,next.action!,next.fact.at-prior.fact.at))return true;
  if(next.thread!==prior.thread||next.phase==="passed")return false;
  if(prior.decision&&next.decision)return prior.decision===next.decision;
  if(prior.action)return prior.action===next.action;
  return next.weight>1&&next.label!==prior.label;
}

export function experiences(s:StoryState,at:number,linked=true):Experience[]{
  const rows:Experience[]=[], index=new Map<string,Experience>();
  for(const o of s.observations){
    if(o.observer!=="lead"||o.at>at||!o.fact||index.has(o.fact))continue;
    const fact=factById(s,o.fact);
    if(!fact||fact.at>at)continue;
    const r=experience(s,fact,o,linked);
    if(!r)continue;
    if(linked&&r.label==="peer-study-circle"){
      const exchange=fact.causes.map(c=>index.get(c.id)).find(a=>a?.label==="shared-notes"&&
        a.fact.at===fact.at&&a.fact.actors.includes("shiori"));
      if(exchange){
        const where=exchange.fact.kind==="objective"&&exchange.fact.place&&placeName(exchange.fact.place);
        exchange.own=(where?"这回又在"+where+"见到了诗织。":"")+"我和诗织已经换过两回笔记啦。下次分组，我想先问问她。";
        exchange.line="这是第二回了。澪和诗织又把两本读书笔记并排放在了一起。";
        exchange.weight=9;
        continue;
      }
    }
    if(linked){
      const earlier=antecedents(s,fact,index);
      if(earlier.length)r.earlier=earlier;
      if(r.label==="class-pact-held"&&earlier.some(id=>index.get(id)?.paper==="both"))r.paper="both";
      if(r.label==="mutual-confidence-established"&&earlier.some(id=>index.get(id)?.label==="friend-heard"))r.thread="lunch";
      dateOf(s,r);
    }
    if(linked&&r.action&&fact.chain===null&&!r.phase){
      const start=fact.causes.map(c=>factById(s,c.id)).find(f=>
        f?.kind==="activity"&&f.tag==="appointment-started"&&data(f)?.action===r.action);
      if(start){
        const prior=rows.filter(a=>a.decision&&a.action===r.action&&
          factById(s,a.decision)?.chain===start.chain&&a.fact.order<start.order).at(-1);
        if(prior?.decision){
          r.decision=prior.decision;
          r.phase="done";
        }
      }
    }
    // A successful planned activity can also have a richer town consequence
    // (e.g. actually writing the budget). Join only on this slot's start.
    if(r.phase==="done"&&r.decision){
      const richer=rows.find(a=>a.action===r.action&&a.fact.at===fact.at&&a.fact.causes.some(c=>{
        const start=factById(s,c.id);
        return start?.chain===fact.chain&&start.tag==="appointment-started";
      }));
      if(richer){
        richer.decision=r.decision;
        richer.phase="done";
        continue;
      }
    }
    rows.push(r);
    index.set(fact.id,r);
  }
  if(!linked)return rows;
  const personal=personalScenes(s,at);
  if(personal.length){
    for(const r of personal){rows.push(r);index.set(r.fact.id,r);}
    rows.sort((a,b)=>a.fact.order-b.fact.order);
  }
  connectMeetings(s,rows,index);
  for(const f of s.facts){
    if(f.at>at||f.chain!==null||!f.tag.startsWith("episode-"))continue;
    const prior=index.get(f.causes[0]?.id??"");
    if(!prior)continue;
    if(f.tag==="episode-follow"||f.tag==="episode-memo"){
      const until=data(f)?.until;
      // "When you're done" follows this appointment through changes of
      // time. A missed meeting closes the bookmark without sending news
      // that it happened, or borrowing a different meeting next week.
      const appointment=until==="finish"&&prior.decision&&(prior.phase==="agreed"||prior.phase==="changed");
      const next=rows.find(r=>r.fact.order>f.order&&(appointment?r.decision===prior.decision:develops(prior,r,s))&&reported(until,prior,r));
      if(next){
        connect(next,prior);
        if(f.tag==="episode-follow")next.promised=f.id;
        else next.note=f;
        next.weight+=6;
      }else if(f.tag==="episode-memo")prior.pendingNote=f;
      else if(appointment){
        const current=rows.filter(r=>r.decision===prior.decision).at(-1)!;
        if(current.phase==="missed"||current.phase==="stopped")current.unfulfilled=f.id;
        else current.waiting=f.id;
      }else prior.waiting=f.id;
      continue;
    }
    for(const r of rows){
      if(r.fact.order<=f.order)continue;
      if(r.fact.causes.some(c=>c.id===f.id)||r.decision&&factById(s,r.decision)?.chain==="episode-"+f.id||
        r.fact.causes.some(c=>factById(s,c.id)?.chain===f.tag)){
        const turn=data(f)?.turn;
        if(typeof turn==="string")r.planTurn=turn;
        r.fromPlayer=f.id;r.weight+=r.phase==="agreed"||r.phase==="changed"?1:4;
      }
    }
  }
  for(const r of rows){
    // Saying "take a break" during a study conversation links the two
    // pages. Resting is not, by itself, an answer to a promise about study.
    if(r.fromPlayer){
      const plan=factById(s,r.fromPlayer),prior=index.get(plan?.causes[0]?.id??"");
      connect(r,prior);
      // A retry makes a new appointment. Don't mistake a revision of the
      // first one (or a later, unrelated outing) for a second attempt.
      if(plan?.tag==="episode-again"&&prior&&r.decision&&r.action===prior.action&&
        (prior.phase==="missed"||prior.phase==="stopped")&&factById(s,r.decision)?.chain==="episode-"+plan.id)
        r.retryOf=prior.fact.id;
    }
    // Only this lesson's next exercise can pick up the annotated page.
    if(r.label!=="study-retried"||r.note)continue;
    const earlier=r.fact.causes.map(c=>index.get(c.id)).find(a=>a?.label==="study-help"&&a.note);
    if(earlier?.note){r.note=earlier.note;r.usedNote=earlier;r.weight+=3;}
  }
  return rows;
}

export const reference=(t?:Turn)=>t?.receipt?.scene?.fact??t?.opening;
export function nextConversation(rows:Experience[],state:InteractionState,at:number) {
  const known=new Set<string>(),recent=new Set<string>();
  for(const t of Object.values(state.turns)){
    if(t.actor!=="lead"||!t.reply||t.reply.at>at)continue;
    const key=reference(t);
    if(key){
      known.add(key);
      if(at-t.reply.at<3*DAY_MS)recent.add(key);
    }
  }
  const repeated=new Set(rows.filter(r=>recent.has(r.fact.id)).map(r=>r.label));
  let best=0,pick:Experience|undefined;
  for(const r of rows){
    if(r.unfulfilled&&!r.promised&&!r.note)continue;
    if(known.has(r.fact.id)||!r.weight||r.fact.kind==="history"||repeated.has(r.label)&&!r.promised&&!r.fromPlayer&&!r.note)continue;
    if(!r.note&&!r.promised&&rows.some(n=>n.fact.order>r.fact.order&&(r.decision?n.decision===r.decision:
      n.thread===r.thread&&n.weight>1&&n.phase!=="tried"&&n.fact.tag!=="campus-incident")))continue;
    const age=(at-r.fact.at)/DAY_MS;
    if(age<0||age>=(r.promised?5:1))continue;
    const score=r.weight-Math.min(1,age)*2;
    if(score>=best&&score>=2){pick=r;best=score;}
  }
  return pick;
}
