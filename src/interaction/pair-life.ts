import type { SimulationContext,SimulationRegistry } from "../core/registry.ts";
import type { EngineSnapshot } from "../core/world.ts";
import { json,sameJson,type Json } from "../core/json.ts";
import { DAY_MS } from "../core/clock.ts";
import { project } from "../life/attributes.ts";
import { available } from "../life/actions.ts";
import { inInterval,location,minuteOfDay,open,route } from "../life/places.ts";
import { plansNear } from "../life/calendar.ts";
import { holdVenue,lifeActor,lifeEnvironment } from "../life/runtime.ts";
import { MINUTE,type LifeConfig,type Person } from "../life/types.ts";
import { STORY,applyStoryInput,leaveForSlot,reconsiderChoice } from "../story/runtime.ts";
import type { StoryState } from "../story/types.ts";
import { stateOf } from "./state.ts";
import type { InteractionOptions } from "./types.ts";
import { activeGoalLabels } from "./context.ts";
import { observedAwake } from "./speaker-knowledge.ts";
import { protectedObservation } from "./private-dialogue.ts";
import { opportunity,together,conversationWindow } from "./pair-opportunity.ts";
export { opportunity } from "./pair-opportunity.ts";
import { attendance,checkNotices,invitations,noticeFor,invitationInstructions } from "./school-consent.ts";
import { checkDirection,pending as pendingOpening,feasible } from "./school-director.ts";
import { audience,circleEdition,isCircle,isPortrait,circleGuide,Earshot,heardBy,privateReadings,reading,threadOf,turnedAway } from "./school-hearing.ts";
import { START,enrolled,weekEdition,currentEdition,concerns,contact,ANSWER,ARRIVE,ISSUE,dateOf,edition,note,personalScenes,records,selfAt,stamp,
  type Cue,type Entry,type Reader,type SchoolPolicy,type Slot,type Thought,type Delivery,type RecordPart } from "./school-days.ts";

import { revisions,acceptEdit,portraitGuide } from "./school-portrait.ts";

export type View=Reader & Pick<SimulationContext,"getAttribute">;
const PREPARE="pair.departure";
const storyAt=(r:View)=>r.getAttribute(STORY) as StoryState;
const last=(r:Entry[],condition:(e:Entry)=>boolean)=>r.filter(condition).at(-1);
const pair=(e:Entry)=>e.delivery?.status==="heard";
const atHome=(life:LifeConfig,p:Person)=>life.places[p.place]!.category==="home";
function cueFor(actor:string,at:number,p:Person,peers:string[],why:Cue["why"],rows:Entry[],parent?:Entry,reminder?:Entry):Cue{
  return {actor,at,place:p.place,peers,why,reply:parent?.id??null,depth:parent?parent.depth+1:0,
    reminder:reminder?.id??null,id:"step-"+rows.length,version:edition};
}

// Replaying already recorded v1 inputs must still reproduce the original cues.
export function firstEdition(r:View,life:LifeConfig,policy:SchoolPolicy){
  const at=r.nowMs,minute=minuteOfDay(at);
  if(minute<410||minute>=1290)return;
  const rows=records(r),today=rows.filter(e=>dateOf(e.at)===dateOf(at));
  const peers=policy.actors.map(actor=>({actor,p:lifeActor(r,actor)})).filter(({p})=>together(p,policy));
  const near=(p:Person)=>peers.filter(x=>x.p.place===p.place&&x.p!==p&&!atHome(life,p)).map(x=>x.actor);
  if(rows.some(e=>e.thought&&!e.delivery))return;
  for(const e of today){
    if(!pair(e)||e.depth>=3||!e.thought?.say||e.thought.choice==="decline"||
        at-e.delivery!.at>4*MINUTE||today.some(c=>c.reply===e.id))continue;
    const target=peers.find(x=>x.actor===e.thought!.peer);
    if(target&&target.p.place===e.place&&near(target.p).includes(e.actor))
      return cueFor(target.actor,at,target.p,[e.actor],"reply",rows,e,reminder(target.actor,[e.actor]));
  }
  function reminder(actor:string,seen:string[]){
    const prev=last(rows,e=>e.actor===actor&&(!!e.thought?.remind||!!e.reminder));
    const when=prev?.thought?.remind;
    if(!prev||!when||dateOf(prev.at)>=dateOf(at)||at-prev.at>3*DAY_MS)return;
    if(when==="tomorrow"?dateOf(at)===dateOf(prev.at)+1:seen.includes(when))return prev;
  }
  for(const {p,actor} of peers){
    if(atHome(life,p)||today.some(e=>e.actor===actor&&e.why!=="quiet"||e.thought?.peer===actor))continue;
    const seen=near(p).filter(id=>!today.some(e=>e.actor===id&&e.why!=="quiet"&&e.thought?.choice!=="pass"||e.thought?.peer===id));
    if(!seen.length)continue;
    const recall=reminder(actor,seen);
    return cueFor(actor,at,p,seen,recall?"remind":"meet",rows,undefined,recall);
  }
  for(const {actor,p} of peers){
    if(today.some(e=>e.actor===actor))continue;
    const recall=reminder(actor,[]);
    if(recall||minute>=1120||minute>=705&&minute<795)
      return cueFor(actor,at,p,[],recall?"remind":"quiet",rows,undefined,recall);
  }
}

