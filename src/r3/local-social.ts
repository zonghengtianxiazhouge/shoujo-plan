import { json } from "../core/json.ts";
import type { SimulationContext, SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import type { ActionWorld } from "../life/actions.ts";
import { compatible } from "../life/actions.ts";
import { bound } from "../life/attributes.ts";
import { location,minuteOfDay,open } from "../life/places.ts";
import { lifeActor,reconsiderLife } from "../life/runtime.ts";
import type { LifePlanning } from "../life/runtime.ts";
import { HOUR,MINUTE } from "../life/types.ts";
import type { Fact,LifeConfig,Person } from "../life/types.ts";
import { applyLocalInvitation,localRevisionTags,localSocialArranged,localSocialPrefix,localSocialRebookingRules,localSocialRevisionRules,
  localSocialRules,publishWorldFact,recordChainEvidence,replaceLocalAppointment,STORY,supportsLocalSocialRevisions } from "../story/runtime.ts";
import type { AppointmentRevision,StoryHooks } from "../story/runtime.ts";
import type { Chain,NarrativeFact,StoryState } from "../story/types.ts";
import { localMind,localMindKey } from "./local-life.ts";
import type { LocalLifePolicy,LocalMind } from "./local-life.ts";

export const socialTags={heard:"r3-social-heard",yes:"r3-social-yes",no:"r3-social-no",arranged:localSocialArranged,
  done:"r3-social-done",blocked:"r3-social-blocked",expired:"r3-social-expired",unavailable:"r3-social-unavailable",
  withdrawn:"r3-social-withdrawn",lived:"r3-social-lived",...localRevisionTags} as const;
export type SocialPolicy=Readonly<{
  venues:readonly string[];
  chat:string;
  browse:string;
  bookstore:string;
  publicBooks:readonly string[];
  reading:readonly string[];
}>;
type SocialMind={actor:string;seen:number;contact:Record<string,number>};
type Terms={action:string;place:string;from:number;until:number};
type Revision=Terms&{version:2;replaces:string;start:number;end:number;expiresAt:number};
type Rebooking={action:string;formerPeer:string;heard:string};
export type LocalSocialMode=true|"revisions"|"rebooking";
const socialKey=(actor:string)=>"r3.local-social."+actor;
const responseMinutes=12;
const isSocial=(id:string)=>id.startsWith(localSocialPrefix);
const state=(ctx:Pick<SimulationContext,"getAttribute">)=>ctx.getAttribute(STORY) as StoryState;
const invitation=(story:StoryState,c:Chain)=>story.definitions[c.definition+"@"+c.version]?.nodes.invite?.offer;
const awake=(p:Person,life:LifeConfig)=>!p.active.some(r=>life.actions[r.id]?.tags?.includes("sleep"));
const unavailable=(p:Person,life:LifeConfig)=>!awake(p,life)||Boolean(p.statuses["class-time"])||
  (p.attributes.energy??50)<24||(p.attributes.satiety??50)<20;
const prior=(s:StoryState,a:string,b:string)=>s.relationships[a]?.[b]??26;
const near=(w:ActionWorld,peer:string)=>{const p=location(w.person);return p!==null&&w.peerPlace(peer)===p;};
const known=(s:StoryState,actor:string,f:NarrativeFact)=>s.observations.some(o=>o.observer===actor&&o.fact===f.id&&o.channel==="notified");
const factIn=(s:StoryState,chain:string,tag:string)=>s.facts.find(f=>f.chain===chain&&f.tag===tag);
const arrangedFact=(s:StoryState,c:Chain)=>factIn(s,c.id,c.id.endsWith("-v2")?socialTags.revised:socialTags.arranged);
const canRebook=(life:LifeConfig)=>life.id.endsWith(localSocialRebookingRules);

export function enableLocalSocial(life:LifeConfig,policy:SocialPolicy,mode:LocalSocialMode) {
  if(!life.actions[policy.chat]||!life.actions[policy.browse]||!life.places[policy.bookstore])
    throw Error("同学社交活动未在生活引擎注册");
  life.id+=mode==="rebooking"?localSocialRebookingRules:mode==="revisions"?localSocialRevisionRules:localSocialRules;
}

export function registerLocalSocial(registry:SimulationRegistry,life:LifeConfig) {
  for(const actor of Object.keys(life.actors))registry.registerAttribute({id:socialKey(actor),
    initial:json({actor,seen:0,contact:{}}),accepts(value) {
      const s=value as SocialMind|null;
      return s!==null&&s.actor===actor&&Number.isSafeInteger(s.seen)&&s.seen>=0&&Boolean(s.contact&&typeof s.contact==="object"&&
        !Array.isArray(s.contact)&&Object.entries(s.contact).every(([peer,until])=>
          peer!==actor&&Object.hasOwn(life.actors,peer)&&Number.isSafeInteger(until)&&until>=0));
    }});
}

// Based on #59's separate directional fit, private needs and physical costs.
// The other actor's record is never an input to her own willingness score.
function willing(m:LocalMind,w:ActionWorld,s:StoryState,peer:string,reading:boolean) {
  const t=w.person.traits, a=w.person.attributes, rel=prior(s,w.actor,peer);
  return (t.social??46)*.34+(t.sincere??48)*.15+(reading?(t.detective??20)*.39:13)+rel*.39+m.needs.company*.26
    -(50-rel*.48)*.41-Math.max(0,48-(a.energy??50))*.55-Math.max(0,45-(a.satiety??50))*.42;
}

function ownResults(ctx:SimulationContext,w:ActionWorld,s:StoryState,m:LocalMind,k:SocialMind,claims:NonNullable<StoryHooks["claims"]>) {
  let rebook:Rebooking|undefined;
  for(const o of s.observations.slice(k.seen)){
    if(o.observer!==w.actor||!o.chain||!isSocial(o.chain)||o.channel!=="notified")continue;
    if(o.tag!==socialTags.done&&o.tag!==socialTags.no&&o.tag!==socialTags.unavailable&&o.tag!==socialTags.withdrawn)continue;
    const c=s.active[o.chain]??s.archive[o.chain];
    if(!c)continue;
    const offer=invitation(s,c), peer=offer?.actors.find(a=>a!==w.actor);
    if(!peer||!offer?.actors.includes(w.actor))continue;
    const paired=o.tag===socialTags.done;
    k.contact[peer]=Math.max(k.contact[peer]??0,o.at+(paired?22:8)*HOUR);
    if(canRebook(w.config)&&o.tag===socialTags.withdrawn&&o.at===w.now&&o.fact&&c.status==="canceled"){
      const withdrawal=s.facts[Number(o.fact.slice(2))];
      if(withdrawal?.actors[0]===peer)rebook={action:offer.action,formerPeer:peer,heard:o.id};
    }
    if(!paired||!o.fact||c.status!=="completed")continue;
    const rel=prior(s,w.actor,peer), ease=w.person.mood.immediate.ease??50,
      social=w.person.traits.sincere??50, guard=50-rel*.48;
    const delta=Math.max(-4,Math.min(6,(ease-45)*.05+rel*.05+social*.045-guard*.052));
    // This fact belongs to the person who actually did the group action; the
    // original performer only returns done after every registered actor did it.
    publishWorldFact(ctx,w.config,{tag:socialTags.lived,actors:[w.actor],place:offer.places[0]!,importance:2,
      data:{chain:c.id,peer},causeIds:[o.fact],
      observations:[{actor:w.actor,tag:socialTags.lived,channel:"experienced"}]},
      claims,[{from:w.actor,to:peer,delta}]);
    m.needs.company=bound(m.needs.company-(delta<=0?5:12+delta*3));
    ctx.note("r3.social-direction",{from:w.actor,to:peer,completion:o.fact,delta});
  }
  k.seen=s.nextObservation;
  return rebook;
}

function hearAndAnswer(ctx:SimulationContext,w:ActionWorld,s:StoryState,m:LocalMind,k:SocialMind,policy:SocialPolicy,
  claims:NonNullable<StoryHooks["claims"]>) {
  for(const c of Object.values(s.active)){
    if(!isSocial(c.id))continue;
    const offer=invitation(s,c);
    if(!offer?.actors.includes(w.actor))continue;
    const [host,guest]=offer.actors;
    const peer=w.actor===host?guest!:host!;
    const face=near(w,peer)&&awake(lifeActor(ctx,peer),w.config), place=location(w.person);
    const hearing=face?{actors:[w.actor,peer],claims}:{actors:[w.actor],claims};
    if(c.slot&&c.slot.stage!=="actual"){
      const arranged=arrangedFact(s,c);
      if(arranged&&known(s,w.actor,arranged)&&((w.person.attributes.energy??50)<24||(w.person.attributes.satiety??50)<20)){
        recordChainEvidence(w.config,ctx,c.id,w.actor,socialTags.withdrawn,{version:c.version},place,hearing);
        applyLocalInvitation(w.config,ctx,{op:"cancel",id:c.id,request:c.id+"-withdraw"});
        k.contact[peer]=w.now+8*HOUR;
        if(canRebook(w.config)&&face)reconsiderLife(ctx,peer,"r3-social-withdrawal-heard");
        return true;
      }
      if(supportsLocalSocialRevisions(w.config)&&face&&place&&arranged&&known(s,w.actor,arranged)&&
        reviseTogether(ctx,w,s,m,c,offer,peer,place,policy,claims))return true;
    }else if(c.node==="invite"&&w.actor===guest&&w.now<c.origin+responseMinutes*MINUTE&&
      !factIn(s,c.id,socialTags.yes)&&!factIn(s,c.id,socialTags.no)){
      const received=factIn(s,c.id,socialTags.heard);
      if(!received||!known(s,w.actor,received))continue;
      if(!face||unavailable(w.person,w.config))return true;
      const reading=offer.action===policy.browse;
      const score=answerScore(w,m,s,peer,reading);
      if(m.focus&&Math.abs(score)<5)return true;
      const answer=score>=0?socialTags.yes:socialTags.no;
      recordChainEvidence(w.config,ctx,c.id,w.actor,answer,{offer:received.id,version:c.version},place,hearing);
      if(answer===socialTags.no)applyLocalInvitation(w.config,ctx,{op:"cancel",id:c.id,request:c.id+"-declined"});
      k.contact[peer]=w.now+8*HOUR;
      return true;
    }
  }
  return false;
}

function reviseTogether(ctx:SimulationContext,w:ActionWorld,s:StoryState,m:LocalMind,c:Chain,
  offer:NonNullable<ReturnType<typeof invitation>>,peer:string,here:string,policy:SocialPolicy,
  claims:NonNullable<StoryHooks["claims"]>) {
  const slot=c.slot!;
  if(c.id.endsWith("-v2")||slot.stage!=="soft"||!slot.commitment||w.now>=slot.depart||unavailable(w.person,w.config))return false;
  const pending=factIn(s,c.id,socialTags.revision), hearing={actors:[w.actor,peer],claims};
  if(pending) {
    if(pending.actors[0]===w.actor||!known(s,w.actor,pending)||
      factIn(s,c.id,socialTags.revisionYes)||factIn(s,c.id,socialTags.revisionNo))return false;
    const terms=pending.data as Revision;
    if(w.now>=terms.expiresAt || slot.commitment!==terms.replaces || slot.start!==terms.start || slot.end!==terms.end)return false;
    const reading=offer.action===policy.browse;
    const score=answerScore(w,m,s,peer,reading);
    if(m.focus&&Math.abs(score)<5)return true;
    const verdict=recordChainEvidence(w.config,ctx,c.id,w.actor,score>=0?socialTags.revisionYes:socialTags.revisionNo,
      {version:terms.version,offer:pending.id},here,hearing);
    if(score<0)return true;
    const earliest=Math.ceil((terms.from-w.now)/MINUTE),latest=Math.floor((terms.until-w.now)/MINUTE);
    const changed=replaceLocalAppointment(w.config,ctx,c.id,terms.replaces,terms,
      appointmentDefinition(c.id+"-v2",offer.actors,terms.action,terms.place,earliest,latest,true),
      [pending.id,verdict],claims);
    if(!changed)recordChainEvidence(w.config,ctx,c.id,w.actor,socialTags.revisionFailed,{version:terms.version,offer:pending.id},here,hearing);
    return true;
  }
  // New actual work can make a previously accepted slot unattractive. The
  // participant can choose to keep doing it, but cannot use the peer's agenda.
  const arranged=factIn(s,c.id,socialTags.arranged)!;
  const busyUntil=Math.max(0,...w.person.active.filter(run=>run.segmentStart>arranged.at&&
    !run.origin&&!compatible(w.config.actions[run.id]!,w.config.actions[offer.action]!))
    .map(run=>run.segmentStart-run.elapsed+run.duration));
  if(busyUntil<=slot.start+6*MINUTE||slot.depart<=w.now+MINUTE||
    answerScore(w,m,s,peer,offer.action===policy.browse)<0)return false;
  const from=Math.max(c.origin+offer.latest*MINUTE+MINUTE,busyUntil);
  const until=from+Math.max(30,w.config.actions[offer.action]!.minutes+8)*MINUTE;
  const place=offer.action===policy.chat&&policy.venues.includes(here)?here:slot.place;
  if(until>w.now+3*HOUR||!open(w.config,w.env,place,from))return false;
  const terms:Revision={version:2,action:slot.action,place,from,until,replaces:slot.commitment,start:slot.start,end:slot.end,
    expiresAt:Math.min(slot.depart,w.now+responseMinutes*MINUTE)};
  recordChainEvidence(w.config,ctx,c.id,w.actor,socialTags.revision,json(terms),here,hearing);
  reconsiderLife(ctx,peer,"r3-social-revision-heard");
  return true;
}

function answerScore(w:ActionWorld,m:LocalMind,s:StoryState,peer:string,reading:boolean) {
  return willing(m,w,s,peer,reading)-Math.max(0,(w.person.traits.responsible??50)-50)*
    (minuteOfDay(w.now)>950?.55:.3)-(m.focus?7:0)-(reading?47:39);
}

function appointmentDefinition(id:string,actors:string[],action:string,place:string,earliest:number,latest:number,revision=false) {
  const [host,guest]=actors as [string,string];
  const heard=(tag:string)=>actors.map(actor=>({actor,tag,channel:"notified"}));
  const branch=(on:string,next:string,tag:string,audience:boolean)=>
    ({on,next,tag,effects:[],observations:audience?heard(tag):[]});
  const score=(actor:string)=>({actor,trait:"hobby",weight:0,base:0,threshold:-500});
  return json({id,version:1,size:"small",entry:"invite",deadline:latest+2,nodes:{
    invite:{kind:"choice",start:0,end:responseMinutes,importance:1,score:score(host),consents:[score(guest)],
      conditions:[{type:"fact",tag:socialTags.yes,withinChain:true}],offer:{actors,action,places:[place],earliest,latest},
      branches:[branch("accept","meet",revision?socialTags.revised:socialTags.arranged,true),branch("decline","failed",socialTags.unavailable,true),
        branch("timeout","expired",socialTags.expired,false)]},
    meet:{kind:"objective",start:0,end:latest+1,perform:true,importance:1,
      branches:[branch("done","completed",socialTags.done,true),branch("blocked","failed",socialTags.blocked,false),
        branch("timeout","expired",socialTags.expired,false)]},
  }});
}

function maybeOffer(ctx:SimulationContext,w:ActionWorld,s:StoryState,m:LocalMind,k:SocialMind,policy:SocialPolicy,
  local:LocalLifePolicy,claims:NonNullable<StoryHooks["claims"]>,rebook?:Rebooking) {
  const here=location(w.person), minute=minuteOfDay(w.now);
  if(!here||!policy.venues.includes(here)||minute<470||minute>1190||!open(w.config,w.env,here,w.now)||
    unavailable(w.person,w.config)||Object.keys(s.active).length>=s.limits.active-1)return;
  const parties=new Set(Object.values(s.active).filter(c=>isSocial(c.id)).flatMap(c=>invitation(s,c)?.actors??[]));
  if(parties.has(w.actor))return;
  const focus=m.concerns.find(c=>c.ref===m.focus), spec=focus&&local.concerns[focus.tag];
  const candidates=m.nearby.filter(peer=>peer!==rebook?.formerPeer&&!parties.has(peer)&&w.now>=(k.contact[peer]??0)&&near(w,peer)&&awake(lifeActor(ctx,peer),w.config))
    .map(peer=>{
      const interest=w.person.traits.detective??0, books=policy.publicBooks.includes(here);
      const visible=lifeActor(ctx,peer).active.some(r=>policy.reading.includes(r.id));
      const reading=rebook?rebook.action===policy.browse:
        interest>58&&(books||visible||w.person.active.some(r=>policy.reading.includes(r.id)))||interest>67&&m.needs.variety>=26;
      const repair=spec?.motive==="repair"&&spec.peer===peer;
      const rel=prior(s,w.actor,peer);
      const strength=willing(m,w,s,peer,reading)-15+(repair?14:0)+(reading?(visible?14:books?9:0)+Math.max(0,interest-66)*.56:0);
      const pressure=m.nearby.length>1?Math.max(0,(w.person.traits.approval??48)-50)*.32:0;
      return {peer,reading,repair,score:strength-(50-rel*.48+pressure)*.47};
    }).filter(x=>x.score>=31).sort((a,b)=>b.score-a.score||a.peer.localeCompare(b.peer));
  const pick=candidates[0];if(!pick)return;
  const {peer,reading}=pick, actors=[w.actor,peer], place=reading?policy.bookstore:here;
  const action=reading?policy.browse:policy.chat, latest=reading?95:30, earliest=2;
  const id=localSocialPrefix+w.actor+"-"+peer+"-"+w.now;
  if(s.archive[id])return;
  const terms:Terms={action,place,from:w.now+earliest*MINUTE,until:w.now+latest*MINUTE};
  // A numerical planning score cannot speak for the guest. The story choice
  // must wait for the independent, physically heard yes on this exact chain.
  applyLocalInvitation(w.config,ctx,{op:"register",id,definition:appointmentDefinition(id,actors,action,place,earliest,latest)});
  recordChainEvidence(w.config,ctx,id,w.actor,socialTags.heard,json(terms),here,{actors,claims});
  k.contact[peer]=w.now+8*HOUR;
  // The prior withdrawal explains this choice only for the listener. The
  // new invitation and its consent carry their own terms, not the old story.
  ctx.note("r3.social-offer",{actor:w.actor,peer,id,place:here,terms:json(terms),basis:pick.repair?focus?.ref??null:null,
    ...(rebook?{afterHearingWithdrawal:rebook.heard}:{})});
  reconsiderLife(ctx,peer,"r3-social-heard");
}

export function withLocalSocial(planning:LifePlanning,policy:SocialPolicy,local:LocalLifePolicy,claims:NonNullable<StoryHooks["claims"]>):LifePlanning {
  return (ctx,w,finished)=>{
    const planned=planning(ctx,w,finished);
    return {...planned,after(facts){
      planned.after(facts);
      const s=state(ctx),m=localMind(ctx,w.actor),k=ctx.getAttribute(socialKey(w.actor)) as SocialMind;
      const rebook=ownResults(ctx,w,s,m,k,claims);
      const handled=hearAndAnswer(ctx,w,state(ctx),m,k,policy,claims);
      if(!handled)maybeOffer(ctx,w,state(ctx),m,k,policy,local,claims,rebook);
      ctx.setAttribute(socialKey(w.actor),json(k));
      ctx.setAttribute(localMindKey(w.actor),json(m));
    }};
  };
}

function socialRevisionTrails(s:StoryState,life:LifeConfig,policy:SocialPolicy,fail:()=>never) {
  const revised=new Set<string>(), chains={...s.active,...s.archive}, checked=new Set<string>();
  const tags=[socialTags.revision,socialTags.revisionYes,socialTags.revisionNo,socialTags.revisionFailed];
  for(const proposal of s.facts.filter(f=>f.tag===socialTags.revision)){
    if(!supportsLocalSocialRevisions(life))fail();
    const old=chains[proposal.chain??""], allowed=old&&invitation(s,old), original=old&&arrangedFact(s,old);
    if(!old||!allowed||!original||!isSocial(old.id)||old.id.endsWith("-v2"))return fail();
    const actors=allowed.actors, notice=(f:NarrativeFact)=> {
      const heard=s.observations.filter(o=>o.fact===f.id);
      return heard.length===actors.length&&actors.every(actor=>heard.some(o=>o.observer===actor&&o.tag===f.tag&&o.channel==="notified"));
    };
    const terms=proposal.data as Revision|null;
    const earlier=s.facts.filter(f=>f.chain===old.id&&f.order<proposal.order&&f.tag==="appointment-adjusted").at(-1)??
      factIn(s,old.id,"choice-presented");
    const prior=(earlier?.data as {start?:unknown;proposedSlot?:unknown}|null|undefined);
    if(!terms||terms.version!==2||terms.replaces!==original.id||terms.action!==allowed.action||
      !(terms.action===policy.browse?terms.place===policy.bookstore:policy.venues.includes(terms.place))||
      ![terms.start,terms.end,terms.from,terms.until,terms.expiresAt].every(Number.isSafeInteger)||
      terms.from<=old.origin+allowed.latest*MINUTE||terms.until-terms.from!==Math.max(30,life.actions[terms.action]!.minutes+8)*MINUTE||
      terms.until>proposal.at+3*HOUR||terms.start<=proposal.at||terms.start!==(prior?.start??prior?.proposedSlot)||
      terms.end-terms.start!==life.actions[terms.action]!.minutes*MINUTE||
      terms.expiresAt<=proposal.at||terms.expiresAt>Math.min(terms.start,proposal.at+responseMinutes*MINUTE)||
      proposal.order<=original.order||proposal.actors.length!==1||!actors.includes(proposal.actors[0]!)||!notice(proposal))return fail();
    const related=s.facts.filter(f=>f.chain===old.id&&tags.some(tag=>tag===f.tag));
    if(related.filter(f=>f.tag===proposal.tag).length!==1)fail();
    const answers=related.filter(f=>f.tag===socialTags.revisionYes||f.tag===socialTags.revisionNo),
      failures=related.filter(f=>f.tag===socialTags.revisionFailed), answer=answers[0], rejected=failures[0];
    if(answers.length>1||failures.length>1)fail();
    const responder=actors.find(a=>a!==proposal.actors[0]);
    for(const fact of [...answers,...failures]){
      const data=fact.data as {version?:unknown;offer?:unknown}|null;
      if(fact.order<=proposal.order||fact.at>=terms.expiresAt||!data||data.version!==2||data.offer!==proposal.id||
        fact.actors.length!==1||fact.actors[0]!==responder||!notice(fact))fail();
    }
    const successor=chains[old.id+"-v2"];
    if(successor) {
      const next=invitation(s,successor), arranged=arrangedFact(s,successor),
        ended=factIn(s,old.id,"chain-canceled"), presented=factIn(s,successor.id,"choice-presented");
      const confirmed=(arranged?.data as {revision?:AppointmentRevision}|null|undefined)?.revision;
      if(answer?.tag!==socialTags.revisionYes||rejected||!next||!arranged||!ended||old.status!=="canceled"||
        (ended.data as {reason?:unknown}|null)?.reason!=="consented-replacement"||ended.order<=answer.order||
        arranged.order<=ended.order||successor.origin!==answer.at||arranged.at!==answer.at||!notice(arranged)||
        !next.actors.every((a,i)=>a===actors[i])||next.actors.length!==actors.length||
        next.action!==terms.action||next.places[0]!==terms.place||
        next.earliest!==Math.ceil((terms.from-successor.origin)/MINUTE)||next.latest!==Math.floor((terms.until-successor.origin)/MINUTE)||
        !confirmed||confirmed.previous!==old.id||confirmed.oldStart!==terms.start||confirmed.oldEnd!==terms.end||
        confirmed.oldPlace!==allowed.places[0]||confirmed.start!==(presented?.data as {proposedSlot?:unknown}|null)?.proposedSlot||
        confirmed.start<terms.from||confirmed.end>terms.until||confirmed.end-confirmed.start!==terms.end-terms.start)
        fail();
      if(![proposal.id,answer!.id,ended!.id].every(id=>presented?.causes.some(c=>c.id===id)))fail();
      revised.add(successor.id);
    } else if((answer?.tag===socialTags.revisionYes)!==Boolean(rejected) || rejected&&rejected.order<=answer!.order)fail();
    for(const fact of related)checked.add(fact.id);
  }
  if(s.facts.some(f=>tags.some(tag=>tag===f.tag)&&!checked.has(f.id)||
      f.tag===socialTags.revised&&!revised.has(f.chain??"")))fail();
  return revised;
}

export function assertLocalSocial(snapshot:EngineSnapshot,life:LifeConfig,policy:SocialPolicy) {
  const s=snapshot.world.attributes[STORY] as StoryState;
  const error=()=>{throw Error("本人邀约与独立收听、同意或安排的证据不一致");};
  const revised=socialRevisionTrails(s,life,policy,error);
  const finished=new Map<string,{actor:string;action:string;place:string;at:number}[]>();
  for(const row of snapshot.journal)if(row.kind==="note"&&row.id==="life.action"){
    const f=row.payload as Fact;
    if(f.origin&&isSocial(f.origin)&&f.phase==="complete"){
      const all=finished.get(f.origin)??[];
      all.push({actor:f.actor,action:f.action,place:f.place,at:row.atMs});finished.set(f.origin,all);
    }
  }
  for(const actor of Object.keys(life.actors)){
    const m=snapshot.world.attributes[socialKey(actor)] as SocialMind;
    if(m.seen>s.nextObservation)error();
  }
  for(const c of [...Object.values(s.active),...Object.values(s.archive)].filter(c=>isSocial(c.id))){
    const offer=invitation(s,c), [host,guest]=offer?.actors??[], sent=factIn(s,c.id,socialTags.heard),
      yes=factIn(s,c.id,socialTags.yes), no=factIn(s,c.id,socialTags.no), arranged=arrangedFact(s,c),
      done=factIn(s,c.id,socialTags.done);
    if(!offer||!host||!guest||host===guest||c.version!==1||
      ![policy.chat,policy.browse].includes(offer.action)||offer.places.length!==1||offer.action===policy.browse&&offer.places[0]!==policy.bookstore)return error();
    const amended=revised.has(c.id);
    if(amended ? Boolean(sent||yes||no) :
      !sent||c.id!==localSocialPrefix+host+"-"+guest+"-"+c.origin||
      !sent.place||!policy.venues.includes(sent.place)||offer.action===policy.chat&&sent.place!==offer.places[0]||sent.actors.length!==1||
      sent.actors[0]!==host||sent.at!==c.origin||![host,guest].every(a=>known(s,a,sent)))error();
    if(canRebook(life)){
      // Direct delivery belongs to the invitation's actual participants.
      // A legitimate later retelling is not a notice or a fresh consent.
      const notifications=(f:NarrativeFact)=>s.observations.filter(o=>o.fact===f.id&&o.channel!=="told");
      for(const f of [sent,yes,no,arranged,done].filter(f=>f!==undefined)){
        const rows=notifications(f);
        if(rows.length!==2||![host,guest].every(a=>rows.some(o=>o.observer===a&&o.channel==="notified"&&o.tag===f.tag)))error();
      }
      const withdrawal=factIn(s,c.id,socialTags.withdrawn);
      if(withdrawal){
        const rows=notifications(withdrawal), actor=withdrawal.actors[0];
        if(c.status!=="canceled"||!arranged||withdrawal.order<=arranged.order||withdrawal.actors.length!==1||!offer.actors.includes(actor!)||
          rows.length<1||rows.length>2||new Set(rows.map(o=>o.observer)).size!==rows.length||!rows.some(o=>o.observer===actor)||
          rows.some(o=>!offer.actors.includes(o.observer)||o.channel!=="notified"||o.tag!==withdrawal.tag))error();
      }
    }
    const terms=amended?{action:offer.action,place:offer.places[0]!,
      from:c.origin+offer.earliest*MINUTE,until:c.origin+offer.latest*MINUTE}:sent?.data as Terms|null;
    if(!terms||terms.action!==offer?.action||terms.place!==offer.places[0]||terms.from!==c.origin+offer.earliest*MINUTE||
      terms.until!==c.origin+offer.latest*MINUTE||yes&&no)error();
    for(const verdict of [yes,no])if(verdict){
      const data=verdict.data as {offer?:unknown;version?:unknown}|null;
      if(verdict.at<(sent?.at??0)||verdict.at>=c.origin+responseMinutes*MINUTE||verdict.actors.length!==1||verdict.actors[0]!==guest||
        data?.offer!==sent?.id||data?.version!==c.version||!host||!guest||![host,guest].every(a=>known(s,a,verdict)))error();
    }
    if(arranged&&!yes&&!amended||(c.slot||c.status==="completed"||amended)&&!arranged||c.slot&&
      (c.slot.commitment!==arranged?.id||c.slot.start<terms!.from||c.slot.end>terms!.until||
        c.slot.actors.join(" ")!==offer?.actors.join(" ")||c.slot.action!==terms!.action||c.slot.place!==terms!.place))error();
    if(Boolean(done)!==(c.status==="completed")||done&&
      (!arranged||!offer?.actors.every(actor=>(finished.get(c.id)??[]).some(f=>
        f.actor===actor&&f.action===terms?.action&&f.place===terms.place&&f.at>=arranged.at&&f.at<=done.at))))error();
  }
}
