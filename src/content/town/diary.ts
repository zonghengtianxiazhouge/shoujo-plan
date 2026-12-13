import { claims } from "./stories.ts";
import { moments } from "./moments.ts";
import { activityWords,eventWords,proposedWords,voiceKey } from "./event-language.ts";
import type { Diary, Evidence } from "../../model/language.ts";

// Only exact, authored readings of the person's own frozen evidence are accepted.
// Nothing is interpolated from player speech, planner output, the live world or other diaries.
type Motif = { key:string; weight:number; lines:readonly string[] };
type Entry = {motif:Motif;ref:string;minute:string};
// Display times stop at the minute. While paused, two different facts
// can have even the same millisecond. remember() appends m-N in order;
// the sealed evidence array itself may have been ranked by importance.
function before(a:Entry,b:Entry) {
  if(a.minute!==b.minute)return a.minute<b.minute;
  return /^m-\d+$/.test(a.ref)&&/^m-\d+$/.test(b.ref)&&Number(a.ref.slice(2))<Number(b.ref.slice(2));
}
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
// A change of time can colour a meeting she actually attended, but is
// neither an encounter nor a reason to fill an otherwise empty page.
const movedVisit=voiceKey("talk-old-friend","changed","chinatsu");
put("亲历："+eventWords[movedVisit],movedVisit,0);
const shortEntries:Record<string,readonly string[]>={
  "happening-stopped-school-exam":["测验没写完。\n……算了，先不想它。","今天的测验，卷子上还空着一截。","测验卷没做完，先停下来了。"],
  "happening-missed-make-budget":["明明要算饭钱的，结果连账本都没翻开。"],
  "happening-passed-make-budget":["要不要先算算下周的饭钱呢。还没想好。"],
  "happening-stopped-riverside":["河边那条路，今天只走了一小段。"],
  "happening-stopped-read":["推理小说看到一半，合上了。","那本小说，下次就从停下来的地方看吧。","小说先看到这里。底下那段，留着下回看。"],
  "happening-later-read":["上回读到一半就合上了。今天又往下读了几页。","接着上回的地方，把那本推理小说往后翻了几页。"],
  "happening-stopped-library-read":["在图书馆没看完。先停在这里吧。","去图书馆看书，看了一半。","图书馆那本书还没看完。想接着看。"],
  "happening-later-library-read":["又在图书馆读了会儿书。这回还记下了几句。","去图书馆接着看了。想记下来的话，有好几句。"],
};
for(const [key,text] of Object.entries(eventWords)){
  const {phase,action,peer}=activityWords(key)!;
  if(phase==="tried"||phase==="changed")continue;
  // Some activities have no partner in the sentence. A generated peer
  // variant must not overwrite the solo entry with a fictitious witness.
  if(peer&&text===eventWords[voiceKey(action,phase)])continue;
  // A first everyday action and a successful solo appointment can have
  // identical wording. Never infer a promise just from that sentence.
  const weight=action==="school-exam"&&phase==="stopped"||action==="make-budget"&&phase==="missed"?9:
    peer?6:phase==="back"||phase==="later"?(smallPleasures.has(action)?6:2):phase==="missed"?5:
    phase==="stopped"?(smallPleasures.has(action)?5:1):
    phase==="done"?(smallPleasures.has(action)?4:2):3;
  const subject=!peer&&phase==="done"?diarySubject[action]??key:key;
  put("亲历："+text,subject,weight,...(shortEntries[key]??[text]));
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
    tag==="book-window"?2:["book-marked","book-hint","book-answer","book-wait","lunch-sat"].includes(tag)?10:6;
  experience(tag,weight,item.diary);
}
experience("shared-notes",8,"今天和同学换着看了读书笔记。我挑了自己觉得有意思的地方，对方也是。",
  "读书笔记换着看了。原来别人觉得有意思的地方，是这些啊。","今天最想留下来的，是和同学换着看读书笔记的那一会儿。");
