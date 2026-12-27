import { DAY_MS, nextVirtualMidnight } from "../../core/clock.ts";
import type { SimulationEngine } from "../../core/engine.ts";
import type { Json } from "../../core/json.ts";
import type { SimulationContext, SimulationRegistry } from "../../core/registry.ts";
import type { EngineSnapshot } from "../../core/world.ts";
import { GRANT } from "../../divine/protocol.ts";
import { grantContextualPower } from "../../divine/runtime.ts";
import { awakening, isAwakeningStage, powerEdition, TOWN_AWAKENING, TOWN_POWER_EDITION, townPolicy, townPowerFallbacks } from "./power-rules.ts";
import type { AwakeningStage } from "./power-rules.ts";
import { project } from "../../life/attributes.ts";
import { dayNumber } from "../../life/calendar.ts";
import { location, minuteOfDay, weekDay } from "../../life/places.ts";
import { DELIVERY, firstDeliveryAfter, giftItem, lifeActor, lifeEnvironment, storyLifeCommand, storyLifeEffects } from "../../life/runtime.ts";
import { MINUTE } from "../../life/types.ts";
import type { LifeConfig } from "../../life/types.ts";
import { publishWorldFact, signal, STORY } from "../../story/runtime.ts";
import type { StoryHooks, StoryOptions, WorldFact } from "../../story/runtime.ts";
import type { StoryState } from "../../story/types.ts";
import { crisisIds } from "./crises.ts";
import { classSupport, reviewCrisisFacts } from "./crisis-review.ts";
import type { ClassSupport } from "./crisis-review.ts";
import { recordTownPortraits } from "./portraits.ts";
import { circulation, survey } from "./map.ts";
import { bell, nextBell, schoolBell, schoolEdition, tomorrowClasses } from "./school.ts";

export const townRules = "asakura-town.v1";
export const townStart = {seed:20261206,startMs:Date.UTC(2026,11,6,18)};
const TOWN = "town.life";
const REVIEW = "town.review";
const RAIN = "town.rain";
const START = "town.start";
const LIVED_STORIES = "lived-stories.v1";
const LINKED_STORIES = "lived-stories.v2";
const ENDED = "town.ending";
const RAIN_DURATION = 4*60*MINUTE;
const lead = "lead";
export const calibration = {
  reviewMinute:1330, // 22:10; reviews actual activity since the preceding review.
  schoolExposureChance:.64, campusHoldDays:24, campusRecoveryDays:4, friendSocialDays:3,
  friendshipTalks:1, durableBudgetDays:5, budgetMinimum:44, steadyStudyDays:8, steadyStudyKnowledge:69,
  lateStudyNewsAt:46, familyTransfer:110, meaningfulStrain:19, severeStreak:5, goodDays:9,
  poorDaysForBadge:3, socialStrainAt:43, minimumHope:53, minimumEase:50, leaveEnergy:21, reserveBalance:310,
};
type Ending = { kind:"good"|"bad"; at:number; causeIds:string[] };
type Day = { meals:number; lessons:number; reviewed:number; exposure:boolean; incident:boolean; activity:boolean; supportFrom?:ClassSupport };
export type TownLife = {
  storyEdition?:1|2;
  schoolEdition?:typeof schoolEdition;
  powerEdition?:typeof TOWN_POWER_EDITION;
  crisisEdition?:2; // V1 runs keep their embedded main stories and original recovery rules.
  started:number; reviewed:number; meals:number; comfortableDays:number; difficultDays:number; studyDays:number;
  safeSchoolDays:number; incidents:number; hardship:number; severe:number; stable:number;
  teacherAt:number|null; tutorAt:number|null; familyAt:number|null; budgetingAt:number|null;
  friendTalks:number; noteExchanges:number; day:Day;
  met:Record<string,string[]>; made:Record<string,boolean>;
};
const newDay = ():Day => ({meals:0,lessons:0,reviewed:0,exposure:false,incident:false,activity:false});
const fresh = ():TownLife => ({
  crisisEdition:2,started:0,reviewed:0,meals:0,comfortableDays:0,difficultDays:0,studyDays:0,safeSchoolDays:0,incidents:0,
  hardship:0,severe:0,stable:0,teacherAt:null,tutorAt:null,familyAt:null,budgetingAt:null,friendTalks:0,noteExchanges:0,
  day:newDay(),met:{},made:{},
});
function firstReviewAfter(start: number) {
  const at=dayNumber(start)*DAY_MS+calibration.reviewMinute*MINUTE;
  return at>start ? at : at+DAY_MS;
}
const firstWeatherAfter = (start: number) => nextVirtualMidnight(start)+9*60*MINUTE;
const powerPolicy=townPolicy();
export const contextualGrant={note:TOWN_AWAKENING,stages:Object.keys(awakening)};
const awaken=(ctx:SimulationContext,stage:AwakeningStage)=>{
  if (powerEdition(ctx.getAttribute)) grantContextualPower(ctx,contextualGrant,powerPolicy,stage,awakening[stage].reason);
};
const stateOf = (ctx:SimulationContext) => ctx.getAttribute(TOWN) as TownLife;
export const townStats = (engine:SimulationEngine) => engine.attribute(TOWN) as TownLife;
export const townEnding = (engine:SimulationEngine) => engine.attribute(ENDED) as Ending | null;

