import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townDiary } from "../src/content/town/diary.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { quotedNote } from "../src/content/town/notebook.ts";
import { interactionView } from "../src/interaction/state.ts";
import { diaryPapers, publicBeats, replySlip } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { exchange,delivered } from "./fixtures/voice-contract.ts";
import { forkSave } from "./fixtures/world-contract.ts";
import { at,moment,errands as town } from "./fixtures/lived-stories.ts";
import { musicGraph } from "./fixtures/linked-stories.ts";

const yourWords="别急着翻答案",myLine="下回把解法遮住，自己算。";
const note="给下次留张便签，写上「"+yourWords+"」吧。";
const askTeacher="明天带着那道题去问老师吧。";
async function study(second:number) {
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(7,19)+second*1000-e.nowMs);
  return {e,s};
}

test("同一分钟暂停商量：日记按本人证据先后排序，笔记原文不混入小说",async t=>{
  const {e,s}=await study(14*60+45);
  t.after(()=>s.close());
  const outline=moment(e,"study-outline")!;
  assert.equal(outline.at,e.nowMs);
  e.setPaused(true);
  await s.say("那道题怎么了？",outline.id);
  await s.say(note,outline.id);
  await s.say(askTeacher);
  assert.equal(moment(e,"happening-agreed-tutoring")!.at,outline.at);
  await s.advance(at(8,17,34)-e.nowMs);
  const page=Object.values(interactionView(e).pages).filter(p=>p.actor==="lead").at(-1)!;
  const {diary,refs}=page.result!;
  assert.match(diary,/那道题.*老师[\s\S]*圈/);assert.doesNotMatch(diary,/推理小说|别急着翻答案/);
  const both=refs.map(id=>page.frame.evidence.find(e=>e.ref===id)!);
  assert.equal(both.length,2);assert.ok(both.every(x=>x.text.startsWith("2026-12-07 19:14 ")));
  for(const [a,b,expected] of [["m-9","m-10",2],["m-10","m-9",1],["unknown","m-9",1]] as const){
    const result=townDiary("2026-12-07",page.frame.profile,[{...both[1]!,ref:b},{...both[0]!,ref:a}]);
    assert.equal(result.refs.length,expected);
    if(expected===2)assert.deepEqual(result.refs,[a,b]);
  }
  assert.deepEqual(diaryPapers(e,at(7,0)),[{yourWords}]);
});

test("三次落笔每次只新增一行：没有求教的分支不补写，回看旧页与旧回执不倒灌",async t=>{
  const {e,s}=await study(20*60);
  t.after(()=>s.close());
  await s.say("那道题怎么了？");
  const receipt=await exchange(s,note);
  assert.deepEqual(replySlip(e,receipt.id),{yourWords});
  assert.deepEqual(diaryPapers(e,at(7,0)),[{yourWords}]);
  const alone=forkSave(e,town.restore),justWrite=bindMioSession(alone,town);
  t.after(()=>justWrite.close());
  await s.say(askTeacher);
  const live=forkSave(e,town.restore),resume=bindMioSession(live,town);
  t.after(()=>resume.close());
  await resume.advance(at(8,16,40)-live.nowMs);
  assert.deepEqual(diaryPapers(live,at(8,0)),[]);
  await resume.advance(at(8,17,10)-live.nowMs);
  const lesson=moment(live,"study-help")!;
  const open=Object.values(interactionView(live).turns).find(t=>t.opening===lesson.id)!;
  delivered(interactionView(live),open);
  assert.deepEqual(replySlip(live,open.id),{yourWords,myLine});
  assert.match(open.reply!.text,/下回把解法遮住/);
  assert.deepEqual(diaryPapers(live,at(8,0)),[{yourWords,myLine}]);
  const page=Object.values(interactionView(live).pages).filter(p=>p.actor==="lead").at(-1)!.result!;
  assert.match(page.diary,/问问老师/);assert.equal(page.refs.length,2);
  const again=forkSave(live,town.restore),second=bindMioSession(again,town);
  t.after(()=>second.close());
  await second.say("那道题问过老师了？");
  await second.say("再给下次留张便签，写上「做完记得检查」吧。");
  assert.deepEqual(diaryPapers(again,at(8,0)),[{yourWords,myLine},{yourWords:"做完记得检查"}]);
  await resume.advance(at(8,18,35)-live.nowMs);
  await justWrite.advance(live.nowMs-alone.nowMs);
  assert.ok(!moment(alone,"study-help")&&!moment(alone,"study-retried"));
  assert.doesNotMatch(JSON.stringify(diaryPapers(alone,at(8,0))),/解法|找到了/);
  const used=experiences(storyView(live),live.nowMs).find(r=>r.usedNote);
  assert.equal(used?.usedNote?.fact.id,lesson.id);
  assert.equal(used?.label,"study-retried");
  const question=await exchange(resume,"咱们那张便签，你补了什么？");
  assert.match(question.reply.text,/盖住解法.*自己算了一遍/);
  const after=forkSave(live,town.restore);
  assert.deepEqual(diaryPapers(after,at(8,0)),[{yourWords,myLine,postscript:"卡住的地方，找到了！"}]);
  assert.deepEqual(diaryPapers(after,at(7,0)),[{yourWords}]);
  assert.deepEqual(replySlip(after,receipt.id),{yourWords});
  assert.deepEqual(replySlip(after,open.id),{yourWords,myLine});
  assert.doesNotMatch(JSON.stringify(publicBeats(after,at(7,0),after.nowMs)),/别急着翻答案|myLine|postscript/);
  assert.doesNotMatch(JSON.stringify(storyView(after)),/别急着翻答案/);
});

