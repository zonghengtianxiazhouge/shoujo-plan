import { DAY_MS } from "../../core/clock.ts";
import type { SimulationContext } from "../../core/registry.ts";
import type { InteractionState, Turn } from "../../interaction/types.ts";
import { previousTurn } from "./event-references.ts";
import { speechInput } from "../../model/speech-scope.ts";
import type { StoryState } from "../../story/types.ts";
import { factById } from "./event-flow.ts";
import { idsFor } from "./event-occasion.ts";
import { dateText, reference, type Experience, type Arrangement } from "./experiences.ts";
import { appointmentDay } from "./retry-time.ts";

type Timing="made"|"original"|"changed"|"start"|"finish"|"planned";
type Slip=Experience&{date:Arrangement;decision:string};
type Meeting={first:Slip;last:Slip;result:Experience};
type Question={meeting:Meeting;timing?:Timing}|{missing:"day"|"which"|"other"};
const day=(at:number)=>Math.floor(at/DAY_MS);
const wordsOf=(t:Turn)=>String(speechInput(t.input,t.receipt?.scope).input??"").trim();
const aboutPlan=/约好|约在|约的|原定|原来定|改到|改成|改过时间|挪到|定在|留的时间|安排在|说好的/;
const dateOnly=/^(?:那|那么|还有)?(?:那天|那次|那回)?(?:呢|呀|吗)?[?？。]*$/;
function askTime(w:string):Timing|undefined{
  if(!/几点|什么时候|几时|哪天|几号|什么时间|改过时间|时间改|时间挪/.test(w))return;
  if(/(?:哪天|几号|几点|什么时候)(?:才|就|跟.{1,4})?(?:约好|定下|说好|约的)|(?:约好|定下|说好)的?那天/.test(w))return "made";
  if(/原来|原定|原先|本来|最初|一开始(?:约|说|定)/.test(w))return "original";
  if(/改到|改成|改过|挪到|挪过|时间改|时间挪/.test(w))return "changed";
  if(aboutPlan.test(w))return "planned";
  if(/开始|开聊|开谈|开考/.test(w))return "start";
  if(/结束|散场|完|交卷|挂断/.test(w))return "finish";
  if(/几点(?:去|见|碰头)|约(?:的|了)?几点/.test(w))return "planned";
}
function named(w:string){
  if(/补课|答疑|老师.{0,4}讲题/.test(w))return ["tutoring"];
  if(/班主任|老师/.test(w)&&/找|谈|聊|分组|见|约/.test(w))return ["teacher-talk"];
  if(/打电话|通电话|跟家里|家里通话/.test(w))return ["family-call"];
  if(/换笔记|交换.{0,5}笔记|诗织/.test(w))return ["shared-reading"];
  if(/分工表|核对分工|莉奈/.test(w))return ["compare-roles"];
  if(/午休|午饭|同桌/.test(w)&&/千夏|一起坐/.test(w))return ["lunch-seat"];
  if(/千夏/.test(w))return ["talk-old-friend","lunch-seat"];
  if(/测验|考试/.test(w))return ["school-exam"];
  if(/算.{0,7}饭钱|预算/.test(w))return ["make-budget"];
  return aboutPlan.test(w)?idsFor(w):undefined;
}

