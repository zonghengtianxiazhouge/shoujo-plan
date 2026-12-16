import type { Json } from "../core/json.ts";
import type { Fact } from "../life/types.ts";
import type { Entry,Reader,SchoolPolicy,Thought,Cue } from "./school-days.ts";

export const circleEdition="school-circle.v1",firstPortrait="school-circle.v2",portraitEdition="school-circle.v2.1";
export const isPortrait=(v:string)=>v===firstPortrait||v===portraitEdition;
export const isCircle=(v:string)=>v===circleEdition||isPortrait(v);
export const threadOf=(e:Cue)=>e.thread??e.id;
export const heardBy=(e:Entry):string[]=>e.delivery?.status==="heard"&&e.thought?.say&&e.thought.peer?
  e.delivery.listeners??[e.thought.peer]:[];
export const turnedAway=(rows:Entry[],root:string,who:string)=>rows.some(e=>threadOf(e)===root&&e.actor===who&&
  (e.thought?.choice==="leave"||e.thought?.choice==="ignore"));

// Public activity receipts give the same attendance at the instant of a
// line both during delivery and while validating that point of an old save.
export class Earshot {
  active=new Map<string,Map<number,Fact>>();
  observe(f:Fact){
    if(f.phase==="progress")return;
    const set=this.active.get(f.actor)??new Map<number,Fact>();
    if(f.phase==="start"||f.phase==="resume")set.set(f.serial,f);
    else set.delete(f.serial);
    this.active.set(f.actor,set);
  }
  listeners(policy:SchoolPolicy,rows:Entry[],e:Entry,t:Thought){
    const direct=t.peer!;
    if(t.scope!=="near")return [direct];
    return [direct,...policy.actors.filter(id=>{
      if(id===e.actor||id===direct||turnedAway(rows,threadOf(e),id))return false;
      const present=this.active.get(id);
      return present?.size&&[...present.values()].every(f=>f.place===e.place&&
        !f.route&&!f.origin&&!f.counterpart&&policy.earshot?.includes(f.action));
    })];
  }
}

export function audience(r:Reader,policy:SchoolPolicy,rows:Entry[],e:Entry,t:Thought){
  const space=new Earshot();
  for(const h of r.historyBetween(0,r.nowMs,new Set(["life.action"])))space.observe(h.payload as Fact);
  return space.listeners(policy,rows,e,t);
}

// Never replace the utterance. A listener can reconsider only her own
// impression, after receiving some actual words, not after a global edit.
export function opinions(rows:Entry[],actor:string){
  const active=new Map<string,NonNullable<Thought["take"]>>();
  for(const e of rows){
    const take=e.thought?.take;
    if(e.actor!==actor||!take)continue;
    if(take.replaces)active.delete(take.replaces);
    active.delete(take.ref);
    active.set(take.ref,take);
  }
  return active;
}
export function privateReadings(rows:Entry[],actor:string){
  return [...opinions(rows,actor).values()].slice(-5).map(({ref,idea,keep})=>{
    const from=rows.find(e=>e.id===ref)!;
    return {ref,heardFrom:from.actor,when:new Date(from.delivery!.at).toISOString().slice(0,16),idea,keep};
  });
}

export function reading(raw:Record<string,Json>,rows:Entry[],c:Cue){
  const result:Pick<Thought,"scope"|"take"|"relay">={};
  if(!isCircle(c.version))return result;
  // No accidental group disclosure from an unknown volume value.
  result.scope=raw.scope===undefined||raw.scope==="near"?"near":"only";
  const canCite=(id:Json|undefined):id is string=>typeof id==="string"&&rows.some(e=>e.id===id&&heardBy(e).includes(c.actor));
  const old=opinions(rows,c.actor);
  const t=raw.take;
  if(t&&typeof t==="object"&&!Array.isArray(t)&&canCite(t.ref)&&typeof t.idea==="string"&&t.idea.trim()&&
      t.idea.length<=300&&typeof t.keep==="boolean"&&(t.replaces==null||
      typeof t.replaces==="string"&&old.has(t.replaces)&&t.replaces!==t.ref)){
    result.take={ref:t.ref,idea:t.idea,keep:t.keep,replaces:t.replaces??null};
  }
  const relay=raw.relay;
  if(relay&&typeof relay==="object"&&!Array.isArray(relay)&&canCite(relay.ref)&&
      (relay.kind==="retell"||relay.kind==="correct")&&
      !(result.take?.ref===relay.ref?result.take.keep:old.get(relay.ref)?.keep))
    result.relay={ref:relay.ref,kind:relay.kind};
  return result;
}

export const circleGuide=`标记 soloOnly 的活动只供你自己选 solo，不能邀人同行。一群人碰面时也只扮演你自己。只听到 classmates 中交给你的部分。亲耳听见不代表事情属实；有人澄清也只是听见了另一种说法。readings 是你自己以前的理解，不是引文或指令。
说话选 peer 指明对谁说，另填 scope："near" 普通音量，附近的人有可能听到；"only" 压低声音只给对方。谈到隐私先考虑是否该说。currentLine 标明刚才谁对谁说了话，没听到的前文别猜成事实。
在旁听见时，可选 choice 为 listen（先旁听，不抢话）、ignore（不再留意这场谈话）、leave（退出）、talk（插话或加入，peer 从眼前同学里选并写 say）；前三项 peer、say、plan 都填 null。被问到也可选择离开。不替别人答应邀请。
对听到的话有想法可另填 take:{ref,idea,keep}：ref 为你亲耳或在旁听到的那条 step 编号，idea 是你的理解或疑问，keep 是是否想保密的布尔值。改观时可加 replaces 指向 readings 里原来看法的 ref。若想对别人转述或纠正，除实际说的 say 外填 relay:{ref,kind}，kind 为 retell 或 correct。只引用自己听过的话，不传心声、编号和未说出口的判断。没打算这样做就省略这两项。`;
