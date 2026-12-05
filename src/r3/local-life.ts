import { json } from "../core/json.ts";
import type { SimulationContext, SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import type { ActionWorld } from "../life/actions.ts";
import { bound, baseline } from "../life/attributes.ts";
import type { LifeCandidate } from "../life/decision.ts";
import { inInterval, location } from "../life/places.ts";
import type { LifePlanning } from "../life/runtime.ts";
import { HOUR, MINUTE } from "../life/types.ts";
import type { Fact, LifeConfig, Person } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { Observation, StoryState } from "../story/types.ts";
import { attentionCompeted } from "../interaction/recollection.ts";
import type { RecallBias } from "../interaction/recollection.ts";
import { intentionChoiceCeiling } from "../interaction/recollection-action.ts";
import type { CandidateLog } from "../life/types.ts";
import type { InteractionOptions } from "../interaction/types.ts";
import { openLocalPlan,planOutcomes,planPreference } from "./local-plan.ts";
import type { LocalPlanningState } from "./local-plan.ts";

export const localLifeMechanisms=["needs","attention","intentions"] as const;
export type LocalLifeMechanism=typeof localLifeMechanisms[number];
type Axis="company"|"variety"|"strain";
const motives=["rest","study","explore","economize","seek-help","repair","connect"] as const;
type Motive=typeof motives[number];
type ConcernSpec=Readonly<{label:string;priority:number;motive:Motive;peer?:string}>;
export type LocalLifePolicy=Readonly<{
  concerns:Readonly<Record<string,ConcernSpec>>;
  resolves:Readonly<Record<string,Motive>>;
  rest:string; study:string; seekHelp:string;
  interests:readonly string[];
}>;
type Concern={ref:string;root:string;channel:Observation["channel"];tag:string;time:number;priority:number};
type Associate=(ctx:SimulationContext,w:ActionWorld,m:LocalMind,facts:readonly Fact[],story:StoryState)=>RecallBias|undefined;
const stages=["considering","waiting","travelling","doing","interrupted","completed","expired","failed"] as const;
type Stage=typeof stages[number];
type Intention={id:string;motive:Motive;created:number;until:number;next:number;status:Stage;action:string|null;
  serial:number|null;basis:string|null;goal:string|null;strength:number;resistance:number};
export type LocalMind={version:1;actor:string;at:number|null;cursor:number;nextId:number;focus:string|null;focusAt:number;
  nearby:string[];needs:Record<Axis,number>;concerns:Concern[];intentions:Record<string,Intention>;planning?:LocalPlanningState};
export const localMindKey=(actor:string)=>"r3.local-life."+actor;
export const localMind=(ctx:Pick<SimulationContext,"getAttribute">,actor:string)=>ctx.getAttribute(localMindKey(actor)) as LocalMind;
const ending=new Set<Stage>(["completed","expired","failed"]);
const measure=(v:number)=>Number.isFinite(v)&&bound(v)===v;
const motivationAxis:Partial<Record<Motive,Axis>>={rest:"strain",explore:"variety",repair:"company",connect:"company"};
const threshold:Partial<Record<Motive,number>>={rest:25,study:15,explore:25,"seek-help":37,economize:26};
const initial=(actor:string):LocalMind=>({version:1,actor,at:null,cursor:0,nextId:0,focus:null,focusAt:0,nearby:[],
  needs:{company:18,variety:16,strain:12},concerns:[],intentions:{}});
export function prepareLocalLife(life:LifeConfig,flags:readonly LocalLifeMechanism[],policy:LocalLifePolicy) {
  if(flags.some(f=>!localLifeMechanisms.includes(f)) || new Set(flags).size!==flags.length ||
      [policy.rest,policy.study,policy.seekHelp].some(a=>!Object.hasOwn(life.actions,a)))
    throw Error("自主生活配置无效");
  const mechanisms=new Set(flags);
  life.id+=".r3-local-v1-"+localLifeMechanisms.map(f=>mechanisms.has(f)?"1":"0").join("");
  return mechanisms;
}
export function registerLocalLife(registry:SimulationRegistry,life:LifeConfig) {
  for(const actor of Object.keys(life.actors))
    registry.registerAttribute({id:localMindKey(actor),initial:json(initial(actor)),accepts:v=>{
      if(v===null || typeof v!=="object" || Array.isArray(v) || v.version!==1 || v.actor!==actor)return false;
      const m=v as LocalMind;
      return typeof m.cursor==="number" && Number.isSafeInteger(m.cursor) && m.cursor>=0 &&
        Number.isSafeInteger(m.nextId) && m.nextId>=0 && Array.isArray(m.nearby) && Array.isArray(m.concerns) &&
        m.needs && ["company","variety","strain"].every(k=>measure(m.needs[k as Axis])) &&
        Boolean(m.intentions && !Array.isArray(m.intentions) && typeof m.intentions==="object");
    }});
}

function sense(m:LocalMind,w:ActionWorld,story:StoryState,policy:LocalLifePolicy,rules:ReadonlySet<LocalLifeMechanism>,finished:readonly Fact[]) {
  const dt=(w.now-(m.at??w.now))/HOUR,here=location(w.person);
  if(rules.has("needs")&&dt>0) {
    const elapsed=[...finished.filter(f=>f.phase==="complete").map(f=>f.action),...w.person.active.map(r=>r.id)];
    const sleeping=elapsed.some(id=>w.config.actions[id]!.tags?.includes("sleep"));
    const working=elapsed.some(id=>w.config.actions[id]!.channels.includes("attention")&&id!==w.config.waitAction);
    if(!sleeping){
      const rate=(m.nearby.length ? .35 : 2.25)*(.67+(w.person.traits.social??45)/100);
      m.needs.company=bound(m.needs.company+(100-m.needs.company)*(1-Math.exp(-dt*rate/65)));
      m.needs.variety=bound(m.needs.variety+dt*2.3);
    }
    m.needs.strain=bound(m.needs.strain+dt*(sleeping?-13:working?5.6:.65));
  }
  m.at=w.now;
  m.nearby=here===null?[]:Object.keys(w.config.actors).filter(id=>id!==w.actor && w.peerPlace(id)===here);
  if(!rules.has("attention")){m.cursor=story.nextObservation;return;}
  for(const o of story.observations.slice(m.cursor)) {
    if(o.observer!==w.actor || o.at>w.now)continue;
    const resolution=policy.resolves[o.tag];
    if(resolution && o.channel!=="told")
      m.concerns=m.concerns.filter(c=>policy.concerns[c.tag]?.motive!==resolution);
    const spec=policy.concerns[o.tag];
    if(!spec || o.channel==="told")continue;
    const root=o.fact??o.id;
    if(m.concerns.some(c=>c.root===root))continue;
    // Known opening facts may still be on her mind. Ranking doesn't replay
    // an R1 appraisal, spend a resource, or apply the original experience again.
    m.concerns.push({ref:o.id,root,channel:o.channel,tag:o.tag,time:o.at,priority:spec.priority});
  }
  m.cursor=story.nextObservation;
  const quiet=here!==null&&!m.nearby.length && w.person.active.every(r=>!r.plan && r.id!==w.config.travelAction &&
    !w.config.actions[r.id]!.tags?.includes("sleep"));
  const ranked=m.concerns.filter(c=>w.now-c.time<21*24*HOUR).map(c=>{
    const spec=policy.concerns[c.tag]!,need=motivationAxis[spec.motive];
    return {c,score:c.priority-(w.now-c.time)/HOUR/9+(quiet?8:0)+
      (spec.peer&&m.nearby.includes(spec.peer)?32:0)+(need?m.needs[need]*.16:0)+
      (m.focus===c.ref?Math.max(-16,12-(w.now-m.focusAt)/HOUR*1.35):0)};
  }).sort((a,b)=>b.score-a.score||b.c.time-a.c.time||a.c.ref.localeCompare(b.c.ref)).slice(0,9);
  m.concerns=ranked.map(x=>x.c);
  const next=ranked[0]&&ranked[0].score>=49?ranked[0].c.ref:null;
  if(next!==m.focus){m.focus=next;m.focusAt=w.now;}
}

function stage(ctx:SimulationContext,m:LocalMind,i:Intention,status:Stage,reason:string) {
  if(i.status===status)return;
  ctx.note("r3.local-intention",json({actor:m.actor,id:i.id,motive:i.motive,from:i.status,to:status,reason,
    basis:i.basis,goal:i.goal,action:i.action,serial:i.serial,strength:i.strength,resistance:i.resistance}));
  i.status=status;
}

function outcomes(ctx:SimulationContext,m:LocalMind,w:ActionWorld,policy:LocalLifePolicy,rules:ReadonlySet<LocalLifeMechanism>,facts:readonly Fact[]) {
  for(const f of facts) {
    const def=w.config.actions[f.action]!;
    if(f.phase==="complete"&&rules.has("needs")) {
      const relief=(def.phases??[]).reduce((sum,p)=>sum+(p.mood?.joy??0),0);
      if(relief>0)m.needs.variety=bound(m.needs.variety-relief*(.6+(w.person.traits[def.auto?.trait??"hobby"]??35)/70));
      if(f.action===policy.rest||def.tags?.includes("sleep"))m.needs.strain=bound(m.needs.strain-(f.action===policy.rest?34:48));
      if(f.counterpart&&def.channels.includes("speech"))m.needs.company=bound(m.needs.company-20);
    }
    const i=f.intention&&Object.values(m.intentions).find(i=>i.id===f.intention);
    if(!i||ending.has(i.status))continue;
    i.action=f.action;i.serial=f.serial;
    if(f.phase==="start"||f.phase==="resume")stage(ctx,m,i,"doing","本人已开始这个动作");
    else if(f.phase==="complete") {i.next=w.now+(i.motive==="seek-help"?6*1440:140)*MINUTE;stage(ctx,m,i,"completed","实际活动完成");}
    else if(f.phase==="interrupt")stage(ctx,m,i,"interrupted",f.reason??"原动作系统中断");
    else if(f.phase==="abandon"||f.phase==="fail") {i.next=w.now+140*MINUTE;stage(ctx,m,i,"failed",f.reason??"原动作没完成");}
  }
}

type Idea={motive:Motive;strength:number;resistance:number;actions:string[];basis:string|null;goal:string|null};
function ideas(w:ActionWorld,m:LocalMind,policy:LocalLifePolicy):Idea[] {
  const {attributes:a,traits:t}=w.person,energy=a.energy??50, responsible=t.responsible??50;
  const own=w.config.personal?.[w.actor], position=w.person.development?.focus;
  const goal=position&&w.goal?.(position.id)?own?.goals.find(g=>g.key===position.key):undefined;
  const focus=m.concerns.find(c=>c.ref===m.focus), motive=focus?policy.concerns[focus.tag]?.motive:undefined;
  const quietStress=Math.max(0,48-(baseline(w.config.attributes,w.person).ease??50))*.23+
    Math.max(0,40-(w.person.mood.lasting.ease??50))*.16;
  const joy=Math.max(0,47-(w.person.mood.immediate.ease??50));
  const hobbies=Object.entries(w.config.actions).filter(([,d])=>d.auto?.trait && policy.interests.includes(d.auto.trait) &&
    (t[d.auto.trait]??0)>=53 && !d.purchase && !d.present && !d.auto.need && (d.auto.window===undefined||inInterval(w.now,d.auto.window)) &&
    !d.phases?.some(p=>Object.values(p.resources??{}).some(n=>n<0))).sort(([,x],[,y])=>(t[y.auto!.trait!]??0)-(t[x.auto!.trait!]??0));
  const maybe=(motive:Motive,strength:number,resistance:number,actions:string[],basis:string|null=null, goal:string|null=null):Idea=>
    ({motive,strength,resistance,actions,basis,goal});
  const result=[
    maybe("rest",m.needs.strain+Math.max(0,52-energy)*.68+quietStress,responsible*.12,[policy.rest]),
    maybe("study",Math.max(0,64-(a.knowledge??70))*.9+responsible*.27+(motive==="study"?22:0)-Math.min(16,(a.study_credit??0)*.7),
      Math.max(0,58-energy)*.8,[policy.study],motive==="study"?focus!.ref:null),
    maybe("explore",m.needs.variety*.9+(motive==="explore"?14:0),Math.max(0,52-energy)*.8+joy*.2,
      hobbies.slice(0,4).map(([id])=>id),motive==="explore"?focus!.ref:null),
  ];
  const concern=m.concerns.find(c=>policy.concerns[c.tag]?.motive==="study");
  if(concern&&!w.person.statuses["class-time"])result.push(maybe("seek-help",
    concern.priority*.52+Math.max(0,70-(a.knowledge??70))*1.18+responsible*.24+(m.focus===concern.ref?4:0)-
    Math.min(10,(a.study_credit??0)*.26),(t.resolve??50)*.33+joy*.26+Math.max(0,47-energy),[policy.seekHelp],concern.ref));
  // A current personal goal can give one of her already lawful interests priority.
  const practice=goal?.actions.filter(action=>hobbies.some(([id])=>id===action));
  if(goal&&practice?.length)result[2]=maybe("explore",result[2]!.strength+12,result[2]!.resistance,
    [...new Set([...practice,...result[2]!.actions])],result[2]!.basis,position!.id);
  return result;
}

function chooseCandidates(ctx:SimulationContext,m:LocalMind,w:ActionWorld,policy:LocalLifePolicy,bias?:RecallBias) {
  const candidates:LifeCandidate[]=[], attention:{action:string;delta:number;choice?:CandidateLog}[]=[];
  for(const i of Object.values(m.intentions)) {
    if(ending.has(i.status))continue;
    const run=[...w.person.active,...w.person.suspended].find(r=>r.intention===i.id);
    if(run) {
      if(w.person.suspended.includes(run))stage(ctx,m,i,"interrupted","原动作已让位，可能恢复");
      continue;
    }
    if(i.status==="doing"||i.status==="interrupted") {i.next=w.now+140*MINUTE;stage(ctx,m,i,"failed","原动作已离开活动队列");}
    else if(w.now>=i.until) {i.next=w.now+105*MINUTE;stage(ctx,m,i,"expired","原意愿不再有效");}
  }
  const busy=w.person.active.some(r=>w.config.actions[r.id]!.tags?.includes("sleep")) ||
    (w.person.attributes.energy??100)<17 || (w.person.attributes.water??100)<21 || (w.person.attributes.satiety??100)<17;
  for(const idea of ideas(w,m,policy)){
    let i=m.intentions[idea.motive];
    if(!idea.actions.length || i?.status==="doing" || i?.status==="interrupted"&&w.person.suspended.some(r=>r.intention===i!.id))continue;
    if(!i||ending.has(i.status)){
      if(i&&w.now<i.next || idea.strength<(threshold[idea.motive]??25))continue;
      i=m.intentions[idea.motive]={id:`r3-${m.actor}-${++m.nextId}`,motive:idea.motive,created:w.now,until:w.now+14*HOUR,
        next:w.now,status:"considering",action:null,serial:null,basis:idea.basis,goal:idea.goal,
        strength:bound(idea.strength),resistance:bound(idea.resistance)};
      ctx.note("r3.local-intention",{actor:m.actor,id:i.id,motive:i.motive,from:null,to:i.status,basis:i.basis,goal:i.goal,action:null,serial:null,
        strength:i.strength,resistance:i.resistance,reason:"需求、目标或本人所知提示了一个候选"});
    }
    i.strength=bound(idea.strength);i.resistance=bound(idea.resistance);i.goal=idea.goal;i.basis=idea.basis;
    if(busy||w.now<i.next||i.strength-i.resistance*.5<(threshold[i.motive]??25)-7)continue;
    for(const action of idea.actions) {
      const d=w.config.actions[action]!,a=d.auto,last=w.person.recent?.[action];
      if(a?.window&&!inInterval(w.now,a.window)||a?.minimumEnergy!==undefined&&(w.person.attributes.energy??0)<a.minimumEnergy||
        a?.cooldown!==undefined&&last!==undefined&&w.now-last<a.cooldown*MINUTE)continue;
      const base=i.motive==="study"?20:i.motive==="seek-help"?26:15;
      const personal=bound(base+(i.strength-i.resistance*.57)*.41+(i.goal&&idea.actions[0]===action?3:0));
      const delta=bias&&(bias.actions.includes(action)||i.basis!==null&&bias.concerns.includes(i.basis))?6:0;
      const score=Math.min(intentionChoiceCeiling,personal+(bias?.observeOnly?0:delta)), source="r3-intent:"+i.id;
      const possible=Math.min(delta,Math.max(0,intentionChoiceCeiling-personal));
      if(bias?.finish&&possible>0){
        const target:{action:string;delta:number;choice?:CandidateLog}={action,delta:possible};
        attention.push(target);
        candidates.push({action,intention:i.id,source,score,onCompared(choice){
          if(choice.reason==="chosen"||!target.choice||!attentionCompeted(target.choice.reason))target.choice=choice;
        }});
      }else candidates.push({action,intention:i.id,source,score});
      if(bias&&score>Math.min(intentionChoiceCeiling,personal))ctx.note("r4.attention-bias",
        {actor:w.actor,episode:bias.episode,action,intention:i.id,delta:score-Math.min(intentionChoiceCeiling,personal)});
    }
  }
  return {candidates,attention};
}

export function localPlanning(policy:LocalLifePolicy,rules:ReadonlySet<LocalLifeMechanism>,associate?:Associate,
  intentions:"apply"|"observe"="apply",config?:InteractionOptions):LifePlanning{
  return (ctx,w,finished)=>{
    const m=localMind(ctx,w.actor),old=m.focus,story=ctx.getAttribute(STORY) as StoryState;
    sense(m,w,story,policy,rules,finished);
    if(old!==m.focus){
      const focus=m.concerns.find(c=>c.ref===m.focus);
      ctx.note("r3.local-focus",{actor:w.actor,from:old,to:m.focus,topic:focus?policy.concerns[focus.tag]!.label:null,place:location(w.person)});
    }
    if(config?.rSeriesPlanning)planOutcomes(ctx,m,finished);
    outcomes(ctx,m,w,policy,rules,finished);
    const bias=associate?.(ctx,w,m,finished,story);
    const {candidates,attention}=rules.has("intentions")?chooseCandidates(ctx,m,w,policy,bias):{candidates:[],attention:[]};
    const preference=bias?.preference??(config?.rSeriesPlanning?planPreference(ctx,w,m,candidates):undefined);
    const hadOpportunity=w.person.opportunities.length>0;
    return {candidates:intentions==="observe"?[]:candidates,...(preference?{preference}:{}),after(newFacts){
      if(config?.rSeriesPlanning)planOutcomes(ctx,m,newFacts);
      outcomes(ctx,m,w,policy,rules,newFacts);
      const decided=w.person.decision?.candidates??[];
      if(bias?.finish&&attention.length)bias.finish(attention.flatMap(r=>
        r.choice?[{target:r.action,wouldAdd:r.delta,choice:r.choice}]:[]));
      for(const i of Object.values(m.intentions)) {
        if(ending.has(i.status)||i.status==="doing"||i.status==="interrupted")continue;
        const scored=decided.filter(c=>c.source.split("→")[0]==="r3-intent:"+i.id);
        if(scored.some(c=>c.reason==="chosen"))stage(ctx,m,i,"travelling","先去那里，未开始活动");
        else if(scored.length){i.next=w.now+14*MINUTE;stage(ctx,m,i,"waiting","另有更优先的活动或条件不满足");}
      }
      if(config?.rSeriesPlanning&&!hadOpportunity)openLocalPlan(ctx,w,m,candidates,config);
      ctx.setAttribute(localMindKey(w.actor),json(m));
    }};
  };
}

export function assertLocalLife(snapshot:EngineSnapshot,life:LifeConfig,policy:LocalLifePolicy) {
  const story=snapshot.world.attributes[STORY] as StoryState,a=snapshot.world.attributes,now=snapshot.world.nowMs;
  for(const id of Object.keys(life.actors)) {
    const m=a[localMindKey(id)] as LocalMind, person=a["life.person."+id] as Person;
    const known=new Map(story.observations.filter(o=>o.observer===id && o.channel!=="told" &&
      o.at<=(m.at??now) && o.order<m.cursor).map(o=>[o.id,o]));
    const fail=()=>{throw Error(`自主生活记录缺少本人依据：${id}`);};
    const time=(at:number)=>Number.isSafeInteger(at)&&at>=0;
    if(m.at!==null&&(!Number.isSafeInteger(m.at)||m.at<0||m.at>now) || m.cursor>story.nextObservation ||
      !time(m.focusAt)||m.focusAt>(m.at??now)|| m.focus!==null&&!m.concerns.some(c=>c.ref===m.focus)||m.concerns.length>9 ||
      new Set(m.concerns.map(c=>c.root)).size!==m.concerns.length ||
      m.nearby.some(peer=>peer===id||!Object.hasOwn(life.actors,peer)))fail();
    for(const c of m.concerns) {
      const o=known.get(c.ref);
      if(!o||o.channel!==c.channel||(o.fact??o.id)!==c.root||o.tag!==c.tag||o.at!==c.time||
        policy.concerns[c.tag]?.priority!==c.priority)fail();
    }
    const prefix=`r3-${id}-`;
    const intentions=Object.entries(m.intentions);
    if(new Set(intentions.map(([,i])=>i?.id)).size!==intentions.length)fail();
    for(const [motive,i] of intentions){
      const seq=i?.id?.startsWith(prefix)?Number(i.id.slice(prefix.length)):0;
      if(!i||seq<1||!Number.isSafeInteger(seq)||seq>m.nextId||i.id!==prefix+seq||i.motive!==motive||!motives.includes(i.motive)||
        !stages.includes(i.status)||!measure(i.strength)||!measure(i.resistance)||i.basis!==null&&!known.has(i.basis)||
        !time(i.created)||i.created>(m.at??now)||!time(i.until)||i.until<i.created||!time(i.next)||i.next<i.created||
        i.action!==null&&!Object.hasOwn(life.actions,i.action)||i.serial!==null&&(!time(i.serial)||i.serial<1))fail();
    }
    for(const r of [...person.active,...person.suspended])if(r.intention) {
      const i=Object.values(m.intentions).find(i=>i.id===r.intention);
      if(!i || i.action!==r.id||i.serial!==r.serial||ending.has(i.status))fail();
    }
  }
}