// Group only slips she actually knew about. The date an appointment was
// made, the date it was for and the date she acted are not interchangeable.
export function appointmentQuestion(rows:Experience[],t:Turn,state:InteractionState):Question|undefined{
  if(!t.input||t.actor!=="lead"||t.choice||t.receipt?.scope==="outside"||t.receipt?.scene?.idea||t.receipt?.chain)return;
  const w=wordsOf(t);
  if(/再试|再去|另找|重新约|换个时间|要不|告诉我|便签|纸条|多少钱|实付|我说过|你说过|演一遍|如果|假如|[「“"]/.test(w))return;
  if(/上课|下课|回家|吃了|买了|卖了|早饭|午餐|晚饭|吃完饭|喝完|买的/.test(w))return;
  const timing=askTime(w),{day:on,words}=appointmentDay(w,t.at,"past");
  if(on===undefined&&!timing)return;
  if(/她们|(?:她|诗织|莉奈|千夏|班主任|老师)(?:自己|一个人|跟别人|和别人)/.test(w)&&/约|见|谈|聊|换笔记/.test(w))
    return {missing:"other"};
  if(on===undefined&&timing==="planned"&&!t.pointedAt)return;
  const onlyDay=on!==undefined&&dateOnly.test(words);
  let prior=previousTurn(state,t);
  // “那周三呢？那周四呢？” can cross a day with no meeting. That
  // answer has no scene link, so recover the subject from the question.
  if(onlyDay&&!t.pointedAt){
    prior=undefined;
    for(const p of Object.values(state.turns)){
      if(p.id===t.id)break;
      if(p.actor!==t.actor||!p.reply||p.reply.at>t.at||t.at-p.reply.at>2*DAY_MS)continue;
      if(p.input&&p.receipt?.scope==="personal"&&!p.receipt.scene?.idea){
        const before=appointmentDay(wordsOf(p),p.at,"past");
        if(before.day!==undefined&&dateOnly.test(before.words))continue;
      }
      prior=p;
    }
  }
  const previous=prior?.input&&prior.receipt?.scope==="personal"?wordsOf(prior):"";
  const target=named(w)??(onlyDay?named(previous):undefined);
  const ref=t.pointedAt??reference(prior);
  const source=ref?rows.find(r=>r.fact.id===ref):undefined;
  const pin=source?.decision??source?.endOf;
  if(!target&&!pin)return;
  if(!target&&!onlyDay&&idsFor(w))return;
  if(!target&&!onlyDay&&!timing&&!/那次|那天|见到|见面|谈|聊|约|成了|没成|赶上|结果|后来/.test(w))return;
  if(!timing&&!onlyDay&&!/[完过了吗没呢？?]|结果|成行|见到/.test(w))return;
  const meetings=new Map<string,Meeting>();
  for(const r of rows){
    const id=r.decision??r.endOf;
    if(!id)continue;
    const meeting=meetings.get(id);
    if(r.date&&r.decision){
      const slip=r as Slip;
      if(!meeting)meetings.set(id,{first:slip,last:slip,result:r});
      else meeting.last=slip;
    }
    if(meeting)meeting.result=r;
  }
  const anchored=pin?meetings.get(pin):undefined;
  const wanted=target??(anchored?[anchored.first.action]:[]);
  const matches=[...meetings.values()].filter(m=>wanted.includes(m.first.action!));
  if(!matches.length)return target&&on!==undefined?{missing:"day"}:undefined;
  const upcoming=timing&&!/过了|开始的|上次|那次|当时|原来|以前|最初|结束|完/.test(w)?appointmentDay(w,t.at,"future").day:undefined;
  const options=matches.filter(({first,last,result})=>{
    if(on===undefined)return true;
    if(result.date&&upcoming!==undefined&&day(last.date.start)===upcoming)return true;
    if(/那天(?:约好|定下|说好)|当天(?:约好|定下|说好)/.test(w))return day(first.fact.at)===on;
    if(timing==="original")return day(first.date.start)===on||day(last.date.start)===on;
    return day(last.date.start)===on||!result.date&&day(result.fact.at)===on;
  });
  const exact=anchored&&options.includes(anchored)?anchored:undefined;
  if(!options.length)return {missing:"day"};
  if(options.length>1&&!exact&&on!==undefined)return {missing:"which"};
  const meeting=exact??options.at(-1)!;
  const kind=timing??(onlyDay?askTime(previous):undefined);
  return kind?{meeting,timing:kind}:{meeting};
}

export type RecalledTime={kind:Timing;when?:string;was?:string;where?:string};
const actions=new Set(["life.action"]);
type History=SimulationContext["historyBetween"];
export function appointmentTime(story:StoryState,q:Question,at:number,history?:History):RecalledTime|undefined{
  if(!("meeting" in q)||!q.timing)return;
  const {first,last,result}=q.meeting,kind=q.timing;
  if(kind==="made")return {kind,when:dateText(first.fact.at),was:dateText(first.date.start)};
  if(kind==="original"||kind==="changed"||kind==="planned"){
    const moved=first.date.start!==last.date.start;
    return {kind,when:dateText(last.date.start),where:last.date.where,...(moved?{was:dateText(first.date.start)}:{})};
  }
  if(kind==="finish")return result.phase==="done"?
    {kind,when:dateText(result.fact.at),where:last.date.where}:{kind};
  const start=actualStart(story,last,result,at,history);
  return start!==undefined?{kind,when:dateText(start),where:last.date.where}:{kind};
}

export function actualStart(story:StoryState,last:Experience,result:Experience,at:number,history?:History){
  // A scheduled start isn't proof of presence. Match both the start of
  // her own appointment and the start of her action, up to this question.
  const {decision:id,date,action}=last;
  if(!id||!date||!action||!history||(result.decision??result.endOf)!==id)return;
  const decision=factById(story,id);
  if(!decision?.chain||result.date&&story.active[decision.chain]?.slot?.commitment!==decision.id)return;
  const stop=result.date?story.facts.length:result.fact.order;
  const start=story.facts.slice(decision.order+1,stop).find(f=>f.kind==="activity"&&f.tag==="appointment-started"&&
    f.chain===decision.chain&&f.at<=at&&f.actors.includes("lead")&&
    f.at>=date.start&&(f.data as {action?:string})?.action===action);
  if(!start)return;
  const began=history(start.at,start.at,actions).some(e=>{
    const p=e.payload;
    return e.kind==="note"&&p&&typeof p==="object"&&!Array.isArray(p)&&p.actor==="lead"&&p.phase==="start"&&p.action===action;
  });
  if(began)return start.at;
}
