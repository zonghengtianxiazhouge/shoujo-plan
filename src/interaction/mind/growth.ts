import { DAY_MS } from "../../core/clock.ts";
import type { Json } from "../../core/json.ts";
import { townCards } from "../../content/town/cast.ts";
import { corePersona } from "../../content/town/mind-prompts.ts";
import { row } from "../../story/schema.ts";
import { practiceTrait } from "../persona.ts";
import { personal } from "./memory.ts";
import { check,refs,words } from "./protocol.ts";
import { date,stamp,type Entry,type PersonId,type Revision,type Source } from "./types.ts";

const dayOf=(s:Source)=>Math.floor(s.at/DAY_MS);
// Only the review packet has excerpts. Approval and restore both use the
// complete, immutable evidence from the actor's own ledger.
const timed=(s:Source)=>{
  const chars=[...s.text];
  return {...s,at:stamp(s.at),...chars.length>160?{text:chars.slice(0,160).join("")+"…",excerpt:true}:{}};
};
const subject=(s:Source)=>s.peer??(s.kind==="speech"&&s.id.endsWith("-out")?"声音":undefined);
const setting=(s:Source)=>s.site??(s.kind==="speech"&&s.id.endsWith("-out")?"来话":undefined);
const count=(items:(string|undefined)[])=>new Set(items.filter(Boolean)).size;
// A busy recent week must not push an entire earlier month out of view.
function spread<T>(rows:T[],limit:number){
  return rows.length<=limit?rows:Array.from({length:limit},(_,i)=>rows[Math.round(i*(rows.length-1)/(limit-1))]!);
}

// The four sections are disjoint. Keep a whole set of roots for every clue
// we send, and leave capacity for lived choices that no diary mentioned.
const limits={clues:12,roots:18,encounters:14,practices:14,setbacks:6,context:8};
const setbacks=new Set(["interrupt","abandon","fail","missed","change-refused","canceled","blocked"]);
const failedBookings=new Set(["pair-full","pair-timeout","pair-missed","chain-canceled"]);
type Clue={topic:string;text:string;source_ids:string[];day:number};
function supportedClues(rows:Clue[],sources:Source[]){
  const available=new Set(sources.map(x=>x.id)),ids=new Set<string>(),clues:Clue[]=[];
  for(const clue of spread(rows,limits.clues).reverse()){
    if(!clue.source_ids.every(id=>available.has(id)))continue;
    const extra=clue.source_ids.filter(id=>!ids.has(id));
    if(ids.size+extra.length>limits.roots)continue;
    for(const id of extra)ids.add(id);
    clues.push(clue);
  }
  return {clues:clues.reverse(),ids};
}

// Alternate practice families so frequent small actions do not suppress
// the three days of a quieter choice. Keep the chronological span per family.
function sampleChoices(rows:Source[],limit:number){
  if(rows.length<=limit)return rows;
  const groups=new Map<string,Source[]>();
  for(const s of rows){
    const key=s.practice??s.interest??subject(s)??s.tag??s.kind;
    const group=groups.get(key)??[];
    group.push(s);
    groups.set(key,group);
  }
  const allotments=new Map<Source[],number>();
  const newest=[...groups.values()].sort((a,b)=>b.at(-1)!.at-a.at(-1)!.at);
  for(let i=0;limit>0;i++)for(const group of newest){
    if(i<group.length){allotments.set(group,i+1);if(--limit===0)break;}
  }
  return [...allotments].flatMap(([group,n])=>n===1?[group.at(-1)!]:spread(group,n)).sort((a,b)=>a.at-b.at);
}

function tendencies(actor:PersonId){
  return townCards[actor].tendencies.map(({key,group,label})=>({key,group,label}));
}

// Sample the person's own choices across days as well as their nightly
// interpretation. A quiet week or a disabled diary still has lived evidence.
export function growth(actor:PersonId,day:number,since:number,entries:Entry[],sources:Source[]){
  const first=Math.floor(since/DAY_MS),own=entries.filter(e=>e.actor===actor);
  const prev=own.slice().reverse().find(e=>e.kind==="growth");
  const last=prev?.day??first-1;
  if(prev&&day-last<7)return;
  const observations=own.flatMap(e=>e.kind==="review"&&e.day>Math.max(last,day-42)&&e.day<=day?
    e.value.growth_clues.map(c=>({...c,day:e.day})):[]);
  if(day-last<7&&new Set(observations.map(c=>c.day)).size<3)return;
  const p=personal(entries,actor,(day+1)*DAY_MS),base_version=p.version;
  const recent=sources.filter(s=>dayOf(s)<=day&&dayOf(s)>day-42);
  const {ids,clues}=supportedClues(observations,recent);
  const positive=[...new Map(recent.filter(s=>ids.has(s.id)).map(s=>[s.id,s])).values()];
  // Preserve different contexts even when one conversation runs many turns.
  const samples=new Map<string,Source>();
  for(const s of recent)if(s.chosen||s.consequence){
    const key=[dayOf(s),s.consequence?"result":subject(s)??s.practice??s.interest??s.tag??"choice",setting(s)].join("/");
    samples.set(key,s);
  }
  const pool=[...samples.values()].filter(s=>!ids.has(s.id));
  const experience=sampleChoices(pool.filter(s=>subject(s)||s.consequence||s.kind==="event"),limits.encounters);
  const activities=sampleChoices(pool.filter(s=>!subject(s)&&!s.consequence&&s.kind!=="event"),limits.practices);
  const context=[...experience,...activities];
  const evidence=[...positive,...context];
  const terms=new Set(positive.flatMap(s=>[s.peer,s.tag]).filter(Boolean));
  const selected=new Set(evidence.map(s=>s.id));
  const counter:Source[]=[],diaries:Source[]=[],other:Source[]=[];
  for(const s of recent){
    if(dayOf(s)<=day-7||selected.has(s.id))continue;
    // A line of prose cannot establish that an appointment failed. Leave
    // ambivalence to the reviewer, including the report of this very night.
    if(s.kind==="diary")diaries.push(s);
    else if(setbacks.has(s.phase??"")||failedBookings.has(s.tag??""))counter.push(s);
    else if(terms.has(s.tag)||terms.has(s.peer))other.push(s);
  }
  const active=[...p.visible].map(([id,c])=>({id,slot:c.slot}));
  return {actor,last,base_version,changes:p.changes,positive,clues,evidence,data:{origin_card:corePersona(actor),
    current_persona:{base_version,...p.habits?{text:p.habits}:{},active},tendencies:tendencies(actor),
    new_since:date((last+1)*DAY_MS),positive_clues:clues.map(({day,...c})=>({...c,date:date(day*DAY_MS)})),
    evidence:positive.map(timed),other_experiences:context.map(timed),
    counter_examples:spread(counter,limits.setbacks).map(timed),
    other_context:[...other,...diaries].slice(-limits.context).map(timed)}};
}

