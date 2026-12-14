import type { Experience } from "./experiences.ts";
import { activityName, labelFor, usesResult } from "./event-language.ts";
import { askForReceipt, receiptMatches } from "./payment.ts";

// A promise to bring news can mean "even if it didn't work", or it
// can name a particular result. Neither one schedules an activity.
const result=/(画|写|听|喝|吃|煮|读|看|跑|换|核对|整理|做|算|洗|晾|收拾|复习|买|弄|忙)(?:完|好)/;
const callEnd=/电话.{0,3}(?:打完|挂断)|打完(?:了)?(?:这通|那通)?电话|通完话|挂断(?:了)?电话/;
const talkEnd=/聊完|谈完|说完|商量完/;
const lessonEnd=/补完(?:了)?(?:这节|那节)?课|课补完|补课结束/;
const appointmentEnd=(w:string)=>callEnd.test(w)||talkEnd.test(w)||lessonEnd.test(w);
const solution=/(?:读到|看到|翻到|找到|知道|弄清|揭开|等).{0,10}(?:谜底|真相|答案)|(?:谜底|答案|真相).{0,5}(?:揭晓|出来|找到了|知道了)/;
const clue=/(?:找到|看到|发现|读到|翻到|有了?|等).{0,8}(?:线索|提示)/;
export const namesResult=(w:string)=>result.test(w)||solution.test(w)||clue.test(w)||appointmentEnd(w);
export const reportAdvice={
  answer:"等自己真的读到门铃的谜底，再来告诉对方读到了。不要提前翻，不抢着说出谜底。",
  clue:"读到门铃的新线索再告诉对方，不必专门去找。",
  finish:"等这件事真的做完了再告诉对方。没做完不能算，也不用为了报信硬赶。",
  use:"等自己真的用上了、做完了对方问的那一步再告诉对方，不需要现在去做。",
};
export type Gate=keyof typeof reportAdvice;
export const finished=(r:Experience)=>!!r.action&&(!r.phase||["tried","done","back","later"].includes(r.phase));

// A conversation is not interchangeable with the next conversation.
// Keep an explicit listener, even when the player points at another slip.
function matchesAppointment(action:string,words:string){
  if(/莉奈|诗织/.test(words))return false;
  if(/家里|家人|爸|妈|父母/.test(words)&&action!=="family-call")return false;
  if(/千夏/.test(words)&&action!=="talk-old-friend")return false;
  if(/老师|班主任/.test(words)&&action!=="teacher-talk"&&action!=="tutoring")return false;
  if(callEnd.test(words))return action==="family-call";
  if(lessonEnd.test(words))return action==="tutoring";
  return ["family-call","teacher-talk","talk-old-friend"].includes(action);
}

// undefined: ordinary news. false: an explicit but unsupported condition;
// never silently replace that with a promise to report just anything.
export function requestedReport(r:Experience,words:string,at:number):Gate|false|undefined{
  if(/没(?:打|聊|谈|约|换|补)?成也|没(?:做|打|聊|谈|换|补)完也|不管.{0,5}(完|成|结果)/.test(words))return;
  if(/等(?:我|她|他|莉奈|千夏|诗织)/.test(words))return false;
  if(solution.test(words))return r.paper==="bookmark"||r.paper==="clue"?"answer":false;
  if(clue.test(words))return r.paper==="bookmark"?"clue":false;
  // A receipt is news about another completed purchase, not about using
  // the item she just bought. It needs no shopping order or new plan type.
  if(askForReceipt(words)&&finished(r)&&receiptMatches(r,words))return "finish";
  const verb=result.exec(words)?.[1];
  // Finishing the conversation is observable; reaching an agreement or
  // getting someone else's consent isn't implied by a completed call.
  if(!verb&&/商量好|同意了再|答应了再/.test(words))return false;
  if(!verb&&appointmentEnd(words)){
    if(!r.action||!r.decision||r.phase!=="agreed"&&r.phase!=="changed"||!matchesAppointment(r.action,words))return false;
    return "finish";
  }
  if(!verb)return;
  const a=r.action;
  if(!a||r.goal||r.phase==="passed"||r.phase==="missed")return false;
  if(verb==="吃"||verb==="喝"||verb==="看"||verb==="做"||verb==="煮"){
    const use=verb==="吃"?["eat-home","eat-lunch","eat-bento","eat-pudding"]:
      verb==="喝"?["drink-milk","sit-cafe"]:verb==="看"?["movie"]:["cook","cook-fresh"];
    if(finished(r)&&use.some(u=>usesResult(a,u,Math.max(1,at-r.fact.at))))return "use";
  }
  // Finishing one reading session isn't finishing a novel.
  if(["read","library-read"].includes(a)&&/看完|读完/.test(words)&&!/这段|这一段|这页|这一页/.test(words))return false;
  const budget=a==="make-budget"&&verb==="算"&&/饭钱|伙食|开支|预算|账/.test(words);
  if(!["忙","弄"].includes(verb)&&!budget&&!(labelFor(a)+activityName(a)).includes(verb))return false;
  if(finished(r)&&!/下次|下回|下一回|再一次|再来/.test(words))return false;
  return "finish";
}

export function reported(gate:unknown,from:Experience,next:Experience){
  if(gate===undefined)return true;
  if(!finished(next))return false;
  if(gate==="answer"||gate==="clue")return next.label===(gate==="answer"?"book-answer":"book-hint")&&
    next.earlier?.includes(from.fact.id);
  if(gate==="finish")return from.action===next.action;
  return gate==="use"&&!!from.action&&usesResult(from.action,next.action!,next.fact.at-from.fact.at);
}
