import { DAY_MS, nextVirtualMidnight } from "../../core/clock.ts";
import type { SimulationEngine } from "../../core/engine.ts";
import type { Json } from "../../core/json.ts";
import type { SimulationContext, SimulationRegistry } from "../../core/registry.ts";
import { GRANT } from "../../divine/protocol.ts";
import { project } from "../../life/attributes.ts";
import { dayNumber } from "../../life/calendar.ts";
import { location, weekDay } from "../../life/places.ts";
import { giftItem, lifeActor, lifeEnvironment, storyLifeCommand, storyLifeEffects } from "../../life/runtime.ts";
import { MINUTE } from "../../life/types.ts";
import type { LifeConfig } from "../../life/types.ts";
import { publishWorldFact, signal, STORY } from "../../story/runtime.ts";
import type { StoryHooks, StoryOptions, WorldFact } from "../../story/runtime.ts";
import type { StoryState } from "../../story/types.ts";
import { crisisIds } from "./stories.ts";

export const townRules = "asakura-town.v1";
export const townStart = {seed:20261206,startMs:Date.UTC(2026,11,6,18)};
const TOWN = "town.life";
const REVIEW = "town.review";
const RAIN = "town.rain";
const START = "town.start";
const ENDED = "town.ending";
const lead = "lead";
export const calibration = {
  reviewMinute:1330, // 22:10; reviews actual activity since the preceding review.
  schoolExposureChance:.64, campusHoldDays:24, campusRecoveryDays:4, friendSocialDays:3,
  friendshipTalks:1, durableBudgetDays:5, budgetMinimum:44, steadyStudyDays:8, steadyStudyKnowledge:69,
  lateStudyNewsAt:46, familyTransfer:110, meaningfulStrain:19, severeStreak:5, goodDays:9,
  poorDaysForBadge:3, socialStrainAt:43, minimumHope:53, minimumEase:50, leaveEnergy:21,
};
type Ending = { kind:"good"|"bad"; at:number; causeIds:string[] };
type Day = { meals:number; lessons:number; reviewed:number; exposure:boolean; incident:boolean; activity:boolean };
export type TownLife = {
  started:number; reviewed:number; meals:number; comfortableDays:number; difficultDays:number; studyDays:number;
  safeSchoolDays:number; incidents:number; hardship:number; severe:number; stable:number;
  teacherAt:number|null; tutorAt:number|null; familyAt:number|null; budgetingAt:number|null;
  friendTalks:number; noteExchanges:number; day:Day;
  met:Record<string,string[]>; made:Record<string,boolean>;
};
const newDay = ():Day => ({meals:0,lessons:0,reviewed:0,exposure:false,incident:false,activity:false});
const fresh = ():TownLife => ({
  started:0,reviewed:0,meals:0,comfortableDays:0,difficultDays:0,studyDays:0,safeSchoolDays:0,incidents:0,
  hardship:0,severe:0,stable:0,teacherAt:null,tutorAt:null,familyAt:null,budgetingAt:null,friendTalks:0,noteExchanges:0,
  day:newDay(),met:{},made:{},
});
const stateOf = (ctx:SimulationContext) => ctx.getAttribute(TOWN) as TownLife;
export const townStats = (engine:SimulationEngine) => engine.attribute(TOWN) as TownLife;
export const townEnding = (engine:SimulationEngine) => engine.attribute(ENDED) as Ending | null;
const studies = ["homework","library-study","team-project","tutoring","school-exam"];
const meals = ["eat-home","eat-bento","eat-lunch"];
const classes = ["morning-class","afternoon-class"];
const observe = (tag:string,actors:string[],place:string|null,causes:string[]=[],importance=3,data:Json=null):WorldFact => ({
  tag,place,actors,causes,importance,data,
  observations:actors.map(actor => ({actor,tag,channel:"experienced"})),
});

