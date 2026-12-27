import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townDiary } from "../src/content/town/diary.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { quotedNote } from "../src/content/town/notebook.ts";
import { interactionView } from "../src/interaction/state.ts";
import { diaryPapers, publicBeats, replySlip } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { at,latestTurn,moment,errands as town } from "./fixtures/lived-stories.ts";
import { musicGraph } from "./fixtures/linked-stories.ts";

test("画圈的那一刻就暂停商量：按本人记下来的先后写同一分钟，不把便签贴在小说的答案旁边",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(7,19,14)+45_000-e.nowMs);
  const outline=moment(e,"study-outline")!;
  assert.equal(outline.at,e.nowMs);
  e.setPaused(true);
  await s.say("那道题怎么了？",outline.id);
  await s.say("给下次留张便签，写上「别急着翻答案」吧。",outline.id);
  await s.say("明天带着那道题去问老师吧。");
  assert.equal(moment(e,"happening-agreed-tutoring")!.at,outline.at);
  await s.advance(at(8,17,34)-e.nowMs);
  const page=Object.values(interactionView(e).pages).filter(p=>p.actor==="lead").at(-1)!;
  const {diary,refs}=page.result!;
  assert.match(diary,/那道题.*老师[\s\S]*圈/);assert.doesNotMatch(diary,/推理小说|别急着翻答案/);
  const both=refs.map(id=>page.frame.evidence.find(e=>e.ref===id)!);
  assert.equal(both.length,2);assert.ok(both.every(x=>x.text.startsWith("2026-12-07 19:14 ")));
  const write=(a:string,b:string)=>townDiary("2026-12-07",page.frame.profile,[
    {...both[1]!,ref:b},{...both[0]!,ref:a}]);
  assert.deepEqual(write("m-9","m-10").refs,["m-9","m-10"]);
  for(const [a,b] of [["m-10","m-9"],["unknown","m-9"]] as const)
    assert.equal(write(a,b).refs.length,1);
  assert.deepEqual(diaryPapers(e,at(7,0)),[{yourWords:"别急着翻答案"}]);
  s.close();
});

test("你先写，澪答疑之后再写，自己算过才有第三笔。翻回旧日记，仍然只看得到当时的那一行",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  const yourWords="别急着翻答案",myLine="下回把解法遮住，自己算。";
  await s.advance(at(7,19,20)-e.nowMs);
  await s.say("那道题怎么了？");
  await s.say("给下次留张便签，写上「"+yourWords+"」吧。");
  const receipt=latestTurn(e);
  assert.deepEqual(replySlip(e,receipt.id),{yourWords});
  assert.deepEqual(diaryPapers(e,at(7,0)),[{yourWords}]);
  const alone=town.restore(e.snapshot()),justWrite=bindMioSession(alone,town);
  await s.say("明天带着那道题去问老师吧。");
  const live=town.restore(readManualSave(writeManualSave(e.snapshot()))),resume=bindMioSession(live,town);
  await resume.advance(at(8,16,40)-live.nowMs);
  assert.deepEqual(diaryPapers(live,at(8,0)),[]);
  await resume.advance(at(8,17,10)-live.nowMs);
  const lesson=moment(live,"study-help")!;
  const open=Object.values(interactionView(live).turns).find(t=>t.opening===lesson.id)!;
  assert.deepEqual(replySlip(live,open.id),{yourWords,myLine});
  assert.match(open.reply!.text,/下回把解法遮住/);
  assert.deepEqual(diaryPapers(live,at(8,0)),[{yourWords,myLine}]);
  const page=Object.values(interactionView(live).pages).filter(p=>p.actor==="lead").at(-1)!.result!;
  assert.match(page.diary,/问问老师/);assert.equal(page.refs.length,2);
  const again=town.restore(live.snapshot()),second=bindMioSession(again,town);
  await second.say("那道题问过老师了？");
  await second.say("再给下次留张便签，写上「做完记得检查」吧。");
  assert.deepEqual(diaryPapers(again,at(8,0)),[{yourWords,myLine},{yourWords:"做完记得检查"}]);
  second.close();
  await resume.advance(at(8,18,35)-live.nowMs);
  await justWrite.advance(live.nowMs-alone.nowMs);
  assert.ok(!moment(alone,"study-help")&&!moment(alone,"study-retried"));
  assert.doesNotMatch(JSON.stringify(diaryPapers(alone,at(8,0))),/解法|找到了/);
  const used=experiences(storyView(live),live.nowMs).find(r=>r.usedNote);
  assert.equal(used?.usedNote?.fact.id,lesson.id);
  assert.equal(used?.label,"study-retried");
  await resume.say("咱们那张便签，你补了什么？");
  assert.match(latestTurn(live).reply!.text,/盖住解法.*自己算了一遍/);
  const after=town.restore(readManualSave(writeManualSave(live.snapshot())));
  assert.deepEqual(diaryPapers(after,at(8,0)),[{yourWords,myLine,postscript:"卡住的地方，找到了！"}]);
  assert.deepEqual(diaryPapers(after,at(7,0)),[{yourWords}]);
  assert.deepEqual(replySlip(after,receipt.id),{yourWords});
  assert.deepEqual(replySlip(after,open.id),{yourWords,myLine});
  assert.doesNotMatch(JSON.stringify(publicBeats(after,at(7,0),after.nowMs)),/别急着翻答案|myLine|postscript/);
  assert.doesNotMatch(JSON.stringify(storyView(after)),/别急着翻答案/);
  s.close();justWrite.close();resume.close();
});

