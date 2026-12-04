import { json, sameJson } from "../core/json.ts";
import type { SimulationEngine } from "../core/engine.ts";
import type { EngineSnapshot } from "../core/world.ts";
import type { SimulationContext, SimulationRegistry } from "../core/registry.ts";
import { townCards } from "../content/town/cast.ts";
import { stateOf, storeState } from "../interaction/state.ts";
import type { InteractionState, Intent } from "../interaction/types.ts";
import type { ActionWorld } from "../life/actions.ts";
import { baseline } from "../life/attributes.ts";
import type { LifeCandidate } from "../life/decision.ts";
import { conditions, inInterval, location } from "../life/places.ts";
import { reconsiderLife } from "../life/runtime.ts";
import type { LifePlanning } from "../life/runtime.ts";
import { HOUR, MINUTE } from "../life/types.ts";
import type { Fact, LifeConfig } from "../life/types.ts";
import { STORY } from "../story/runtime.ts";
import type { StoryHooks } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { clamp, consequences, discover, initialMind, mindKey, mindOf, perceptions, propose, saveMind, transition } from "./cognition.ts";
import { methods, parameters as p, studyApproach } from "./config.ts";
import type { R3Config } from "./config.ts";
import { actOnInvitations, hasLiveInvitation, maybeInvite, socialIntentions, socialResults } from "./social.ts";
import { terminal } from "./types.ts";
import type { CognitiveCandidate, CognitiveTicket, Mind, Motive } from "./types.ts";

const RECOGNIZE="r3.cognitive-result";
const hereAndNow=(ctx:SimulationContext)=>ctx.getAttribute(STORY) as StoryState;
const focusOf=(m:Mind)=>m.focus?m.concerns[m.focus]:undefined;
const components = { rest:"靠在沙发上缓一缓",homework:"在书桌前整理作业","library-study":"到图书馆补笔记",
  "library-read":"在图书馆读一会儿",read:"在有书的地方自己读一会儿",sketch:"有速写本时画几笔" } as const;

