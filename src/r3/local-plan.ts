import { DAY_MS,nextVirtualMidnight } from "../core/clock.ts";
import { json,materialFingerprint,sameJson } from "../core/json.ts";
import type { Json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { freezeDossier } from "../interaction/actor-dossier.ts";
import { evidence,profile } from "../interaction/context.ts";
import { protectedObservation } from "../interaction/private-dialogue.ts";
import { stateOf,storeState } from "../interaction/state.ts";
import type { Frame,InteractionOptions,InteractionState,Job } from "../interaction/types.ts";
import { newJob } from "../interaction/types.ts";
import type { ActionWorld } from "../life/actions.ts";
import { localPlanOption } from "../life/decision.ts";
import type { LifeCandidate,LifePreference } from "../life/decision.ts";
import { location } from "../life/places.ts";
import { lifeActor,lifeEnvironment,lifePeerPlace } from "../life/runtime.ts";
import { HOUR,MINUTE } from "../life/types.ts";
import type { Fact,LifeConfig,Person } from "../life/types.ts";
import { row } from "../story/schema.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { intentionChoiceCeiling } from "../interaction/recollection-action.ts";
import { localMind,localMindKey } from "./local-life.ts";
import type { LocalMind } from "./local-life.ts";

export const planningEdition="r6-local-plan.v1";
export const planOfferNote="r-series.plan-offered", planResultNote="r-series.plan-result", planTraceNote="r-series.plan-progress";
export const planSkipNote="r-series.plan-skipped";
export type PlanOption={id:string;action:string;intention:string;basis:string|null;goal:string|null;ref:string|null};
type PlanResult={at:number;steps:string[];status:"accepted"|"no_candidate"|"stale"};
export type PlanFrame={actor:string;at:number;until:number;place:string;frame:Frame;options:PlanOption[];
  anchor:{id:string;serial:number}|null;result?:PlanResult};
type ActivePlan={id:string;step:number;serial:number|null;observed?:true};
export type LocalPlanningState={day:number;offered:string[];active?:ActivePlan};
const delta=4, maxOptions=4, applyWindow=2*HOUR, replyWindow=35*MINUTE;
const day=(at:number)=>Math.floor(at/DAY_MS);
const signature=(options:readonly Pick<PlanOption,"action"|"intention">[])=>options.map(o=>o.intention+"/"+o.action).sort().join("|");
export const planDue=(at:number)=>Math.min(at+replyWindow,nextVirtualMidnight(at));
const prefix=(actor:string,d:number)=>`think-${actor}-${d}-`;
const find=(m:LocalMind,id:string)=>Object.values(m.intentions).find(i=>i.id===id);
const willing=(m:LocalMind,o:PlanOption,at:number)=>{
  const i=find(m,o.intention);
  return i&&i.basis===o.basis&&i.goal===o.goal&&i.until>at&&["considering","waiting","travelling","doing"].includes(i.status);
};
const activeStep=(p:Person,o:PlanOption)=>p.active.find(r=>!r.route&&r.intention===o.intention&&r.id===o.action);
// An already-running first step is not interrupted. Preview possible follow-ups
// without that one occupying run; no effects or resources are projected.
const afterRun=(w:ActionWorld,serial:number):ActionWorld=>({...w,person:{...w.person,active:w.person.active.filter(r=>r.serial!==serial)}});

/** Capture only choices the actor's real life wake put on its original decision list. */
export function openLocalPlan(ctx:SimulationContext,w:ActionWorld,m:LocalMind,candidates:readonly LifeCandidate[],config:InteractionOptions){
  if(!config.rSeriesPlanning||m.planning?.active||candidates.length<2||w.person.opportunities.length)return;
  const today=day(w.now), used=m.planning?.day===today?m.planning.offered:[];
  if(used.length>=2)return;
  const here=location(w.person);
  if(!here)return;
  const running=w.person.active.find(r=>!r.route&&candidates.some(c=>c.intention===r.intention&&c.action===r.id));
  const after=running?afterRun(w,running.serial):w;
  const byAction=new Map<string,LifeCandidate>();
  for(const c of candidates){
    const i=find(m,c.intention);
    const already=running&&running.intention===c.intention&&running.id===c.action;
    if(!already&&i?.status!=="considering"&&i?.status!=="waiting")continue;
    if((already||localPlanOption(after,c.action))&&(!byAction.has(c.action)||byAction.get(c.action)!.score<c.score))byAction.set(c.action,c);
  }
  const ranked=[...byAction.values()].sort((a,b)=>b.score-a.score);
  const plausible=ranked.filter(c=>c.score>=ranked[0]!.score-12||c.intention===running?.intention&&c.action===running.id).slice(0,maxOptions);
  if(plausible.length<2||!plausible.some(c=>{const i=find(m,c.intention)!;return i.basis||i.goal;}))return;
  const s=stateOf(ctx);
  if(!s.timeline)return;
  const plans=s.plans??={};
  if(used.some(key=>plans[key]!.until>w.now&&["running","ready"].includes(s.jobs[key]!.status)))return;
  const story=ctx.getAttribute(STORY) as StoryState;
  const own=story.observations.filter(o=>o.observer===w.actor&&o.at<=w.now);
  const items=new Map<string,Frame["evidence"][number]>();
  const options=plausible.flatMap((c,i)=>{
    const intent=find(m,c.intention)!;
    let ref:string|null=null;
    if(intent.basis){
      const at=own.findIndex(o=>o.id===intent.basis);
      const o=own[at];
      const memory=s.memories[w.actor]!.find(m=>m.source==="claim"&&m.original==="k-"+at);
      if(!o||o.channel==="witnessed"||protectedObservation(story,o)||!memory)return [];
      ref=memory.ref;
      items.set(ref,evidence(memory,true));
    }
    return [{id:"a-"+(i+1),action:c.action,intention:c.intention,basis:intent.basis,goal:intent.goal,ref}];
  });
  if(options.length<2||!options.some(o=>o.ref||o.goal)||used.some(id=>signature(plans[id]!.options)===signature(options)))return;
  const current=running&&options.find(o=>o.intention===running.intention&&o.action===running.id);
  if(running&&(!current||!options.some(o=>o.intention!==current.intention)))return;
  const id=prefix(w.actor,today)+(used.length+1);
  if(Object.hasOwn(plans,id))throw Error("不能重开同一计划机会");
  const f:PlanFrame={actor:w.actor,at:w.now,until:planDue(w.now),place:here,options,
    anchor:current&&running?{id:current.id,serial:running.serial}:null,
    frame:{profile:profile(w.config,config,ctx,s,w.actor),recent:[],evidence:[...items.values()],
      dossier:freezeDossier(w.config,config,ctx,s,w.actor,id)}};
  m.planning={day:today,offered:[...used,id]};
  plans[id]=f;
  s.jobs[id]=newJob(id,id,w.actor,"planning",f.at,f.until);
  ctx.note(planOfferNote,{id,fingerprint:materialFingerprint(f)});
  storeState(ctx,s);
}

export function planChoice(raw:Json,options:readonly Pick<PlanOption,"id"|"intention">[],anchor?:string|null):string[]{
  const {steps}=row(raw,"steps","本人可撤回的计划");
  if(!Array.isArray(steps)||steps.length>2||steps.some(i=>typeof i!=="string")||
    new Set(steps).size!==steps.length)throw Error("计划只可选零到两步");
  const selected=steps.map(id=>options.find(o=>o.id===id));
  if(selected.some(o=>!o)||selected.length===2&&selected[0]!.intention===selected[1]!.intention)
    throw Error("计划的两步必须来自不同的已登记本人意愿");
  if(anchor&&steps.length&&(steps.length!==2||steps[0]!==anchor))throw Error("已有动作必须先实际完成");
  return steps as string[];
}

type Read=Pick<SimulationContext,"nowMs"|"getAttribute">;
function readWorld(life:LifeConfig,ctx:Read,actor:string):ActionWorld{
  return {config:life,actor,now:ctx.nowMs,person:lifeActor(ctx,actor),env:lifeEnvironment(ctx),
    peerPlace:id=>lifePeerPlace(life,ctx,id),fact(){throw Error("计划预检不可写行动");},resource(){throw Error("计划预检不可消耗资源");}};
}

export function selectablePlanOptions(life:LifeConfig,read:Read,f:PlanFrame){
  if(read.nowMs>=f.until)return [];
  const w=readWorld(life,read,f.actor), m=localMind(read,f.actor), story=read.getAttribute(STORY) as StoryState;
  if(location(w.person)!==f.place||m.planning?.active)return [];
  const anchor=f.anchor&&f.options.find(o=>o.id===f.anchor!.id);
  const running=anchor&&activeStep(w.person,anchor);
  if(f.anchor&&running?.serial!==f.anchor.serial)return [];
  const after=running?afterRun(w,running.serial):w;
  const options=f.options.filter(o=>willing(m,o,w.now)&&(!o.goal||Object.hasOwn(story.active,o.goal)&&story.active[o.goal]!.status!=="paused")&&
    (o===anchor||o.intention!==anchor?.intention&&localPlanOption(after,o.action)));
  return anchor&&!options.includes(anchor)?[]:options;
}

export function settleLocalPlan(life:LifeConfig,ctx:SimulationContext,s:InteractionState,j:Job,raw:Json){
  const f=s.plans![j.owner]!, m=localMind(ctx,f.actor), w=readWorld(life,ctx,f.actor);
  const ids=planChoice(raw,f.options.filter(o=>!o.ref||j.refs.includes(o.ref)),f.anchor?.id);
  const steps=ids.map(id=>f.options.find(o=>o.id===id)!);
  const first=steps[0], already=first&&activeStep(w.person,first);
  const live=selectablePlanOptions(life,ctx,f);
  const accepted=steps.length>0&&steps.every(o=>live.includes(o))&&Boolean(already?steps.length>1:localPlanOption(w,first!.action));
  f.result={at:ctx.nowMs,steps:ids,status:accepted?"accepted":steps.length?"stale":"no_candidate"};
  ctx.note(planResultNote,json({id:j.id,actor:f.actor,result:f.result}));
  if(accepted){
    m.planning!.active={id:j.id,step:0,serial:null};
    if(already){
      m.planning!.active!.serial=already.serial;
      ctx.note(planTraceNote,{id:j.id,actor:f.actor,step:0,state:"already",serial:already.serial});
    }
    ctx.setAttribute(localMindKey(f.actor),json(m));
  }
}

function active(ctx:SimulationContext,m:LocalMind){
  const run=m.planning?.active;
  if(!run)return;
  const f=stateOf(ctx).plans![run.id]!, result=f.result!;
  const option=f.options.find(o=>o.id===result.steps[run.step])!;
  return {run,f,result,option};
}

export function planOutcomes(ctx:SimulationContext,m:LocalMind,facts:readonly Fact[]){
  const started=active(ctx,m);
  if(!started)return;
  const {run,result,option}=started;
  const trace=(state:string,serial:number|null)=>ctx.note(planTraceNote,{id:run.id,actor:m.actor,step:run.step,state,serial});
  const close=()=>{delete m.planning!.active;};
  if(ctx.nowMs>=result.at+applyWindow){trace("expired",run.serial);close();return;}
  for(const fact of facts){
    const own=run.observed?fact.intention===undefined&&!fact.origin&&!fact.counterpart:fact.intention===option.intention;
    if(fact.action!==option.action||!own||fact.actor!==m.actor)continue;
    if(fact.phase==="start"&&run.serial===null){run.serial=fact.serial;trace("started",run.serial);}
    else if(fact.serial===run.serial){
      if(fact.phase==="complete"){
        trace("completed",run.serial);
        run.serial=null;delete run.observed;run.step++;
        if(run.step===result.steps.length)close();
        return;
      }
      if(fact.phase==="interrupt"||fact.phase==="abandon"||fact.phase==="fail"){
        trace("interrupted",run.serial);close();return;
      }
    }
  }
}

export function planPreference(ctx:SimulationContext,w:ActionWorld,m:LocalMind,candidates:readonly LifeCandidate[]):LifePreference|undefined {
  const pending=active(ctx,m);
  if(!pending||pending.run.serial!==null)return;
  const {run,option}=pending;
  if(!willing(m,option,w.now)||location(w.person)!==pending.f.place){
    ctx.note(planTraceNote,{id:run.id,actor:w.actor,step:run.step,state:"changed",serial:null});
    delete m.planning!.active;return;
  }
  if(!localPlanOption(w,option.action)||!candidates.some(c=>c.action===option.action&&c.intention===option.intention))return;
  return {action:option.action,source:"r3-intent:"+option.intention,delta,intentionCeiling:intentionChoiceCeiling,
    compared:r=>{
      ctx.note("r-series.plan-compared",json({id:run.id,actor:w.actor,step:run.step,action:option.action,...r}));
      // If the actor independently starts the same activity, count the
      // original result, but keep the comparison showing no plan influence.
      if(r.without.action===option.action&&r.selected.action===option.action&&r.selected.source===r.without.source&&
          r.selected.source.startsWith("autonomy:")){
        run.serial=r.serial;run.observed=true;
        ctx.note(planTraceNote,{id:run.id,actor:w.actor,step:run.step,state:"observed",serial:run.serial});
      }
    }};
}

export function assertPlanExecution(snapshot:EngineSnapshot,s:InteractionState,life:LifeConfig){
  const state=new Map<string,ActivePlan>(), offered=new Map<string,string[]>(), acts=new Map<string,Fact>();
  const dayOfLastOffer=new Map<string,number>();
  const unchanged=new Map<string,number>();
  const relevant=new Set<string>();
  for(const h of snapshot.journal)if(h.kind==="note"&&h.id===planTraceNote){
    const n=h.payload as {actor:string;serial:number|null};
    if(n.serial!==null)relevant.add(n.actor+"/"+n.serial);
  }
  const fail=()=>{throw Error("计划存档没有对应本人行动或原计划回执");};
  for(const h of snapshot.journal)if(h.kind==="note"){
    if(h.id==="life.action"){
      const a=h.payload as Fact;
      const key=a.actor+"/"+a.serial;
      if(relevant.has(key))acts.set(key+"/"+a.phase,a);
    }else if(h.id===planOfferNote){
      const n=h.payload as {id:string}, f=s.plans?.[n.id];
      if(!f)fail();
      const key=f!.actor+":"+day(f!.at);
      offered.set(key,[...offered.get(key)??[],n.id]);
      dayOfLastOffer.set(f!.actor,day(f!.at));
    }else if(h.id===planResultNote){
      const n=h.payload as {actor:string;id:string;result:PlanResult};
      if(n.result.status==="accepted"){
        if(state.has(n.actor))fail();
        state.set(n.actor,{id:n.id,step:0,serial:null});
      }
    }else if(h.id==="r-series.plan-compared"){
      const n=h.payload as {id:string;actor:string;step:number;action:string;serial:number;
        without:{action:string;source:string};selected:{action:string;source:string}};
      if(n.without?.action===n.action&&n.selected?.action===n.action&&n.without.source===n.selected.source&&
        n.selected.source.startsWith("autonomy:"))unchanged.set(n.id+"/"+n.step,n.serial);
    }else if(h.id===planTraceNote){
      const n=h.payload as {id:string;actor:string;step:number;state:string;serial:number|null}, running=state.get(n.actor);
      const f=s.plans?.[n.id], o=f?.options.find(o=>o.id===f.result?.steps[n.step]);
      if(!running||running.id!==n.id||running.step!==n.step||!o||!f||f.actor!==n.actor)fail();
      const a=acts.get(n.actor+"/"+n.serial+"/"+(n.state==="completed"?"complete":"start"));
      const fromProgram=n.state==="observed"||running!.observed;
      if(["started","already","observed","completed"].includes(n.state)&&(!a||a.action!==o!.action||
        (fromProgram?a.intention!==undefined||a.origin||a.counterpart:a.intention!==o!.intention)))fail();
      if(n.state==="observed"&&unchanged.get(n.id+"/"+n.step)!==n.serial)fail();
      if(n.state==="already"&&(n.step!==0||f!.anchor?.serial!==n.serial))fail();
      if(n.state==="started"||n.state==="already"||n.state==="observed"){
        if(running!.serial!==null||n.serial===null)fail();
        running!.serial=n.serial;
        if(n.state==="observed")running!.observed=true;
      }else if(n.state==="completed"){
        if(n.serial===null||n.serial!==running!.serial)fail();
        if(++running!.step===f!.result!.steps.length)state.delete(n.actor);
        else {running!.serial=null;delete running!.observed;}
      }else if(["changed","expired","interrupted"].includes(n.state)&&n.serial===running!.serial)state.delete(n.actor);
      else fail();
    }
  }
  for(const actor of Object.keys(life.actors)){
    const m=snapshot.world.attributes[localMindKey(actor)] as LocalMind, p=m.planning;
    if(p?.day!==dayOfLastOffer.get(actor)||!sameJson(json(state.get(actor)??null),json(p?.active??null))||
      p&&(!sameJson(json(offered.get(actor+":"+p.day)??[]),json(p.offered))||p.offered.length>2))fail();
  }
}
