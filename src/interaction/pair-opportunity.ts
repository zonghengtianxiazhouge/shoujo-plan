import { unanswered } from "./school-consent.ts";
import { pending,feasible } from "./school-director.ts";
import { project } from "../life/attributes.ts";
import { minuteOfDay } from "../life/places.ts";
import { lifeActor } from "../life/runtime.ts";
import { MINUTE,type LifeConfig,type Person,type Fact } from "../life/types.ts";
import { isCircle,portraitEdition,heardBy,threadOf,turnedAway } from "./school-hearing.ts";
import { contact,concerns,dateOf,records,weekEdition,type Cue,type Entry,type SchoolPolicy } from "./school-days.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { Reader } from "./school-days.ts";

type View=Reader & Pick<SimulationContext,"getAttribute">;

export const together=(p:Person,policy:SchoolPolicy)=>!p.venueHold&&p.active.length>0&&
  p.active.every(run=>!run.plan&&!run.route&&!run.origin&&!run.counterpart&&policy.leisure.includes(run.id));
const spare=(p:Person,at:number)=>Math.floor((Math.min(...p.active.map(a=>a.segmentStart+a.duration-a.elapsed))-at)/MINUTE);
export const dailyLimit=7;
const turnLimit=8;
const names=(e:Entry)=>e.reply||e.thought?.peer?[e.actor,e.thought?.peer??e.peers[0]]:[e.actor,...e.peers];
const word=(s:string)=>s.replace(/[\s\p{P}]/gu,"");
function room(life:LifeConfig,p:Person,at:number){
  const {energy,satiety,water}=project(life,p,at).attributes;
  const low=Math.min(energy!,satiety!,water!);
  return {minutes:spare(p,at),tired:energy!<32||low<16,drained:energy!<16||low<6};
}

// Intent is private. Only the fact that an exchange can continue affects
// scheduling. No one reads their partner's appetite, schedule or thoughts.
export function conversationWindow(r:View,life:LifeConfig,rows:Entry[],c:Cue){
  const today=rows.filter(e=>dateOf(e.at)===dateOf(c.at)&&e.id!==c.id);
  const me=room(life,lifeActor(r,c.actor),c.at);
  const spent=(actor:string)=>today.filter(e=>e.actor===actor).length;
  const lastTurn=c.depth+1>=turnLimit||spent(c.actor)+1>=dailyLimit||me.minutes<=1||
    c.depth>=1&&me.tired||c.peers.every(id=>spent(id)>=dailyLimit);
  return {minutes:me.minutes,lastTurn:!!c.peers.length&&lastTurn};
}

function continuing(e:Entry,rows:Entry[]){
  const t=e.thought;
  if(e.delivery?.status==="seen"&&!e.reply)return true;
  if(!t?.say||e.delivery?.status!=="heard"||e.depth+1>=turnLimit||t.choice==="decline"||t.choice==="cancel")return false;
  if(!e.reply||t.choice==="invite")return true;
  if(t.floor==="end")return false;
  const prev=rows.find(x=>x.id===e.reply);
  const own=rows.find(x=>x.id===prev?.reply);
  if(own?.thought?.say&&word(own.thought.say)===word(t.say))return false;
  // Two successive contributions with no new opening need no courtesy loop.
  return t.floor==="ask"||t.choice==="accept"||prev?.thought?.floor!=="share"&&t.floor==="share";
}