function localIdeas(ctx:SimulationContext,m:Mind,w:ActionWorld,rules:R3Config) {
  const a=w.person.attributes, t=w.person.traits;
  const focus=focusOf(m);
  const model=m.model && m.model.applyUntil>w.now && m.model.candidate.ref===m.focus ? m.model.candidate:null;
  const modelWeight=model?.strength==="strong"?23:model?.strength==="moderate"?13:6;
  const plus=(kind:Motive)=>model?.motive===kind?modelWeight:0;
  const energy=a.energy??50, study=a.study_credit??0;
  const responsibility=t.responsible??50;
  const leisure=Object.entries(w.config.actions)
    .filter(([id,def])=>def.auto?.trait && (t[def.auto.trait]??0)>=53 &&
      (["hobby","sketch","detective","fitness","stroll","music","screen"].includes(def.auto.trait)) &&
      id!==w.config.travelAction && !def.purchase && !def.auto?.need && !def.present && !def.phases?.some(phase=>
        Object.values(phase.resources??{}).some(n=>n<0)))
    .filter(([,def])=>!def.auto?.window || inInterval(w.now,def.auto.window))
    .sort(([,x],[,y])=>(t[y.auto!.trait!]??0)-(t[x.auto!.trait!]??0)).slice(0,4).map(([id])=>id);
  const stress=Math.max(0,47-(w.person.mood.immediate.ease??50));
  const ordinary=baseline(w.config.attributes,w.person);
  const backgroundStress=Math.max(0,48-(ordinary.ease??50))*.23 +
    Math.max(0,40-(w.person.mood.lasting.ease??50))*.16;
  const setback=Object.values(m.concerns).find(c=>c.tag==="study-setback" && c.state!=="resolved" &&
    w.now-c.at<p.education.presentHours*HOUR);
  const expectation=(approach:keyof Mind["study"])=>{
    const evidence=m.study[approach];
    return evidence && w.now-evidence.at<p.education.evidenceDays*24*HOUR ?
      (.55+.15*evidence.repetitions)*(1-(w.now-evidence.at)/(p.education.evidenceDays*24*HOUR)):0;
  };
  const independent=setback?expectation("independent"):0;
  const guided=setback?expectation("guided"):0;
  if(rules.has("intentions")){
    propose(ctx,m,"rest","先歇一会儿",m.needs.strain + Math.max(0,52-energy)*.68+plus("rest")+backgroundStress,["rest"],{resistance:responsibility*.12});
    propose(ctx,m,"study","跟上功课",Math.max(0,64-(a.knowledge??70))*.9 + responsibility*.27 +
      (focus?.motive==="study"?22:0)+plus("study")-Math.min(16,study*.7)+
      (setback ? independent*p.education.ownEvidence+((t.resolve??50)-50)*.42 : 0),["homework"],
      {resistance:Math.max(0,58-energy)*.8,...(setback||focus?.motive==="study"?{concern:setback??focus!}:{})});
    const academicConcern=Object.values(m.concerns).filter(c=>c.motive==="study").sort((x,y)=>y.at-x.at)[0];
    if(academicConcern && w.config.actions.tutoring && w.person.statuses["class-time"]===undefined){
      const behind=Math.max(0,70-(a.knowledge??70));
      const strength=academicConcern.strength*.52+behind*1.18 + Math.max(0,48-(ordinary.ease??50))*.45+
        responsibility*.24+(focus?.ref===academicConcern.ref?4:0)-Math.min(10,study*.26) +
        (setback?guided*p.education.guidedEvidence:0);
      propose(ctx,m,"seek-help","问问老师最近没补上的课程",strength,["tutoring"],
        {concern:academicConcern,resistance:(t.resolve??50)*.33+stress*.26+Math.max(0,47-energy)-
          (setback?guided*14:0)});
    }
    if(leisure.length) propose(ctx,m,"explore","做一点自己感兴趣的事",m.needs.variety *.9 +
      (focus?.motive==="explore"?14:0)+plus("explore"),leisure,{resistance: Math.max(0,52-energy)*.8+stress*.2});
    if(model?.steps?.length && focus && (model.motive==="study"||model.motive==="rest"||model.motive==="explore")){
      const strength=32+modelWeight+(model.motive==="study"?responsibility*.21:m.needs.strain*.17);
      propose(ctx,m,model.motive,"考虑一种新的做法",strength,model.steps,{concern:focus,sequence:true,
        resistance:Math.max(0,52-energy)*.7});
    }
    if(model?.motive==="defer" && focus){
      for(const i of Object.values(m.intentions).filter(i=>i.concern===focus.ref && !terminal.has(i.stage) && !i.chain &&
        i.stage!=="executing")){
        i.next=Math.max(i.next,m.model!.applyUntil);
        transition(ctx,i,"shelved","本次认知候选认为先不处理");
      }
    }
  }
  if(rules.has("skills")){
    for(const method of methods){
      const skill=m.skills[method.id];
      if(!skill || skill.stage==="retired" || !method.ready(a,w.person.resources)) continue;
      const drive=method.motive==="economize" ? 32+Math.max(0,220-(w.person.resources.cny??220))*.13 :
        method.motive==="rest" ? m.needs.strain*.8 : Math.max(0,65-(a.knowledge??70))*1.1+responsibility*.19;
      propose(ctx,m,method.motive,method.label,drive,method.actions.slice(),
        {skill:method.id,evidence:skill.evidence,resistance:method.motive==="rest"?0:Math.max(0,45-energy)*.65});
    }
  }
  if(rules.has("social") && rules.has("intentions") && w.config.actors[w.actor]?.role==="protagonist"){
    const interaction=stateOf(ctx);
    if (focus && interaction.timeline && (interaction.trust[w.actor]??w.person.traits.trust??0) >= 11 &&
        w.now-(interaction.lastInitiated[w.actor]??-Infinity)>6*60*MINUTE){
      const strength=m.needs.company*.61+focus.strength*.42+stress*.19+plus("share")+backgroundStress-
        (t.resolve??50)*.19;
      propose(ctx,m,"share","想和神明聊聊这件事",strength,[],{target:"player",concern:focus,resistance:stress*.19});
    }
  }
}

