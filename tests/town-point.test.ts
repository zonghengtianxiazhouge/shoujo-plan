import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townScenes } from "../src/content/town/scene-conversation.ts";
import { STATE,interactionView } from "../src/interaction/state.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { offlineReviewBook } from "../src/player/offline-review.ts";
import { diaryPapers, notePoint, publicBeats } from "../src/player/town-moments.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
import { musicGraph } from "./fixtures/linked-stories.ts";
import { at, latestTurn, meetVoice, moment, errands as town } from "./fixtures/lived-stories.ts";

test("点到哪一幕就从那一幕聊，给模型的原话不拼旁白，只能接一个自己知道的话题",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(7,19,20)-e.nowMs);
  const study=moment(e,"study-outline")!.id,book=moment(e,"book-bought")!.id;
  const words="诶？";
  await s.say("那是什么呀？",book);
  assert.equal(latestTurn(e).receipt?.scene?.fact,book);
  let topics:Record<string,string>={},view="",explicit=false;
  s.ordinary({unified:false,async respond(r){
    if(r.task==="understand"){
      topics=r.data.topics as Record<string,string>;
      explicit=r.data.askedAboutThis===true;
      return {text:JSON.stringify({items:[{kind:"ask",quote:words}],scope:"past",about:{key:Object.keys(topics)[0],quote:words}})};
    }
    view=JSON.stringify(r.data.episode);
    return {text:JSON.stringify({say:"我把那道题圈起来了。",refs:[]})};
  }});
  await s.say(words,study);
  const t=latestTurn(e);
  assert.equal(t.input,words);
  assert.equal(t.pointedAt,study);
  assert.equal(t.receipt?.scene?.fact,study);
  assert.ok(explicit);
  assert.equal(Object.keys(topics).length,1);
  assert.match(view,/askedAboutThis.*true/);
  assert.match(view,/页边/);
  assert.doesNotMatch(JSON.stringify([topics,view]),/f-\d|小说|莉奈|score/);
  assert.equal(t.reply?.mode,"model");
  assert.ok(!t.reply.takeIdea);
  const snapshot=readManualSave(writeManualSave(e.snapshot()));
  assert.equal(latestTurn(town.restore(snapshot)).pointedAt,study);
  (snapshot.world.attributes[STATE] as InteractionState).turns[t.id]!.pointedAt=book;
  assert.throws(()=>town.restore(snapshot),/原记录不符|指出的那一幕/);
  s.close();
});

test("打字时生活还在继续，同一次没去成的约定会更新；离开回顾后不留第二套记录",async()=>{
  const {town,e,s,until}=musicGraph();
  const from=at(7,16);
  await until(at(7,16,11));
  const chosen=publicBeats(e,from,e.nowMs).find(b=>b.thread==="life:listen-music")!.point!;
  assert.ok(chosen);
  await until(at(7,19,2));
  const last=publicBeats(e,from,e.nowMs).filter(b=>b.thread==="life:listen-music").at(-1)!;
  assert.notEqual(chosen,last.point);
  const review=offlineReviewBook(),size=e.historySize;
  review.begin(from,()=>[]);
  review.complete(e.nowMs,()=>[],()=>[],(a,b)=>publicBeats(e,a,b),true);
  const line=review.card!.moments.find(m=>m.includes("挪过"))!;
  assert.equal(review.point(line),last.point);
  assert.doesNotMatch(JSON.stringify(review.card),/f-\d|mono|totally-new/);
  review.dismiss();
  assert.equal(review.point(line),undefined);
  assert.equal(e.historySize,size);
  await s.say("后来呢？",chosen);
  const t=latestTurn(e);
  assert.equal(t.pointedAt,chosen);
  assert.equal(t.receipt?.scene?.fact,last.point);
  assert.match(t.reply!.text,/没能|没听/);
  town.restore(e.snapshot());
  s.close();
});

test("离开几天，后来的另一次中断不盖掉便签的回音；能翻到当时那一页，也能问那道题",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town),review=offlineReviewBook();
  const written=()=>Object.values(interactionView(e).pages).filter(p=>p.actor==="lead"&&p.result)
    .map(p=>new Date(p.day*DAY_MS).toISOString().slice(0,10));
  await meetVoice(e,s);
  await s.advance(at(7,19,20)-e.nowMs);
  await s.say("那道题怎么了？");
  await s.say("给下次留张便签，写上「别急着翻答案」吧。");
  await s.say("明天带着那道题去问老师吧。");
  await s.advance(at(8,16,40)-e.nowMs);
  review.begin(e.nowMs,written);
  await s.advance(at(11,9)-e.nowMs);
  const result=moment(e,"study-retried")!;
  assert.ok(moment(e,"study-help")!.at<result.at);
  review.complete(e.nowMs,written,()=>[],(a,b)=>publicBeats(e,a,b));
  const card=review.card!,line=card.moments.find(m=>m.includes("自己算了一遍"))!;
  assert.ok(line&&card.diaries===3);
  assert.equal(card.days?.get(line),"2026-12-08");
  assert.equal(card.openAt,"2026-12-08");
  assert.equal(review.point(line),result.id);
  assert.doesNotMatch(card.moments.join(""),/别急着翻答案/);
  await s.say("后来用上了吗？",review.point(line));
  // It's still morning class. Pointing at a moment doesn't interrupt her.
  assert.equal(interactionView(e).jobs["u-"+latestTurn(e).id]!.status,"waiting");
  await s.advance(at(11,12,30)-e.nowMs);
  assert.equal(latestTurn(e).receipt?.scene?.fact,result.id);
  assert.match(latestTurn(e).reply!.text,/自己算|盖住解法/);
  s.close();
});

test("没有露面的心事、其他人的见闻和还没发生的事都不能当作现场指给她看",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(9,17,40)-e.nowMs);
  const read=e.attribute.bind(e);
  const privateFact=storyView(e).facts.find(f=>f.kind==="personal"&&f.actors.includes("lead"))!;
  const seen=moment(e,"book-bought")!;
  assert.ok(townScenes.canPoint(read,"lead",seen.id,seen.at));
  assert.ok(!townScenes.canPoint(read,"lead",seen.id,seen.at-1));
  assert.ok(!townScenes.canPoint(read,"rina",seen.id,e.nowMs));
  assert.ok(!townScenes.canPoint(read,"lead",privateFact.id,e.nowMs));
  assert.equal(notePoint(e,{id:privateFact.id}),undefined);
  await assert.rejects(s.say("什么？",privateFact.id),/当时公开/);
  s.close();
});

test("拿起笔不会替玩家开口；递出的字只写一次，引号里的不准不是拒绝写便签",async()=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(7,19,20)-e.nowMs);
  await s.say("那道题怎么了？");
  const turn=latestTurn(e).id,id=moment(e,"study-outline")!.id,before=e.historySize;
  const selected=notePoint(e,{turn});
  assert.equal(selected?.id,id);
  assert.deepEqual(notePoint(e,{id}),selected);
  assert.equal(e.historySize,before);
  const yourWords="不准偷看答案";
  await s.say("给下次留张便签「"+yourWords+"」",id);
  assert.equal(latestTurn(e).reply?.takeIdea,true);
  assert.equal(notePoint(e,{turn}),undefined);
  const restored=town.restore(e.snapshot());
  assert.equal(notePoint(restored,{id}),undefined);
  assert.deepEqual(diaryPapers(restored,at(7,0)),[{yourWords}]);
  s.close();
});