export class TownSaveError extends Error {}
const object = (value: Json|undefined): value is Record<string,Json> => !!value && typeof value==="object" && !Array.isArray(value);
const count = (value: Json|undefined): value is number => typeof value==="number" && Number.isSafeInteger(value) && value>=0;

// Read only: the snapshot must already have the next events, never replay or repair it here.
export function assertTownRestore({world,journal}:EngineSnapshot, life:LifeConfig) {
  const fail=(reason:string):never=>{throw new TownSaveError(reason);};
  const s=world.attributes[TOWN], ending=world.attributes[ENDED];
  if (!object(s) || !count(s.started) || s.started===0 || s.started>world.nowMs)
    return fail("正式小镇的开局状态不正确");
  const stories=world.attributes[STORY] as StoryState|undefined;
  if (s.crisisEdition!==undefined && s.crisisEdition!==2 || !stories || !crisisIds.every(id=>{
    const chain=stories.active?.[id] ?? stories.archive?.[id];
    const graph=chain && stories.definitions?.[id+"@"+chain.version];
    // Previously imported V1 playtest revisions retain their required entry and may have a later version number.
    return chain?.definition===id && graph && (s.crisisEdition===2 ? chain.version>=2 && graph.entry!=="situation" : graph.entry==="situation");
  }))
    return fail("正式小镇的危机定义版本与开局不一致");
  const start=s.started, day=s.day;
  if (!object(day) || !["meals","lessons","reviewed"].every(key=>count(day[key])) ||
      !["exposure","incident","activity"].every(key=>typeof day[key]==="boolean") ||
      day.supportFrom!==undefined && (typeof day.supportFrom!=="string" || !Object.hasOwn(classSupport,day.supportFrom)))
    return fail("小镇每日记录格式不正确");
  const counts=["reviewed","meals","comfortableDays","difficultDays","studyDays","safeSchoolDays","incidents","severe","stable","friendTalks","noteExchanges"];
  if (!counts.every(key=>count(s[key])) || typeof s.hardship!=="number" || !Number.isFinite(s.hardship) || s.hardship<0 ||
      !["teacherAt","tutorAt","familyAt","budgetingAt"].every(key=>{
        const at=s[key]; return at===null || count(at) && at>=start && at<=world.nowMs;
      }) || !object(s.made) || !Object.values(s.made).every(value=>typeof value==="boolean") ||
      !object(s.met) || !Object.values(s.met).every(people=>Array.isArray(people) &&
        people.every(actor=>typeof actor==="string" && Object.hasOwn(life.actors,actor))))
    return fail("小镇生活状态格式不正确");
  if (ending!==null && (!object(ending) || (ending.kind!=="good" && ending.kind!=="bad") ||
      !count(ending.at) || ending.at<start || ending.at>world.nowMs ||
      !Array.isArray(ending.causeIds) || !ending.causeIds.every(id=>typeof id==="string")))
    return fail("小镇结局记录格式不正确");

  const firstReview=firstReviewAfter(start), firstWeather=firstWeatherAfter(start);
  const reviewClock={at:firstReview,label:"每日危机结算"}, weatherClock={at:firstWeather,label:"天气更新"};
  const clocks=new Map([[REVIEW,reviewClock],[RAIN,weatherClock],[DELIVERY,{at:firstDeliveryAfter(start),label:"商店补货"}]]);
  if (s.powerEdition!==undefined && s.powerEdition!==TOWN_POWER_EDITION) return fail("未知的权能规则版本");
  const modern=s.powerEdition===TOWN_POWER_EDITION;
  if (s.storyEdition!==undefined && ((s.storyEdition!==1 && s.storyEdition!==2) || !modern)) return fail("未知的生活叙事版本");
  if(s.schoolEdition!==undefined&&(s.schoolEdition!==schoolEdition||s.storyEdition!==2))return fail("未知的学校课表版本");
  const env=world.attributes["life.environment"] as {circulation?:string;survey?:string};
  const boot=journal.find(e=>e.kind==="behavior"&&e.id==="life.boot");
  if((env?.survey!==undefined&&env.survey!==survey)||
    (env?.circulation!==undefined&&(!s.schoolEdition||env.circulation!==circulation))||
    (boot?.payload??null)!==(env?.survey??env?.circulation??null))return fail("小镇动线版本不一致");
  if(s.schoolEdition)clocks.set(bell,{at:nextBell(start),label:"学校铃声"});
  else if(world.events.some(e=>e.id===bell)||journal.some(e=>e.kind==="event"&&e.id===bell))return fail("旧课表不应有学校铃声");
  const grants=townPowerFallbacks(start,modern);
  const early=new Set<string>();
  if (ending?.kind==="good") grants.set("final",ending.at as number);
  const takeGrant=(payload:Json,atMs:number)=>{
    if (typeof payload!=="string" || grants.get(payload)!==atMs) return fail("神权解锁时间或阶段不正确");
    grants.delete(payload);
  };
  const clearAt=()=>weatherClock.at-DAY_MS+RAIN_DURATION;
  let started=false, lastClear:number|undefined;
  // At an exact deadline the journal tells us whether the event already ran.
  for (const event of journal) {
    if (event.kind==="behavior" && event.id===START) {
      if (started || event.atMs!==start || event.payload!==(env.circulation??s.schoolEdition??(s.storyEdition===2?LINKED_STORIES:s.storyEdition?LIVED_STORIES:modern?TOWN_POWER_EDITION:null)))
        return fail("小镇开局与存档记录不一致");
      started=true;
    }
    if (event.kind==="note" && event.id===TOWN_AWAKENING) {
      const d:Json=event.payload;
      const stage=object(d) && typeof d.stage==="string" ? d.stage : "";
      if (!modern || !started || !object(d) || Object.keys(d).length!==2 || !isAwakeningStage(stage) ||
          d.reason!==awakening[stage].reason || early.has(stage) || !grants.has(stage) ||
          event.atMs<start || event.atMs>grants.get(stage)!) return fail("情境觉醒记录与小镇历史不一致");
      early.add(stage);
    }
    if (event.kind!=="event") continue;
    if (event.id===GRANT) takeGrant(event.payload,event.atMs);
    if (event.id===RAIN && event.payload==="clear") {
      lastClear=event.atMs;
      continue;
    }
    const clock=clocks.get(event.id);
    if (!clock) continue;
    if (event.atMs!==clock.at || event.payload!==null) return fail(clock.label+"的历史记录不连续");
    clock.at=event.id===bell?nextBell(clock.at):clock.at+DAY_MS;
  }
  if (!started) return fail("缺少小镇开局记录");
  if (s.reviewed!==(reviewClock.at-firstReview)/DAY_MS) return fail("每日危机结算次数与存档记录不一致");

  if (ending?.kind==="bad") {
    if (ending.at!==world.nowMs || ending.at!==reviewClock.at-DAY_MS ||
        world.events.some(event=>event.id===REVIEW)) return fail("坏结局的停表记录不正确");
    return; // A stopped timeline does not need future deliveries, weather or unlocks.
  }
  for (const [id,clock] of clocks) {
    const pending=world.events.filter(event=>event.id===id && (id!==RAIN || event.payload===null));
    if (!pending.length) return fail("缺少下次"+clock.label);
    if (pending.length!==1 || pending[0]!.atMs!==clock.at || clock.at<world.nowMs || pending[0]!.payload!==null)
      return fail(clock.label+"的定时事件重复或时间不正确");
  }
  const clears=world.events.filter(event=>event.id===RAIN && event.payload!==null);
  if (clears.length && (clears.length!==1 || weatherClock.at===firstWeather || clears[0]!.payload!=="clear" ||
      clears[0]!.atMs!==clearAt() || clears[0]!.atMs<world.nowMs || lastClear===clearAt())) return fail("雨停时间不正确");
  for (const event of world.events) if (event.id===GRANT) {
    if (event.atMs<world.nowMs) return fail("神权解锁时间已过");
    takeGrant(event.payload,event.atMs);
  }
  if (grants.size) return fail("缺少尚未触发的神权解锁");
}
const studies = ["homework","library-study","team-project","tutoring","school-exam"];
const meals = ["eat-home","eat-bento","eat-lunch"];
const classes = ["morning-class","afternoon-class"];
const ownTime = ["read","sketch","riverside","library-read","park-bench","street-walk"];
const townActivities = new Set(["sit-cafe","movie","shared-reading","talk-old-friend","teacher-talk",
  "make-budget","family-call","compare-roles","cook","cook-fresh",...studies,...classes,...meals,...ownTime]);