export const observeTown: NonNullable<StoryOptions["activity"]> = (ctx,life,change,publish) => {
  if ((change.id===lead || change.id==="rina") && change.facts.some(x=>x.phase==="start" && classes.includes(x.action))) {
    const other = change.id===lead ? "rina" : lead;
    if (location(change.after)==="classroom" && location(lifeActor(ctx,other))==="classroom") {
      const s=stateOf(ctx);
      if (!s.day.exposure) {
        s.day.exposure=true;
        if (!supported(s,ctx.nowMs) && ctx.random()<calibration.schoolExposureChance) {
          s.day.incident=true;
          s.incidents++;
          publish({ ...observe("campus-incident",[lead],"classroom",["exclusion-history"],3,
            {description:"分组时澪又被晾在外面。"}), actors:[lead,"rina","classmates"],
            relationships:[{from:lead,to:"rina",delta:-1.8},{from:"rina",to:lead,delta:-.75}] });
        }
        ctx.setAttribute(TOWN,s);
      }
    }
  }
  const f = change.facts.find(f =>
    f.phase === "complete" && ["sit-cafe","movie","team-project","shared-reading","talk-old-friend",
      ...studies,...classes,...meals,"teacher-talk","make-budget","family-call","read","sketch","riverside"].includes(f.action));
  if (!f) return;
  const s = stateOf(ctx);
  const publishOnce = (tag:string, actors:string[], causes:string[]=[]) => {
    if (s.made[tag]) return;
    s.made[tag] = true;
    publish(observe(tag,actors,f.place,causes));
  };
  if (change.id === "chinatsu" && f.action === "sit-cafe") publishOnce("chi-cafe-visited",[]);
  if (change.id === "rina" && f.action === "movie") publishOnce("ri-film-seen",[]);
  if (change.id === "rina" && f.action === "team-project") publishOnce("ri-project-done",[]);
  if (change.id === lead) {
    if (meals.includes(f.action)) s.day.meals++;
    if (classes.includes(f.action)) s.day.lessons++;
    if (studies.includes(f.action)) s.day.reviewed++;
    if (["read","sketch","riverside","shared-reading"].includes(f.action)) s.day.activity = true;
    if (f.action === "teacher-talk") {
      s.teacherAt = ctx.nowMs;
      publish(observe("teacher-listened",[lead],f.place,["exclusion-history"]));
      storyLifeEffects(life,ctx,lead,"teacher-listened",{}, {ease:8,joy:3});
    }
    if (f.action === "tutoring") {
      s.tutorAt = ctx.nowMs;
      publish(observe("study-help",[lead],f.place,["grades-history"]));
    }
    if (f.action === "make-budget") {
      s.budgetingAt = ctx.nowMs;
      publish(observe("budget-plan",[lead],f.place,["budget-history"]));
      storyLifeCommand(life,ctx,{type:"opportunity",actor:lead,id:"keep-budget"});
    }
    if (f.action === "family-call" && s.familyAt === null) {
      s.familyAt = ctx.nowMs;
      publish(observe("family-help",[lead],f.place,["household","budget-history"]));
      storyLifeEffects(life,ctx,lead,"family-food-transfer",{resources:{cny:calibration.familyTransfer}}, {ease:5});
      signal(ctx,["actor:lead:resource:cny"]);
    }
    if (f.action === "school-exam") publish(observe("exam-finished",[lead],f.place,["exam-notice"]));
  }
  if (f.origin && ["talk-old-friend","shared-reading"].includes(f.action)) {
    const pair = s.met[f.origin] ??= [];
    if (!pair.includes(f.actor)) pair.push(f.actor);
    if (pair.length === 2) {
      delete s.met[f.origin];
      const both = pair.includes(lead);
      const peer = pair.find(id => id !== lead)!;
      if (f.action === "talk-old-friend" && both && peer === "chinatsu") {
        s.friendTalks++;
        publish({ ...observe("friend-heard",[lead],f.place,["friendship-history"]),actors:pair,
          observations:[{actor:lead,tag:"friend-heard",channel:"experienced"},
            {actor:"chinatsu",tag:"friend-heard-chi",channel:"experienced"}],
          relationships:[{from:lead,to:peer,delta:8},{from:peer,to:lead,delta:7}] });
      } else if (f.action === "shared-reading") {
        if (both) s.noteExchanges++;
        publish({ ...observe("shared-notes",pair,f.place), relationships:[
          {from:pair[0]!,to:pair[1]!,delta:5},{from:pair[1]!,to:pair[0]!,delta:5}] });
        if (both && s.noteExchanges >= 2 && !s.made["gift"] && (lifeActor(ctx,lead).resources.novel ?? 0) === 0 &&
            giftItem(life,ctx,peer,lead,"novel")) {
          s.made["gift"] = true;
          publish({ ...observe("book-gift",[],f.place,["shared-notes"]),actors:pair,observations:[
            {actor:lead,tag:"real-book-gift",channel:"experienced"},{actor:peer,tag:"real-book-given",channel:"experienced"}] });
        }
      }
    }
  }
  ctx.setAttribute(TOWN,s);
};

const supported = (s:TownLife,at:number) => s.teacherAt!==null && at-s.teacherAt<calibration.campusHoldDays*DAY_MS || s.noteExchanges>=2;

