import { DAY_MS } from "../../core/clock.ts";
import type { AttributeReader, SimulationContext } from "../../core/registry.ts";
import { STATE } from "../../interaction/state.ts";
import type { InteractionState } from "../../interaction/types.ts";
import type { FreeMoment } from "../../interaction/voice-book.ts";
import { available } from "../../life/actions.ts";
import { dayNumber, planKey } from "../../life/calendar.ts";
import { personalBias } from "../../life/goals.ts";
import { location, minuteOfDay, weatherAt, weekDay } from "../../life/places.ts";
import { dismissPeriod, holdVenue, lifeActor, lifeEnvironment, reconsiderLife, storyLifeCommand } from "../../life/runtime.ts";
import type { LifeAlternatives } from "../../life/runtime.ts";
import { MINUTE, type LifeConfig, type Person } from "../../life/types.ts";
import { publishWorldFact, STORY, type StoryHooks, type StoryOptions } from "../../story/runtime.ts";
import type { NarrativeFact, StoryState } from "../../story/types.ts";
import { castIds, fieldPeriod as pe } from "./cast.ts";

export const schoolEdition="school-days.v1";
export const bell="town.bell";
const notice=pe.start-15, end=pe.start+pe.window;
const schoolDay=(d:number)=>pe.days.includes(weekDay(d));
const active=(read:AttributeReader)=>(read("town.life") as {schoolEdition?:string}).schoolEdition===schoolEdition;
const at=(day:number,minute:number)=>day*DAY_MS+minute*MINUTE;
const morning="morning-class";
const attendance=(p:Person,day:number)=>p.plans[planKey(day,morning)];
const inClass=(p:Person,day:number)=>["on-time","late"].includes(attendance(p,day)??"")&&
  !p.active.some(r=>r.id==="sleep")&&location(p)==="classroom";
export const schoolWords:Record<string,string>={
  "pe-next":"老师说上午最后一节是体育课，十一点十分上课，出发前看天气。",
  "pe-rain":"老师说下雨了，上午的体育课改成在教室自习。",
  "pe-stop":"体育课中途下起了雨，老师叫大家先回教室。",
  "pe-ran":"体育课上，我在操场跑了步。",
  "study-sketch":"体育课改自习的那会儿，我在速写本上画了几笔。",
  "study-read":"体育课改自习的那会儿，我读了一阵推理小说。",
  "study-homework":"体育课改自习的那会儿，我整理了笔记和作业。",
  "study-desk-rest":"体育课改自习的那会儿，我在座位上歇了一阵。",
};
// Captions describe actions only. No thoughts or knowledge of the cause of rain.
export const schoolCaptions:Record<string,string>={
  "pe-next":"下课铃响了。下一节体育课，十一点十分集合。",
  "pe-rain":"下雨了。老师通知大家不用去操场，体育课改成教室自习。",
  "pe-stop":"雨落在跑道上。老师叫大家先回教室。",
  "pe-ran":"体育课上，澪在操场跑了步。",
  "study-sketch":"没去成操场。澪在自习课上画了几笔速写。",
  "study-read":"体育课改成了自习。澪翻了几页推理小说。",
  "study-homework":"体育课改成了自习。澪趁这会儿理了理笔记和作业。",
  "study-desk-rest":"没去成操场。澪坐在课桌前歇了一会儿。",
};
const choices:Record<string,string>={sketch:"画几笔速写",read:"翻翻推理小说",homework:"整理笔记和作业","desk-rest":"在座位上歇一阵"};
const options=(p:Person)=>Object.keys(choices).filter(id=>id==="sketch"?available({person:p},"sketchbook")>0:
  id==="read"?available({person:p},"novel")>0:true);

export function nextBell(after:number) {
  for(let d=dayNumber(after);;d++)if(schoolDay(d)){
    for(const minute of [notice,pe.start])if(at(d,minute)>after)return at(d,minute);
  }
}

// Split the existing morning, never add another attendance credit. A school
// closure, personal leave or already amended timetable always takes precedence.
export function tomorrowClasses(ctx:SimulationContext,life:LifeConfig) {
  const day=dayNumber(ctx.nowMs)+1;
  if(!schoolDay(day))return;
  for(const actor of castIds){
    const p=lifeActor(ctx,actor),base=life.actors[actor]!.weekly.find(x=>x.id===morning)!;
    if(p.overrides[planKey(day,morning)]!==undefined)continue;
    storyLifeCommand(life,ctx,{type:"schedule",actor,day,id:morning,
      override:{place:base.place,start:base.start,window:notice-base.start}});
  }
}
const factsToday=(s:StoryState,day:number)=>{
  const events:NarrativeFact[]=[];
  for(let i=s.facts.length-1;i>=0&&s.facts[i]!.at>=day*DAY_MS;i--){
    const f=s.facts[i]!;
    if(f.chain===null&&f.kind==="objective"&&Object.hasOwn(schoolWords,f.tag))events.push(f);
  }
  return events;
};
const posted=(events:NarrativeFact[])=>events.find(f=>f.tag==="pe-rain"||f.tag==="pe-stop");
const raining=(ctx:SimulationContext,life:LifeConfig)=>{
  const env=lifeEnvironment(ctx);
  // Rain at the classroom windows can keep the class in. Clearing that
  // single window doesn't also dry the field. Home weather is not school weather.
  return ["field","classroom"].some(place=>weatherAt(life,env,place)==="rain");
};
type Claims=StoryHooks["claims"];

