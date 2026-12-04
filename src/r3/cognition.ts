import { json } from "../core/json.ts";
import type { SimulationContext } from "../core/registry.ts";
import type { ActionWorld } from "../life/actions.ts";
import { location } from "../life/places.ts";
import { evaluateLived } from "../interaction/appraisal.ts";
import { stateOf } from "../interaction/state.ts";
import { HOUR, MINUTE } from "../life/types.ts";
import type { Fact } from "../life/types.ts";
import type { StoryState } from "../story/types.ts";
import { concernRules, methods, motiveNeed, parameters as p, resolutionTags, studyApproach } from "./config.ts";
import type { R3Config } from "./config.ts";
import { terminal } from "./types.ts";
import type { Concern, Intention, Mind, Motive, Skill, Stage } from "./types.ts";

export const mindKey = (actor:string) => "r3.mind." + actor;
export const mindOf = (ctx:Pick<SimulationContext,"getAttribute">,actor:string) => ctx.getAttribute(mindKey(actor)) as Mind;
export const saveMind = (ctx:SimulationContext,m:Mind) => ctx.setAttribute(mindKey(m.actor),json(m));
export const clamp = (n:number,low=0,high=100) => Math.min(high,Math.max(low,n));
export const initialMind = (actor:string):Mind => ({
  version:1, actor, at:null, nextId:0, needs:{...p.baseline}, drivers:{company:"开局基准",variety:"开局基准",strain:"开局基准"},
  concerns:{}, focus:null, focusAt:0, background:[], acknowledged:0, cursor:0, appraisal:null,
  intentions:{}, skills:{}, relations:{}, study:{}, contact:{}, nearby:[], model:null,
});

/** Travel, conversation or a future R4 retrieval may cue an already known concern.
 * This raises attention in the next ordinary decision, never repeats appraisal. */
export function cueKnownConcern(ctx:SimulationContext,actor:string,ref:string,source:string):boolean {
  const m=mindOf(ctx,actor);
  const concern=m.concerns[ref];
  if(!concern||concern.state==="resolved"||ctx.nowMs-concern.at>=p.lifetime.concern*MINUTE) return false;
  concern.cue={at:ctx.nowMs,source};
  saveMind(ctx,m);
  ctx.note("r3.attention-cue",{actor,ref,source});
  return true;
}

export function transition(ctx:SimulationContext,i:Intention,stage:Stage,reason:string) {
  if (i.stage===stage && i.reason===reason) return;
  const from=i.stage;
  i.stage=stage; i.updated=ctx.nowMs; i.reason=reason;
  ctx.note("r3.intention",{id:i.id,actor:i.owner,motive:i.motive,target:i.target,evidence:i.evidence,from,to:stage,reason});
}

export function propose(ctx:SimulationContext,m:Mind,motive:Motive,goal:string,strength:number,
  actions:string[], o:{target?:string; concern?:Concern; skill?:string; evidence?:string; resistance?:number; sequence?:boolean}={}): Intention | null {
  const target=o.target??null;
  const existing=Object.values(m.intentions).filter(i=>i.motive===motive&&i.target===target&&i.skill===(o.skill??null)&&
    i.sequence===(o.sequence??!!o.skill)).at(-1);
  if (existing && !terminal.has(existing.stage)) {
    if (!["committed","executing"].includes(existing.stage)) {
      existing.strength=clamp(strength); existing.reservation=clamp(o.resistance??0);
      if (!existing.chain && existing.cursor===0) { existing.actions=actions;existing.goal=goal; }
      if (o.concern && o.concern.ref!==existing.evidence) { existing.evidence=o.concern.ref; existing.concern=o.concern.ref; }
    }
    return existing;
  }
  if (existing && ctx.nowMs < existing.next || strength < p.thresholds[motive] || Object.keys(m.intentions).length>=p.limits.intentions) return null;
  const id = `r3-${m.actor}-${++m.nextId}`;
  const i:Intention = {id,owner:m.actor,motive,goal,evidence:o.concern?.ref??o.evidence??null,
    need:motiveNeed[motive],target,concern:o.concern?.ref??null,actions,strength:clamp(strength),reservation:clamp(o.resistance??0),
    created:ctx.nowMs,until:ctx.nowMs+(target==="player"?p.lifetime.share:target?p.lifetime.social:p.lifetime.local)*MINUTE,
    updated:ctx.nowMs,next:ctx.nowMs,stage:"considering",reason:"有尚未解决的动机",cursor:0,skill:o.skill??null,
    sequence:o.sequence??!!o.skill,chain:null,started:null};
  m.intentions[id]=i;
  ctx.note("r3.intention",{id,actor:m.actor,motive,target,evidence:i.evidence,from:null,to:i.stage,reason:i.reason});
  return i;
}