export function playerIntent(life:LifeConfig, ctx:SimulationContext, s:InteractionState, actor:string, knownMind?:Mind):Intent|null {
  const m=knownMind??mindOf(ctx,actor);
  const person=ctx.getAttribute("life.person."+actor) as ActionWorld["person"];
  if (!person || s.lastInitiated[actor]!==undefined && ctx.nowMs-s.lastInitiated[actor]!<6*60*MINUTE ||
      (person.attributes.energy??0)<21 || inInterval(ctx.nowMs,[1310,450]) ||
      person.active.some(r=>life.actions[r.id]?.tags?.includes("sleep")||r.plan)) return null;
  const i=Object.values(m.intentions).find(i=>i.target==="player"&&!terminal.has(i.stage)&&i.until>ctx.nowMs&&
    i.concern&&m.concerns[i.concern]?.state==="active" && i.strength-i.reservation>=40 && ctx.nowMs>=i.next);
  if (!i?.concern) return null;
  return {at:s.intents[actor]?.topic===m.concerns[i.concern]!.label?s.intents[actor]!.at:ctx.nowMs,topic:m.concerns[i.concern]!.label};
}

function offers(ctx:SimulationContext,m:Mind,w:ActionWorld,rules:R3Config):LifeCandidate[] {
  const result:LifeCandidate[]=[];
  for(const [id,i] of Object.entries(m.intentions)){
    if(terminal.has(i.stage)){
      if (w.now>=i.next && w.now-i.updated>p.lifetime.archive*MINUTE) delete m.intentions[id];
      continue;
    }
    if(i.stage==="executing" || i.chain) continue;
    if(i.target==="player" && (stateOf(ctx).lastInitiated[w.actor]??-1)>=i.created){
      i.next=w.now+p.pause.localDone*MINUTE; transition(ctx,i,"completed","已交给交流入口"); continue;
    }
    if(w.now>=i.until){i.next=w.now+p.pause.shelf*MINUTE;transition(ctx,i,"expired","原动机的有效时间结束");continue;}
    if(i.concern && !m.concerns[i.concern]){
      i.next=w.now+p.pause.shelf*MINUTE;transition(ctx,i,"abandoned","原来的心事已经不再可用");continue;
    }
    if(w.now<i.next) continue;
    if(i.strength-i.reservation*.5 < p.thresholds[i.motive]-7){
      transition(ctx,i,"shelved","顾虑目前压过了动机");continue;
    }
    if(i.stage==="shelved"||i.stage==="interrupted") transition(ctx,i,"reopened","到了可重新考虑的时机");
    if(i.target) continue;
    if(w.person.active.some(r=>w.config.actions[r.id]!.tags?.includes("sleep")) || (w.person.attributes.water??100)<21 ||
      (w.person.attributes.satiety??100)<17 || (w.person.attributes.energy??100)<17) continue;
    if(i.skill && i.cursor===0 && !methods.find(k=>k.id===i.skill)?.ready(w.person.attributes,w.person.resources)) {
      transition(ctx,i,"waiting","方法的前置条件不满足"); continue;
    }
    const base=i.skill ? 23 : i.motive==="study"?20:i.motive==="seek-help"?26:15;
    const familiar=i.skill ? m.skills[i.skill]?.familiar??0:0;
    const bonus=rules.has("skills")?Math.min(p.score.maxSkillBonus,familiar*p.score.skill):0;
    for(const action of i.sequence ? i.actions.slice(i.cursor,i.cursor+1) : i.actions){
      const d=w.config.actions[action];
      if(!d || d.auto?.window && !inInterval(w.now,d.auto.window) ||
        d.auto?.minimumEnergy!==undefined && (w.person.attributes.energy??0)<d.auto.minimumEnergy) continue;
      const last=w.person.recent?.[action];
      if(d.auto?.cooldown && last!==undefined && w.now-last<d.auto.cooldown*MINUTE) continue;
      if(w.person.suspended.some(r=>r.intention===i.id)) continue;
      // An activity may be enjoyable but less attractive when it requires a trip
      // around the same time that the character is trying to save food money.
      const here=location(w.person);
      const needsTravel=here && conditions(w.config,w.env,here,d,w.now,peer=>w.peerPlace(peer)===here,action,w.actor)!==null;
      const travelConcern=i.motive==="explore" && needsTravel ?
        Math.max(0,p.score.spareCash-(w.person.resources.cny??p.score.spareCash))*.29 +
        Math.max(0,60-(w.person.attributes.energy??60))*.42 : 0;
      const model=m.model?.applyUntil && m.model.applyUntil>w.now && m.model.candidate.ref===m.focus &&
        m.model.candidate.motive===i.motive ? m.model.candidate:null;
      const modelBias=model?model.strength==="strong"?12:model.strength==="moderate"?8:4:0;
      result.push({action,source:i.skill?`r3-skill:${i.skill}:${id}`:`r3-intent:${id}`,
        score:clamp(base+(i.strength-i.reservation*.57)*p.score.intent+bonus+modelBias-travelConcern,1,p.score.maxPersonal),intention:id});
    }
  }
  return result;
}

