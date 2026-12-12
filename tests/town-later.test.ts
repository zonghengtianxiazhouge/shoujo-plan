import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { leisure } from "../src/content/town/event-language.ts";
import { interactionView } from "../src/interaction/state.ts";
import { diaryPapers, publicBeats } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { at, latestTurn, moment, town } from "./fixtures/lived-stories.ts";

test("普通兴趣也能留出一段时间。课后改约不是已画过，忙完才有澪写的下半张",async()=>{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  const until=(d:number,h:number,m:number)=>s.advance(at(d,h,m)-e.nowMs);
  await until(6,20,48);
  const alone=town.restore(e.snapshot()),quiet=bindMioSession(alone,town);
  const yourWords="画今天想记住的东西";
  await s.say("刚才在画画呀？");
  await s.say("明天给画画留点时间吧。");
  assert.equal(latestTurn(e).receipt?.scene?.idea,"time");
  assert.ok(latestTurn(e).reply?.takeIdea);
  await s.say("几点画画？");
  assert.match(latestTurn(e).reply!.text,/12月7日 16:00/);
  await s.say("给下次留张便签，写上「"+yourWords+"」吧。");
  await s.say("下次画了再告诉我吧。");
  await until(7,16,5);
  await s.say("画画改到几点了？");
  assert.match(latestTurn(e).reply!.text,/改到 12月7日 16:17/);
  assert.deepEqual(diaryPapers(e,at(6,0)),[{yourWords}]);
  assert.deepEqual(diaryPapers(e,at(7,0)),[]);
  await until(7,16,45);
  await quiet.advance(e.nowMs-alone.nowMs);
  const rows=experiences(storyView(e),e.nowMs).filter(r=>r.fromPlayer&&r.action==="sketch");
  assert.deepEqual(rows.map(r=>r.phase),["agreed","changed","done"]);
  assert.equal(new Set(rows.map(r=>r.decision)).size,1);
  assert.equal(rows.at(-1)!.promised,moment(e,"episode-follow")!.id);
  assert.equal(!!moment(alone,"happening-done-sketch"),false);
  await s.say("画画后来怎么样了？");assert.match(latestTurn(e).reply!.text,/真留出来/);
  await s.say("你在便签上补了什么？");assert.match(latestTurn(e).reply!.text,/试试只画影子/);
  assert.deepEqual(diaryPapers(town.restore(e.snapshot()),at(7,0)),[{yourWords,myLine:"添了几笔。下次试试只画影子。"}]);
  quiet.close();s.close();
});

const suggest="要不约诗织交换一下读书笔记吧。";
test("同一句话有约不成的时候，不能把别人私下的日程、分数或另一件事的约定当答案",async()=>{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(8,7,20)-e.nowMs);
  await s.say("那本推理小说看了吗？");
  await s.say(suggest);
  assert.ok(latestTurn(e).reply!.takeIdea);
  await s.say("你们约的几点？");
  assert.match(latestTurn(e).reply!.text,/没约成/);
  assert.doesNotMatch(latestTurn(e).reply!.text,/社团|读书会|分数|\d\d:/);
  await s.advance(at(13,17)-e.nowMs);
  assert.ok(!moment(e,"shared-notes"));
  assert.ok(!storyView(e).active["episode-return-notes"]&&!storyView(e).archive["episode-return-notes"]);
  s.close();
});