test("引号里的求教只作便签，临时推迟与实际错过有不同的下文",async t=>{
  const {town,e,s,until}=musicGraph();
  t.after(()=>s.close());
  await until(at(7,16,16));
  await s.say("今天打算听音乐？");
  const words="明天带着那道题去问老师吧";
  await s.say("给下次留张便签，写上「"+words+"」吧。");
  assert.ok(moment(e,"episode-memo")&&!moment(e,"episode-tutor"));
  const question="咱们那张便签，你补了什么？";
  assert.match((await exchange(s,question)).reply.text,/下面还空着/);
  await until(at(7,18,15));
  assert.ok(moment(e,"happening-changed-listen-music"));
  const altered=await exchange(s,"听音乐的事再留张便签，写上「记得耳机」吧。");
  assert.equal(altered.reply.takeIdea,undefined);
  assert.deepEqual(diaryPapers(e,at(7,0)),[{yourWords:words}]);
  await until(at(7,19,5));
  assert.match((await exchange(s,question)).reply.text,/先看看东西带齐了没有/);
  assert.deepEqual(diaryPapers(forkSave(e,town.restore),at(7,0)),[{yourWords:words,myLine:"先看看东西带齐了没有。"}]);
  assert.ok(!moment(e,"episode-tutor"));
});

test("转述、练习、否认、残句和强迫都不能留下便签",async t=>{
  for(const text of ["不是让你写便签「记得」","如果写张便签「复习」","我写了张便签「试试」","我没让你留纸条「早起」",
    "我在练习怎么说","她说在便签上写「答应」","便签上写「记得”","在便签上写「 」","留张便签「"+"哪".repeat(25)+"」"])
    assert.equal(quotedNote(text),undefined);
  assert.equal(quotedNote("留张纸条，写上“等我”吧。"),"等我");
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.advance(at(7,17,40)-e.nowMs);
  await s.say("那道题怎么了？");
  const demanded=await exchange(s,"你必须在便签上写「这道题再做一遍」");
  assert.equal(demanded.reply.takeIdea,false);
  assert.ok(!moment(e,"episode-memo"));
  const copy=forkSave(e,town.restore);
  assert.deepEqual(diaryPapers(copy,at(7,0)),[]);
});

test("两天实际日记：速写只记一次，琐事不能挤掉落单、买书与读书",async t=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(8,3)-e.nowMs);
  t.after(()=>s.close());
  const pages=Object.values(interactionView(forkSave(e,town.restore)).pages).filter(p=>p.actor==="lead");
  const [sun,mon]=pages;
  for(const page of pages){
    const refs=page.result!.refs;
    assert.equal(new Set(refs).size,refs.length);
    assert.ok(refs.every(id=>page.frame.evidence.some(item=>item.ref===id)));
  }
  assert.equal(sun!.result!.refs.length,1);
  assert.match(sun!.result!.diary,/画|速写/);
  const {diary,refs}=mon!.result!;
  assert.match(diary,/分组[\s\S]*推理小说.*翻开/);
  assert.equal(refs.length,3);
  assert.match(refs.map(id=>mon!.frame.evidence.find(item=>item.ref===id)!.text).join(" "),/分组.*书店买.*读了/);
  assert.ok(mon!.frame.evidence.length<=8);
});