function unavailable(life:LifeConfig,story:StoryState,p:Person,actor:string,slot:Slot){
  const lead=slot.time-30*MINUTE,end=slot.time+life.actions[slot.action]!.minutes*MINUTE;
  const clash=plansNear(life.actors[actor]!,p,slot.time).find(x=>x.start<end&&x.end>lead);
  if(clash)return clash.entry.untilEnd?"class":"unavailable";
  if(Object.values(story.active).some(x=>x.slot?.actors.includes(actor)&&!x.slot.absent?.includes(actor)&&x.slot.depart<end&&x.slot.end>lead))
    return "unavailable";
  return null;
}

export function activitySlots(r:View,life:LifeConfig,policy:SchoolPolicy,c:Pick<Cue,"actor"|"place">){
  const p=lifeActor(r,c.actor),env=lifeEnvironment(r),now=r.nowMs;
  const free=Math.max(now,...p.active.map(a=>a.segmentStart+a.duration-a.elapsed));
  const choices:Slot[]=[];
  for(const action of policy.activities){
    const a=life.actions[action]!,place=a.place!;
    const path=route(life,env,c.place,place,now,c.actor);
    if(!path||!fitBody(life,p,action,now))continue;
    const start=Math.ceil((free+path.travelMinutes*MINUTE+6*MINUTE)/(5*MINUTE))*5*MINUTE;
    const tomorrow=(dateOf(now)+1)*DAY_MS+990*MINUTE;
    for(const time of [start,tomorrow]){
      if(!open(life,env,place,time+a.minutes*MINUTE-1,c.actor)||minuteOfDay(time)>1210||
          !inInterval(time,a.auto?.window)&&(a.intensity??0)>1)continue;
      choices.push({action,place,time});
    }
  }
  return choices;
}
function fitBody(life:LifeConfig,p:Person,id:string,at:number){
  const a=life.actions[id]!,v=project(life,p,at).attributes;
  return v.energy!>=(a.auto?.minimumEnergy??20)&&v.satiety!>10&&v.water!>10&&
    Object.entries(a.requires??{}).every(([item,n])=>available({person:p},item)>=n);
}
export const gestures=["点点头","摇摇头","笑了一下","摆摆手","往旁边挪了挪","低头看了看手边"];
function roleRules(gestureGuide:string,revisionGuide:string){
  return `只演你自己。按当下切身的需要和兴趣过这几分钟。个人经历中听到的是说法，早先的想法不是事实。留白、拒绝、反悔都可以。
写一段第一人称的私人独白 mind。像沉浸式角色扮演里没有说出口的内心戏，让念头顺着眼前的细节和记忆自己走；不必急着给结论。简单时几句；有心事时，容许几段走神、联想、犹豫和转念，没理清的也可以留着。不是分析、指令或报告。想象不等于发生。不替别人写反应。
只输出一个 JSON 对象。字段：
mind 私人独白。remind 和同时想起的 also 都是旧心事，这次过后不再自动提醒。还想记着或有新的挂念，写进 concern，不再惦记就写 null。若有心事，想今晚有空再想，remind 填 "evening"，明天填 "tomorrow"，下次碰见某人填 peers 或 met 中她的 id，不是事件编号。没设特定条件填 null。提醒不是约定。
earlier 是你当时的内心，不是现在的安排；evidence 都是注明日期的旧记录，可能已过时；classmates 中注明了实际说话人。信息不全时不要补齐。只在你真的有事想做或想接近某人的时候采取行动。
choice 取 pass（不行动）、solo（给自己排一次活动）、talk（只说话，可接话）、invite（向对方提议一起做一件事）、accept 或 decline（仅回答刚听见的具体邀请）、cancel（取消自己已有的安排）。
peer 只填眼前交谈对象的 id，没有就 null。say 是实际说出口的口语原话或 null，不夹动作、引号、独白，不解释数据。要开口（talk、invite、accept）须现在就写好 say 原话，主动接近时走到后才会说出口。若只想走到对方身旁、暂时不出声，可主动选 talk 并填 say:null。${gestureGuide}
floor 表示你说完的意思，想等对方回答新问题用 "ask"，有新内容、看她想不想接用 "share"，说完了用 "end"。不用为了多聊硬找话题。minutes 是眼下这段空闲剩余分钟，lastTurn 为 true 时只能收尾，不另起话题或再约。
plan 只有 solo 或 invite 填 choices 中的数字 index（不加引号）。其他情况写 null。没有 choices 就不提具体安排。邀请要在原话里说清同一活动和时间，不能一边拒绝一边答应。accept 须口头答应，程序仍要检查日程。普通寒暄不用约。cancel 仅限标示可取消的安排，另填 cancel 为安排编号；若是双人约定，必须当面向对方说明（peer、say）。不能命令他人，没确定的东西不能当已拿到。
${revisionGuide}`;
}
const originalRevision=`revisions 是你可以重新斟酌的想法，比如是否还愿意和某人接着谈那件事。只是眼下心情就别改；如果这段亲历确实改变了你今后的打算或习惯，另填 edit，从 revisions 选 {slot,version,pick,refs}，pick 是 options 下标（从0起），refs 是促成转变的 sources 编号数组。习惯变化至少要不同日的两次亲历。同一件事不要重复改。`;

