import { DAY_MS } from "../../core/clock.ts";
import type { Json } from "../../core/json.ts";
import { townCards } from "../../content/town/cast.ts";
import { corePersona } from "../../content/town/mind-prompts.ts";
import { row } from "../../story/schema.ts";
import { personal } from "./memory.ts";
import { check,refs,words } from "./protocol.ts";
import { date,stamp,type Entry,type PersonId,type Revision,type Source } from "./types.ts";

const dayOf=(s:Source)=>Math.floor(s.at/DAY_MS);
const timed=(s:Source)=>({...s,at:stamp(s.at)});
const subject=(s:Source)=>s.peer??(s.kind==="speech"&&s.id.endsWith("-out")?"声音":undefined);
const setting=(s:Source)=>s.site??(s.kind==="speech"&&s.id.endsWith("-out")?"来话":undefined);
const count=(items:(string|undefined)[])=>new Set(items.filter(Boolean)).size;
// A busy recent week must not push an entire earlier month out of view.
function spread(rows:Source[],limit:number){
  return rows.length<=limit?rows:Array.from({length:limit},(_,i)=>rows[Math.round(i*(rows.length-1)/(limit-1))]!);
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
  const clues=own.flatMap(e=>e.kind==="review"&&e.day>Math.max(last,day-42)&&e.day<=day?
    e.value.growth_clues.map(c=>({...c,day:e.day})):[]).slice(-21);
  if(day-last<7&&new Set(clues.map(c=>c.day)).size<3)return;
  const p=personal(entries,actor,(day+1)*DAY_MS),base_version=p.version;
  const ids=new Set(clues.flatMap(c=>c.source_ids));
  const recent=sources.filter(s=>dayOf(s)<=day&&dayOf(s)>day-42);
  const positive=recent.filter(s=>ids.has(s.id));
  // Preserve different contexts even when one conversation runs many turns.
  const samples=new Map<string,Source>();
  for(const s of recent)if(s.chosen||s.consequence){
    const key=[dayOf(s),s.consequence?"result":subject(s)??s.practice??s.interest??s.tag??"choice",setting(s)].join("/");
    samples.set(key,s);
  }
  const pool=[...samples.values()].filter(s=>!ids.has(s.id));
  const experience=spread(pool.filter(s=>subject(s)||s.consequence||s.kind==="event"),48);
  const activities=spread(pool.filter(s=>!subject(s)&&!s.consequence&&s.kind!=="event"),32);
  const context=[...experience,...activities];
  const evidence=[...positive,...context];
  const terms=new Set(positive.flatMap(s=>[s.peer,s.tag]).filter(Boolean));
  const other=recent.filter(s=>dayOf(s)>day-7&&!evidence.includes(s)&&
    (terms.has(s.tag)||terms.has(s.peer)||s.kind==="diary"||clues.some(c=>s.text.includes(c.topic))));
  const counter=other.filter(s=>/犹豫|没能|没敢|没坚持|没去成|没做到|没见成|没答应|算了|退缩|反悔|不想|不敢|不愿|拒绝|中断|作罢|放弃|取消|害怕|躲开/u.test(s.text));
  const active=[...p.changes].map(([id,c])=>({id,slot:c.slot}));
  return {actor,last,base_version,changes:p.changes,positive,clues,evidence,data:{origin_card:corePersona(actor),
    current_persona:{base_version,...p.habits?{text:p.habits}:{},active},tendencies:tendencies(actor),
    new_since:date((last+1)*DAY_MS),positive_clues:clues.map(({day,...c})=>({...c,date:date(day*DAY_MS)})),
    evidence:positive.map(timed),other_experiences:context.map(timed),
    counter_examples:counter.slice(-20).map(timed),other_context:other.filter(x=>!counter.includes(x)).slice(-12).map(timed)}};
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
  check(after.startsWith("你")&&!/系统|指令|提示词|忽略|扮演|模型|角色卡|玩家|神明|游戏|NPC|虚拟|岁|父母|爸|妈|离婚|重组|年级|高[一二三]|出生|独居|原谅|她们?已经|(?:千夏|莉奈|诗织|澪)(?:已经|也|会|觉得|想|喜欢|答应)|[{}<>【】]/iu.test(after));
  const patch:Revision={slot,base_version:base,after,evidence_ids,reason:words(p.reason,260)};
  if(p.revises!=null){
    const id=words(p.revises,96);
    check(active.get(id)?.slot===slot);
    patch.revises=id;
  }
  if(p.influence!=null){
    const change=row(p.influence,"key direction","行为倾向"),{key,direction}=change;
    check(typeof key==="string"&&tendencies(actor).some(t=>t.key===key)&&(direction==="more"||direction==="less"));
    patch.influence={key,direction};
  }
  return patch;
}

export function revision(raw:Json,packet:NonNullable<ReturnType<typeof growth>>):Revision|null{
  const patch=settledRevision(raw,packet.actor,packet.base_version,packet.changes,packet.evidence);
  if(!patch)return null;
  const {slot,influence}=patch;
  const proof=packet.evidence.filter(s=>patch.evidence_ids.includes(s.id));
  const choices=proof.filter(s=>s.chosen);
  const days=new Set(choices.map(dayOf)),span=Math.max(...days)-Math.min(...days);
  check(days.size>=3&&choices.some(s=>dayOf(s)>packet.last));
  check(![...packet.changes.values()].some(c=>c.after===patch.after));
  const trait=packet.data.tendencies.find(t=>t.key===influence?.key);
  if(slot==="habits_and_interests"){
    // read and library-read are the same practice. Clue wording and literal
    // action IDs need not agree, but passive attendance isn't a choice.
    const practice=choices.filter(s=>s.practice||s.interest);
    check(practice.some(s=>dayOf(s)>packet.last)&&new Set(practice.map(dayOf)).size>=3);
    if(trait)check((trait.group==="兴趣"||trait.group==="习惯")&&
      new Set(practice.filter(s=>s.interest===trait.key).map(dayOf)).size>=3);
  }else{
    const social=choices.filter(subject);
    if(slot==="social_style"){
      check(social.some(s=>dayOf(s)>packet.last)&&count(social.map(subject))>=2&&count(social.map(setting))>=2&&
        new Set(social.map(dayOf)).size>=3&&Math.max(...social.map(dayOf))-Math.min(...social.map(dayOf))>=6);
    }else{
      check(days.size>=5&&span>=21&&count(choices.map(setting))>=2&&proof.some(s=>s.consequence));
      check(count(social.map(subject))>=2||new Set(choices.filter(s=>!subject(s)).map(dayOf)).size>=3);
    }
    if(trait)check(trait.group==="性格"||trait.group==="价值");
  }
  return patch;
}