export function makePlanning(rules:R3Config,claims?:StoryHooks["claims"]): LifePlanning {
  return (ctx,w,facts)=>{
    const m=mindOf(ctx,w.actor), story=hereAndNow(ctx);
    perceptions(ctx,m,w,story,rules,facts);
    consequences(ctx,m,w,facts,rules);
    socialResults(ctx,m,w,story,rules);
    if(rules.has("skills")) discover(ctx,m,w,story);
    localIdeas(ctx,m,w,rules);
    if(rules.has("intentions")) socialIntentions(ctx,m,w,story,rules);
    const candidates=offers(ctx,m,w,rules);
    return { candidates, after(newFacts){
      consequences(ctx,m,w,newFacts,rules);
      const chosen=w.person.decision?.candidates??[];
      for(const i of Object.values(m.intentions)){
        if(i.target||i.stage==="executing"||terminal.has(i.stage)||i.chain) continue;
        const attempted=chosen.filter(item=>item.source.split(":").at(-1)?.split("→")[0]===i.id);
        if(attempted.some(item=>item.reason==="chosen") && i.stage!=="committed")
          transition(ctx,i,"committed","准备移动，抵达后再次核验");
        else if(i.stage!=="committed"&&attempted.length&&i.stage!=="waiting"){
          i.next=w.now+p.pause.wait*MINUTE;
          transition(ctx,i,"waiting",attempted.find(c=>c.reason!=="eligible")?.reason??"有更优先的行动");
        }
      }
      if(rules.has("social")&&hasLiveInvitation(story,w.actor)) actOnInvitations(ctx,m,w,hereAndNow(ctx),claims);
      maybeInvite(ctx,m,w,()=>hereAndNow(ctx),rules,claims);
      // A person arriving can be noticed by peers already there. Do not wake
      // characters elsewhere or poll the town for available partners.
      const arrived=facts.some(f=>f.phase==="complete"&&f.action===w.config.travelAction);
      const here=location(w.person);
      if(rules.has("attention")&&rules.has("social")&&arrived&&here){
        for(const peer of m.nearby) if(w.peerPlace(peer)===here) reconsiderLife(ctx,peer,"r3-visible-arrival");
      }
      if(rules.has("social")&&rules.has("intentions")&&w.config.actors[w.actor]?.role==="protagonist"){
        const s=stateOf(ctx);
        if(s.timeline){
          const intent=playerIntent(w.config,ctx,s,w.actor,m);
          const prev=s.intents[w.actor];
          if(intent && !sameJson(json(intent),json(prev??null))) { s.intents[w.actor]=intent; storeState(ctx,s); }
          else if(!intent && prev){delete s.intents[w.actor];storeState(ctx,s);}
        }
      }
      saveMind(ctx,m);
    }};
  };
}