export const directions=roleRules("gesture 从 "+gestures.join("、")+" 中选一句或 null。",originalRevision);
const portraitRules=roleRules("通常省略 gesture。只在有意做一个给对方看的动作时才填，从"+gestures.join("、")+"中选。",portraitGuide);

export function materials(r:View,life:LifeConfig,config:InteractionOptions,c:Cue){
  const policy=config.schoolPair!,s=stateOf(r),p=lifeActor(r,c.actor),story=storyAt(r);
  const rows=records(r),me=c.actor,v=project(life,p,r.nowMs);
  const goals=activeGoalLabels(life,config,r,me);
  const self=selfAt(policy,rows,story,me,c.at,s.since,goals);
  const menu=revisions(r,life,me,rows.some(x=>x.id===c.id)?rows:[...rows,c],self,policy,story);
  const window=conversationWindow(r,life,rows,c);
  const parent=rows.find(e=>e.id===c.reply);
  const invitation=c.why!=="listen"&&parent?.thought?.peer===me&&parent.thought.choice==="invite"?parent.thought.plan:null;
  const own=rows.filter(e=>e.actor===me&&e.thought);
  const remind=own.find(e=>e.id===c.reminder)?.thought?.concern??null;
  const seen=story.observations.filter(o=>o.observer===me);
  const awake=observedAwake(r,me,()=>story);
  const modern=isPortrait(c.version);
  const practice=modern||menu.offers.some(x=>x.slot==="habit")?menu.practice:[];
  const recent=r.historyBetween(c.at-4*3600000,c.at,new Set(["life.action"])).flatMap(x=>{
    const f=x.payload as import("../life/types.ts").Fact;
    return f.actor===me&&f.phase==="complete"&&!practice.some(p=>p.id==="run-"+f.serial)?
      [{serial:f.serial,time:stamp(x.atMs),finished:life.actions[f.action]!.label}]:[];
  }).slice(-5);
  const evidence=s.memories[me]!.flatMap(m=>{
    if(m.at>c.at||m.actor!==me)return [];
    if(m.source==="activity"){
      if(recent.some(x=>m.original==="a-"+x.serial)||practice.some(p=>p.id==="run-"+m.original.slice(2)))return [];
      return [{at:stamp(m.at),text:m.text}];
    }
    if(m.source!=="claim")return [];
    const o=seen[Number(m.original.slice(2))];
    if(!o||o.at!==m.at||protectedObservation(story,o)||m.at<s.since&&policy.covered.has(o.tag))return [];
    const cut=m.text.indexOf("：")+1,key=m.text.slice(cut),labels=config.actorClaimView;
    if(labels&&Object.hasOwn(labels,key)){
      const projected=labels[key];
      if(!projected||projected.witness&&!awake(m))return [];
      return [{at:stamp(m.at),text:m.text.slice(0,cut)+projected.text}];
    }
    return key.startsWith("divine-")?[]:[{at:stamp(m.at),text:m.text}];
  }).slice(-9);
  const label=(slot:Slot)=>({time:stamp(slot.time),minutes:life.actions[slot.action]!.minutes,activity:life.actions[slot.action]!.label,place:life.places[slot.place]!.label});
  const choices=c.why==="listen"||(c.version===edition?c.depth===3:window.lastTurn)||invitation||parent?.thought?.choice==="accept"?[]:activitySlots(r,life,policy,c);
  // Add only the feasible slot to this person's ordinary menu. No source,
  // reason, classmate's reaction or directive enters the role request.
  const opening=c.opening?pendingOpening(r,rows.filter(e=>e.id!==c.id)):undefined;
  const extra=opening?.id===c.opening&&opening?.actor===me?opening.slot:undefined;
  if(extra&&!window.lastTurn&&feasible(r,life,me,extra)&&fitBody(life,p,extra.action,r.nowMs))choices.push(extra);
  const booked=Object.values(story.active).filter(x=>x.slot?.actors.includes(me)).map(x=>({
    id:x.id,...label({action:x.slot!.action,time:x.slot!.start,place:x.slot!.place}),
    with:x.slot!.actors.find(a=>a!==me)??null,
    cancel:x.id.startsWith("pair-")&&x.slot!.stage==="soft"&&
      (x.slot!.actors.length===1||!!c.reply&&x.slot!.actors.includes(c.peers[0]!))
  }));
  const schedule=plansNear(life.actors[me]!,p,c.at).filter(x=>x.end>c.at&&x.start<c.at+DAY_MS)
    .map(x=>({start:stamp(x.start),end:stamp(x.end),activity:life.actions[x.entry.action]!.label}));
  const classmates=personalScenes(rows,life,story,c.at,me);
  const met=policy.actors.filter(id=>id!==me&&!c.peers.includes(id)&&rows.some(e=>contact(e.delivery)&&
    (e.actor===id&&e.thought?.peer===me||e.actor===me&&e.thought?.peer===id)))
    .map(id=>({id,name:life.actors[id]!.label}));
  if(!modern&&c.version!==edition)for(const offer of menu.offers){
    if(offer.slot!=="habit")offer.sources=offer.sources.filter(id=>classmates.some(x=>x.id===id));
  }
  const group=isCircle(c.version);
  const readings=group?privateReadings(rows,me):[];
  const data={
    evidence,...(readings.length?{readings}:{}),recent:recent.map(({time,finished})=>({time,finished})),
    earlier:own.slice(-3).map(e=>({time:stamp(e.at),mind:e.thought!.mind})),
    classmates,...(met.length?{met}:{}),...window,
    home:life.places[life.actors[me]!.place]!.label,goals,booked,schedule,
    holding:Object.entries(p.resources).filter(([,n])=>n>0).map(([i,n])=>[life.economy?.items[i]?.label??i,n]),
    time:stamp(c.at),place:life.places[c.place]!.label,doing:p.active.map(a=>life.actions[a.id]!.label),
    energy:Math.round(v.attributes.energy!),ease:Math.round(v.immediate.ease!),satiety:Math.round(v.attributes.satiety!),
    ...(group&&parent?.thought?.say?{currentLine:{ref:parent.id,from:parent.actor,to:parent.thought.peer,
      volume:parent.thought.scope==="only"?"低声":"普通音量"}}:{}),
    now:c.why==="listen"?"刚才在旁边听到一句话。要搭腔，还是接着做自己的事？":parent?.delivery?.status==="seen"?"对方刚走到你旁边，还没说话。你想搭话吗？":
      c.why==="reply"?"对方刚对你说了话，你自己决定要不要回应。":c.why==="remind"?"你又想起了先前在意的事，按今天的情况重新决定。":
      c.peers.length?"碰见同学，有机会走过去说话，也可以继续忙自己的。":"有一点自己的时间。",
    remind,...(c.also?{also:own.filter(e=>c.also!.includes(e.id)).map(e=>e.thought!.concern)}:{}),
    peers:c.peers.map(id=>({id,name:life.actors[id]!.label,doing:lifeActor(r,id).active.map(a=>life.actions[a.id]!.label)})),
    invitation:invitation?label(invitation):null,
    ...(c.notice?{schoolOffer:noticeFor(r,c.notice,c.actor,life)}:{}),
    // Preserve stable slot numbers even as this person's calendar rules out
    // times. A late/conflicting proposal can be heard but can never be booked.
    choices:choices.flatMap((slot,index)=>unavailable(life,story,p,me,slot)?[]:
      [{index,...label(slot),...(slot===extra?{soloOnly:true}:{})}]),
    revisions:menu.offers.filter(x=>x.sources.length).map(({before:_,...proposal})=>
      modern&&!proposal.slot.startsWith("with-")&&proposal.slot!=="habit"?
        {slot:proposal.slot,version:proposal.version}:proposal),practice:practice.map(x=>({id:x.id,when:stamp(x.at),did:life.actions[x.action]!.label}))
  };
  return {self,menu,choices,invitation,booked,data,extra,system:(modern?portraitRules:directions)+(group?"\n"+circleGuide:"")+"\n\n"+self.body+(c.notice?"\n"+invitationInstructions:"")};
}