export function perceptions(ctx:SimulationContext,m:Mind,w:ActionWorld, story:StoryState, rules:R3Config, facts:readonly Fact[]) {
  const here=location(w.person);
  const nearby=here ? Object.keys(w.config.actors).filter(other=>other!==w.actor && w.peerPlace(other)===here) : [];
  if (m.nearby.join()!==nearby.join() && nearby.length)
    ctx.note("r3.perception",{actor:w.actor,place:here,present:nearby});
  const last=m.at??w.now;
  const dt=(w.now-last)/HOUR;
  if (rules.has("needs") && dt>0) {
    const elapsed=[...facts.filter(f=>f.phase==="complete").map(f=>f.action),...w.person.active.map(r=>r.id)];
    const working=elapsed.some(id=>w.config.actions[id]!.channels.includes("attention") && id!==w.config.waitAction);
    const sleeping=elapsed.some(id=>w.config.actions[id]!.tags?.includes("sleep"));
    if(!sleeping){
      m.needs.company=clamp(m.needs.company + (100-m.needs.company) *
        (1-Math.exp(-dt*(m.nearby.length?p.hours.aroundOthers:p.hours.lonely)*(.67+(w.person.traits.social??45)/100)/65)));
      m.needs.variety=clamp(m.needs.variety + dt*p.hours.variety);
    }
    m.needs.strain=clamp(m.needs.strain + dt*(sleeping?p.hours.sleep:working?p.hours.working:p.hours.idle));
    m.drivers={company:sleeping?"睡眠时不积累":m.nearby.length?"有人在场，不等于有过交流":"独处持续",
      variety:sleeping?"睡眠时不积累":"可自由支配的时间与新鲜感",strain:sleeping?"睡眠中":working?"注意力负荷":"普通日常"};
  }
  const opening=m.at===null;
  m.at=w.now;
  m.nearby=nearby;
  for (const o of story.observations) {
    if(o.order<m.cursor || o.observer!==w.actor || o.at>w.now) continue;
    const resolved=resolutionTags[o.tag];
    if (resolved && rules.has("attention")) {
      for (const c of Object.values(m.concerns)) if(c.motive===resolved) c.state="resolved";
    }
    const spec=concernRules[o.tag];
    if(!spec || (!rules.has("attention")&&!rules.has("needs"))) continue;
    // Opening memories establish burdens, but never replay the original pain.
    const evaluation=evaluateLived({actor:w.actor,event:o.id,timeline:stateOf(ctx).timeline,at:o.at},
      {magnitude:spec.strength,valence:-1},{sensitive:w.person.traits.approval??48,selfReliant:w.person.traits.resolve??50,
        goalRelevance:spec.motive==="study"?((w.person.traits.responsible??50)-50)*.26:0});
    const value=evaluation.importance;
    const c:Concern={ref:o.id,tag:o.tag,label:spec.label,at:o.at,strength:value,peer:spec.other??null,
      motive:spec.motive,state:"latent",activated:null};
    if (rules.has("attention")) m.concerns[o.id]=c;
    m.appraisal={evidence:o.id,value:-value,motive:spec.motive,at:w.now};
    ctx.note("r3.appraisal",{...evaluation,evidence:o.id,tag:o.tag,value:evaluation.desirability,motive:spec.motive,opening:opening&&o.at<last});
    if (rules.has("needs") && o.at>=last) {
      const axis=motiveNeed[spec.motive]??"strain";
      m.needs[axis]=clamp(m.needs[axis]+value*.14); m.drivers[axis]=spec.label;
    }
  }
  m.cursor=story.nextObservation;
  if (!rules.has("attention")) return;
  const previous=m.focus;
  const ranked=Object.values(m.concerns).map(c=>{
    const hours=Math.max(0,(w.now-c.at)/HOUR);
    const personReminder=c.peer!==null && nearby.includes(c.peer)?32:0;
    const quiet=here && !nearby.length && (w.person.active.length===0 ||
      w.person.active.every(r=>!r.plan && r.id!==w.config.travelAction && !w.config.actions[r.id]!.tags?.includes("sleep")));
    const focusInertia=c.ref===previous?Math.max(-16,12-(w.now-m.focusAt)/HOUR*1.35):0;
    const cue=c.cue&&w.now-c.cue.at<p.attentionCue.validMinutes*MINUTE?p.attentionCue.bonus:0;
    return {c,score:c.strength - hours/9 + personReminder + (quiet?8:0) +
      (motiveNeed[c.motive]?m.needs[motiveNeed[c.motive]!] *.16:0) + focusInertia+cue};
  }).filter(({c})=>c.state!=="resolved" && w.now-c.at < p.lifetime.concern*MINUTE)
    .sort((a,b)=>b.score-a.score || b.c.at-a.c.at || a.c.ref.localeCompare(b.c.ref)).slice(0,p.limits.concerns);
  m.concerns=Object.fromEntries(ranked.map(({c})=>[c.ref,c]));
  m.focus=ranked[0] && ranked[0].score>=49 ? ranked[0].c.ref : null;
  m.background=ranked.filter(({c})=>c.ref!==m.focus).map(({c})=>c.ref);
  for(const c of Object.values(m.concerns)) c.state=c.ref===m.focus?"active":"latent";
  if(previous!==m.focus){
    m.focusAt=w.now;
    if (m.focus) m.concerns[m.focus]!.activated=w.now;
    ctx.note("r3.focus",{actor:w.actor,previous,current:m.focus,place:here,present:nearby});
  }
}