const observe = (tag:string,actors:string[],place:string|null,causes:string[]=[],importance=3,data:Json=null):WorldFact => ({
  tag,place,actors,causes,importance,data,
  observations:actors.map(actor => ({actor,tag,channel:"experienced"})),
});

// This is a remembered absence, not a pairing rule. If Chinatsu was
// present at any point while Mio was eating, err on the side of silence.
function apartAtSchool(ctx:SimulationContext,life:LifeConfig,place:string,started:number){
  const minute=minuteOfDay(ctx.nowMs);
  if(life.places[place]?.parent!=="school"||minute<710||minute>=810||
    location(lifeActor(ctx,"chinatsu"))===place)return false;
  return !ctx.historyBetween(started,ctx.nowMs,new Set(["life.action"])).some(h=>{
    const a=h.payload;
    return h.id==="life.action"&&object(a)&&a.actor==="chinatsu"&&
      (a.place===place||a.phase==="complete"&&a.destination===place);
  });
}
const budgetAwakeningBalance=120; // Initial calibration, not a fixed rule for all content.
export const observeTown: NonNullable<StoryOptions["activity"]> = (ctx,life,change,publish) => {
  if (change.id===lead && powerEdition(ctx.getAttribute)) {
    const here=location(change.after);
    if (here!==null && life.places[here]?.category==="outdoor" &&
        change.facts.some(f=>f.phase==="start" || f.phase==="complete")) awaken(ctx,"discover-weather");
    if (change.facts.some(f=>f.phase==="fail" && /resource|funds|stock/.test(f.reason??"")) ||
        change.facts.some(f=>f.phase==="complete" && !!life.actions[f.action]?.purchase) &&
        (change.after.resources.cny??0)<budgetAwakeningBalance &&
        (change.after.resources.cny??0)<(change.before.resources.cny??0)) awaken(ctx,"discover-gift");
    if (change.facts.some(f=>f.phase==="fail" && (f.reason==="closed" || f.reason==="destination-closed")) ||
        change.after.decision?.at===ctx.nowMs &&
        change.after.decision.candidates.some(candidate=>candidate.reason==="closed" || candidate.reason==="destination-closed"))
      awaken(ctx,"discover-passage");
  }
  if ((change.id===lead || change.id==="rina") && change.facts.some(x=>x.phase==="start" && classes.includes(x.action))) {
    const other = change.id===lead ? "rina" : lead;
    if (location(change.after)==="classroom" && location(lifeActor(ctx,other))==="classroom") {
      const s=stateOf(ctx);
      if (!s.day.exposure) {
        s.day.exposure=true;
        if (!supported(s,ctx.nowMs) && ctx.random()<calibration.schoolExposureChance) {
          s.day.incident=true;
          s.incidents++;
          awaken(ctx,"discover-oracle");
          publish({ ...observe("campus-incident",[lead],"classroom",["exclusion-history"],3,
            {description:"分组时澪又被晾在外面。"}), actors:[lead,"rina","classmates"],
            relationships:[{from:lead,to:"rina",delta:-1.8},{from:"rina",to:lead,delta:-.75}] });
          if (s.crisisEdition===2 && s.incidents===3) {
            s.made["campus-repeated"]=true;
            publish(observe("campus-repeated",[lead],"classroom",["campus-incident"]));
          }
        }
        ctx.setAttribute(TOWN,s);
      }
    }
  }
  const f = change.facts.find(f => f.phase === "complete" && townActivities.has(f.action));
  if (!f) return;
  const s = stateOf(ctx);
  const actionStory = s.crisisEdition===2 && f.origin ? ctx.getAttribute(STORY) as StoryState : null;
  const slot = f.origin ? actionStory?.active[f.origin]?.slot : null;
  const occasion = slot && slot.action===f.action && slot.stage==="actual"
    ? actionStory!.facts.slice().reverse().find(row=>row.chain===f.origin && row.tag==="appointment-started") : undefined;
  const publishAction = (event:WorldFact) => publish(occasion ? {...event,causeIds:[...(event.causeIds ?? []),occasion.id]} : event);
  const publishOnce = (tag:string, actors:string[], causes:string[]=[], causeIds:string[]=[], importance=3) => {
    if (s.made[tag]) return;
    s.made[tag] = true;
    publishAction({...observe(tag,actors,f.place,causes,importance),causeIds});
  };
  if (change.id === "chinatsu" && f.action === "sit-cafe") publishOnce("chi-cafe-visited",[]);
  if (change.id === "rina" && f.action === "movie") publishOnce("ri-film-seen",[]);
  if (change.id === "rina" && f.action === "team-project") publishOnce("ri-project-done",[]);
  if (change.id === lead) {
    if (s.crisisEdition===2) {
      if (classes.includes(f.action)) {
        const support=schoolSupport(s,ctx.nowMs);
        if (support) {
          s.day.supportFrom=support;
          // She can use the filled page in a later lesson even if the
          // teacher had already found her a group before it was signed.
          const usedHerSheet=s.storyEdition===2&&support==="work-split-signed";
          publishOnce(classSupport[support].used,usedHerSheet?[lead]:[],[support],[],1);
        }
      }
      if(!s.made["lunch-apart"]&&meals.includes(f.action)){
        const run=change.before.active.find(r=>r.serial===f.serial);
        const separate=lifeEnvironment(ctx).circulation===circulation?
          run&&apartAtSchool(ctx,life,f.place,run.start):
          f.action==="eat-lunch"&&location(lifeActor(ctx,"chinatsu"))!==f.place;
        if(separate)publishOnce("lunch-apart",[lead],["friendship-history"]);
      }
      if ((s.day.lessons>0 || s.studyDays>0) && ["homework","library-study"].includes(f.action))
        publishOnce("study-outline",[lead],["grades-history"]);
      if (s.tutorAt!==null && ctx.nowMs>s.tutorAt && ["homework","library-study","school-exam"].includes(f.action))
        publishOnce("study-retried",[lead],["study-help"]);
      if (ownTime.includes(f.action) && !s.made["friend-own-time"] && (s.friendTalks>0 || s.made["campus-safe"])) {
        const source=s.friendTalks>0?"friend-heard":"campus-safe";
        const first=(ctx.getAttribute(STORY) as StoryState).facts.find(row=>row.tag===source);
        if (first && dayNumber(first.at)<dayNumber(ctx.nowMs)) publishOnce("friend-own-time",[lead],[source]);
      }
      const onBudget=s.budgetingAt!==null && ctx.nowMs-s.budgetingAt<7*DAY_MS;
      if (onBudget && ["cook","cook-fresh"].includes(f.action)) publishOnce("pantry-cooked",[],["budget-plan"]);
      if (onBudget && f.action==="eat-home" && s.made["pantry-cooked"])
        publishOnce("meal-from-plan",[lead],["pantry-cooked"]);
      if (meals.includes(f.action)) {
        if (s.familyAt!==null && ctx.nowMs>s.familyAt) publishOnce("meal-after-call",[],["family-help"]);
        if ((change.after.resources.cny ?? 0)>=calibration.reserveBalance)
          publishOnce("meal-with-reserve",[],["budget-history"]);
      }
    }
    if (meals.includes(f.action)) s.day.meals++;
    if (classes.includes(f.action)) s.day.lessons++;
    if (studies.includes(f.action)) s.day.reviewed++;
    if (["read","sketch","riverside","shared-reading"].includes(f.action)) s.day.activity = true;
    if (f.action === "teacher-talk") {
      s.teacherAt = ctx.nowMs;
      publishAction(observe("teacher-listened",[lead],f.place,["exclusion-history"]));
      storyLifeEffects(life,ctx,lead,"teacher-listened",{}, {ease:8,joy:3});
    }
    if (f.action === "tutoring") {
      s.tutorAt = ctx.nowMs;
      publishAction(observe("study-help",[lead],f.place,["grades-history"]));
    }
    if (f.action === "make-budget") {
      s.budgetingAt = ctx.nowMs;
      publishAction(observe("budget-plan",[lead],f.place,["budget-history"]));
      storyLifeCommand(life,ctx,{type:"opportunity",actor:lead,id:"keep-budget"});
    }
    if (f.action === "family-call" && s.familyAt === null) {
      s.familyAt = ctx.nowMs;
      publishAction(observe("family-help",[lead],f.place,["household","budget-history"]));
      storyLifeEffects(life,ctx,lead,"family-food-transfer",{resources:{cny:calibration.familyTransfer}}, {ease:5});
      signal(ctx,["actor:lead:resource:cny"]);
    }
    if (f.action === "school-exam") publishAction(observe("exam-finished",[lead],f.place,["exam-notice"]));
  }
  if (f.origin && (["talk-old-friend","shared-reading"].includes(f.action) ||
      s.crisisEdition===2 && (f.origin==="campus-crisis"||s.storyEdition&&f.origin==="episode-recheck"||
        s.storyEdition===2&&f.origin==="episode-return-form") && f.action==="compare-roles")) {
    // Failed meetings in a multi-step model proposal may share a chain ID with a later invitation.
    // Match both completions against the same accepted slot before writing a shared memory.
    if (s.crisisEdition===2 && (!occasion || !slot || slot.actors.length!==2 ||
        !slot.actors.includes(f.actor) || slot.place!==f.place)) {
      ctx.setAttribute(TOWN,s);
      return;
    }
    const meeting = occasion ? f.origin+"/"+occasion.id : f.origin;
    const pair = s.met[meeting] ??= [];
    if (!pair.includes(f.actor)) pair.push(f.actor);
    if (pair.length === 2) {
      delete s.met[meeting];
      const both = pair.includes(lead);
      const peer = pair.find(id => id !== lead)!;
      if (f.action==="compare-roles" && both && peer==="rina") {
        s.made["work-split-signed"]=true;
        publishAction({...observe("work-split-signed",[],f.place,["teacher-listened"]),actors:pair,observations:[
          {actor:lead,tag:"work-split-mio",channel:"experienced"},{actor:peer,tag:"work-split-rina",channel:"experienced"}],
          relationships:[{from:lead,to:peer,delta:3},{from:peer,to:lead,delta:3}]});
      } else if (f.action === "talk-old-friend" && both && peer === "chinatsu") {
        const earlier=s.crisisEdition===2 && s.friendTalks>0 && !s.made["friend-returned"] && !s.made["friendship-choice"]
          ? actionStory?.facts.find(row=>row.tag==="friend-heard") : undefined;
        s.friendTalks++;
        publishAction({ ...observe("friend-heard",[lead],f.place,["friendship-history"]),actors:pair,
          observations:[{actor:lead,tag:"friend-heard",channel:"experienced"},
            {actor:"chinatsu",tag:"friend-heard-chi",channel:"experienced"}],
          relationships:[{from:lead,to:peer,delta:8},{from:peer,to:lead,delta:7}] });
        if (earlier && dayNumber(earlier.at)<dayNumber(ctx.nowMs)) {
          s.made["friend-returned"]=true;
          publishAction({...observe("friend-returned",[lead],f.place,["friend-heard"]),actors:pair,causeIds:[earlier.id],observations:[
            {actor:lead,tag:"friend-returned",channel:"experienced"},{actor:peer,tag:"friend-returned-chi",channel:"experienced"}]});
        }
      } else if (f.action === "shared-reading") {
        if (both) s.noteExchanges++;
        publishAction({ ...observe("shared-notes",pair,f.place), relationships:[
          {from:pair[0]!,to:pair[1]!,delta:5},{from:pair[1]!,to:pair[0]!,delta:5}] });
        if (s.crisisEdition===2 && both && s.noteExchanges===2) {
          const first=actionStory?.facts.find(row=>row.tag==="shared-notes" && row.actors.includes(lead));
          if (first) publishOnce("peer-study-circle",[lead],["shared-notes"],[first.id]);
        }
        if (both && s.noteExchanges >= 2 && !s.made["gift"] && (lifeActor(ctx,lead).resources.novel ?? 0) === 0 &&
            giftItem(life,ctx,peer,lead,"novel")) {
          s.made["gift"] = true;
          publishAction({ ...observe("book-gift",[],f.place,["shared-notes"]),actors:pair,observations:[
            {actor:lead,tag:"real-book-gift",channel:"experienced"},{actor:peer,tag:"real-book-given",channel:"experienced"}] });
        }
      }
    }
  }
  ctx.setAttribute(TOWN,s);
};

