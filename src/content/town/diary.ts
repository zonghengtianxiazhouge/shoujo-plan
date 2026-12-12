import { claims } from "./stories.ts";
import { moments } from "./moments.ts";
import { activityWords,eventWords,proposedWords } from "./event-language.ts";
import type { Diary, Evidence } from "../../model/language.ts";

// Only exact, authored readings of the person's own frozen evidence are accepted.
// Nothing is interpolated from player speech, planner output, the live world or other diaries.
type Motif = { key:string; weight:number; lines:readonly string[] };
const library = new Map<string,Motif>();
function put(gate:string, key:string, weight:number, ...lines:string[]) {
  library.set(gate,{key,weight,lines});
}
function experience(tag:string, weight:number, ...lines:string[]) {
  put("亲历："+claims[tag],tag,weight,...lines);
}
function activity(label:string,key:string,weight:number,...lines:string[]) {
  put("亲历：完成了"+label,key,weight,...lines);
}
const smallPleasures=new Set(["read","library-read","sketch","listen-music","listen-rain","riverside","movie","park-run","track","rooftop","sit-cafe","browse-books","park-bench"]);
const diarySubject:Record<string,string>={sketch:"sketch",read:"novel","library-read":"library",riverside:"river",
  "park-run":"run","sit-cafe":"cafe","eat-home":"meal","eat-lunch":"lunch"};
for(const [key,text] of Object.entries(eventWords)){
  const {phase,action,peer}=activityWords(key)!;
  if(phase==="tried"||phase==="changed")continue;
  // A first everyday action and a successful solo appointment can have
  // identical wording. Never infer a promise just from that sentence.
  const weight=action==="school-exam"&&phase==="stopped"||action==="make-budget"&&phase==="missed"?9:
    peer?6:phase==="back"||phase==="later"?(smallPleasures.has(action)?6:2):phase==="missed"?5:
    phase==="stopped"?(smallPleasures.has(action)?5:1):
    phase==="done"?(smallPleasures.has(action)?4:2):3;
  const subject=!peer&&phase==="done"?diarySubject[action]??key:key;
  const line=action==="school-exam"&&phase==="stopped"?"今天的测验，卷子没写完。就先记到这儿吧。":
    action==="make-budget"&&phase==="missed"?"明明要算饭钱的，结果连账本都没翻开。":
    action==="riverside"&&phase==="stopped"?"河边那条路，今天只走了一小段。":
    action==="read"&&phase==="later"?"上回读到一半就合上了。今天又往下读了几页。":text;
  put("亲历："+text,subject,weight,line);
}
for(const [key,text] of Object.entries(proposedWords)){
  const informed=key.endsWith("-accept")||key.endsWith("-decline");
  put((informed?"收到通知：":"亲历：")+text,key,informed?3:5,text+"。");
}
activity("在速写本上画几笔","sketch",4,"在速写本上画了几笔。","今天在速写本上添了几笔。","我给画画留了点时间。");
activity("读推理小说","novel",4,"今天读了会儿推理小说。","看了一会儿推理小说。","我把推理小说拿出来读了一会儿。");
activity("在图书馆读书并记几句","library",5,"在图书馆读了会儿书，还记下了几句话。","今天在图书馆，一边看书一边记了几笔。");
activity("沿河岸慢慢走一段","river",4,"沿着河岸慢慢走了一段。","今天去河边走了走。");
activity("在公园绕一圈慢跑","run",4,"我在公园慢跑了一圈。","今天去公园跑了一圈。");
activity("坐在咖啡厅慢慢喝饮品","cafe",4,"在咖啡厅坐了一会儿，慢慢喝了点东西。","今天留了点时间坐在咖啡厅喝东西。");
activity("吃自己做的饭","meal",1,"今天吃的是自己做的饭。","有一顿是我自己做的。");
activity("在食堂吃午餐","lunch",1,"午饭是在食堂吃的。","中午我在食堂吃了饭。");
activity("和班主任谈谈最近的分组情况","teacher",6,"我和班主任谈了谈最近分组的事。");
activity("就疏远的事好好聊一次","talk",6,"今天聊起了我们是怎么慢慢疏远的。");
activity("一起交换阅读笔记","notes",6,"和同学交换了读书笔记。");
experience("campus-incident",8,"分组的时候没人叫我。那段聊天明明不止他们传的那几句。","班里又有人拿那几句话起哄。轮到分组，我还是没被叫上。");
experience("campus-repeated",9,"站在分组名单旁边，又没找到我的名字。","分组的名单上又没我的名字。这已经不是头一回了。");
experience("campus-safe",8,"这几次分组都有我一份了。也真的有人肯听我把话说完。");
experience("work-split-mio",9,"今天我把自己负责的那几行写了出来，莉奈也填了她那栏。");
experience("work-split-rina",9,"分工表上，我把自己的那部分填好了。澪也写了她那份。");
for(const [tag,item] of Object.entries(moments)){
  const weight=tag==="pact-in-class"?11:tag.startsWith("sheet-") ? tag==="sheet-draft"?6:tag==="sheet-agreed"?7:11 :
    tag==="book-window"?2:tag==="book-marked"||tag==="book-wait"||tag==="lunch-sat"?10:6;
  experience(tag,weight,item.diary);
}
experience("shared-notes",8,"今天和同学换着看了读书笔记。我挑了自己觉得有意思的地方，对方也是。");
experience("real-book-gift",10,"同学把带来的书送给我了。这件事我想在这里记一笔。");
experience("real-book-given",10,"我把手边那本书送给了同学。");
experience("friend-heard",9,"今天总算和千夏把话说完了。以后会怎么样，我还不知道。");
experience("friend-heard-chi",9,"今天听澪讲完了她是怎么看那次疏远的。");
experience("friend-returned",10,"后来我们又在公园见了一回。第二次开口，确实比头一回容易些。");
experience("friend-returned-chi",10,"又在公园和澪说上话了。我想跟她慢慢来。");
experience("lunch-apart",7,"记起以前和千夏一起吃午饭的样子。她经常把最后一口挑来挑去。");
experience("teacher-listened",8,"我把分组的事情跟班主任讲了一遍。老师让我先留好记录。");
experience("study-outline",7,"作业有个地方没弄懂，我在页边留了个记号。下回就从这儿看。");
experience("study-interrupted",7,"今天复习没往下做，先合上了本子。停在哪儿，我还记得。");
experience("study-retried",8,"老师讲过以后，我又自己做了一遍。这回知道是哪一步卡住了。");
experience("school-lag",7,"光是赶当天的课，好像已经不够了。之前落下的作业还在。");
experience("studies-steady",8,"这几天翻笔记，总算能跟眼下的课接上了。");
experience("budget-tight",7,"这几天伙食费和日用品得一笔笔算。已经有一顿没好好吃了。");
experience("budget-plan",7,"我把下周吃饭的钱算了一遍，哪几顿自己做更省，这下心里有数了。");
experience("family-help",8,"电话里谈过开支，家里又给了我一点伙食钱。");
experience("exam-finished",8,"今天做了阶段测验。");
put("收到通知："+claims["exam-notice"],"exam-notice",7,"老师说下周有测验。先把这件事记着。","今天听老师说，下周有一次测验。");
put("收到通知："+claims["teacher-notice"],"teacher-notice",7,"接到通知，说校舍要检查，上午的课取消了。");