function review(life:LifeConfig,ctx:SimulationContext,claims?:StoryHooks["claims"]) {
  const s = stateOf(ctx), p = lifeActor(ctx,lead);
  const c=calibration, at=ctx.nowMs, day=dayNumber(at);
  const health = project(life,p,at).attributes;
  const remaining = p.resources.cny!;
  const result = (tag:string, message:string, causes:string[]=[], asKnown=true, importance=3, place:string|null=location(p)) => {
    if (s.made[tag]) return;
    s.made[tag] = true;
    publishWorldFact(ctx,life,observe(tag,asKnown?[lead]:[],place,causes,importance,{description:message}),claims);
  };
  const weekday = weekDay(day);
  const school = weekday >= 1 && weekday <= 5;
  const minorLeave = school && health.energy! <= c.leaveEnergy && s.day.meals === 0;
  if (minorLeave && weekday !== 5) {
    for (const id of classes) storyLifeCommand(life,ctx,{type:"schedule",actor:lead,id,day:day+1,override:null});
    publishWorldFact(ctx,life,observe("rest-leave",[],location(p),[],1,{description:"身体疲乏，明天先请假休息。"}),claims);
  }
  const ago = (when:number|null) => when===null?Infinity:(at-when)/DAY_MS;
  const schoolHelp = supported(s,at), incident=s.day.incident;
  if (school && s.day.lessons > 0) s.safeSchoolDays = schoolHelp && !incident ? s.safeSchoolDays+1 : 0;
  if (s.safeSchoolDays >= c.campusRecoveryDays)
    result("campus-safe","最近几次分组有了可依赖的支持。",s.teacherAt!==null?["teacher-listened"]:["shared-notes"]);
  if (s.friendTalks >= c.friendshipTalks)
    result("friendship-choice","她和千夏听完了彼此的话，各自保留决定。",["friend-heard"],false);
  else if (s.made["campus-safe"] && s.safeSchoolDays >= c.campusRecoveryDays + c.friendSocialDays &&
    (s.noteExchanges > 0 || health.hope! > 54)) {
    result("friend-distance-kept","她接受两人可能不会回到从前。",["friendship-history","campus-safe"]);
    result("friendship-choice","两个人走向不同的生活，澪不再把等待当成唯一选项。",["friend-distance-kept"],false);
  }
  if (s.noteExchanges >= 3 || s.friendTalks >= 2) result("mutual-confidence-established","她有了真实的、双向的倾诉经历。",
    [s.noteExchanges>=3?"shared-notes":"friend-heard"]);
  const enough = s.day.meals >= 1 && (s.day.meals >= 2 || health.satiety! >= 34);
  s.meals += s.day.meals;
  s.comfortableDays = enough && remaining >= c.budgetMinimum ? s.comfortableDays+1 : Math.max(0,s.comfortableDays-2);
  s.difficultDays = !enough && remaining < c.budgetMinimum ? s.difficultDays+1 : Math.max(0,s.difficultDays-1);
  if (s.difficultDays >= c.poorDaysForBadge) result("budget-tight","账单和没吃上的几餐一起堆了起来。",["budget-history"]);
  if (s.comfortableDays >= c.durableBudgetDays && (s.familyAt !== null || s.budgetingAt !== null || remaining>=310)) {
    result("budget-steady","最近能同时保证日常伙食和下一周开支。",[s.familyAt!==null?"family-help":s.budgetingAt!==null?"budget-plan":"budget-history"]);
  }
  const studyWorked = school ? s.day.lessons > 0 && s.day.reviewed > 0 :
    s.day.reviewed > 0 && enough;
  s.studyDays = studyWorked && !incident ? s.studyDays+1 : Math.max(0,s.studyDays-(school?1:0));
  if (health.knowledge! < c.lateStudyNewsAt || school && s.day.lessons === 0 && s.hardship > 4) {
    result("school-lag","出现经课表与实际课堂核实的学业滞后。",["grades-history"]);
  }
  if (s.studyDays >= (ago(s.tutorAt)<21?4:c.steadyStudyDays) && health.knowledge! >= c.steadyStudyKnowledge)
    result("studies-steady","真实的复习、到课和掌握水平持续改善。",s.tutorAt!==null?["study-help"]:["grades-history"]);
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
  s.met = Object.fromEntries(Object.entries(s.met).filter(([id]) => !!story.active[id]));
  ctx.setAttribute(TOWN,s);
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
    r.registerBehavior({id:START,run(ctx) {
      const s=stateOf(ctx);
      if (s.started) throw new Error("正式小镇已开局");
      s.started=ctx.nowMs; ctx.setAttribute(TOWN,s);
      const boundary=nextVirtualMidnight(ctx.nowMs);
      const event=dayNumber(ctx.nowMs)*DAY_MS+calibration.reviewMinute*MINUTE;
      ctx.scheduleAt(event>ctx.nowMs?event:event+DAY_MS,REVIEW,null);
      ctx.scheduleAt(boundary+9*60*MINUTE,RAIN,null);
      ctx.scheduleAt(boundary,GRANT,"environment");
      ctx.scheduleAt(boundary+2*DAY_MS,GRANT,"resources");
      ctx.scheduleAt(boundary+5*DAY_MS,GRANT,"opportunities");
    }});
    r.registerEvent({id:REVIEW,handle(ctx) {
      review(life,ctx,claims);
      if ((ctx.getAttribute(ENDED) as Ending|null)?.kind!=="bad") ctx.scheduleAt(ctx.nowMs+DAY_MS,REVIEW,null);
    }});
    r.registerEvent({id:RAIN,handle(ctx,raw) {
      const env=lifeEnvironment(ctx);
      const weather=env.weather??={};
      if (raw==="clear") { if (weather.residential==="rain") delete weather.residential; }
      else {
        if (weather.residential===undefined && ctx.random()<.24) {
          weather.residential="rain";
          ctx.scheduleAt(ctx.nowMs+4*60*MINUTE,RAIN,"clear");
        }
        ctx.scheduleAt(ctx.nowMs+DAY_MS,RAIN,null);
      }
      ctx.setAttribute("life.environment",env);
    }});
  }});
}
export const bootTown = (engine:SimulationEngine) => engine.runBehavior(START,null);