function rainNotice(ctx:SimulationContext,life:LifeConfig,claims:Claims,roster:string[],cause?:string) {
  const underway=minuteOfDay(ctx.nowMs)>=pe.start;
  const tag=underway?"pe-stop":"pe-rain", day=dayNumber(ctx.nowMs);
  const surveyed=!!lifeEnvironment(ctx).circulation;
  const informed=roster.filter(id=>{
    const p=lifeActor(ctx,id);
    // Classmates already crossing the campus can hear the recall too.
    const between=surveyed&&p.active.some(r=>r.toward==="track"&&
      r.route?.nodes[0]==="classroom"&&r.route.nodes.at(-1)==="field");
    return !p.active.some(r=>r.id==="sleep")&&(inClass(p,day)||location(p)==="field"||between);
  });
  for(const actor of roster){
    if(lifeActor(ctx,actor).overrides[planKey(day,pe.id)])dismissPeriod(life,ctx,actor,pe.id);
    if(!underway&&informed.includes(actor)&&(!surveyed||location(lifeActor(ctx,actor))==="classroom"))
      waitForBell(ctx,actor,at(day,pe.start));
  }
  const carry=!underway&&informed.includes("lead")?options(lifeActor(ctx,"lead")):[];
  publishWorldFact(ctx,life,{tag,importance:3,actors:informed,place:underway?"field":"classroom",
    causeIds:cause?[cause]:[],data:{carry},observations:informed.map(actor=>({actor,tag,channel:"notified"}))},claims);
}

function waitForBell(ctx:SimulationContext,actor:string,until:number){
  const p=lifeActor(ctx,actor);
  if(!p.venueHold||p.venueHold.origin===bell)holdVenue(ctx,actor,bell,until);
}

export function schoolBell(ctx:SimulationContext,life:LifeConfig,claims:Claims) {
  const day=dayNumber(ctx.nowMs);
  if(minuteOfDay(ctx.nowMs)===notice){
    const roster=castIds.filter(actor=>inClass(lifeActor(ctx,actor),day));
    if(!roster.length)return;
    if(raining(ctx,life))return rainNotice(ctx,life,claims,roster);
    const tag="pe-next";
    publishWorldFact(ctx,life,{tag,importance:1,actors:roster,place:"classroom",data:null,
      observations:roster.map(actor=>({actor,tag,channel:"notified"}))},claims);
    for(const actor of roster){
      // The original edition releases everyone together four minutes
      // early. A measured trip has its own preparation and departure.
      if(!lifeEnvironment(ctx).circulation)waitForBell(ctx,actor,at(day,pe.start-pe.lead!));
      storyLifeCommand(life,ctx,{type:"schedule",actor,id:pe.id,day,
        override:{start:pe.start,window:pe.window,place:pe.place}});
    }
  }else{
    const moved=posted(factsToday(ctx.getAttribute(STORY) as StoryState,day));
    if(moved)for(const id of moved.actors)reconsiderLife(ctx,id,bell);
  }
}

export function weatherAtSchool(ctx:SimulationContext,life:LifeConfig,claims:Claims){
  const now=minuteOfDay(ctx.nowMs),day=dayNumber(ctx.nowMs);
  if(!active(ctx.getAttribute)||now<notice||now>=end||!schoolDay(day)||!raining(ctx,life))return;
  const events=factsToday(ctx.getAttribute(STORY) as StoryState,day),outdoor=events.find(f=>f.tag==="pe-next");
  if(!outdoor||posted(events))return;
  rainNotice(ctx,life,claims,outdoor.actors,outdoor.id);
}

