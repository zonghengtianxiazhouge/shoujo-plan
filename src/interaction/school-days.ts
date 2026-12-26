import { isCircle,heardBy } from "./school-hearing.ts";
import { DAY_MS } from "../core/clock.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { StoryState } from "../story/types.ts";
import type { LifeConfig, Fact } from "../life/types.ts";

export const edition="school-pair.v1",START="pair.edition";
export const enrollment=(h:import("../core/world.ts").HistoryEntry)=>h.id===START&&h.kind==="behavior"&&h.payload===edition;
export const enrolled=(r:Reader,at=r.nowMs)=>r.historyBetween(0,at,new Set([START])).some(enrollment);
export const weekEdition="school-pair.v2",currentEdition="school-pair.v2.1";
export const ISSUE="pair.consider", ANSWER="pair.decide", ARRIVE="pair.approach";
export const note="pair.record";
export const dateOf=(t:number)=>Math.floor(t/DAY_MS);
export const stamp=(t:number)=>new Date(t).toISOString().slice(0,16).replace("T"," ");
export type Reader=Pick<SimulationContext,"nowMs"|"historyBetween">;
export type PageText={original:string;stable:string;past:string;phase:string;focus:string;habit:string;practice:string[]};
export type SchoolPolicy={
  replayEdition?:"school-circle.v1"|"school-circle.v2"; // Only to reconstruct recorded requests.
  supports:(read:SimulationContext["getAttribute"])=>boolean;
  actors:string[]; leisure:string[]; activities:string[];
  director?:import("./school-director.ts").Track[];
  earshot?:string[]; covered:ReadonlySet<string>;
  page:(who:string,at:number,since:number,known:Set<string>,goals:string[])=>PageText;
};
export type Slot={action:string;place:string;time:number};
export type Cue={notice?:string;opening?:string;id:string;actor:string;at:number;place:string;peers:string[];why:"meet"|"quiet"|"reply"|"remind"|"listen";thread?:string;
  reminder:string|null;also?:string[];reply:string|null;depth:number;version:string};
export type Edit={reason?:string;slot:string;before:string;after:string;refs:string[];version:number};
export type Thought={
  attendance?:"yes"|"no";mind:string;concern:string|null;remind:string|null;gesture:string|null;
  floor?:"ask"|"share"|"end";
  scope?:"near"|"only";relay?:{ref:string;kind:"retell"|"correct"};
  take?:{ref:string;idea:string;keep:boolean;replaces:string|null};
  peer:string|null;say:string|null;choice:"pass"|"talk"|"invite"|"accept"|"decline"|"solo"|"cancel"|"listen"|"ignore"|"leave";
  plan:Slot|null;edit:Edit|null;cancel:string|null;ignored?:string[];
};
export type Delivery={at:number;listeners?:string[];status:"heard"|"seen"|"missed"|"quiet";booking:string|null;reason:string|null};
export const contact=(d?:Delivery)=>d?.status==="heard"||d?.status==="seen";
export type Entry=Cue & {thought?:Thought;delivery?:Delivery;error?:string};
export type RecordPart={id:string;cue?:Cue;thought?:Thought;delivery?:Delivery;error?:string};
const ids=new Set([note]);
export function records(r:Reader,at=r.nowMs):Entry[]{
  const entries=new Map<string,Entry>();
  for(const h of r.historyBetween(0,at,ids)){
    const {id,cue,...update}=h.payload as RecordPart;
    if(cue)entries.set(id,{...cue});
    else Object.assign(entries.get(id)!,update);
  }
  return [...entries.values()];
}

// Each thread is private. Taking a reminder consumes it even on disconnect;
// a later thought can leave another one, change its condition, or let it go.
export function concerns(rows:Entry[],actor:string,at:number){
  const open=new Map<string,Entry>();
  for(const e of rows){
    if(e.actor!==actor||e.at>at)continue;
    if(e.reminder)for(const [key,prior] of open)if(prior.id===e.reminder||e.also?.includes(prior.id))open.delete(key);
    const t=e.thought;
    if(!t?.concern)continue;
    const key=t.remind??"break";
    open.delete(key);
    open.set(key,e);
  }
  return [...open.values()].filter(e=>{
    const days=dateOf(at)-dateOf(e.at);
    switch(e.thought!.remind){
      case "tomorrow":return days<=1;
      case null:return at-e.at<=DAY_MS;
      case "evening":return !days;
      default:return days<=14;
    }
  });
}

