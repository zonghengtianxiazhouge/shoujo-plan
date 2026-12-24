import { DAY_MS } from "../core/clock.ts";
import { json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { HistoryEntry } from "../core/world.ts";
import { available } from "../life/actions.ts";
import { growthTuning } from "../life/goals.ts";
import { conditions, inInterval, weatherAt } from "../life/places.ts";
import { lifeEnvironment, type LifePlanning } from "../life/runtime.ts";
import { MINUTE, type Fact, type LifeConfig, type Person } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { stateOf } from "./state.ts";
import { lastWhere, recentWish } from "./voice-memory.ts";
import type { Turn } from "./types.ts";
import type { Stage, VoiceBook } from "./voice-book.ts";

export type OwnTimePolicy={
  during:readonly string[];
  choices:Readonly<Record<string,{want:string; doing:string; did:string}>>;
};
// Snapshot of one ordinary activity. Not a booking or a new schedule.
export type OwnTime=Stage & {v:1; place:string; until:number; options:string[]};
export const ownChoiceNote="voice.own-time.v1";
const sameDay=(a:number,b:number)=>Math.floor(a/DAY_MS)===Math.floor(b/DAY_MS);
const activityNotes=new Set(["life.action"]);

export function ownTime(life:LifeConfig,ctx:SimulationContext,book:VoiceBook,p:Person):OwnTime|undefined {
  const policy=book.ownTime,run=p.active[0];
  if(!policy||!run||p.active.length!==1||run.counterpart||run.route||run.origin||p.venueHold||
     !policy.during.includes(run.id))return;
  const until=run.segmentStart+run.duration-run.elapsed;
  if(until<=ctx.nowMs||!sameDay(until,ctx.nowMs))return;
  const env=lifeEnvironment(ctx);
  const options=Object.keys(policy.choices).filter(id=>{
    const action=life.actions[id],auto=action?.auto;
    if(id===run.id||!action||!auto||!inInterval(until,auto.window)||
       conditions(life,env,p.place,action,until,()=>false,id,book.actor)||
       auto.weather&&auto.weather!==weatherAt(life,env,p.place))return false;
    const last=p.recent?.[id];
    if(last!==undefined&&auto.cooldown&&until-last<auto.cooldown*MINUTE)return false;
    return Object.entries(action.requires??{}).every(([item,n])=>available({person:p},item)>=n);
  });
  if(options.length)return {v:1,place:p.place,serial:run.serial,start:run.segmentStart,action:run.id,until,options};
}

export function stillHere(slot:OwnTime,p:Person,at:number){
  const a=p.active[0];
  return at<slot.until&&p.place===slot.place&&p.active.length===1&&a?.serial===slot.serial&&
    a.id===slot.action&&a.segmentStart===slot.start&&!a.route&&!a.counterpart&&!a.origin&&!p.venueHold;
}

// Validate the frozen menu against its encounter log and the actual activity,
// not the character's position or possessions when the save is reopened.
export function checkOwnTime(slot:OwnTime,book:VoiceBook,at:number,log:readonly HistoryEntry[],count:number){
  const policy=book.ownTime;
  if(!policy||slot.v!==1||!policy.during.includes(slot.action)||!Array.isArray(slot.options)||
    !slot.options.length||new Set(slot.options).size!==slot.options.length||
    !slot.options.every(id=>typeof id==="string"&&id!==slot.action&&Object.hasOwn(policy.choices,id))||
    !Number.isSafeInteger(slot.until)||slot.until<=at||!sameDay(at,slot.until))return false;
  // Later notes may be stamped at the very same millisecond.
  for(let i=count-1;i>=0;i--){
    const start=log[i]!,f=start.payload as Fact;
    if(f.actor!==book.actor||f.serial!==slot.serial||f.phase==="progress")continue;
    return (f.phase==="start"||f.phase==="resume")&&start.atMs===slot.start&&slot.start<=at&&
      f.action===slot.action&&f.place===slot.place&&!f.route&&!f.counterpart&&!f.origin;
  }
  return false;
}


// One comparison, at the natural end of the *same* activity. The existing
// decision engine only weighs a willing, unblocked option here (no travel,
// external opportunity, interruption or overlap with a scheduled activity).
export function ownTimePlanning(book:VoiceBook):LifePlanning {
  const empty={candidates:[],after(){}};
  return (ctx,w,finished)=>{
    const policy=book.ownTime;
    if(!policy||w.actor!==book.actor||w.person.venueHold||
        !finished.some(f=>f.phase==="complete"&&policy.during.includes(f.action)))return empty;
    const t=recentWish(Object.values(stateOf(ctx).turns),w.actor,w.now);
    const slot=t?.encounter?.ownTime,action=t?.reaction?.after;
    if(!t||!slot||!action||!slot.options.includes(action)||!Object.hasOwn(policy.choices,action)||
        slot.until!==w.now||t.reply!.at>=w.now||slot.place!==w.person.place||
        !finished.some(f=>f.phase==="complete"&&f.action===slot.action&&f.serial===slot.serial))return empty;
    if(Object.values(w.config.attributes.needs).some(n=>
      w.config.attributes.rates[n.attribute]?.enabled!==false&&w.person.attributes[n.attribute]!<=n.urgent))return empty;
    const story=ctx.getAttribute(STORY) as StoryState,until=w.now+w.config.actions[action]!.minutes*MINUTE;
    if(Object.values(story.active).some(({slot:s})=>s&&s.actors.includes(w.actor)&&w.now<s.end&&s.depart<until&&
        (s.stage!=="soft"||s.commitment&&story.observations.some(o=>o.observer===w.actor&&o.fact===s.commitment))))return empty;
    const delta=growthTuning.reflectionBonus;
    return {...empty,preference:{action,delta,compared(result){
      ctx.note(ownChoiceNote,json({actor:w.actor,from:t.id,action,delta,...result}));
    }}};
  };
}

export function activitySince(reader:Pick<SimulationContext,"historyBetween">|undefined,at:number){
  return reader?.historyBetween(at-at%DAY_MS,at,activityNotes)??[];
}

// An intention is not evidence. Let her distinguish changing her mind,
// getting interrupted, doing it later, and having actually done it. Read the
// existing action log only up to the question or diary's historical cutoff.
export function outcome(book:VoiceBook,t:Turn,at:number,log:readonly HistoryEntry[],next?:Turn,actionsOnly=false){
  const key=t.reaction?.after,slot=t.encounter?.ownTime;
  if(!slot||!key||t.reply?.mode!=="model"||t.reply.at>at)return;
  if(key==="drop")return actionsOnly?undefined:"我改主意了，刚才那个打算先放一放。";
  const words=book.ownTime?.choices[key];
  if(!words)return;
  const want=actionsOnly?"":"我当时想等手上的事告一段落，"+words.want+"。";
  const acts=log.filter(h=>h.kind==="note"&&h.id==="life.action"&&
    h.atMs>t.reply!.at&&h.atMs<=at&&sameDay(h.atMs,t.reply!.at)&&
    (h.payload as Fact).actor===book.actor);
  const start=acts.find(h=>{
    const f=h.payload as Fact;
    return f.action===key&&f.phase==="start"&&!f.counterpart&&!f.route&&!f.origin;
  });
  if(next?.reply&&next.reply.at<=at&&(!start||next.reply.at<start.atMs))
    return actionsOnly?undefined:want+(next.encounter?.ownTime?.serial===slot.serial&&
      next.reaction?.after!==key?"后来我改了主意。":"");
  const done=acts.find(h=>(h.payload as Fact).serial===slot.serial&&(h.payload as Fact).phase==="complete");
  // She may have sat down first, then taken out her sketchbook hours later.
  // Only the first ordinary alternative at that exact change of activity
  // belongs here. Don't drag in an evening of intervening/private actions.
  const first=done&&acts.find(h=>{
    const f=h.payload as Fact;
    return h.atMs===done.atMs&&f.phase==="start"&&!f.counterpart&&!f.route&&!f.origin&&
      f.action!==key&&Object.hasOwn(book.ownTime!.choices,f.action);
  });
  const describe=(h:HistoryEntry)=>{
    const f=h.payload as Fact,words=book.ownTime!.choices[f.action]!;
    const end=lastWhere(acts,a=>(a.payload as Fact).serial===f.serial&&(a.payload as Fact).phase!=="progress")!;
    const phase=(end.payload as Fact).phase;
    const when=new Date(h.atMs).toISOString().slice(11,16);
    return when+" "+(phase==="complete"?words.did:phase==="start"||phase==="resume"?
      words.doing:words.doing+"不过中途停了。");
  };
  const instead=first&&(!start||first.atMs<start.atMs)?describe(first):"";
  if(start)return want+instead+"后来，"+describe(start);
  if(actionsOnly)return instead||undefined;
  return want+instead+(done?"后来我还没动手。":"还是打算，还没做。");
}
