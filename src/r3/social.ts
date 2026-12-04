import { json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { ActionWorld } from "../life/actions.ts";
import { location, minuteOfDay } from "../life/places.ts";
import { lifeActor, reconsiderLife } from "../life/runtime.ts";
import { MINUTE } from "../life/types.ts";
import type { LifeConfig, Person } from "../life/types.ts";
import { applyStoryInput, recordChainEvidence } from "../story/runtime.ts";
import type { StoryHooks } from "../story/runtime.ts";
import type { ChoiceRating } from "../story/graph.ts";
import type { Chain, StoryState } from "../story/types.ts";
import { clamp, mindOf, propose, transition } from "./cognition.ts";
import { parameters as p } from "./config.ts";
import type { R3Config } from "./config.ts";
import { terminal } from "./types.ts";
import type { Intention, Mind, Relation } from "./types.ts";

const number = (x:number|undefined,fallback:number) => x??fallback;
export const direction = (m:Mind,story:StoryState,to:string):Relation => m.relations[to] ?? {
  familiar: number(story.relationships[m.actor]?.[to],26), trust:number(story.relationships[m.actor]?.[to],26),
  close: number(story.relationships[m.actor]?.[to],26)*.7, reliance: 0,
  guard: 50-number(story.relationships[m.actor]?.[to],26)*.48, impression:"见面前的既有印象", last:0,evidence:"",
};
const unavailable = (life:LifeConfig,person:Person) => person.active.some(r=>r.plan && r.plan.includes("class") ||
  life.actions[r.id]?.tags?.includes("sleep"));
const ownWilling = (person:Person,r:Relation,company:number,reading:boolean) =>
  (person.traits.social??46)*.34+(person.traits.sincere??48)*.15+
  (reading?(person.traits.detective??20)*.39:13)+r.trust*.31+r.close*.12+company*.26
  - r.guard*.41-Math.max(0,48-(person.attributes.energy??50))*.55-
  Math.max(0,45-(person.attributes.satiety??50))*.42;
const contactPrefix="r3-social-";
const shared = (action:string|undefined) => action==="r3-browse"||action==="shared-reading";
const replyTag="r3-invite-reply-ready";
const heardTag="r3-invite-heard";
const sleep = (life:LifeConfig,person:Person) => person.active.some(r=>life.actions[r.id]?.tags?.includes("sleep"));
const inviteOf = (s:StoryState,c:Chain) => s.definitions[c.definition+"@"+c.version]?.nodes.invite?.offer;
export const hasLiveInvitation=(s:StoryState,actor:string)=>Object.values(s.active).some(c=>
  c.id.startsWith(contactPrefix)&&inviteOf(s,c)?.actors.includes(actor));
const answer = (person:Person,m:Mind,story:StoryState,from:string,action:string,now:number) =>
  ownWilling(person,direction(m,story,from),m.needs.company,shared(action)) -
  Math.max(0,(person.traits.responsible??50)-50)*(minuteOfDay(now)>950?.55:.3) -
  (m.focus?7:0) - (shared(action)?47:39);

export const r3ChoiceRating:ChoiceRating = ({story,chain},rule) => {
  if(!chain.id.startsWith(contactPrefix)||inviteOf(story,chain)?.actors[1]!==rule.actor) return undefined;
  for(let i=story.facts.length-1;i>=0;i--){
    const ready=story.facts[i];
    if(ready?.chain===chain.id && ready.tag===replyTag && ready.actors[0]===rule.actor)
      return typeof ready.data==="number"?ready.data:undefined;
  }
  return undefined;
};

export function socialIntentions(ctx:SimulationContext,m:Mind,w:ActionWorld,story:StoryState,rules:R3Config) {
  if(!rules.has("social")) return;
  const focus=m.focus?m.concerns[m.focus]:undefined;
  const prior=focus?.peer;
  for(const target of [...new Set([...m.nearby,...(prior?[prior]:[])])]){
    const r=direction(m,story,target), peer=m.nearby.includes(target);
    if(w.now < (m.contact[target]??0)) continue;
    const visibleReading=peer && lifeActor(ctx,target).active.some(a=>["library-read","read","browse-books","shared-reading"].includes(a.id));
    const commonPlace=location(w.person);
    const seeingBooks=peer && (commonPlace==="library"||commonPlace==="bookstore");
    const interest=w.person.traits.detective??0;
    const reading=interest>58 && (visibleReading||seeingBooks||w.person.active.some(a=>["library-read","read","browse-books"].includes(a.id))) ||
      interest>67 && m.needs.variety>=26;
    const repair=prior===target && focus?.motive==="repair";
    const notes=reading && peer && location(w.person)==="library" &&
      ((w.person.attributes.reading_credit??0)>0 || (w.person.recent?.["library-read"]??0)>w.now-36*60*MINUTE);
    const action=notes?"shared-reading":reading?"r3-browse":"r3-chat";
    const candidate=m.model?.applyUntil && m.model.applyUntil>w.now && m.model.candidate.ref===focus?.ref
      ? m.model.candidate:null;
    const nudge=repair && candidate?.motive==="repair" ? (candidate.strength==="strong"?18:9)
      : candidate?.motive==="defer" && repair ? -20:0;
    const curious=reading?(visibleReading?14:seeingBooks?9:0)+Math.max(0,interest-66)*.56:0;
    const strength=ownWilling(w.person,r,m.needs.company,reading)+(repair?(peer?14:7):0)+nudge+curious-15;
    const pressure=m.nearby.length>1 ? Math.max(0,(w.person.traits.approval??48)-50)*.32:0;
    propose(ctx,m,repair?"repair":"connect",notes?"想和同学换几份笔记":repair?focus!.label:reading?"找人一起逛书店":"找个机会闲聊",strength,
      [action],{target,resistance:r.guard+pressure,...(repair?{concern:focus}:{})});
  }
}

export function maybeInvite(ctx:SimulationContext,m:Mind,w:ActionWorld,readStory:()=>StoryState,rules:R3Config,claims?:StoryHooks["claims"]) {
  if(!rules.has("social") || unavailable(w.config,w.person) || (w.person.attributes.energy??0)<24) return;
  const local=location(w.person);
  const minute=minuteOfDay(w.now);
  if(!local || minute<470 || minute>1190 || !m.nearby.length) return;
  const available=Object.values(m.intentions).filter(i=>i.target && i.target!=="player" &&
    (i.actions[0]?.startsWith("r3-")||i.actions[0]==="shared-reading") &&
    m.nearby.includes(i.target) && !terminal.has(i.stage) && !i.chain && w.now>=i.next &&
    w.now >= (m.contact[i.target]??0) && i.strength-i.reservation*.47>=31);
  available.sort((a,b)=>(b.strength-b.reservation*.47)-(a.strength-a.reservation*.47));
  const i=available[0];
  if(!i?.target) return;
  const target=i.target;
  const other=lifeActor(ctx,target);
  if(sleep(w.config,other)||w.peerPlace(target)!==local) return;
  const story=readStory();
  if(Object.keys(story.active).length >= story.limits.active-1) return;
  if(Object.values(story.active).some(c=>c.id.startsWith(contactPrefix) &&
    inviteOf(story,c)?.actors.some(a=>a===m.actor||a===target))) return;
  const action=i.actions[0]!;
  const place=action==="r3-browse"?"bookstore":action==="shared-reading"?"library":local;
  const initiator=i.strength-i.reservation*.47;
  const id=contactPrefix+m.actor+"-"+w.now+"-"+m.nextId;
  const latest=action==="r3-browse"?95:action==="shared-reading"?40:22;
  const observe = (tag:string) => [m.actor,target].map(actor=>({actor,tag,channel:"notified"}));
  // Same-place offer: both can know that it was made and its reply. Private motives aren't in the story fact.
  const branch=(on:string,next:string,tag:string,observed:boolean) =>
    ({on,next,tag,effects:[],observations:observed?observe(tag):[]});
  const acting=(actor:string,base:number)=>({actor,base,threshold:0,trait:"hobby",weight:0});
  const raw=json({id,version:1,size:"small",entry:"invite",deadline:latest+84,nodes:{
    invite:{kind:"choice",start:0,end:p.invitation.responseMinutes,importance:1,score:acting(m.actor,initiator-31),
      conditions:[{type:"fact",tag:replyTag,withinChain:true}],consents:[acting(target,0)],
      offer:{actors:[m.actor,target],action,places:[place],earliest:2,latest},
      branches:[branch("accept","meet","r3-invite-accepted",true),branch("decline","failed","r3-invite-declined",true),
        branch("timeout","expired","r3-invite-expired",false)]},
    meet:{kind:"objective",start:0,end:latest+80,perform:true,importance:1,
      branches:[branch("done","completed","r3-social-completed",true),branch("blocked","failed","r3-social-blocked",false),
        branch("timeout","expired","r3-social-expired",false)]},
  }});
  applyStoryInput(w.config,ctx,{op:"register",request:id,id,definition:raw});
  recordChainEvidence(w.config,ctx,id,m.actor,heardTag,{action,place},local,[m.actor,target],claims);
  i.chain=id; i.next=w.now+p.pause.considered*MINUTE;
  m.contact[target]=w.now+p.pause.offered*MINUTE;
  transition(ctx,i,"waiting","碰面时提出邀约，等对方作决定");
  ctx.note("r3.offer",{actor:m.actor,target,id,intention:i.id,place,action,own:initiator,
    evidence:i.evidence,concern:i.reservation});
  reconsiderLife(ctx,target,"r3-invitation-heard");
}

export function actOnInvitations(ctx:SimulationContext,m:Mind,w:ActionWorld,story:StoryState,claims?:StoryHooks["claims"]) {
  for(const c of Object.values(story.active)){
    if(!c.id.startsWith(contactPrefix)) continue;
    const offer=inviteOf(story,c);
    if(!offer?.actors.includes(w.actor)) continue;
    const other=offer.actors.find(a=>a!==w.actor)!;
    const here=location(w.person), facing=here!==null&&w.peerPlace(other)===here&&!sleep(w.config,lifeActor(ctx,other));
    const notices=story.observations.filter(o=>o.observer===w.actor&&o.chain===c.id);
    if(c.node==="invite" && offer.actors[1]===w.actor && w.now<c.origin+p.invitation.responseMinutes*MINUTE &&
        notices.some(o=>o.tag===heardTag) && !story.facts.some(f=>f.tag===replyTag && f.chain===c.id)){
      const score=answer(w.person,m,story,other,offer.action,w.now);
      const divided=m.focus!==null && Math.abs(score)<p.invitation.hesitation;
      if(facing&&!unavailable(w.config,w.person)&&!divided)
        recordChainEvidence(w.config,ctx,c.id,w.actor,replyTag,score,here);
      else if(w.now===c.origin) ctx.note("r3.reply-withheld",{actor:w.actor,chain:c.id,
        reason:!facing?"没有当面答复的机会":divided?"还没有想好":"正在忙，先不答复"});
    }else if(c.slot && c.slot.stage!=="actual" && notices.some(o=>o.tag==="r3-invite-accepted") &&
      ((w.person.attributes.energy??50)<p.invitation.minimumEnergy || (w.person.attributes.satiety??50)<p.invitation.minimumSatiety)){
      // The actor may withdraw before the visit starts. The partner only
      // receives the withdrawal if they can actually hear it here.
      const recipients=facing?[w.actor,other]:[w.actor];
      recordChainEvidence(w.config,ctx,c.id,w.actor,"r3-invite-withdrawn",{by:w.actor},here,recipients,claims);
      applyStoryInput(w.config,ctx,{op:"cancel",id:c.id,request:c.id+"-withdrawn"});
      ctx.note("r3.withdrawal",{chain:c.id,actor:w.actor,notified:recipients,
        reason:(w.person.attributes.energy??50)<p.invitation.minimumEnergy?"自己的精力已不足以赴约":"需要先解决吃饭"});
    }
  }
}

export function socialResults(ctx:SimulationContext,m:Mind,w:ActionWorld,story:StoryState,rules:R3Config) {
  if(!rules.has("social")) return;
  const observed=story.observations.filter(o=>o.order>=m.acknowledged && o.observer===w.actor && o.chain?.startsWith(contactPrefix));
  for(const observation of observed){
    const c=story.active[observation.chain!]??story.archive[observation.chain!];
    if(!c) continue;
    const def=story.definitions[c.definition+"@"+c.version];
    const party=def?.nodes.invite?.offer?.actors;
    if(!party?.includes(w.actor)) continue;
    const peer=party.find(a=>a!==w.actor)!;
    if(observation.tag==="r3-invite-accepted"){
      const i=Object.values(m.intentions).find(i=>i.chain===c.id);
      if(i) { i.agreedUntil=c.slot?.end??c.deadline; transition(ctx,i,"committed","双方接受，等待现场条件"); }
      else {
        const agreement=propose(ctx,m,"connect","自己同意赴约",66,[def!.nodes.invite!.offer!.action],
          {target:peer,evidence:observation.id});
        if (agreement && !agreement.chain) { agreement.chain=c.id; agreement.agreedUntil=c.slot?.end??c.deadline;
          transition(ctx,agreement,"committed","自己接受了对方的邀约"); }
      }
      continue;
    }
    const completed=observation.tag==="r3-social-completed";
    const declined=observation.tag==="r3-invite-declined";
    if(!completed && !declined) continue;
    const observed=story.facts.find(f=>f.id===observation.fact);
    const unavailable=declined && !!(observed?.data as {reasons?:string[]}|null)?.reasons?.includes("no-feasible-slot");
    m.contact[peer]=Math.max(m.contact[peer]??0,observation.at+(completed?p.pause.met:p.pause.declined)*MINUTE);
    const old=direction(m,story,peer);
    const ease=w.person.mood.immediate.ease??50;
    const fit=clamp((ease-45)*.05 + old.trust*.05 +(w.person.traits.sincere??50)*.045 -old.guard*.052,-4,6);
    // A decline is not a failed visit, and it is not always an insult.
    const delta=completed ? fit : !unavailable && party[0]===w.actor ? -Math.max(0,(w.person.traits.approval??40)-48)*.055:0;
    if(rules.has("relations")){
      const next={familiar:clamp(old.familiar+(completed?1.5:.2)),trust:clamp(old.trust+delta),
        close:clamp(old.close+(completed?delta*.7:delta*.25)),reliance:clamp(old.reliance+(completed&&fit>3?.45:delta<0?delta*.12:0)),
        guard:clamp(old.guard-delta*.8),last:observation.at,evidence:observation.id,
        impression:completed ? fit>1?"这次相处觉得还自在":"一起活动过，仍留有顾虑" : unavailable?"本来有机会，但这次排不开":
          party[0]===w.actor?"这次对方没有应下":"自己没有接受这次邀约"};
      m.relations[peer]=next;
      ctx.note("r3.relationship",{actor:w.actor,target:peer,evidence:observation.id,chain:c.id,completed,delta,impression:next.impression});
    }
    if(completed && rules.has("needs")){
      m.needs.company=clamp(m.needs.company-(fit<=0?5:12+fit*3)); m.drivers.company="真正相处过后的个人体验";
    }
  }
  m.acknowledged=story.nextObservation;
  for(const i of Object.values(m.intentions)){
    if(!i.chain || terminal.has(i.stage)) continue;
    const chain=story.active[i.chain];
    if(chain?.slot?.stage==="actual") transition(ctx,i,"executing","双方到场，活动实际开始");
    if(!chain && story.archive[i.chain]){
      const status=story.archive[i.chain]!.status;
      const heard=story.observations.some(o=>o.observer===w.actor&&o.chain===i.chain&&o.tag==="r3-invite-withdrawn");
      if(status==="canceled"&&!heard&&w.now<(i.agreedUntil??i.until)) continue;
      i.next=w.now+(status==="completed"?p.pause.met:p.pause.declined)*MINUTE;
      transition(ctx,i,status==="completed"?"completed":status==="expired"||status==="canceled"&&!heard?"expired":
        status==="canceled"?"abandoned":"failed",
        status==="completed"?"双方实际完成了活动":status==="canceled"?
          (heard?"已得知取消，未赴约":"约定时段已过，没有见面"):
          status==="expired"&&i.agreedUntil===undefined?"没有等到答复":"约定没有完成");
    }
  }
}