export function opportunity(r:View,life:LifeConfig,policy:SchoolPolicy,version:string=policy.replayEdition??portraitEdition):Cue|undefined{
  const at=r.nowMs,minute=minuteOfDay(at);
  if(minute<410||minute>=1290)return;
  const rows=records(r),today=rows.filter(e=>dateOf(e.at)===dateOf(at));
  if(today.some(e=>e.thought&&!e.delivery))return;
  const peers=policy.actors.flatMap(actor=>{
    const p=lifeActor(r,actor);
    if(!together(p,policy))return [];
    const own=today.filter(e=>e.actor===actor);
    // Seeing someone doesn't use up *their* time. Only the first week's
    // recording counted unseen passers-by as having taken a turn.
    const previous=today.filter(e=>version===weekEdition?names(e).includes(actor):
      e.actor===actor||contact(e.delivery)&&e.thought?.peer===actor||heardBy(e).includes(actor));
    return [{actor,p,...room(life,p,at),count:own.length,last:previous.at(-1)}];
  });
  type Free=typeof peers[number];
  function due(me:Free,seen:string[]){
    return concerns(rows,me.actor,at).filter(e=>{
      const when=e.thought!.remind;
      if(when==="tomorrow")return dateOf(e.at)<dateOf(at);
      if(when==="evening")return minute>=1080&&at-e.at>=90*MINUTE;
      if(!when)return at-e.at>=180*MINUTE;
      return seen.includes(when)&&at-e.at>=60*MINUTE;
    }).sort((a,b)=>Number(seen.includes(b.thought!.remind!))-Number(seen.includes(a.thought!.remind!)));
  }
  const recall=(me:Free,seen:string[])=>due(me,seen)[0];
  const notices=isCircle(version)&&policy.director?unanswered(r,rows):[];
  const notice=(me:Free)=>notices.find(n=>n.actor===me.actor)?.id;
  const option=isCircle(version)&&policy.director?pending(r,today):undefined;
  const fits=(me:Free)=>option?.slot&&option.actor===me.actor&&me.minutes>1&&!me.tired&&
    me.count+1<dailyLimit&&minute>=510&&feasible(r,life,me.actor,option.slot);
  function cue(me:Free,seen:string[],parent?:Entry,side=false):Cue{
    const [remind,...rest]=due(me,seen);
    const also=version!==weekEdition&&rest.length?{also:rest.map(e=>e.id)}:{};
    const request=!parent&&notice(me);
    return {actor:me.actor,at,place:me.p.place,peers:seen,...(request?{notice:request}:!parent&&fits(me)?{opening:option!.id}:{}),...(parent&&isCircle(version)?{thread:threadOf(parent)}:{}),
      why:side?"listen":parent?"reply":remind?"remind":seen.length?"meet":"quiet",
      reply:parent?.id??null,depth:parent?parent.depth+1:0,reminder:remind?.id??null,...also,id:"step-"+rows.length,version};
  }
  const busy=new Set<string>();
  for(const e of today){
    if(!e.delivery||at-e.delivery.at>3*MINUTE||e.depth+1>=turnLimit)continue;
    const children=today.filter(c=>c.reply===e.id);
    if(children.some(c=>c.why!=="listen"||!!c.thought?.say))continue;
    const active=continuing(e,today),root=threadOf(e);
    const available=peers.filter(x=>x.p.place===e.place&&!turnedAway(today,root,x.actor));
    const me=available.find(x=>x.actor===e.thought?.peer),other=available.find(x=>x.actor===e.actor);
    if(!other)continue;
    const ready=(x:Free)=>x.count<dailyLimit&&!x.drained&&!(e.depth>=2&&(x.tired||other.tired||other.count>=dailyLimit));
    // The intended party gets the opening and any invitation first. A real
    // listener can take the floor after a reply, but only once per encounter.
    // Listening quietly does not swallow the question addressed to a peer.
    const open=isCircle(version)&&isCircle(e.version)&&e.depth>0&&!children.length&&
      e.thought?.scope==="near"&&e.thought.choice==="talk";
    const side=open&&available.find(x=>x!==me&&heardBy(e).includes(x.actor)&&ready(x)&&
      !today.some(c=>threadOf(c)===root&&c.actor===x.actor));
    if(!side&&(!active||!me||!ready(me)))continue;
    if(e.depth>=2&&e.depth%2===0&&at===e.delivery.at){
      busy.add(e.actor);if(me)busy.add(me.actor);if(side)busy.add(side.actor);
      continue;
    }
    if(side)return cue(side,[other.actor,...available.filter(x=>x!==side&&x!==other).map(x=>x.actor)],e,true);
    if(me&&active){
      const others=isCircle(version)&&e.thought?.scope==="near"&&e.thought.choice==="talk"?
        available.filter(x=>x!==me&&x!==other&&heardBy(e).includes(x.actor)).map(x=>x.actor):[];
      return cue(me,[other.actor,...others],e);
    }
  }

  const free=peers.filter(x=>!busy.has(x.actor)&&x.count<dailyLimit&&!x.drained&&x.minutes>=3&&
    (!x.last||at-x.last.at>=(x.tired?180:75)*MINUTE));
  const social=free.filter(x=>!x.tired&&life.places[x.p.place]!.category!=="home");
  const meetings=social.flatMap(me=>{
    const seen=social.filter(x=>x!==me&&x.p.place===me.p.place&&!today.some(e=>{
      if(!names(e).includes(me.actor)||!names(e).includes(x.actor))return false;
      return at-e.at<180*MINUTE||e.place===me.p.place&&!recall(me,[x.actor]);
    })).map(x=>x.actor);
    return seen.length?[{me,seen,recall:!!recall(me,seen)}]:[];
  });
  meetings.sort((a,b)=>Number(b.recall)-Number(a.recall)||a.me.count-b.me.count);
  if(meetings.length)return cue(meetings[0]!.me,meetings[0]!.seen);
  for(const me of free){
    const thought=recall(me,[]);
    if(thought?.thought?.remind||notice(me)||fits(me))return cue(me,[]);
    // Lunch and winding down are opportunities, not hourly ticks. A second
    // pause needs something since the last one, or an unresolved thought.
    if(!(minute>=705&&minute<795||minute>=1120))continue;
    if(!me.last)return cue(me,[]);
    if(at-me.last.at<180*MINUTE||me.tired)continue;
    const did=r.historyBetween(me.last.at+1,at,new Set(["life.action"])).some(h=>{
      const f=h.payload as Fact;
      return f.actor===me.actor&&f.phase==="complete"&&(!!f.origin||policy.activities.includes(f.action));
    });
    if(did||thought||me.last.thought?.say)return cue(me,[]);
  }
}