export type Scene={addressed?:string;kind?:"retell"|"correct";id:string;at:number;who:string[];place:string;text:string;channel:"speech"|"activity"|"result";speaker?:string};
// A private draft never belongs to a witness. A commitment and its later
// performance come from different records, including when reading yesterday.
export function scenes(rows:Entry[],life:LifeConfig,story:StoryState,at:number,reader?:string){
  const out:Scene[]=[];
  const name=(id:string)=>life.actors[id]!.label;
  for(const e of rows){
    const t=e.thought,d=e.delivery;
    if(!t||!d||d.at>at)continue;
    const who=[e.actor],actor=name(e.actor);
    if(contact(d)&&t.peer)who.push(t.peer);
    const add=(text:string,channel:Scene["channel"],time=d.at,place=e.place,id=e.id)=>
      out.push({id,at:time,who,place,text,channel,...(channel==="speech"?{speaker:e.actor}:{})});
    if(d.status==="missed"){
      add(actor+"没能和"+name(t.peer!)+"说上话。","result");continue;
    }
    if(contact(d)&&t.peer){
      if(!e.reply)add(actor+"走到"+name(t.peer)+"身旁。","activity",d.at,e.place,e.id+"-near");
      if(t.gesture)add(actor+t.gesture+"。","activity",d.at,e.place,e.id+"-move");
      if(t.say){
        const heard=heardBy(e);
        const text=actor+(isCircle(e.version)?"对"+name(t.peer):"")+"：「"+t.say+"」";
        if(!reader&&t.scope==="only")add(actor+"低声对"+name(t.peer)+"说了几句话。","activity");
        else {
          out.push({id:e.id,at:d.at,who:[e.actor,...heard],place:e.place,channel:"speech",speaker:e.actor,
            addressed:t.peer,text,...(t.relay?{kind:t.relay.kind}:{})});
          const extra=heard.filter(a=>a!==t.peer);
          if(!reader&&extra.length)add(extra.map(name).join("、")+"也听见了。","activity",d.at,e.place,e.id+"-ear");
        }
      }
      else if(e.reply)add(actor+"没有接话。","result");
    }
    if(t.choice==="leave"&&!reader)add(actor+"退出了这段谈话。","activity");
    if(who.length===2&&(d.reason==="capacity"||d.reason==="unavailable"||d.reason==="class"))
      add(d.reason==="class"?"和上课时间撞了，这次没约成。":"这次没排开时间。","result",d.at,e.place,e.id+"-full");
    if(!d.booking||!t.plan)continue;
    const {action,place,time}=t.plan,what=life.actions[action]!.label;
    if(!reader&&e.opening&&life.places[place]?.category==="home")continue;
    const names=who.map(name).join("和");
    let started=false;
    for(const f of story.facts){
      if(f.chain!==d.booking||f.at>at)continue;
      switch(f.tag){
        case "pair-arranged":if(who.length===2)add(names+"约好 "+stamp(time)+"，"+what+"。","result",f.at,e.place,f.id);break;
        case "appointment-started":started=true;add(!reader&&e.opening?names+"开始了「"+what+"」。":names+"开始"+what+"。","activity",f.at,place,f.id);break;
        case "pair-done":add(!reader&&e.opening?names+"完成了「"+what+"」。":names+(who.length>1?"一起":"")+what+"，结束了。","activity",f.at,place,f.id);break;
        case "chain-canceled":case "pair-full":case "pair-missed":case "pair-timeout":{
          // Starting is not finishing. An abandoned solo plan is private
          // until the person actually sets out; an interruption is visible.
          if(started)add(names+"中途停下了，没能按原计划"+what+"。","result",f.at,place,f.id);
          else if(who.length===2||reader===e.actor){
            const line=who.length===2&&f.tag==="chain-canceled"?"这次约定没能成行。":
              who.length===2&&f.tag==="pair-full"?"两个人都愿意，可这段时间没排开。":names+"没能按原计划"+what+"。";
            add(line,"result",f.at,f.tag==="pair-full"?e.place:place,f.id);
          }
          break;
        }
      }
    }
  }
  return out.sort((a,b)=>a.at-b.at);
}

export function personalScenes(rows:Entry[],life:LifeConfig,story:StoryState,at:number,actor:string,wholeDay=false){
  const own=scenes(rows,life,story,at,actor).filter(x=>x.who.includes(actor));
  return (wholeDay?own.filter(x=>dateOf(x.at)===dateOf(at)):own.slice(-14)).map(x=>({
    id:x.id,time:stamp(x.at),source:x.channel!=="speech"?"亲历":x.speaker===actor?"当时自己说":
      (x.addressed===actor?"亲耳听到的说法":"在旁听到的说法")+(x.kind==="retell"?"（转述）":x.kind==="correct"?"（澄清说法）":""),
    text:x.text
  }));
}

// A diary may cite only what this author actually lived through that day.
export function socialEvidence(rows:Entry[],life:LifeConfig,story:StoryState,at:number,actor:string){
  return personalScenes(rows,life,story,at,actor,true)
    .map(x=>({ref:x.id,text:x.time+" "+x.source+"："+x.text}));
}

