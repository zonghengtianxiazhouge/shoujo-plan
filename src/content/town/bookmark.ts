import { bookmarkBack, bookmarkClue, bookmarkHint } from "./moments.ts";
import type { Experience } from "./experiences.ts";

export const isBookmark=(r:Experience)=>r.paper==="bookmark"||r.paper==="clue"||r.paper==="folded";
export const asksPuzzle=(w:string)=>/门铃|停电|电池|备用电源|叮咚|谜底|剧透|书签|谁按|小狗|(?:书|小说|读到|翻到).{0,8}(?:线索|答案)|猜的什么|那你猜|猜对/.test(w);
const defer=(w:string)=>/再猜|自己猜|让我猜|再想想|先等[下等]|等会[儿再]|先不翻|先别翻|过会儿?再说|不翻了/.test(w);
export const nextPage=(w:string)=>asksPuzzle(w)||defer(w)||/线索|提示|答案|揭晓|真相|翻过来|翻背面|背面写|直接说|告诉我吧|猜呢|想听|要听|说吧|认输/.test(w);

// The reverse of the bookmark is not part of the public narration, diary
// excerpt, subject menu, player's memo or auto-opening. A question about
// progress, a guess and permission to turn it over are different inputs.
const leaveFolded=(w:string)=>defer(w)||/(?:别|不想|不要|不准|不用|不许|先不|不让|不必|不要再|不可以|不能|还不|不急|不该|不是要|只想|只给|只说|不需要|没有让|没让|如果|假如|排练|「|“|"|『|《)/.test(w);
const assent=/^(?:好[呀啊哇吧]?|嗯|行|那|还是|直接|现在|快|[，,。 ])*(?:揭晓|翻过来|翻背面|翻开吧|告诉我吧|说吧|我?想听|我?要听|我认输)(?:吧|啦|了|呀|啊|嘛)?[。！!？?]*$/;
const reveal=(w:string)=>!leaveFolded(w)&&!/(?:给|要|来).{0,3}(?:线索|提示)|是不是|会不会|我猜|可能|读到.*(?:告诉我|跟我说)|有了.{0,8}告诉我/.test(w)&&
  (assent.test(w)||/(?:谜底|真相|答案|背面).{0,7}(?:啥|什么|说吧|揭晓吧|告诉我|说来听|给我看)|(?:公布|告诉我|说说|揭晓|想听|要听|想看|翻到|翻开|翻过来|直接说|说出|说一下|给我看).{0,7}(?:谜底|真相|答案|背面)|到底.{0,4}(?:谁按|怎么响|为什么响|怎么回事)/.test(w));

export function bookmarkPage(r:Experience,w:string){
  if(!isBookmark(r))return;
  const folded=r.paper==="folded";
  return {question:bookmarkClue,...(r.paper!=="bookmark"?{hint:bookmarkHint}:{}),
    ...(folded?{folded:true}:{}),...(folded&&reveal(w)?{answer:bookmarkBack}:{}),
    ...(leaveFolded(w)?{keepFolded:true}:{})};
}