const recentTeacher = (s:TownLife,at:number) => s.teacherAt!==null && at-s.teacherAt<calibration.campusHoldDays*DAY_MS;
function schoolSupport(s:TownLife,at:number):ClassSupport|null {
  if (s.made["work-split-signed"]) return "work-split-signed";
  if (recentTeacher(s,at)) return "teacher-listened";
  return s.noteExchanges>=2 ? "peer-study-circle" : null;
}
const supported = (s:TownLife,at:number) => schoolSupport(s,at)!==null;

function review(life:LifeConfig,ctx:SimulationContext,claims?:StoryHooks["claims"]) {
  const s = stateOf(ctx), p = lifeActor(ctx,lead);
  const c=calibration, at=ctx.nowMs, day=dayNumber(at);
  const health = project(life,p,at).attributes;
  const remaining = p.resources.cny!;
  const result = (tag:string, message:string, causes:string[]=[], asKnown=true, importance=3, place:string|null=location(p), details:Record<string,Json>={}) => {
    if (s.made[tag]) return;
    s.made[tag] = true;
    publishWorldFact(ctx,life,observe(tag,asKnown?[lead]:[],place,causes,importance,{description:message,...details}),claims);
  };
  const weekday = weekDay(day);
  const school = weekday >= 1 && weekday <= 5;
  const minorLeave = school && health.energy! <= c.leaveEnergy && s.day.meals === 0;
  if (minorLeave && weekday !== 5) {
    for (const id of classes) storyLifeCommand(life,ctx,{type:"schedule",actor:lead,id,day:day+1,override:null});
    publishWorldFact(ctx,life,observe("rest-leave",[],location(p),[],1,{description:"身体疲乏，明天先请假休息。"}),claims);
  }
  if(s.schoolEdition)tomorrowClasses(ctx,life);
  const schoolHelp=supported(s,at), incident=s.day.incident;
  const {enough,studyWorked}=reviewCrisisFacts(s,c,{at,school,health,remaining,schoolHelp},result);
  const financial = !enough || remaining < c.budgetMinimum;
  const sociallyStrained = !s.made["campus-safe"] && (incident || school && s.day.lessons === 0);
  const schoolStrained = school && (!studyWorked || sociallyStrained) && !s.made["studies-steady"];
  const pressure = Number(financial) + Number(sociallyStrained) + Number(schoolStrained);
  s.hardship = Math.max(0,s.hardship + (pressure >= 2 ? (financial?2:1) : pressure===0 ? -2 : !enough && financial ? 1 : -.4));
  const distress = (sociallyStrained?1.4:0) + (financial?.75:0) + (schoolStrained?.65:0);
  const recovery = (enough?.35:0)+(s.day.activity?.4:0)+(schoolHelp?.73:0)+(s.made["friendship-choice"]?.24:0);
  const hopeChange = recovery*Math.min(1,(100-health.hope!)/36) - distress*.63;
  const schoolLoad = Math.max(0,health.knowledge!-72)*.075 + (schoolStrained && sociallyStrained?.88:0);
  storyLifeEffects(life,ctx,lead,"life-review",{attributes:{hope:hopeChange,knowledge:-schoolLoad}},
    {ease:recovery-distress-Math.max(0,p.mood.lasting.ease!-74)*.06,joy:.65*recovery-.58*distress-Math.max(0,p.mood.lasting.joy!-75)*.06});
  const now = lifeActor(ctx,lead);
  const story = ctx.getAttribute(STORY) as StoryState;
  const mainlyResolved = crisisIds.every(id=>story.archive[id]?.status==="completed");
  s.stable = mainlyResolved && pressure<=1 && enough && now.attributes.hope!>=c.minimumHope &&
    now.mood.lasting.ease!>=c.minimumEase && (s.safeSchoolDays>=c.campusRecoveryDays) ? s.stable+1 : 0;
  const abandonmentRisk = s.hardship>=c.meaningfulStrain && !s.made["campus-safe"] && !s.made["studies-steady"] &&
    s.difficultDays >= c.poorDaysForBadge && s.incidents>=5 && now.mood.lasting.ease!<c.socialStrainAt && now.attributes.hope!<32;
  s.severe = abandonmentRisk ? s.severe+1 : Math.max(0,s.severe-1);
  if (ctx.getAttribute(ENDED) === null && s.stable >= c.goodDays) {
    result("mio-good","澪有了能继续下去的日常，也开始对未来有期待。",["campus-safe","studies-steady","budget-steady","friendship-choice"],true,5);
    finish(ctx,"good");
  } else if (ctx.getAttribute(ENDED) === null && s.severe >= c.severeStreak) {
    result("school-lag","多重困境中，有一段学习进度始终没能补上。",["grades-history"]);
    result("mio-bad","持续的排斥、学业脱节和生活困顿使澪无法继续独居。她离开小镇，没有回到原来的学校。",["campus-incident","budget-tight","school-lag"],true,5);
    finish(ctx,"bad");
  }
  s.reviewed++;
  s.day = newDay();
  s.met = Object.fromEntries(Object.entries(s.met).filter(([id]) => !!story.active[id.split("/")[0]!]));
  ctx.setAttribute(TOWN,s);
  recordTownPortraits(life,ctx);
}
function finish(ctx:SimulationContext,kind:Ending["kind"]) {
  const state = ctx.getAttribute(STORY) as StoryState;
  const final = state.facts.at(-1)!;
  const ending = {kind,at:ctx.nowMs,causeIds:final.causes.map(e=>e.id)};
  ctx.setAttribute(ENDED,ending);
  ctx.note(ENDED,ending);
  if (kind === "good") ctx.scheduleAt(ctx.nowMs,GRANT,"final");
}