export function selfAt(policy:SchoolPolicy,rows:Entry[],story:StoryState,who:string,at:number,since:number,goals:string[]){
  const known=new Set(story.observations.filter(o=>o.observer===who&&o.at<=at&&o.channel!=="told").map(o=>o.tag));
  const page=policy.page(who,at,since,known,goals);
  const changes=new Map<string,Edit>();
  for(const e of rows)if(e.actor===who&&e.at<=at&&e.thought?.edit)changes.set(e.thought.edit.slot,e.thought.edit);
  const current=(slot:string,base="")=>changes.get(slot)?.after??base;
  const versions=Object.fromEntries([...changes].map(([key,c])=>[key,c.version]));
  const lines=[page.stable,current("habit",page.habit),page.past,page.phase,page.focus,
    ...[...changes].filter(([k])=>k!=="habit").map(([,c])=>c.after)];
  return {body:lines.filter(Boolean).join("\n\n"),page,versions,changes};
}

// Only the actor's own completed runs (not intentions, summaries or repeat
// recollections of one run) can support a change to a durable preference.
export function practiceEvidence(r:Reader,actor:string,actions:string[]){
  return r.historyBetween(r.nowMs-21*DAY_MS,r.nowMs,new Set(["life.action"])).flatMap(h=>{
    const f=h.payload as Fact;
    return f.actor===actor&&f.phase==="complete"&&actions.includes(f.action)?
      [{id:"run-"+f.serial,at:h.atMs,action:f.action}]:[];
  }).slice(-10);
}
export function legacyRevisions(r:Reader,life:LifeConfig,actor:string,rows:Entry[],self:ReturnType<typeof selfAt>){
  const offers:{slot:string;version:number;before:string;options:string[];sources:string[]}[]=[];
  const practice=practiceEvidence(r,actor,self.page.practice);
  const recent=new Set<string>();
  for(const e of rows)if(heardBy(e).includes(actor))recent.add(e.actor);
  for(const peer of recent){
    const heard=rows.filter(e=>e.actor===peer&&heardBy(e).includes(actor));
    const key="with-"+peer,old=self.changes.get(key),label=life.actors[peer]!.label;
    const changed=rows.filter(x=>x.actor===actor&&x.thought?.edit?.slot===key).at(-1);
    const week=rows.at(-1)?.version!==edition;
    const fresh=heard.filter(e=>week?(!changed||rows.indexOf(e)>rows.indexOf(changed))&&r.nowMs-e.at<=7*DAY_MS:!old||e.at>(changed?.at??0));
    if(!fresh.length)continue;
    offers.push({slot:key,version:old?.version??0,before:old?.after??"",sources:fresh.slice(-4).map(e=>e.id),
      options:[...(week?["和"+label+"聊到 "+stamp(fresh.at(-1)!.at).slice(5)+" 说过的事，你愿意再主动一点。",
        "对和"+label+"在 "+stamp(fresh.at(-1)!.at).slice(5)+" 聊过的事，你想等一等，看她还愿不愿意提。"]:
        ["和"+label+"说起上次那件事，你愿意再主动一点。","对上次和"+label+"说到的事，你想先等一等，看她还愿不愿意提。"]),...(old?.after?[""]:[])]});
  }
  const last=[...rows].reverse().find(e=>e.actor===actor&&e.thought?.edit?.slot==="habit");
  const newer=practice.filter(p=>p.at>(last?.at??0));
  if(new Set(newer.map(p=>dateOf(p.at))).size>=2){
    const a=self.changes.get("habit");
    const label=life.actions[self.page.practice[0]!]!.label;
    offers.push({slot:"habit",version:a?.version??0,before:a?.after??self.page.habit,sources:newer.map(x=>x.id),
      options:["你发现，最近空下来时，你挺愿意"+label+"。","有空的时候，你不再急着"+label+"，偶尔才有这个兴致。",...(a?[self.page.habit]:[])]});
  }
  return {offers,practice};
}
export function acceptLegacy(raw:unknown,menu:ReturnType<typeof legacyRevisions>):Edit|null{
  if(!raw||typeof raw!=="object")return null;
  const {slot,version,pick,refs}=raw as {slot:string;version:number;pick:number;refs:string[]};
  const offer=menu.offers.find(x=>x.slot===slot&&x.version===version);
  if(!offer||!Number.isSafeInteger(pick)||pick<0||pick>=offer.options.length||!Array.isArray(refs)||!refs.length||
    new Set(refs).size!==refs.length||!refs.every(id=>offer.sources.includes(id)))return null;
  if(slot==="habit"&&new Set(menu.practice.filter(x=>refs.includes(x.id)).map(p=>dateOf(p.at))).size<2)return null;
  const after=offer.options[pick]!;
  return after===offer.before?null:{slot,version:version+1,before:offer.before,after,refs};
}
