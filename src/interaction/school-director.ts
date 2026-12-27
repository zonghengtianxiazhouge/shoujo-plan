import { DAY_MS } from "../core/clock.ts";
import type { RestoreJournal } from "../core/restore-journal.ts";
import { enrolled, enrollment, START, type Reader } from "./school-days.ts";

// The first completed school day is a consent boundary, not a request
// to choose tomorrow's story. Derive it from the existing enrolment log.
export function finishedSchoolDay(r:Reader){
  return enrolled(r,r.nowMs-r.nowMs%DAY_MS-1);
}

export function checkEnrollment(history:RestoreJournal){
  let seen=false;
  for(const [,h] of history.entries(START,"school.review","school.direction")){
    if(seen||!enrollment(h))throw Error("同学生活登记不符合当前规则");
    seen=true;
  }
}