function reflection(raw:Record<string,Json>,c:Cue,policy:SchoolPolicy,life:LifeConfig){
  const {concern=null,remind=null,floor}=raw;
  const keep=typeof concern==="string"&&concern.length<=250?concern:null;
  const named=(c.version===currentEdition||isCircle(c.version))&&typeof remind==="string"?
    policy.actors.filter(id=>id!==c.actor&&life.actors[id]?.label===remind):[];
  const when=named.length===1&&keep?named[0]!:keep&&typeof remind==="string"&&(remind==="tomorrow"||c.version!==edition&&remind==="evening"||
    policy.actors.includes(remind)&&remind!==c.actor)?remind:null;
  const intent=floor==="ask"||floor==="end"?floor:"share";
  return {concern:keep,remind:when,...(c.version!==edition?{floor:intent as NonNullable<Thought["floor"]>}:{})};
}

function parse(raw:Json,c:Cue,m:ReturnType<typeof materials>,rows:Entry[],policy:NonNullable<InteractionOptions["schoolPair"]>):Thought|null{
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
  const {mind,concern=null,remind=null,gesture=null}=raw;
  if(typeof mind!=="string"||!mind.trim()||mind.length>3000)return null;
  const ignored:string[]=[];
  const inner=reflection(raw,c,policy,policy.life);
  const move=typeof gesture==="string"&&gestures.includes(gesture)?gesture:null;
  const edit=acceptEdit(raw.edit,m.menu,rows,c.actor);
  if(concern!==inner.concern||remind!==null&&!inner.remind)ignored.push("reminder");
  if(move!==gesture)ignored.push("gesture");
  if(!edit&&raw.edit!=null)ignored.push("edit");
  const social=reading(raw,rows,c);
  const proposed=proposal(raw,c,m);
  // A structured retelling must have a source the speaker may share. Do
  // not let its text escape as a normal line if the reference is private.
  const action=isCircle(c.version)&&proposed?.say&&raw.relay!=null&&!social.relay?null:proposed;
  if(raw.take!=null&&!social.take)ignored.push("take");
  if(!action?.say)delete social.relay;
  if(raw.relay!=null&&!social.relay)ignored.push("relay");
  if(!action)ignored.push("action");
  const response=attendance(raw,c.notice);
  return {mind,...inner,...social,...(response?{attendance:response}:{}),gesture:move,edit,...(ignored.length?{ignored}:{}),
    ...action??{peer:null,say:null,choice:"pass",plan:null,cancel:null}};
}

