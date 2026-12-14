import type { InteractionState } from "../../interaction/types.ts";
import type { NarrativeFact,StoryState } from "../../story/types.ts";
import type { Experience } from "./experiences.ts";

// The player supplies a line, not a command to be extracted from inside the
// quote. Store the turn reference; only its author and Mio see these words.
export function quotedNote(text:string){
  const quoted=/^([^「」“”"\r\n]{1,64})(?:「([^「」“”"\r\n]{1,24})」|“([^「」“”"\r\n]{1,24})”|"([^「」“”"\r\n]{1,24})")(?:吧|呀|哦|好不好)?[。！!？?]?$/u.exec(text.trim());
  if(!quoted)return;
  const prefix=quoted[1]!,first=(quoted[2]??quoted[3]??quoted[4]!).trim();
  if(!first||!/便签|纸条|便笺|页边|小纸片/.test(prefix)||!/留|写|记/.test(prefix)||
    /[她他你]说|转述|假如|比如|假设|如果|要是|演练|别|不是|不要|不用|不能|不想|不许|不准|没让|[记写留]过|[记写留]了/.test(prefix))return;
  return first;
}
export function noteWords(state:InteractionState,plan?:NarrativeFact) {
  if(!plan||plan.tag!=="episode-memo"||plan.chain!==null)return;
  const t=state.turns[(plan.data as {turn:string}).turn];
  if(t?.actor!=="lead"||!t.input||t.receipt?.scene?.idea!=="memo"||!t.reply?.takeIdea)return;
  return quotedNote(t.input);
}

export function canWriteNote(s:StoryState,rows:Experience[],r:Experience){
  return !r.goal?.finished&&!rows.some(a=>a.pendingNote&&a.decision&&a.decision===r.decision)&&
    !s.facts.some(f=>f.chain===null&&f.tag==="episode-memo"&&f.causes[0]?.id===r.fact.id);
}

// A second line is hers to add. The first one can never prove that the
// proposed action happened. Even a failed opportunity can leave a useful clue.
const additions:Record<string,string>={
  "study-help":"下回把解法遮住，自己算。",
  "study-retried":"自己又做了一遍。下次先找卡住的那一步。",
  "study-interrupted":"没做完。下次从页边那个圈接着看。",
  "study-outline":"先圈起来。下一次只看这一处。",
  "teacher-listened":"把做过的事，一件一件记下来。",
  "sheet-own":"我的写完了。她的，留给她。",
  "sheet-shown":"空一格也能拿给她看。",
  "sheet-return":"下次见她，记得把表也带上。",
  "work-split-mio":"一人写一栏，倒比我写满一页好用。",
  "pact-in-class":"摊开表。先看自己那一栏就好。",
  "class-pact-held":"分工表别扔，下回还用得上。",
  "class-roster-held":"这几次点名，都有我了。",
  "class-peer-held":"最近分组，我没有再落单。",
  "study-tutor-return":"那几步，这次自己接上了。",
  "book-wait":"先留饭钱。书慢慢等。",
  "book-bought":"带回来了。可以慢慢读了。",
  "book-opened":"先不翻到最后。我想自己猜一次。",
  "book-marked":"先让你猜，等我读到答案再对。",
  "book-hint":"这次连小狗都没去门口。为什么呀？",
  "book-answer":"猜到没有？先别翻背面。",
  "budget-plan":"先算一顿，再算一周。",
  "lunch-sat":"只问一起坐吗，不问以后。",
  "lunch-twice":"原来下一次，也可以是她约我。",
  "shared-notes":"下次挑一句最喜欢的，问问她选了哪句。",
};
export function secondLine(r:Experience){
  if(Object.hasOwn(additions,r.label))return additions[r.label]!;
  if(r.goal&&!r.goal.finished){
    if(r.goal.key==="home-meals")return "不用连着做。有空再开火。";
    if(r.goal.key==="book-notes")return "不用等空出一整个下午。";
    if(r.goal.key==="sketch-pages")return "画了一点。下回接着画。";
  }
  if(r.missing)return "先看看东西带齐了没有。";
  if(r.phase==="missed"||r.phase==="passed")return r.action==="shared-reading"?"没约成。先把喜欢的那段留着。":"没成。下回先问问时间合不合适。";
  if(r.phase==="stopped")return "先记下停在哪里。下次从这儿接。";
  if(r.phase==="back"||r.phase==="later")return "上次没做完的，今天接上了。";
  if(r.action==="sketch")return "添了几笔。下次试试只画影子。";
  if(r.action==="listen-music")return "下次把喜欢的那一段再听一遍。";
  if(r.action==="cook"||r.action==="cook-fresh")return "下一顿，先看看厨房还剩什么。";
  if(r.action==="homework"||r.action==="library-study")return "下次先合上笔记，看看自己还记得几步。";
  return r.own.split(/[。！]/u).filter(Boolean)[0]!.replace(/^我/,"")+"。";
}

export type Slip={yourWords:string;myLine?:string;postscript?:string};
export function sharedNote(state:InteractionState,r:Experience,plan=r.pendingNote??r.note):Slip|undefined{
  const yourWords=noteWords(state,plan);
  if(!yourWords)return;
  if(plan===r.pendingNote)return {yourWords};
  if(r.usedNote)return {yourWords,myLine:secondLine(r.usedNote),postscript:"卡住的地方，找到了！"};
  return {yourWords,myLine:secondLine(r)};
}
