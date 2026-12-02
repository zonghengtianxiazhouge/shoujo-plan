import { DAY_MS } from "../../core/clock.ts";
import type { Json } from "../../core/json.ts";
import type { Metrics } from "../../life/types.ts";
import type { calibration, TownLife } from "./simulation.ts";

type Evidence = (tag:string,message:string,causes:string[],asKnown?:boolean,importance?:number,
  place?:string|null,details?:Record<string,Json>) => void;
export const classSupport = {
  "work-split-signed":{used:"pact-in-class",held:"class-pact-held",description:"分工表在后来的实际课堂里用上了。"},
  "teacher-listened":{used:"roster-in-class",held:"class-roster-held",description:"和老师谈过后，连续到课的分组都没有再落下澪。"},
  "peer-study-circle":{used:"peers-in-class",held:"class-peer-held",description:"有了交换笔记的同伴后，连续到课的分组都没有再落下澪。"},
} as const;
export type ClassSupport = keyof typeof classSupport;
type DailyEvidence = {
  at:number; school:boolean; health:Metrics; remaining:number; schoolHelp:boolean;
};

// The V1 definitions embedded in existing worlds keep their original tests. Both editions count the same lived days.
export function reviewCrisisFacts(s:TownLife,c:typeof calibration,input:DailyEvidence,record:Evidence) {
  const {at,school,health,remaining,schoolHelp} = input;
  const authored = s.crisisEdition===2;
  const incident = s.day.incident;
  const enough = s.day.meals>=1 && (s.day.meals>=2 || health.satiety!>=34);
  const studyWorked = school ? s.day.lessons>0 && s.day.reviewed>0 : s.day.reviewed>0 && enough;

  if (school && s.day.lessons>0) {
    const supportedAtSchool=authored ? s.day.supportFrom!==undefined : schoolHelp;
    s.safeSchoolDays = supportedAtSchool && !incident ? s.safeSchoolDays+1 : 0;
  }
  if (!s.made["campus-safe"] && s.safeSchoolDays>=c.campusRecoveryDays) {
    let cause = s.teacherAt!==null ? "teacher-listened" : "shared-notes";
    if (authored && s.day.supportFrom) {
      const route=classSupport[s.day.supportFrom];
      record(route.held,route.description,[route.used],true,4,null,{attendedSchoolDays:s.safeSchoolDays});
      cause=route.held;
    }
    record("campus-safe","最近几次分组有了可依赖的支持。",[cause],!authored);
  }

  if (!s.made["friendship-choice"]) {
    const talked = s.friendTalks>=c.friendshipTalks;
    if (talked && (!authored || s.made["friend-returned"] || s.made["friend-own-time"])) {
      const cause = authored ? s.made["friend-returned"] ? "friend-returned" : "friend-contact-chosen" : "friend-heard";
      if (cause==="friend-contact-chosen")
        record(cause,"她和千夏把话说开，仍有自己安排的时间。",["friend-heard","friend-own-time"]);
      record("friendship-choice","她和千夏听完了彼此的话，各自保留决定。",[cause],false);
    } else if (!talked && s.made["campus-safe"] && s.safeSchoolDays>=c.campusRecoveryDays+c.friendSocialDays &&
        (s.noteExchanges>0 || health.hope!>54) && (!authored || s.noteExchanges>0 || s.made["friend-own-time"])) {
      const causes = ["friendship-history","campus-safe"];
      if (authored) causes.push(s.noteExchanges>0?"shared-notes":"friend-own-time");
      record("friend-distance-kept","她接受两人可能不会回到从前。",causes);
      record("friendship-choice","两个人走向不同的生活，澪不再把等待当成唯一选项。",["friend-distance-kept"],false);
    }
  }
  if (s.noteExchanges>=3 || s.friendTalks>=2)
    record("mutual-confidence-established","她有了真实的、双向的倾诉经历。",[s.noteExchanges>=3?"shared-notes":"friend-heard"]);

  s.meals += s.day.meals;
  s.comfortableDays = enough && remaining>=c.budgetMinimum ? s.comfortableDays+1 : Math.max(0,s.comfortableDays-2);
  s.difficultDays = !enough && remaining<c.budgetMinimum ? s.difficultDays+1 : Math.max(0,s.difficultDays-1);
  if (s.difficultDays>=c.poorDaysForBadge)
    record("budget-tight","账单和没吃上的几餐一起堆了起来。",["budget-history"]);
  if (authored && s.budgetingAt!==null && !enough && remaining<c.budgetMinimum)
    record("budget-list-short","做过预算，这天还是没吃好，手里的钱也不够。",["budget-plan"]);
  if (!s.made["budget-steady"] && s.comfortableDays>=c.durableBudgetDays) {
    const planned = s.budgetingAt!==null && (!authored || s.made["meal-from-plan"]);
    const family = s.familyAt!==null && (!authored || s.made["meal-after-call"] && at-s.familyAt>=(c.durableBudgetDays-1)*DAY_MS);
    const reserve = remaining>=c.reserveBalance && (!authored || s.made["meal-with-reserve"]);
    if (planned || family || reserve) {
      let cause = s.familyAt!==null ? "family-help" : s.budgetingAt!==null ? "budget-plan" : "budget-history";
      if (authored) {
        const [tag,source,description] = planned
          ? ["budget-week-planned","meal-from-plan","自己动手安排的伙食维持了几天，余款仍然够用。"]
          : family ? ["budget-week-family","meal-after-call","家里转来的周转款已经过了几天实际开支。"]
          : ["budget-week-reserve","meal-with-reserve","实际吃饭、核对余款后，手里还留得出下一周的伙食。"];
        record(tag,description,[source],true,4,null,{daysWithFoodAndReserve:s.comfortableDays,balance:remaining});
        cause = tag;
      }
      record("budget-steady","最近能同时保证日常伙食和下一周开支。",[cause],!authored);
    }
  }

  s.studyDays = studyWorked && !incident ? s.studyDays+1 : Math.max(0,s.studyDays-(school?1:0));
  if (health.knowledge!<c.lateStudyNewsAt || school && s.day.lessons===0 && s.hardship>4)
    record("school-lag","出现经课表与实际课堂核实的学业滞后。",["grades-history"]);
  if (authored && s.made["study-outline"] && school && !studyWorked) {
    const causes = ["study-outline"];
    if (incident) causes.push("campus-incident");
    if (!enough && s.made["budget-tight"]) causes.push("budget-tight");
    record("study-interrupted","有了打算，这天仍然没把上课和复习接起来。",causes);
  }
  const tutorRecent = s.tutorAt!==null && at-s.tutorAt<21*DAY_MS;
  const guided = tutorRecent && (!authored || s.made["study-retried"]);
  if (!s.made["studies-steady"] && s.studyDays>=(guided?4:c.steadyStudyDays) && health.knowledge!>=c.steadyStudyKnowledge &&
      (!authored || guided || s.made["study-outline"])) {
    let cause = s.tutorAt!==null ? "study-help" : "grades-history";
    if (authored) {
      const tag = guided?"study-tutor-return":"study-independent";
      const causes = [guided?"study-retried":"study-outline"];
      if (school && schoolHelp && studyWorked && !incident && s.made["campus-safe"]) causes.push("campus-safe");
      record(tag,guided?"答疑后重新动手，后来实际上的课与掌握程度都跟上了。":"靠接连的实际复习与上课，自己补回了进度。",
        causes,true,4,null,{studyDays:s.studyDays,knowledge:health.knowledge!});
      cause = tag;
    }
    record("studies-steady","真实的复习、到课和掌握水平持续改善。",[cause],!authored);
  }
  return {enough,studyWorked};
}