function proposal(raw:Record<string,Json>,c:Cue,m:ReturnType<typeof materials>){
  const {peer=null,say=null,choice,plan=null,cancel=null}=raw;
  if(isCircle(c.version)&&c.reply&&(choice==="leave"||
      c.why==="listen"&&(choice==="listen"||choice==="ignore"||choice==="pass"))){
    if(say!==null||peer!==null||plan!==null||cancel!==null)return null;
    return {peer:null,say:null,choice:choice as Thought["choice"],plan:null,cancel:null};
  }
  if(c.why==="listen"&&choice!=="talk")return null;
  if(say!==null&&(typeof say!=="string"||!say.trim()||say.length>500)||
    peer!==null&&(typeof peer!=="string"||!c.peers.includes(peer))||
    typeof choice!=="string"||!["pass","solo","talk","invite","accept","decline","cancel"].includes(choice))return null;
  const dropping=choice==="cancel"&&m.booked.find(x=>x.id===cancel&&x.cancel);
  if(choice==="cancel"&&!dropping||choice!=="cancel"&&cancel!==null)return null;
  if(dropping&&dropping.with!==peer)return null;
  const speaks=["talk","invite","accept","decline"].includes(choice)||!!(dropping&&dropping.with);
  const silentApproach=(c.version===currentEdition||isCircle(c.version))&&!c.reply&&choice==="talk"&&say===null;
  if(speaks?(!peer||!say&&choice!=="decline"&&!silentApproach):!!say||!!peer&&(!c.reply||choice!=="pass"))return null;
  if((choice==="accept"||choice==="decline")&&(!m.invitation||peer!==c.peers[0]))return null;
  const selected=choice==="invite"||choice==="solo";
  if(selected?typeof plan!=="number"||!Number.isInteger(plan)||!m.choices[plan]:plan!==null)return null;
  if(selected&&c.version!==edition&&!m.data.choices.some(x=>x.index===plan))return null;
  if(choice==="invite"&&m.choices[plan as number]===m.extra)return null;
  if(cancel!==null&&typeof cancel!=="string")return null;
  return {peer:peer??(c.reply?c.peers[0]!:null),say,choice:choice as Thought["choice"],
    plan:choice==="accept"?m.invitation:selected?m.choices[plan as number]!:null,cancel};
}