function learned(ctx:SimulationContext,m:Mind,id:string,source:Skill["source"],evidence:string) {
  if(m.skills[id]) return m.skills[id]!;
  const item:Skill={id,source,evidence,attempts:0,successes:0,failures:0,consecutiveFailures:0,last:ctx.nowMs,
    result:"尚未确认实际效果",familiar:0,stage:"known",trial:null,measured:null};
  m.skills[id]=item;
  ctx.note("r3.skill",{actor:m.actor,id,source,evidence,phase:"learned"});
  return item;
}

export function discover(ctx:SimulationContext,m:Mind,w:ActionWorld,story:StoryState) {
  const guidance=story.observations.find(o=>o.observer===w.actor && o.tag==="budget-plan");
  if(guidance) learned(ctx,m,"cook-from-pantry","guidance",guidance.id);
  for(const other of m.nearby){
    const active=(ctx.getAttribute("life.person."+other) as ActionWorld["person"]).active;
    for(const a of active){
      const method=methods.find(k=>k.actions[0]===a.id);
      if(method) learned(ctx,m,method.id,"observation",`visible-${other}-${a.serial}`);
    }
  }
  const budget=Object.values(m.concerns).find(c=>c.motive==="economize");
  if(budget && (w.person.traits.budget??0)>=58) learned(ctx,m,"cook-from-pantry","reflection",budget.ref);
}