experience("real-book-gift",10,"同学把带来的书送给我了。这件事我想在这里记一笔。");
experience("real-book-given",10,"我把手边那本书送给了同学。");
experience("friend-heard",9,"今天和千夏把没说完的话说完了。以后呢，先不想那么远。",
  "见了千夏。那件事，我说完了。","有些话，还是想和千夏当面讲。今天讲完了。");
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
experience("exam-finished",8,"今天的测验写完了。","测验考完了。先不想那张卷子了。","今天做完了阶段测验。");
put("收到通知："+claims["exam-notice"],"exam-notice",7,"老师说下周有测验。先把这件事记着。","下周，测验。","今天听老师说，下周有一次测验。");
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
const recurring=new Set(["exam-notice","exam-finished","happening-stopped-school-exam","campus-incident","friend-heard","shared-notes"]);
const asides:Record<string,readonly string[]>={
  sketch:["画了几笔。还是想把这页留给速写。","速写本上又添了几笔。","后来翻开速写本，画了一会儿。"],
  novel:["后来读了会儿推理小说。","把那本推理小说拿出来，又往下看了一点。","还有，那本推理小说。我往后读了几页。"],
  library:["在图书馆看了会儿书，写了几句笔记。","在图书馆，边读边记。","后来在图书馆读到几句话，记了下来。"],
  "happening-stopped-read":["小说看了一半，先合上了。","推理小说只读到一半。剩下的，下次再看。"],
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
  const found=new Map<string,Entry>();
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
  if(left&&own&&before(left,own))return {diary:"莉奈走的时候，表还没对完。后来写到她那一栏，我就停了。留给她自己写吧。",
    refs:[left.ref,own.ref],summaries:[]};
  if(left&&draft&&before(left,draft))return {diary:"分工表还没对完，莉奈就走了。怕下次说不清，我把自己的几项抄在了草稿上。",
    refs:[left.ref,draft.ref],summaries:[]};
  const together=[
    ["sheet-shown","sheet-return","把那张表递给莉奈时，她那一栏还空着。后来她问我，能不能再把表带来一次。"],
    ["lunch-sat","lunch-return","午饭时千夏坐在我对面。我还在想下次怎么开口，她倒先问了。"],
    ["study-outline","happening-agreed-tutoring","那道题，还是想带去问问老师。\n在页边画了个圈。翻到这里就知道该从哪儿讲起了。"],
  ] as const;
  for(const [first,second,diary] of together){
    const a=found.get(first),b=found.get(second);
    if(a&&b&&before(a,b))return {diary,refs:[a.ref,b.ref],summaries:[]};
  }
  const alone=found.get("campus-incident"),bought=found.get("book-bought"),opened=found.get("book-opened");
  if(bought&&opened&&before(bought,opened)){
    if(alone&&before(alone,bought))
      return {diary:"分组的时候，还是没人叫我。\n\n……也有件高兴的事。那本推理小说买回来了，今天就翻开看了。",
        refs:[alone.ref,bought.ref,opened.ref],summaries:[]};
    return {diary:"今天在书店买了本推理小说。写日记之前，已经忍不住翻开来看了。",refs:[bought.ref,opened.ref],summaries:[]};
  }
  const ranked=[...found.values()].filter(m=>m.motif.weight>0).sort((a,b)=>b.motif.weight-a.motif.weight ||
    variant(date+a.motif.key)-variant(date+b.motif.key));
  const main=ranked[0];
  if(!main) {
    const band=profile[5]==="身体容易累，想省点力气"?"tired":profile[7]==="现在提不起劲，可能话少"?"low":
      profile[7]==="这会儿心情轻松，有兴致聊聊"?"easy":profile[7]==="这会儿心情还算平静"?"calm":"neutral";
    return {diary:pick(band,fallbacks[band]),refs:[],summaries:[]};
  }
  // A conversation isn't the same discovery every week. Her own next
  // choice, when present, says more than a generic "we finally talked".
  const key=main.motif.key;
  const lesson=found.get("happening-agreed-tutoring");
  if(key==="happening-stopped-school-exam"&&lesson&&before(main,lesson))
    return {diary:"今天的测验没写完。\n留了点时间，想去找老师补一补。",refs:[main.ref,lesson.ref],summaries:[]};
  if(key==="friend-heard"){
    const lunch=found.get("lunch-agreed"),time=found.get("friend-contact-chosen"),moved=found.get(movedVisit);
    if(lunch&&lunch.minute>=main.minute)
      return {diary:"跟千夏把那件事聊完了。\n还有，午休。约好在食堂见。",refs:[main.ref,lunch.ref],summaries:[]};
    if(time&&time.minute>=main.minute)
      return {diary:"和千夏说开了。下次碰到再聊吧。\n我也想留几个下午给自己。",refs:[main.ref,time.ref],summaries:[]};
    if(moved&&before(moved,main))
      return {diary:pick("moved"+moved.minute,["跟千夏约的时间往后挪了。还好，想说的话都说完了。","和千夏晚了一点才见到。\n没说完的那段话，今天接着讲完了。"]),refs:[moved.ref,main.ref],summaries:[]};
  }
  const event=activityWords(key);
  if(event?.phase==="later"&&!event.peer){
    const stopped=found.get(voiceKey(event.action,"stopped"));
    if(stopped&&before(stopped,main)){
      if(event.action==="read")return {diary:"今天合上过一次那本小说。\n……还是翻开了。又往下读了几页。",refs:[stopped.ref,main.ref],summaries:[]};
      if(event.action==="library-read")return {diary:pick("back-to-library"+main.minute,[
        "在图书馆，头一回没读下去。后来又看了一会儿，还记了几句。",
        "读到一半停了下来。\n后来又在图书馆读了一会儿。这次倒有几句想记下来的。",
        "今天在图书馆看书，停过一回。\n接着读的时候，记下了几句。"]),refs:[stopped.ref,main.ref],summaries:[]};
    }
  }
  // Give a recurring event one small, dated counterpoint from the same
  // page. No random draws, no reading earlier pages or guessing a cause.
  const sketch=found.get("sketch");
  if(key==="campus-incident"&&sketch&&before(main,sketch))
    return {diary:pick("after-class"+sketch.minute,["分组时，又没听见谁喊我的名字。\n\n后来画了几笔。还是想把今天这页留给速写。",
      "分组的事，今天不想多写。\n倒是在速写本上，想多画两笔。","分组的时候，又剩我一个。\n写到这里就好。后来画的那几笔，我想留着。"]),refs:[main.ref,sketch.ref],summaries:[]};
  const write=(m:typeof main,lines=m.motif.lines)=>pick(m.motif.key+":"+m.minute,lines);
  if(recurring.has(key)||event?.phase==="stopped"&&smallPleasures.has(event.action)){
    const bit=ranked.filter(item=>{
      const {motif}=item;
      if(!before(main,item)||!asides[motif.key])return false;
      return motif.key==="sketch"?event?.action!=="sketch":event?.action!=="read"&&event?.action!=="library-read";
    }).sort((a,b)=>b.minute.localeCompare(a.minute))[0];
    if(bit)return {diary:write(main)+"\n\n"+write(bit,asides[bit.motif.key]),refs:[main.ref,bit.ref],summaries:[]};
  }
  // Pair two hobbies only when distinct and actually experienced.
  const hobby=(m:typeof main)=>m.motif.weight>=4&&m.motif.weight<=5&&
    (!activityWords(m.motif.key)||activityWords(m.motif.key)?.phase==="done");
  const other=hobby(main)?ranked.find(c=>c!==main&&hobby(c)&&
    ![main.motif.key,c.motif.key].every(k=>["library","novel"].includes(k))):undefined;
  const moments=other?[main,other].sort((a,b)=>a.minute.localeCompare(b.minute)):[main];
  let diary=moments.map((m,i)=> {
    const line=write(m);
    return i===0?line:"后来"+line.replace(/^(?:今天)?(?:我)?/u,"");
  }).join("");
  if(!other && main.motif.weight<=5 && profile[5]==="身体容易累，想省点力气") diary+="这会儿有点累，不多写了。";
  return {diary,refs:moments.map(m=>m.ref),summaries:[]};
}