export function installTown(registry:SimulationRegistry, life:LifeConfig, claims?:StoryHooks["claims"]) {
  registry.stopWhen(read => (read(ENDED) as Ending|null)?.kind==="bad");
  registry.registerSystem({id:"town",register(r) {
    r.registerAttribute({ id:TOWN,initial:fresh(),accepts: v => !!v && typeof v==="object" && !Array.isArray(v) &&
      typeof v.started==="number" && typeof v.reviewed==="number" && typeof v.severe==="number" && !!v.day && !!v.made });
    r.registerAttribute({ id:ENDED,initial:null,accepts: v => v === null || !!v && typeof v === "object" && !Array.isArray(v) &&
      (v.kind==="bad" || v.kind==="good") && Number.isSafeInteger(v.at) && Array.isArray(v.causeIds) });
    r.registerBehavior({id:START,run(ctx,mode) {
      const s=stateOf(ctx);
      if (s.started) throw new Error("正式小镇已开局");
      if (mode!==null && mode!==TOWN_POWER_EDITION && mode!==LIVED_STORIES && mode!==LINKED_STORIES && mode!==schoolEdition && mode!==circulation) throw new Error("未知的权能规则版本");
      s.started=ctx.nowMs;
      if (mode!==null) s.powerEdition=TOWN_POWER_EDITION;
      if (mode===LIVED_STORIES) s.storyEdition=1;
      if (mode===LINKED_STORIES||mode===schoolEdition||mode===circulation) s.storyEdition=2;
      if((mode===circulation)!==(lifeEnvironment(ctx).circulation===circulation))throw Error("小镇与步行版本不匹配");
      if(mode===schoolEdition||mode===circulation){
        s.schoolEdition=schoolEdition;
        ctx.scheduleAt(nextBell(ctx.nowMs),bell,null);
      }
      ctx.setAttribute(TOWN,s);
      ctx.scheduleAt(firstReviewAfter(ctx.nowMs),REVIEW,null);
      ctx.scheduleAt(firstWeatherAfter(ctx.nowMs),RAIN,null);
      for (const [stage,at] of townPowerFallbacks(ctx.nowMs,mode!==null)) ctx.scheduleAt(at,GRANT,stage);
    }});
    r.registerEvent({id:REVIEW,handle(ctx) {
      review(life,ctx,claims);
      if ((ctx.getAttribute(ENDED) as Ending|null)?.kind!=="bad") ctx.scheduleAt(ctx.nowMs+DAY_MS,REVIEW,null);
    }});
    r.registerEvent({id:bell,handle(ctx) {
      schoolBell(ctx,life,claims);
      ctx.scheduleAt(nextBell(ctx.nowMs),bell,null);
    }});
    r.registerEvent({id:RAIN,handle(ctx,raw) {
      const env=lifeEnvironment(ctx);
      const weather=env.weather??={};
      const {residential,school}=weather;
      const campus=stateOf(ctx).schoolEdition;
      if (raw==="clear") {
        if (weather.residential==="rain") delete weather.residential;
        if(campus&&weather.school==="rain")delete weather.school;
      }
      else {
        if (weather.residential===undefined && ctx.random()<.24) {
          weather.residential="rain";
          if(campus)weather.school="rain";
          ctx.scheduleAt(ctx.nowMs+RAIN_DURATION,RAIN,"clear");
        }
        ctx.scheduleAt(ctx.nowMs+DAY_MS,RAIN,null);
      }
      ctx.setAttribute("life.environment",env);
      if(residential!==weather.residential||school!==weather.school)signal(ctx,["environment"]);
    }});
  }});
}
export const bootTown = (engine:SimulationEngine, modern:boolean|"school"|"aoniwa"=false, edition?:TownLife["storyEdition"]) =>
  engine.runBehavior(START,!modern?null:edition===2?(modern==="aoniwa"?circulation:modern==="school"?schoolEdition:LINKED_STORIES):edition===1?LIVED_STORIES:TOWN_POWER_EDITION);