test("陌生约定也有便签。引号里的话不执行，改时间不是结果，没听成也能记住下回要带的东西",async()=>{
  const {town,e,s,until}=musicGraph();
  await until(at(7,16,16));await s.say("今天打算听音乐？");
  const yourWords="明天带着那道题去问老师吧";
  await s.say("给下次留张便签，写上「"+yourWords+"」吧。");
  assert.ok(moment(e,"episode-memo")&&!moment(e,"episode-tutor"));
  await s.say("咱们那张便签，你补了什么？");
  assert.match(latestTurn(e).reply!.text,/下面还空着/);
  await until(at(7,18,15));
  assert.ok(moment(e,"happening-changed-listen-music"));
  await s.say("听音乐的事再留张便签，写上「记得耳机」吧。");
  assert.equal(latestTurn(e).reply?.takeIdea,undefined);
  assert.deepEqual(diaryPapers(e,at(7,0)),[{yourWords}]);
  await until(at(7,19,5));
  await s.say("咱们那张便签，你补了什么？");
  assert.match(latestTurn(e).reply!.text,/先看看东西带齐了没有/);
  assert.deepEqual(diaryPapers(town.restore(e.snapshot()),at(7,0)),[{yourWords,myLine:"先看看东西带齐了没有。"}]);
  assert.ok(!moment(e,"episode-tutor"));
  s.close();
});
test("排练、转述、不同意和不完整的句子不产生便签",async()=>{
  for(const text of ["不是让你写便签「记得」","如果写张便签「复习」","我写了张便签「试试」","我没让你留纸条「早起」",
    "我在练习怎么说","她说在便签上写「答应」","便签上写「记得”","在便签上写「 」","留张便签「"+"哪".repeat(25)+"」"])
    assert.equal(quotedNote(text),undefined);
  assert.equal(quotedNote("留张纸条，写上“等我”吧。"),"等我");
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(7,17,40)-e.nowMs);
  await s.say("那道题怎么了？");
  await s.say("你必须在便签上写「这道题再做一遍」");
  assert.equal(latestTurn(e).reply?.takeIdea,false);
  assert.ok(!moment(e,"episode-memo"));
  assert.deepEqual(diaryPapers(e,at(7,0)),[]);
  town.restore(e.snapshot());
  s.close();
});

test("晨读和家务不挤掉下午被落单和后来买到书。同一次速写不从两个来源写两遍",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(8,3)-e.nowMs);
  const [sun,mon]=Object.values(interactionView(e).pages).filter(p=>p.actor==="lead");
  assert.equal(sun!.result!.refs.length,1);
  assert.match(sun!.result!.diary,/画|速写/);
  const {diary,refs}=mon!.result!;
  assert.match(diary,/分组[\s\S]*推理小说.*翻开/);
  assert.equal(refs.length,3);
  assert.match(refs.map(id=>mon!.frame.evidence.find(item=>item.ref===id)!.text).join(" "),/分组.*书店买.*读了/);
  assert.ok(mon!.frame.evidence.length<=8);
  s.close();
});
