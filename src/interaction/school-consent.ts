import type { RestoreJournal } from "../core/restore-journal.ts";
import { DAY_MS } from "../core/clock.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { json,sameJson,type Json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import { dayNumber,plansNear } from "../life/calendar.ts";
import { lifeActor } from "../life/runtime.ts";
import { chooseSlot } from "../story/queries.ts";
import { MINUTE } from "../life/types.ts";
import type { ChoiceGate } from "../story/graph.ts";
import { STORY,STORY_TIMER } from "../story/runtime.ts";
import type { Slot,StoryState } from "../story/types.ts";
import type { LifeConfig } from "../life/types.ts";
import { enrolled,records,stamp,type Reader,type Entry,type SchoolPolicy } from "./school-days.ts";
import { live,log as mindLog,NOTE as mindNote,type Entry as MindEntry } from "./mind/types.ts";
import { CUT } from "./school-director.ts";

export const NOTICE="school.invitation";
type Notice={chain:string;node:string;actors:string[];action:string;place:string;start:number;until:number};
type View=Reader&Pick<SimulationContext,"getAttribute">;
export function invitations(r:Reader){
  return r.historyBetween(Math.max(0,r.nowMs-DAY_MS),r.nowMs,new Set([NOTICE])).map(x=>x.payload as Notice);
}
export function attendance(input:Record<string,Json>,notice?:string){
  return notice&&(input.attendance==="yes"||input.attendance==="no")?input.attendance:undefined;
}
// The old fixed graph can offer a real window. Its rating may not answer a
// student's question. One negative ends it. Silence waits only until expiry.
function votes(rows:Entry[],entries:MindEntry[],chain:string){
  const recorded=rows.filter(e=>e.notice===chain&&e.thought?.attendance);
  const spoken=entries.flatMap(e=>e.kind==="turn"&&e.cue.notice===chain&&!e.ignored&&
    (e.result?.do.action==="attend"||e.result?.do.action==="pass")?
    [{actor:e.actor,at:e.at,thought:{attendance:e.result.do.action==="attend"?"yes":"no"}}]:[]);
  return [...recorded,...spoken];
}
// A weekly draft may be shifted a few minutes by travel or an existing
// booking. It cannot re-score the same outing the students were asked about,
// even when the notice was answered days before the actual meeting.
function alreadyAsked(ctx:SimulationContext,slot:Slot){
  return ctx.historyBetween(0,ctx.nowMs,new Set([NOTICE])).some(h=>{
    const n=h.payload as Notice;
    return n.action===slot.action&&dayNumber(n.start)===dayNumber(slot.start)&&
      n.actors.length===slot.actors.length&&n.actors.every(id=>slot.actors.includes(id));
  });
}
export function schoolConsent(policy:SchoolPolicy):ChoiceGate{
  const ids=new Set(policy.director!.map(x=>x.line));
  return (w,slot)=>{
    const {ctx,chain}=w;
    const stop=(why:string)=>({kind:"branch" as const,on:why==="declined"?"decline":"timeout",reasons:[why],evidence:[]});
    const generated=w.story.reports.some(r=>r.generated.includes(chain.id));
    const directed=live(ctx)&&!!slot&&(enrolled(ctx)||slot.actors.every(id=>id==="lead"));
    const previous=invitations(ctx).find(x=>x.chain===chain.id&&x.node===chain.node);
    if(!ids.has(chain.id)){
      if(slot&&slot.actors.length>1&&generated&&alreadyAsked(ctx,slot)&&!previous)
        return stop("already-asked");
      if(!generated||!directed&&!previous)return;
    }
    if(!directed&&!previous&&!ctx.historyBetween(0,ctx.nowMs,new Set([CUT])).length)return;
    // Travel cost changes as a student moves. Check the exact occurrence
    // she was shown, never silently substitute a cheaper future time.
    if(!previous&&slot){
      // Initial route estimates use where students are *today*. Leave
      // room after a fixed lesson before disclosing a future time.
      const start=slot.start;
      const free=Math.max(start,...slot.actors.flatMap(actor=>
        plansNear(w.life.actors[actor]!,lifeActor(ctx,actor),start)
          .filter(p=>p.end<=start&&p.entry.untilEnd).map(p=>p.end+30*MINUTE)));
      if(free>start)slot=chooseSlot(w,{...slot.offer,earliest:(free-chain.windowOrigin)/MINUTE}).slot;
    }
    if(previous&&slot){
      const earliest=(previous.start-chain.windowOrigin)/MINUTE;
      slot=chooseSlot(w,{...slot.offer,places:[previous.place],earliest,
        latest:earliest+w.life.actions[previous.action]!.minutes}).slot;
    }
    if(!slot||slot.reason.some(reason=>/^(appointment|schedule):/.test(reason)))return stop("conflict");
    const actors=slot.actors;
    const until=previous?.until??Math.min(slot.depart,ctx.nowMs+DAY_MS,chain.deadline);
    if(ctx.nowMs>=until)return stop("unanswered");
    if(!previous)ctx.note(NOTICE,json({chain:chain.id,node:chain.node,actors,action:slot.action,place:slot.place,start:slot.start,until}));
    else {
      if(previous.start!==slot.start||previous.place!==slot.place||previous.action!==slot.action)return stop("changed");
      const replies=votes(records(ctx),mindLog(ctx),chain.id);
      if(replies.some(x=>x.thought?.attendance==="no"))return stop("declined");
      if(actors.every(actor=>replies.some(x=>x.actor===actor&&x.thought?.attendance==="yes")))
        return {kind:"branch",on:"accept",slot,reasons:["individual-consent"],evidence:[]};
    }
    return {kind:"wait",at:until,reasons:["awaiting-consent"]};
  };
}