// Some crisis observations already ARE authored first-person writing. Explicit keys
// only: never pass through unknown text (including third-person or terminal labels).
experience("class-peer-held",7,"这几次分组，没再只剩我一个人。\n一开始只是换着看笔记，没想到慢慢就熟了。");
for(const key of ["class-pact-held","class-roster-held","friend-own-time","friend-contact-chosen",
  "study-tutor-return","study-independent","meal-from-plan","budget-list-short","budget-week-planned","budget-week-family",
  "budget-week-reserve","peer-study-circle","friend-distance-kept","mutual-confidence-established","study-help","budget-steady"]) {
  const text=claims[key]!;
  experience(key,7,text.replace(/[。]?$/u,"。"));
}

const fallbacks = {
  tired:["我有点累，就写这一行。","这会儿没多少力气写了。","我现在想歇一歇。"],
  low:["这会儿提不起劲，写一行就好。","我现在不太想多写。","今天就先搁笔吧。"],
  easy:["这会儿心情挺轻松的。","今天写到这里，心里倒挺松快。","我现在心情还不错。"],
  calm:["这会儿心里挺平静的。","现在心情还算平静，就记这么一句。","这会儿心里没那么多起伏。"],
  neutral:["今天就写这么一行。","这一页，写到这儿就好。","不多写了。"],
};
function variant(s:string) {
  let h=0; for(const c of s) h=(Math.imul(h,31)+c.charCodeAt(0))>>>0;
  return h;
}