// Consent is already settled before this graph exists. The ordinary slot
// finder, travel, availability, resource checks and both completions still run.
export function bookActivity(ctx:SimulationContext,life:LifeConfig,e:Pick<Entry,"actor"|"id">,
  t:Pick<Thought,"choice"|"peer"|"plan"|"cancel">,d:Delivery){
  if(t.choice==="cancel"&&t.cancel){
    applyStoryInput(life,ctx,{op:"cancel",id:t.cancel,request:"pair-drop-"+e.id});return;
  }
  if(!t.plan||t.choice!=="accept"&&t.choice!=="solo")return;
  const actors=t.choice==="accept"?[t.peer!,e.actor]:[e.actor];
  const {time,action,place}=t.plan,id="pair-"+e.id;
  if(actors.some(a=>!fitBody(life,lifeActor(ctx,a),action,ctx.nowMs))||time<=ctx.nowMs){d.reason="unavailable";return;}
  const state=storyAt(ctx);
  for(const actor of actors){
    const problem=unavailable(life,state,lifeActor(ctx,actor),actor,t.plan);
    if(problem){d.reason=problem;return;}
  }
  if(Object.keys(state.active).length>=state.limits.active){d.reason="capacity";return;}
  const earliest=Math.ceil((time-ctx.nowMs)/MINUTE),latest=earliest+life.actions[action]!.minutes;
  const branch=(on:string,next:string,tag:string)=>({on,next,tag,effects:[],observations:[]});
  const score=(actor:string)=>({actor,trait:"hobby",weight:0,base:0,threshold:-500});
  const definition={id,version:1,size:"small",entry:"agreed",deadline:latest+3,nodes:{
    agreed:{kind:"choice",start:0,end:1,importance:1,score:score(e.actor),...(actors.length>1?{consents:[score(t.peer!)]}:{}),
      offer:{actors,action,places:[place],earliest,latest},branches:[
        branch("accept","meet","pair-arranged"),branch("decline","failed","pair-full"),branch("timeout","expired","pair-timeout")]},
    meet:{kind:"objective",start:0,end:latest+2,perform:true,importance:1,branches:[
      branch("done","completed","pair-done"),branch("blocked","failed","pair-missed"),branch("timeout","expired","pair-timeout")]}
  }};
  applyStoryInput(life,ctx,json({op:"register",id,request:id,definition}));
  // Recheck from where each participant really is shortly before leaving.
  ctx.scheduleAt(Math.max(ctx.nowMs,time-31*MINUTE),PREPARE,id);
  d.booking=id;
}
function record(ctx:SimulationContext,part:RecordPart){ctx.note(note,json(part));}
function deliver(ctx:SimulationContext,life:LifeConfig,policy:SchoolPolicy,e:Entry,t:Thought){
  const here=(actor:string)=>{
    const p=lifeActor(ctx,actor);
    return location(p)===e.place&&together(p,policy);
  };
  const status:Delivery["status"]=!t.peer?"quiet":!here(e.actor)||!here(t.peer)?"missed":
    !e.reply&&!t.say?"seen":"heard";
  const d:Delivery={at:ctx.nowMs,status,booking:null,reason:null};
  if(isCircle(e.version)&&status==="heard"&&t.say)d.listeners=audience(ctx,policy,records(ctx),e,t);
  if(d.status==="missed")d.reason="left-or-busy";
  else bookActivity(ctx,life,e,t,d);
  record(ctx,{id:e.id,delivery:d});
}
export function registerPair(registry:SimulationRegistry,life:LifeConfig,config:InteractionOptions){
  const policy=config.schoolPair!;
  registry.registerBehavior({id:START,run(ctx,raw){
    if(raw!==edition||!policy.supports(ctx.getAttribute)||enrolled(ctx))throw Error("这条时间线不能重置同学生活");
  }});
  registry.registerBehavior({id:ISSUE,run(ctx,raw){
    if(!enrolled(ctx))throw Error("这局尚未开启同学生活");
    const version=raw&&typeof raw==="object"&&!Array.isArray(raw)?raw.version:null;
    const cue=version===edition?firstEdition(ctx,life,policy):
      opportunity(ctx,life,policy,version===weekEdition||version===currentEdition||typeof version==="string"&&isPortrait(version)?version:circleEdition);
    if(!cue||!sameJson(json(cue),raw))throw Error("这次机会不在眼前");
    record(ctx,{id:cue.id,cue});
  }});
  registry.registerBehavior({id:ANSWER,run(ctx,raw){
    const rows=records(ctx),e=rows.at(-1);
    if(!e||e.at!==ctx.nowMs||e.thought||e.error||!raw||typeof raw!=="object"||Array.isArray(raw)||raw.id!==e.id||
        raw.cursor!==ctx.journalCursor||raw.actor!==e.actor||raw.timeline!==stateOf(ctx).timeline)throw Error("这份选择已过时");
    const t=raw.result&&parse(raw.result,e,materials(ctx,life,config,e),rows,policy);
    if(!t){record(ctx,{id:e.id,error:raw.result?"invalid":"unavailable"});return;}
    record(ctx,{id:e.id,thought:t});
    if(t.peer&&!e.reply)ctx.scheduleAt(ctx.nowMs+MINUTE,ARRIVE,e.id);
    else deliver(ctx,life,policy,e,t);
    if(e.notice&&t.attendance)reconsiderChoice(ctx,e.notice);
  }});
  registry.registerEvent({id:PREPARE,handle(ctx,raw){
    const id=String(raw),c=storyAt(ctx).active[id],s=c?.slot;
    if(!s||c?.status!=="active"||s.stage!=="soft"||!id.startsWith("pair-"))return;
    const coming=s.actors.filter(a=>!s.absent?.includes(a));
    const people=coming.map(a=>lifeActor(ctx,a));
    if(people.some(p=>p.venueHold||p.active.some(a=>a.route||a.origin)||!fitBody(life,p,s.action,ctx.nowMs))){
      applyStoryInput(life,ctx,{op:"cancel",id,request:"unable-"+id});return;
    }
    let depart=s.start;
    for(const [i,p] of people.entries()){
      const path=route(life,lifeEnvironment(ctx),p.place,s.place,ctx.nowMs,coming[i]);
      if(!path)return;
      depart=Math.min(depart,s.start-path.travelMinutes*MINUTE);
    }
    if(depart<ctx.nowMs)return;
    leaveForSlot(ctx,id,depart);
    for(const a of coming)holdVenue(ctx,a,id,depart+1);
  }});
  registry.registerEvent({id:ARRIVE,handle(ctx,id){
    const e=records(ctx).find(e=>e.id===id);
    if(e?.thought&&!e.delivery&&e.at+MINUTE===ctx.nowMs)deliver(ctx,life,policy,e,e.thought);
  }});
}