test("读到一半的书，接到两个人的笔记。诗织后来自己读书并再约一次，二人到场后才有下次分组的念头",async()=>{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  const go=(d:number,h:number,m:number)=>s.advance(at(d,h,m)-e.nowMs);
  await go(10,7,20);
  await s.say(suggest);assert.equal(latestTurn(e).receipt?.scene?.idea,"exchange");
  assert.equal(moment(e,"episode-exchange")!.causes[0]!.id,moment(e,"happening-later-read")!.id);
  await s.say("你们约的几点？");assert.match(latestTurn(e).reply!.text,/16:29.*诗织/);
  await s.say("给下次留张便签，写上「一起挑一句」吧。");
  await s.say("有进展再跟我说吧。");
  await go(11,16,59);
  await s.say("和诗织交换笔记了吗？");
  assert.match(latestTurn(e).reply!.text,/换过/);
  assert.ok(moment(e,"shared-notes"));
  assert.ok(!moment(e,"peer-study-circle"));
  const first=experiences(storyView(e),e.nowMs).find(r=>r.label==="shared-notes")!;
  assert.equal(first.note?.id,moment(e,"episode-memo")!.id);
  assert.equal(first.promised,moment(e,"episode-follow")!.id);
  await go(12,14,20);
  await s.say("诗织又约你了吗？");assert.match(latestTurn(e).reply!.text,/诗织问下次/);
  await s.say("那下次约的几点？");assert.match(latestTurn(e).reply!.text,/12月13日.*诗织/);
  const invitation=storyView(e).active["episode-return-notes"]!;
  assert.deepEqual(invitation.slot?.actors,["shiori","lead"]);
  assert.ok(interactionView(e).memories.shiori!.some(m=>m.at===invitation.origin&&m.source==="activity"&&m.text.includes("图书馆读书")));
  await go(13,17,15);
  await s.say("和诗织最近怎么样？");
  assert.match(latestTurn(e).reply!.text,/两回笔记.*分组/);
  const beats=publicBeats(e,at(12,13),e.nowMs).filter(b=>b.thread==="friends");
  assert.deepEqual(beats.map(b=>b.phase),["agreed","changed","done"]);
  assert.match(beats[0]!.line,/诗织先/);
  assert.equal(new Set(beats.map(b=>b.decision)).size,1);
  assert.notEqual(beats[0]!.decision,first.decision);
  await s.say("给下次留张便签，写上「这回我先开口」吧。");
  await s.say("有进展再跟我说吧。");
  await go(17,22,9);
  assert.ok(!moment(e,"class-peer-held"));
  assert.deepEqual(diaryPapers(e,at(13,0)),[{yourWords:"这回我先开口"}]);
  await go(18,7,20);
  const result=moment(e,"class-peer-held")!;
  assert.deepEqual(diaryPapers(e,at(17,0)),[{yourWords:"这回我先开口",myLine:"最近分组，我没有再落单。"}]);
  assert.ok(publicBeats(e,at(17,21),e.nowMs).some(b=>b.point===result.id&&b.line.includes("分组")));
  await s.say("和诗织交换笔记之后，分组怎么样了？");
  assert.equal(latestTurn(e).receipt?.scene?.fact,result.id);
  assert.match(latestTurn(e).reply!.text,/没落单/);
  assert.doesNotMatch(latestTurn(e).reply!.text,/同一组|诗织叫我/);
  town.restore(e.snapshot());
  s.close();
});

test("具体生活物件优先于大话题。不替她花钱、考试、安排天气或把否定当提议",async()=>{
  for(const id of ["buy-novel","store-note","buy-coffee","school-exam","listen-rain","lunch-seat","teacher-talk","wash","sleep"])
    assert.equal(leisure(id),undefined,id);
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(7,19)-e.nowMs);
  for(const [words,re] of [["衣服都晾好了吗？",/阳台/],["超市买了什么？",/食材/],["房间收拾好了？",/书桌/],
    ["杯子洗了吗？",/餐具/],["早读怎么样？",/晨读/],["刚才听雨呀？",/窗边/]] as const){
    await s.say(words);assert.match(latestTurn(e).reply!.text,re);
  }
  await s.say("今天在哪里吃的午饭？");
  assert.match(latestTurn(e).reply!.text,/下午4点多.*自己做的饭/);
  assert.doesNotMatch(latestTurn(e).reply!.text,/千夏|食堂|在家/);
  for(const words of ["给速写留点时间这事你考虑过吗？","明天给自己留点时间不画画了。","要不明天给画画留点时间还是留给看书？"])
    await s.say(words);
  assert.ok(!moment(e,"episode-time"));
  s.close();
});