function valid(v:unknown,actor:string):boolean {
  const m=v as Mind;
  const number=(n:unknown)=>typeof n==="number"&&Number.isFinite(n);
  const obj=(o:unknown)=>o!==null && typeof o==="object"&&!Array.isArray(o);
  return obj(v)&&m.version===1&&m.actor===actor&&(m.at===null||number(m.at))&&number(m.nextId)&&number(m.acknowledged)&&
    number(m.cursor)&&obj(m.needs)&&Object.values(m.needs).length===3&&Object.values(m.needs).every(n=>number(n)&&n>=0&&n<=100)&&
    obj(m.concerns)&&obj(m.intentions)&&obj(m.skills)&&obj(m.relations)&&obj(m.contact)&&obj(m.drivers)&&obj(m.study)&&
    Array.isArray(m.nearby)&&Array.isArray(m.background)&&(!m.focus||Object.hasOwn(m.concerns,m.focus))&&
    Object.entries(m.intentions).every(([id,i])=>obj(i)&&i.id===id&&i.owner===actor&&Array.isArray(i.actions)&&number(i.until)&&i.until>=i.created);
}

type CognitiveReader=Pick<SimulationContext,"getAttribute"> & {nowMs:number};
export function ticket(read:CognitiveReader,actor:string):CognitiveTicket|null {
  if(!Object.hasOwn(townCards,actor)) return null;
  const m=mindOf(read,actor), current=focusOf(m);
  const s=stateOf(read as SimulationContext);
  const person=read.getAttribute("life.person."+actor) as ActionWorld["person"];
  if(!current || m.model?.candidate.ref===current.ref || !s.timeline || current.strength<48) return null;
  const profile=townCards[actor as keyof typeof townCards];
  const place=location(person);
  const observedPeer=place && current.peer && location(read.getAttribute("life.person."+current.peer) as ActionWorld["person"])===place
    ? current.peer:null;
  return {actor,at:read.nowMs,until:read.nowMs+35*MINUTE,timeline:s.timeline,
    ticket:`think-${actor}-${read.nowMs}`,persona:profile.tendencies.filter(t=>t.group!=="兴趣").map(t=>t.label+"："+t.inclination),
    setting:{place,energy:Math.floor((person.attributes.energy??50)/10)*10,focus:m.focus,
      observedPeer,actions:person.active.map(r=>r.id)},
    evidence:[{ref:current.ref,label:current.label,motive:current.motive}],
    components:Object.entries(components).filter(([action])=>current.motive==="study"||!["homework","library-study"].includes(action))
      .map(([action,label])=>({action,label}))};
}