// The ledger is a projection of the recorded requests and timed deliveries.
// No in-memory turn, credential or pending HTTP promise is resumed on load.
export function checkPairSave(snapshot:EngineSnapshot,policy:SchoolPolicy,life:LifeConfig){
  const rows:Entry[]=[],pending=new Set<string>();
  const fail=()=>{throw Error("同学交流的来源、版本或接收人不符");};
  const story=snapshot.world.attributes[STORY] as StoryState;
  const s=snapshot.world.attributes["interaction.world"] as import("./types.ts").InteractionState;
  checkDirection(snapshot,policy,story,s,life);
  const actor=(key:string)=>policy.actors.includes(key);
  const openingAt=(at:number,index:number,previous=rows)=>pendingOpening({nowMs:at,historyBetween:(from,to,ids)=>
    snapshot.journal.slice(0,index).filter(h=>h.atMs>=from&&h.atMs<=to&&ids.has(h.id))},previous);
  const space=new Earshot();
  let started=false;
  for(const [index,h] of snapshot.journal.entries()){
    if(h.id==="life.action")space.observe(h.payload as import("../life/types.ts").Fact);
    if(h.id===START){
      if(started||h.kind!=="behavior"||h.payload!==edition||!policy.supports(key=>snapshot.world.attributes[key]!))fail();
      started=true;
    }
    if(h.id!==note)continue;
    const part=h.payload as RecordPart;
    const {id,cue,thought,delivery,error}=part;
    if(!started||h.kind!=="note"||h.atMs>snapshot.world.nowMs||!id||[cue,thought,delivery,error].filter(Boolean).length!==1)fail();
    if(cue){
      const source=snapshot.journal[index+1],parent=rows.find(e=>e.id===cue.reply);
      const recalled=cue.reminder?[cue.reminder,...cue.also??[]]:[];
      const group=isCircle(cue.version),side=cue.why==="listen";
      if(cue.notice!==undefined){
        const offers=invitations({nowMs:h.atMs,historyBetween:(from,to,ids)=>
          snapshot.journal.slice(0,index).filter(x=>x.atMs>=from&&x.atMs<=to&&ids.has(x.id))});
        if(!group||cue.opening||cue.reply||!offers.some(x=>x.chain===cue.notice&&x.until>cue.at&&x.actors.includes(cue.actor))||
          rows.some(x=>x.actor===cue.actor&&x.notice===cue.notice))fail();
      }
      if(cue.opening!==undefined){
        const offer=openingAt(cue.at,index);
        if(!group||cue.reply||!offer?.slot||offer.id!==cue.opening||offer.actor!==cue.actor||offer.slot.time<=cue.at)fail();
      }
      const replies=rows.filter(x=>x.reply===cue.reply&&cue.reply!==null);
      if(!group&&![edition,weekEdition,currentEdition].includes(cue.version)||
        cue.also&&(!group&&cue.version!==currentEdition||!cue.reminder||!Array.isArray(cue.also))||
        new Set(recalled).size!==recalled.length||
        cue.version!==edition&&recalled.some(id=>!concerns(rows,cue.actor,cue.at).some(x=>x.id===id))||
        cue.depth!==(parent?parent.depth+1:0)||cue.at!==h.atMs||cue.id!==id||id!=="step-"+rows.length||!actor(cue.actor)||
        !Object.hasOwn(life.places,cue.place)||!cue.peers.every(a=>actor(a)&&a!==cue.actor)||
        source?.id!==ISSUE||!sameJson(source.payload,json(cue))||
        cue.thread!==(group&&parent?threadOf(parent):undefined)||
        side&&(!group||!parent||parent.thought?.peer===cue.actor||!heardBy(parent).includes(cue.actor)||replies.length>0)||
        cue.reply&&(!parent||!contact(parent.delivery)||!side&&parent.thought?.peer!==cue.actor||parent.actor!==cue.peers[0]||
          parent.place!==cue.place||turnedAway(rows,threadOf(parent),cue.actor)||
          replies.some(x=>x.why!=="listen"||x.thought?.say)))fail();
      rows.push({...cue});continue;
    }
    const e=rows.at(-1)!;
    if(!e||id!==e.id||e.delivery||e.error)fail();
    if(thought||error){
      const receipt=snapshot.journal.slice(index+1,index+10).find(x=>x.id===ANSWER);
      const a=receipt?.payload as {actor:string;id:string;timeline:string;cursor:number;result:Json};
      if(!a||a.actor!==e.actor||a.timeline!==s.timeline||a.id!==e.id||a.cursor!==index||h.atMs!==e.at||e.thought)fail();
      if(thought){
        const input=a.result as Record<string,Json>;
        const invalid=thought.ignored?.includes("action");
        const extra=e.opening&&openingAt(e.at,index,rows.slice(0,-1))?.slot;
        const offered=!!extra&&thought.choice==="solo"&&sameJson(json(extra),json(thought.plan));
        const defaultPeer=e.reply&&e.why!=="listen"&&thought.choice!=="leave"?e.peers[0]:null;
        if(!input||thought.mind!==input.mind||thought.attendance!==attendance(input,e.notice)||
          (invalid?!!(thought.peer||thought.say||thought.cancel||thought.plan||thought.choice!=="pass"):
            thought.say!==(input.say??null)||thought.choice!==input.choice||thought.peer!==(input.peer??defaultPeer))||
          thought.peer&&!e.peers.includes(thought.peer)||thought.plan&&!offered&&(!policy.activities.includes(thought.plan.action)||
            life.actions[thought.plan.action]?.place!==thought.plan.place))fail();
        const inner=reflection(input,e,policy,life);
        if(inner.concern!==thought.concern||inner.remind!==thought.remind||inner.floor!==thought.floor)fail();
        const social=reading(input,rows,e);
        if(!thought.say)delete social.relay;
        if(thought.scope!==social.scope||!sameJson(json(thought.relay??null),json(social.relay??null))||
           !sameJson(json(thought.take??null),json(social.take??null)))fail();
        const reader={nowMs:h.atMs,historyBetween:(from:number,through:number,ids:ReadonlySet<string>)=>
          snapshot.journal.slice(0,index).filter(x=>x.atMs>=from&&x.atMs<=through&&ids.has(x.id))};
        const self=selfAt(policy,rows,story,e.actor,e.at,s.since,[]);
        if(thought.edit||input.edit!=null){
          const menu=revisions(reader,life,e.actor,rows,self,policy,story);
          if(!sameJson(json(thought.edit),json(acceptEdit(input.edit,menu,rows,e.actor))))fail();
        }
        e.thought=thought;
        if(thought.peer&&!e.reply)pending.add(id);
      }else if(error)e.error=error;
    }else if(delivery){
      const delayed=pending.delete(id);
      const expected=isCircle(e.version)&&delivery.status==="heard"&&e.thought?.say?
        space.listeners(policy,rows,e,e.thought):null;
      if(!sameJson(json(delivery.listeners??null),json(expected)))fail();
      if(!e.thought||delivery.at!==h.atMs||delivery.at!==e.at+(delayed?MINUTE:0)||
        delayed&&snapshot.journal[index+1]?.id!==ARRIVE||
        (e.thought.peer?delivery.status!=="missed"&&delivery.status!==(!e.reply&&!e.thought.say?"seen":"heard"):delivery.status!=="quiet")||
        (delivery.status==="missed")!==(delivery.reason==="left-or-busy")||
        delivery.booking&&(!["accept","solo"].includes(e.thought.choice)||!e.thought.plan||delivery.reason!==null||
          delivery.status==="missed"||
          delivery.booking!=="pair-"+e.id||!story.inputs.includes(delivery.booking)))fail();
      e.delivery=delivery;
    }
  }
  checkNotices(snapshot,story,policy,rows);
  const departures=snapshot.world.events.filter(e=>e.id===PREPARE&&!String(e.payload).startsWith("pair-mind-"));
  const future=rows.filter(e=>e.delivery?.booking&&e.thought?.plan&&e.thought.plan.time-31*MINUTE>snapshot.world.nowMs);
  if(departures.length!==future.length||future.some(e=>!departures.some(event=>
    event.payload===e.delivery!.booking&&event.atMs===e.thought!.plan!.time-31*MINUTE)))fail();
  const events=snapshot.world.events.filter(e=>e.id===ARRIVE);
  if(events.length!==pending.size||events.some(e=>typeof e.payload!=="string"||!pending.has(e.payload)||
    e.atMs!==rows.at(-1)!.at+MINUTE))fail();
}