export function unanswered(r:View,rows:Entry[],entries?:MindEntry[]){
  const notices=invitations(r).filter(x=>x.until>r.nowMs);
  if(!notices.length)return [];
  const story=r.getAttribute(STORY) as StoryState;
  const mind=entries??mindLog(r);
  return notices.flatMap(n=>{
    const chain=story.active[n.chain];
    if(chain?.node!==n.node||chain.slot||!chain.decision.reasons.includes("awaiting-consent"))return [];
    const replies=votes(rows,mind,n.chain);
    return n.actors.filter(actor=>!replies.some(v=>v.actor===actor)).map(actor=>({actor,id:n.chain}));
  });
}

export function noticeFor(r:Reader,id:string,actor:string,life:LifeConfig){
  const n=invitations(r).find(x=>x.chain===id&&x.actors.includes(actor)&&x.until>r.nowMs)!;
  return {activity:life.actions[n.action]!.label,when:stamp(n.start),where:life.places[n.place]!.label,
    with:n.actors.filter(x=>x!==actor).map(x=>life.actors[x]!.label)};
}
export const invitationInstructions="学校刚问你 schoolOffer 里的时间是否愿意参加。这是待定的询问，不代表别人答应了。只替你自己另填 attendance 为 yes、no 或 null（暂不回答）；不需要再从 choices 预约同一件事。";

function agreement(story:StoryState,n:Notice){
  return story.facts.find(f=>{
    if(f.chain!==n.chain||f.kind!=="accept")return false;
    const data=f.data as {node:string;reasons?:string[]};
    return data.node===n.node&&data.reasons?.includes("individual-consent");
  });
}
// Only an actual joint commitment has a public result. Neither student's
// private response nor an unanswered offer is exposed to the observer.
export function schoolAgreements(r:Reader,story:StoryState,life:LifeConfig){
  return r.historyBetween(r.nowMs-8*DAY_MS,r.nowMs,new Set([NOTICE])).flatMap(h=>{
    const n=h.payload as Notice;
    const yes=n.actors.length>1&&agreement(story,n);
    if(!yes)return [];
    const names=n.actors.map(id=>life.actors[id]!.label).join("和");
    const time=new Date(n.start);
    return [{at:yes.at,place:"约定",speech:false,
      text:names+"约好 "+(time.getUTCMonth()+1)+" 月 "+time.getUTCDate()+" 日 "+stamp(n.start).slice(11)+
        " 在"+life.places[n.place]!.label+life.actions[n.action]!.label+"。"}];
  });
}

export function checkNotices(snapshot:EngineSnapshot,story:StoryState,policy:SchoolPolicy,rows:Entry[],history:RestoreJournal){
  const seen=new Set<string>();
  const fail=()=>{throw Error("活动询问与本人答复不符");};
  const all=history.reader(snapshot.world.nowMs);
  for(const [i,h] of history.entries(NOTICE)){
    const n=h.payload as Notice,src=snapshot.journal[i+1];
    const c=story.active[n.chain]??story.archive[n.chain];
    const offer=c&&story.definitions[c.definition+"@"+c.version]?.nodes[n.node]?.offer;
    if(!c||!offer||!policy.director?.some(t=>t.line===n.chain)&&!story.reports.some(r=>r.generated.includes(n.chain))||
      seen.has(n.chain)||h.kind!=="note"||
      src?.id!==STORY_TIMER||src.payload!==n.chain||src.atMs!==h.atMs||
      !sameJson(n.actors,offer.actors)||offer.action!==n.action||!offer.places.includes(n.place)||
      !Number.isSafeInteger(n.until)||!Number.isSafeInteger(n.start)||n.until<=h.atMs||n.until>h.atMs+DAY_MS||
      n.start<n.until||n.start>c.deadline)return fail();
    seen.add(n.chain);
    const decisions=all.historyBetween(h.atMs,n.until-1,new Set([mindNote])).map(r=>r.payload as MindEntry);
    const yes=agreement(story,n),replies=votes(rows,decisions,n.chain);
    if(new Set(replies.map(v=>v.actor)).size!==replies.length||replies.some(v=>!n.actors.includes(v.actor)))fail();
    if(yes){
      const invite=story.facts[yes.order-1];
      if(!invite||invite.chain!==n.chain||invite.kind!=="invitation"||
        (invite.data as {proposedSlot:number}).proposedSlot!==n.start||
        !n.actors.every(id=>replies.some(x=>x.actor===id&&x.at<=yes.at&&x.thought?.attendance==="yes")))fail();
    }else if(c.slot?.action===n.action||c.decision.reasons.includes("awaiting-consent")&&c.timer?.at!==n.until)fail();
  }
}