export function decodeCandidate(raw:unknown): CognitiveCandidate {
  const x=raw as CognitiveCandidate;
  if(!x||typeof x!=="object"||Object.keys(x).some(k=>!["ref","motive","strength","reason","steps"].includes(k))||typeof x.ref!=="string"||
      !["repair","study","explore","rest","share","defer"].includes(x.motive)||
      !["low","moderate","strong"].includes(x.strength)||typeof x.reason!=="string"||!x.reason.trim()||x.reason.length>250||
      x.steps!==undefined&&(!Array.isArray(x.steps)||x.steps.length>2||new Set(x.steps).size!==x.steps.length||
        x.steps.some(id=>typeof id!=="string"||!Object.hasOwn(components,id))||
        x.steps.length>0&&!["rest","study","explore"].includes(x.motive)))
    throw Error("R3 的认知候选不符合契约");
  return x;
}
export function installR3(registry:SimulationRegistry,life:LifeConfig) {
  for(const actor of Object.keys(life.actors)) registry.registerAttribute({
    id:mindKey(actor),initial:json(initialMind(actor)),accepts:v=>valid(v,actor),
  });
  registry.registerBehavior({id:RECOGNIZE,run(ctx,raw){
    const x=raw as {ticket:CognitiveTicket;candidate:CognitiveCandidate};
    const t=x.ticket, c=decodeCandidate(x.candidate);
    if(!t || !Object.hasOwn(life.actors,t.actor)) throw Error("模型工作票的角色无效");
    const current=ticket(ctx,t.actor);
    if(!current||t.timeline!==current.timeline||ctx.nowMs>=t.until||t.at>ctx.nowMs||
      t.until!==t.at+35*MINUTE||t.ticket!==`think-${t.actor}-${t.at}`||
      !sameJson(json(current.setting),json(t.setting))||!sameJson(json(current.evidence),json(t.evidence))||
      !current.evidence.some(e=>e.ref===c.ref) || c.steps?.some(step=>!current.components.some(allowed=>allowed.action===step)) ||
      c.motive==="repair"&&current.evidence[0]?.motive!=="repair"){
      ctx.note("r3.model",{actor:t.actor,ticket:t.ticket,status:"obsolete",reason:"知情、情境或时效已经改变"});
      return;
    }
    const m=mindOf(ctx,t.actor);
    m.model={ticket:t,candidate:c,at:ctx.nowMs,applyUntil:ctx.nowMs+p.score.modelHours*60*MINUTE};
    saveMind(ctx,m);
    ctx.note("r3.model",{actor:t.actor,ticket:t.ticket,status:"accepted",candidate:json(c)});
    reconsiderLife(ctx,t.actor,"r3-cognitive-candidate");
  }});
}
export function assertR3Restore(snapshot:EngineSnapshot,life:LifeConfig) {
  const {attributes:attrs,nowMs}=snapshot.world;
  const story=attrs[STORY] as StoryState;
  const experiences=new Set(snapshot.journal.filter(r=>r.id==="life.action" && (r.payload as Fact)?.phase==="complete" &&
    studyApproach((r.payload as Fact).action)).map(r=>{
    const f=r.payload as Fact;
    return `${f.actor}/${f.action}/${f.serial}/${r.atMs}`;
  }));
  const fail=(actor:string,why:string):never=>{throw Error(`R3 存档无效（${actor}）：${why}`);};
  for(const actor of Object.keys(life.actors)){
    const m=attrs[mindKey(actor)] as Mind,person=attrs["life.person."+actor] as ActionWorld["person"];
    if(!valid(m,actor)||m.at!==null&&m.at>nowMs||m.cursor>story.nextObservation||m.acknowledged>story.nextObservation)
      fail(actor,"认知时间或版本错误");
    const own=story.observations.filter(o=>o.observer===actor);
    for(const c of Object.values(m.concerns)){
      if(!own.some(o=>o.id===c.ref&&o.at===c.at&&o.tag===c.tag)||
        c.peer!==null&&!Object.hasOwn(life.actors,c.peer)) fail(actor,"未解决心事不属于本人知情范围");
    }
    for(const [approach,episode] of Object.entries(m.study)) {
      if(!episode||studyApproach(episode.action)!==approach||!Number.isInteger(episode.repetitions)||
        episode.repetitions<1||episode.repetitions>p.education.maxRepetitions||
        !experiences.has(`${actor}/${episode.action}/${episode.serial}/${episode.at}`))
        fail(actor,"学习经验缺少本人的实际完成记录");
    }
    for(const i of Object.values(m.intentions)){
      const chain=i.chain&&(story.active[i.chain]??story.archive[i.chain]);
      const def=chain&&story.definitions[chain.definition+"@"+chain.version];
      if(i.created>nowMs||i.updated>nowMs||i.actions.some(a=>!Object.hasOwn(life.actions,a))||
        i.target!==null&&i.target!=="player"&&!Object.hasOwn(life.actors,i.target)||
        i.chain&&!((def&&def.nodes.invite?.offer?.actors.includes(actor)))) fail(actor,"意愿与人物、时间或行动不一致");
    }
    if(m.model&&m.model.applyUntil>nowMs&&(m.model.ticket.actor!==actor||
        !own.some(o=>o.id===m.model!.candidate.ref))) fail(actor,"模型候选引用其他角色的证据");
    for(const action of [...person.active,...person.suspended]){
      if(action.intention&&!Object.hasOwn(m.intentions,action.intention)) fail(actor,"实际行动的意愿不存在");
    }
  }
}
export function submitCognitive(engine:SimulationEngine,t:CognitiveTicket,c:CognitiveCandidate){
  if(!engine.ended&&!engine.paused) engine.runBehavior(RECOGNIZE,json({ticket:t,candidate:c}));
}