export function consequences(ctx:SimulationContext,m:Mind,w:ActionWorld,facts:readonly Fact[],rules:R3Config) {
  for(const fact of facts) {
    if(rules.has("attention")&&fact.phase==="complete"){
      const approach=studyApproach(fact.action);
      if(approach){
        const old=m.study[approach];
        const repeated=old && w.now-old.at<p.education.evidenceDays*24*HOUR ? old.repetitions:0;
        m.study[approach]={action:fact.action,at:w.now,serial:fact.serial,repetitions:Math.min(repeated+1,p.education.maxRepetitions)};
        ctx.note("r3.study-experience",{actor:w.actor,approach,...m.study[approach]});
      }
    }
    if(rules.has("needs") && fact.phase==="complete"){
      const def=w.config.actions[fact.action]!;
      const relief=(def.phases??[]).reduce((sum,phase)=>sum+(phase.mood?.joy??0),0);
      if(relief>0){
        const interest=def.auto?.trait;
        m.needs.variety=clamp(m.needs.variety-relief*(interest ? .6+(w.person.traits[interest]??35)/70 : .75));
        m.drivers.variety=def.label+"完成后的体验";
      }
      if(def.tags?.includes("sleep") || fact.action==="rest"){
        m.needs.strain=clamp(m.needs.strain-(fact.action==="rest"?34:48));
        m.drivers.strain=def.label+"后缓解";
      }
    }
    const ref=`activity-${w.actor}-${fact.serial}`;
    const i=fact.intention && m.intentions[fact.intention];
    const method=rules.has("skills") && methods.find(k=>k.actions[0]===fact.action);
    if(method && fact.phase==="complete") learned(ctx,m,method.id,"experience",ref);
    if(!i || terminal.has(i.stage)) continue;
    const skill=i.skill?m.skills[i.skill]:undefined;
    if(fact.phase==="start" || fact.phase==="resume"){
      if (i.started===null && skill) {
        skill.attempts++; skill.stage=skill.successes>=5?"fluent":skill.successes>=2?"mastered":"tried";
        const method=methods.find(k=>k.id===i.skill);
        if (method) skill.trial={before:w.person.attributes[method.metric]??0,expectedGain:method.expectedGain};
      }
      i.started=fact.serial;
      transition(ctx,i,"executing","原行动系统已经开始");
    }else if(fact.phase==="interrupt"){
      i.next=w.now+p.pause.wait*MINUTE;
      transition(ctx,i,"interrupted",fact.reason??"行动被中断");
    }else if(fact.phase==="complete"){
      i.cursor++;
      if(i.sequence && i.cursor<i.actions.length){
        transition(ctx,i,"committed","前一步实际完成，下一步还须可行");
      }else{
        const method=i.skill?methods.find(k=>k.id===i.skill):undefined;
        const measured=method&&skill?.trial?(w.person.attributes[method.metric]??0)-skill.trial.before:null;
        const pass=!method || measured!==null && measured>=method.expectedGain;
        i.next=w.now+(i.motive==="seek-help"?p.pause.help:p.pause.localDone)*MINUTE;
        transition(ctx,i,pass?"completed":"failed",pass?"完成并达到预期":"完成动作但没有达到预期");
        if(skill) skillResult(ctx,m,skill,pass,ref,measured);
      }
    }else if(fact.phase==="fail" || fact.phase==="abandon"){
      i.next=w.now+p.pause.localDone*MINUTE;
      transition(ctx,i,"failed",fact.reason??"行动失败");
      if(skill) skillResult(ctx,m,skill,false,ref,null);
    }
  }
}

function skillResult(ctx:SimulationContext,m:Mind,s:Skill,success:boolean,ref:string,measured:number|null){
  if(success){s.successes++;s.consecutiveFailures=0;}else{s.failures++;s.consecutiveFailures++;}
  s.familiar=clamp(s.successes*18-s.failures*10);
  s.last=ctx.nowMs; s.result=ref;
  const expected=s.trial?.expectedGain??null;
  s.trial=null;s.measured=measured;
  s.stage=s.consecutiveFailures>=3?"retired":s.successes>=5?"fluent":s.successes>=2?"mastered":"tried";
  ctx.note("r3.skill",{actor:m.actor,id:s.id,phase:success?"success":"failure",evidence:ref,familiar:s.familiar,expected,measured});
}