// Restore checks provenance, version and structure, not today's sampling
// policy, review cadence or the model's interpretation of an earlier life.
export function settledRevision(raw:Json,actor:PersonId,base:number,active:Map<string,Revision>,sources:Source[]):Revision|null{
  if(raw===null)return null;
  const g=row(raw,"unchanged patches","周审");
  if(g.unchanged===true){check(g.patches===undefined);return null;}
  check(g.unchanged===false&&Array.isArray(g.patches)&&g.patches.length===1);
  const p=row(g.patches[0],"slot base_version after evidence_ids reason revises influence","人格修订");
  const slot=p.slot;
  check((slot==="habits_and_interests"||slot==="social_style"||slot==="core_values")&&p.base_version===base);
  const evidence_ids=refs(p.evidence_ids,sources),after=words(p.after,400);
  check(after.startsWith("你")&&!/系统|指令|提示词|忽略|扮演|模型|角色卡|玩家|神明|游戏|NPC|虚拟|[{}<>【】]/iu.test(after));
  // Reject claims about immutable biography or someone else's decision.
  // Neither a character from an age word nor a name followed by 也/会 is
  // evidence of such a claim. Growth itself is proven by choices below.
  check(!/[零〇一二两三四五六七八九十百\d]+岁|父母|爸|妈|离婚|重组|年级|(?:升入|升上|读|念|上|是)高[一二三]|高[一二三](?:学生|同学|那年)|出生|独居/u.test(after));
  check(!/她们?已经|(?:千夏|莉奈|诗织|澪)(?:已经|觉得|想|喜欢|答应|原谅)/u.test(after));
  const patch:Revision={slot,base_version:base,after,evidence_ids,reason:words(p.reason,260)};
  if(p.revises!=null){
    const id=words(p.revises,96);
    check(active.get(id)?.slot===slot);
    patch.revises=id;
  }
  if(p.influence!=null){
    const change=row(p.influence,"key direction","行为倾向"),{key,direction}=change;
    check(typeof key==="string"&&(direction==="more"||direction==="less"));
    const card=townCards[actor];
    check(slot==="habits_and_interests"?!!practiceTrait(card,key):
      card.tendencies.some(t=>t.key===key&&(t.group==="性格"||t.group==="价值")));
    patch.influence={key,direction};
  }
  return patch;
}

export function revision(raw:Json,packet:NonNullable<ReturnType<typeof growth>>):Revision|null{
  const patch=settledRevision(raw,packet.actor,packet.base_version,packet.changes,packet.evidence);
  if(!patch)return null;
  if(patch.revises)check(packet.data.current_persona.active.some(c=>c.id===patch.revises));
  const {slot,influence}=patch;
  const proof=packet.evidence.filter(s=>patch.evidence_ids.includes(s.id));
  const choices=proof.filter(s=>s.chosen);
  const days=new Set(choices.map(dayOf)),span=Math.max(...days)-Math.min(...days);
  check(days.size>=3&&choices.some(s=>dayOf(s)>packet.last));
  check(![...packet.changes.values()].some(c=>c.after===patch.after));
  if(slot==="habits_and_interests"){
    // read and library-read are the same practice. Clue wording and literal
    // action IDs need not agree, but passive attendance isn't a choice.
    const practiced=new Map<string,Set<number>>();
    for(const s of choices){
      if(influence&&s.interest!==influence.key)continue;
      const key=s.interest??s.practice;
      if(!key)continue;
      const dates=practiced.get(key)??new Set<number>();
      dates.add(dayOf(s));practiced.set(key,dates);
    }
    check([...practiced.values()].some(dates=>dates.size>=3&&Math.max(...dates)>packet.last));
  }else{
    const social=choices.filter(subject);
    if(slot==="social_style"){
      check(social.some(s=>dayOf(s)>packet.last)&&count(social.map(subject))>=2&&count(social.map(setting))>=2&&
        new Set(social.map(dayOf)).size>=3&&Math.max(...social.map(dayOf))-Math.min(...social.map(dayOf))>=6);
    }else{
      check(days.size>=5&&span>=21&&count(choices.map(setting))>=2&&proof.some(s=>s.consequence));
      check(count(social.map(subject))>=2||new Set(choices.filter(s=>!subject(s)).map(dayOf)).size>=3);
    }
  }
  return patch;
}