// Only the actor's own delivered preference counts. A request in the incoming
// text, or a draft from an earlier day, never supplies an action to the engine.
export const lessonChoices:LifeAlternatives=(read,w)=>{
  const minute=minuteOfDay(w.now),day=dayNumber(w.now);
  const surveyed=!!w.env.circulation;
  if(minute<(surveyed?notice:pe.start)||minute>=end||!schoolDay(day)||!active(read))return [];
  const here=location(w.person);
  if(here!=="classroom"&&here!=="field"||w.person.venueHold)return [];
  const events=factsToday(read(STORY) as StoryState,day),moved=posted(events);
  if(!moved)return [];
  if(here==="field"&&events.some(f=>f.tag==="pe-next"&&f.actors.includes(w.actor)))
    return [{action:"desk-rest",source:"return-to-desk",score:80}];
  if(minute<pe.start||!moved.actors.includes(w.actor)||!inClass(w.person,day))return [];
  if(moved.tag==="pe-stop")return [{action:"desk-rest",source:"return-to-desk",score:80}];
  if(minute!==pe.start&&(!surveyed||w.arrivedFor!=="desk-rest"))return [];
  const p=w.person,t=p.traits,energy=p.attributes.energy??50;
  const s=read(STATE) as InteractionState;
  const preference=w.actor==="lead"?Object.values(s.turns).reverse().find(turn=>
    turn.actor===w.actor&&turn.encounter?.free?.id===moved.id&&turn.reaction?.useTime&&
    (turn.reply?.at??turn.silence?.at??Infinity)<w.now)?.reaction?.useTime:undefined;
  const interest:Record<string,number>={
    sketch:(t.sketch??0)+.24*(t.rainy??0),read:(t.detective??0)+.12*(t.resolve??0),
    homework:.74*(t.responsible??0)+.2*(t.resolve??0)+Math.max(0,60-p.attributes.knowledge!),
    "desk-rest":Math.max(0,86-energy),
  };
  return options(p).filter(action=>!surveyed||w.config.actions[action]!.minutes<=end-minute)
    .map(action=>({action,source:"self-study",
    score:48+.4*interest[action]!+personalBias(w.config.personal?.[w.actor],p,action,w.goal)+(preference===action?18:0)}));
};

export const schoolActivity:NonNullable<StoryOptions["activity"]>=(ctx,_life,change,publish)=>{
  const when=minuteOfDay(ctx.nowMs),day=dayNumber(ctx.nowMs);
  const surveyed=!!lifeEnvironment(ctx).circulation;
  if(when<(surveyed?notice:pe.start)||when>pe.start+60||!schoolDay(day)||!active(ctx.getAttribute))return;
  if(when<pe.start){
    if(location(change.after)==="classroom"&&change.facts.some(f=>f.phase==="complete"&&f.action==="walk")
      &&posted(factsToday(ctx.getAttribute(STORY) as StoryState,day))?.actors.includes(change.id))
      waitForBell(ctx,change.id,at(day,pe.start));
    return;
  }
  if(when<end&&location(change.after)==="classroom"&&change.facts.some(f=>
    f.phase==="start"&&((when===pe.start||surveyed)&&Object.hasOwn(choices,f.action)||f.action==="desk-rest"))){
    const moved=posted(factsToday(ctx.getAttribute(STORY) as StoryState,day));
    if(moved?.actors.includes(change.id))waitForBell(ctx,change.id,at(day,end));
  }
  for(const f of change.facts){
    if(f.phase!=="complete")continue;
    const run=change.before.active.find(r=>r.serial===f.serial);
    if(!run)continue;
    const ran=run.plan===planKey(day,pe.id);
    const byBell=run.start===at(day,pe.start);
    const uponReturn=surveyed&&run.start>at(day,pe.start)&&when<=end;
    if(!ran&&(!byBell&&!uponReturn||f.place!=="classroom"||!Object.hasOwn(choices,f.action)))continue;
    const events=factsToday(ctx.getAttribute(STORY) as StoryState,day);
    const cause=ran?events.find(row=>row.tag==="pe-next"):posted(events);
    if(!cause?.actors.includes(change.id)||!ran&&!byBell&&cause.tag!=="pe-rain")continue;
    const tag=ran?"pe-ran":"study-"+f.action;
    publish({tag,actors:[change.id],place:f.place,importance:2,causeIds:[cause.id],data:{serial:f.serial},
      observations:[{actor:change.id,tag,channel:"experienced"}]});
  }
};

// Freeze the observed side of a timetable change at the hearing cursor, not at
// model completion. Rebuilding a saved turn cannot see the rest of its day.
export function schoolMoment(story:StoryState,own:ReadonlySet<string>,now:number):FreeMoment|undefined {
  const day=dayNumber(now);
  if(!schoolDay(day)||minuteOfDay(now)<notice)return;
  const events=factsToday(story,day).filter(f=>f.at<=now&&own.has(f.id)&&f.actors.includes("lead"));
  const last=events[0];
  if(!last)return;
  const text=schoolWords[last.tag]!;
  if(last.tag==="pe-next"&&minuteOfDay(now)>=pe.start)return;
  return {id:last.id,text,at:last.at,...last.causes[0]?{follows:last.causes[0].id}:{},
    ...last.tag==="pe-rain"&&minuteOfDay(now)<pe.start?offer(last,day):{}};
}
function offer(last:NarrativeFact,day:number){
  const data=last.data;
  if(!data||typeof data!=="object"||Array.isArray(data)||!Array.isArray(data.carry))return {};
  const allowed=data.carry.filter((key):key is string=>typeof key==="string"&&Object.hasOwn(choices,key));
  return {place:"classroom",until:at(day,pe.start),options:Object.fromEntries(allowed.map(key=>[key,choices[key]!]))};
}
