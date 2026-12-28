import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { townScenes } from "../src/content/town/scene-conversation.ts";
import { STATE,interactionView } from "../src/interaction/state.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { offlineReviewBook } from "../src/player/offline-review.ts";
import { diaryPapers, notePoint, publicBeats } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { musicGraph } from "./fixtures/linked-stories.ts";
import { at, latestTurn, meetVoice, moment, errands as town } from "./fixtures/lived-stories.ts";
import { exchange,delivered } from "./fixtures/voice-contract.ts";
import { forkSave,rejectEdits } from "./fixtures/world-contract.ts";

async function study() {
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(7,19,20)-e.nowMs);
  return {e,s,study:moment(e,"study-outline")!.id};
}

test("从小说切到习题：只给一个本人话题，保存原始来话，篡改指向不能恢复",async ctx=>{
  const {e,s,study:target}=await study();
  ctx.after(()=>s.close());
  const book=moment(e,"book-bought")!.id,words="诶？";
  assert.equal((await exchange(s,"那是什么呀？",book)).receipt.scene?.fact,book);
  let topics:Record<string,string>={},view="",explicit=false;
  s.ordinary({async respond(r){
    if(r.task==="understand"){
      topics=r.data.topics as Record<string,string>;
      explicit=r.data.askedAboutThis===true;
      return {text:JSON.stringify({items:[{kind:"ask",quote:words}],scope:"past",about:{key:Object.keys(topics)[0],quote:words}})};
    }
    view=JSON.stringify(r.data.episode);
    return {text:JSON.stringify({say:"我把那道题圈起来了。",refs:[]})};
  }});
  const t=await exchange(s,words,target);
  assert.equal(t.receipt.scene?.fact,target);
  assert.ok(explicit);
  assert.equal(Object.keys(topics).length,1);
  assert.match(view,/askedAboutThis.*true/);
  assert.match(view,/页边/);
  assert.doesNotMatch(JSON.stringify([topics,view]),/f-\d|小说|莉奈|score/);
  assert.equal(t.reply?.mode,"model");
  assert.ok(!t.reply.takeIdea);
  const restored=forkSave(e,town.restore);
  assert.equal(latestTurn(restored).pointedAt,target);
  rejectEdits(e.snapshot(),town.restore,{
    "换成小说": snapshot=>{(snapshot.world.attributes[STATE] as InteractionState).turns[t.id]!.pointedAt=book;}
  },/原记录不符|指出的那一幕/);
});

test("选中旧现场再过数小时：回顾指向最新结果，关闭即清，原话仍指向当初所选",async ctx=>{
  const {town,e,s,until}=musicGraph();
  ctx.after(()=>s.close());
  const from=at(7,16);
  await until(at(7,16,11));
  const chosen=publicBeats(e,from,e.nowMs).find(b=>b.thread==="life:listen-music")!.point!;
  assert.ok(chosen);
  await until(at(7,19,2));
  const last=publicBeats(e,from,e.nowMs).filter(b=>b.thread==="life:listen-music").at(-1)!;
  assert.notEqual(chosen,last.point);
  const review=offlineReviewBook(),before=e.snapshot();
  review.begin(from,()=>[]);
  review.complete(e.nowMs,()=>[],()=>[],(a,b)=>publicBeats(e,a,b),true);
  const line=review.card!.moments.find(m=>m.includes("挪过"))!;
  assert.equal(review.point(line),last.point);
  assert.doesNotMatch(JSON.stringify(review.card),/f-\d|mono|totally-new/);
  review.dismiss();
  assert.equal(review.point(line),undefined);
  assert.deepEqual(e.snapshot(),before);
  const t=await exchange(s,"后来呢？",chosen);
  assert.equal(t.receipt.scene?.fact,last.point);
  assert.match(t.reply.text,/没能|没听/);
  forkSave(e,town.restore);
});

test("离开三日仍可追问便签原事；上课时排队，送达后才能答",async ctx=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town),review=offlineReviewBook();
  ctx.after(()=>s.close());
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
  const pending=latestTurn(e);
  assert.equal(interactionView(e).jobs["u-"+pending.id]!.status,"waiting");
  assert.equal(pending.reply,null);
  await s.advance(at(11,12,30)-e.nowMs);
  const state=interactionView(e),replied=state.turns[pending.id]!;
  delivered(state,replied);
  assert.equal(replied.receipt?.scene?.fact,result.id);
  assert.match(replied.reply!.text,/自己算|盖住解法/);
});

test("不可指出未公开的心事、他人的见闻和未来事件；拒绝来话不新增回执",async ctx=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  await s.advance(at(9,17,40)-e.nowMs);
  ctx.after(()=>s.close());
  const read=e.attribute.bind(e);
  const privateFact=storyView(e).facts.find(f=>f.kind==="personal"&&f.actors.includes("lead"))!;
  const seen=moment(e,"book-bought")!;
  for(const [actor,fact,when,allowed] of [
    ["lead",seen.id,seen.at,true],["lead",seen.id,seen.at-1,false],
    ["rina",seen.id,e.nowMs,false],["lead",privateFact.id,e.nowMs,false]
  ] as const) assert.equal(!!townScenes.canPoint(read,actor,fact,when),allowed);
  const before=interactionView(e).turns;
  assert.equal(notePoint(e,{id:privateFact.id}),undefined);
  await assert.rejects(s.say("什么？",privateFact.id),/当时公开/);
  assert.deepEqual(interactionView(e).turns,before);
});

test("拿笔只预览，实际同意后才写一次，引号里的不准是纸条原文",async ctx=>{
  const {e,s,study:id}=await study();
  ctx.after(()=>s.close());
  const turn=(await exchange(s,"那道题怎么了？")).id,before=e.historySize;
  const selected=notePoint(e,{turn});
  assert.equal(selected?.id,id);
  assert.deepEqual(notePoint(e,{id}),selected);
  assert.equal(e.historySize,before);
  const yourWords="不准偷看答案";
  const written=await exchange(s,"给下次留张便签「"+yourWords+"」",id);
  assert.equal(written.reply.takeIdea,true);
  assert.equal(notePoint(e,{turn}),undefined);
  const restored=forkSave(e,town.restore);
  assert.equal(notePoint(restored,{id}),undefined);
  assert.deepEqual(diaryPapers(restored,at(7,0)),[{yourWords}]);
});