export function townDiary(date:string, profile:readonly string[], evidence:readonly Evidence[]):Diary {
  // Both day and profile come from the sealed page, not the current clock. Consecutive
  // identical quiet days cycle without consulting old output or advancing world RNG.
  const epoch=Date.parse(date+"T00:00:00Z");
  const day=Number.isFinite(epoch)?Math.floor(epoch/86400000):0;
  const pick=(key:string,lines:readonly string[])=>lines[((day+variant((profile[0]??"")+":"+key))>>>0)%lines.length]!;
  const found=new Map<string,{motif:Motif;ref:string;minute:string}>();
  for(const e of evidence){
    const parts=/^(\d{4}-\d{2}-\d{2}) (\d\d:\d\d) ([^\r\n]+)$/u.exec(e.text);
    if(!parts || parts[1]!==date) continue;
    const motif=library.get(parts[3]!);
    if(motif && !found.has(motif.key)) found.set(motif.key,{motif,ref:e.ref,minute:parts[2]!});
  }
  // A later choice changes what the unfinished page meant that evening.
  // Both ends must be in this person's actual, same-day evidence.
  const left=found.get("sheet-left"),own=found.get("sheet-own"),draft=found.get("sheet-draft");
  const shared=found.get("shared-notes"),again=found.get("peer-study-circle");
  if(shared&&again&&shared.minute===again.minute&&![...found.values()].some(x=>x.motif.weight>shared.motif.weight))
    return {diary:"两本读书笔记又摊在同一张桌子上了。\n下次分组，想先问问她。",refs:[shared.ref,again.ref],summaries:[]};
  if(left&&own&&left.minute<own.minute)return {diary:"莉奈走的时候，表还没对完。后来写到她那一栏，我就停了。留给她自己写吧。",
    refs:[left.ref,own.ref],summaries:[]};
  if(left&&draft&&left.minute<draft.minute)return {diary:"分工表还没对完，莉奈就走了。怕下次说不清，我把自己的几项抄在了草稿上。",
    refs:[left.ref,draft.ref],summaries:[]};
  const together=[
    ["sheet-shown","sheet-return","把那张表递给莉奈时，她那一栏还空着。后来她问我，能不能再把表带来一次。"],
    ["lunch-sat","lunch-return","午饭时千夏坐在我对面。我还在想下次怎么开口，她倒先问了。"],
    ["study-outline","happening-agreed-tutoring","那道题，还是想带去问问老师。\n在页边画了个圈。翻到这里就知道该从哪儿讲起了。"],
  ] as const;
  for(const [first,second,diary] of together){
    const a=found.get(first),b=found.get(second);
    if(a&&b&&a.minute<b.minute)return {diary,refs:[a.ref,b.ref],summaries:[]};
  }
  const alone=found.get("campus-incident"),bought=found.get("book-bought"),opened=found.get("book-opened");
  if(bought&&opened&&bought.minute<opened.minute){
    if(alone&&alone.minute<bought.minute)
      return {diary:"分组的时候，还是没人叫我。\n\n……也有件高兴的事。那本推理小说买回来了，今天就翻开看了。",
        refs:[alone.ref,bought.ref,opened.ref],summaries:[]};
    return {diary:"今天在书店买了本推理小说。写日记之前，已经忍不住翻开来看了。",refs:[bought.ref,opened.ref],summaries:[]};
  }
  const ranked=[...found.values()].sort((a,b)=>b.motif.weight-a.motif.weight ||
    variant(date+a.motif.key)-variant(date+b.motif.key));
  const main=ranked[0];
  if(!main) {
    const band=profile[5]==="身体容易累，想省点力气"?"tired":profile[7]==="现在提不起劲，可能话少"?"low":
      profile[7]==="这会儿心情轻松，有兴致聊聊"?"easy":profile[7]==="这会儿心情还算平静"?"calm":"neutral";
    return {diary:pick(band,fallbacks[band]),refs:[],summaries:[]};
  }
  // A single telling moment beats a checklist. Pair two hobbies only when
  // distinct and actually experienced, and narrate them in recorded order.
  const sketch=found.get("sketch");
  if(main.motif.key==="campus-incident"&&sketch&&sketch.minute>main.minute)
    return {diary:pick("after-class",["分组时，又没听见谁喊我的名字。\n\n后来画了几笔。还是想把今天这页留给速写。",
      "分组的事，今天不想多写。\n倒是在速写本上，想多画两笔。"]),refs:[main.ref,sketch.ref],summaries:[]};
  const hobby=(m:typeof main)=>m.motif.weight>=4&&m.motif.weight<=5&&
    (!activityWords(m.motif.key)||activityWords(m.motif.key)?.phase==="done");
  const other=hobby(main)?ranked.find(c=>c!==main&&hobby(c)&&
    ![main.motif.key,c.motif.key].every(k=>["library","novel"].includes(k))):undefined;
  const moments=other?[main,other].sort((a,b)=>a.minute.localeCompare(b.minute)):[main];
  let diary=moments.map((m,i)=> {
    const line=pick(m.motif.key,m.motif.lines);
    return i===0?line:"后来"+line.replace(/^(?:今天)?(?:我)?/u,"");
  }).join("");
  if(!other && main.motif.weight<=5 && profile[5]==="身体容易累，想省点力气") diary+="这会儿有点累，不多写了。";
  return {diary,refs:moments.map(m=>m.ref),summaries:[]};
}
