import assert from "node:assert/strict";
import test from "node:test";
import { at,latestTurn,moment,playUntil,suggestion,town } from "./fixtures/lived-stories.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { EngineSnapshot } from "../src/core/world.ts";
import { interactionView,STATE } from "../src/interaction/state.ts";
import { startInteractionWorld } from "../src/interaction/runtime.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { sendStoryInput,STORY,storyView } from "../src/story/runtime.ts";
import type { StoryState } from "../src/story/types.ts";
import { bootTown,townStart,townStats } from "../src/content/town/simulation.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { episodeHighlights,liveMoments,publicBeats } from "../src/player/town-moments.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { offlineReviewBook } from "../src/player/offline-review.ts";
import type { TaskRequest } from "../src/model/tasks.ts";
import { recordedHearing } from "../src/model/speech-scope.ts";

const life=town.config.life;
let interrupted:EngineSnapshot;
async function fork(){
  if(!interrupted){
    const {e,s,until}=await playUntil("sheet");
    await until(at(16,16,32));
    assert.ok(moment(e,"sheet-left"));
    interrupted=e.snapshot();
    s.close();
  }
  const e=town.restore(interrupted);
  return {e,s:bindMioSession(e,town)};
}
test("同一张表：没有玩家的意见也继续生活；双方只记得各自参与的事",async()=>{
  const {e,s}=await fork(),left=moment(e,"sheet-left")!;
  const story=storyView(e);
  assert.deepEqual(left.causes.map(c=>story.facts.find(f=>f.id===c.id)!.tag),["appointment-started","work-table-blocked"]);
  assert.deepEqual(story.observations.filter(o=>o.fact===left.id).map(o=>[o.observer,o.tag]),
    [["lead","sheet-left"],["rina","sheet-left-peer"]]);
  await s.advance(at(16,17,10)-e.nowMs);
  const opening=Object.values(interactionView(e).turns).find(t=>t.actor==="lead"&&t.input===null&&t.at===at(16,17,10));
  assert.match(opening?.reply?.text??"",/表还没对完，她就先走了/);
  await s.advance(at(17,16,32)-e.nowMs);
  assert.ok(moment(e,"sheet-draft"));
  assert.ok(!moment(e,"sheet-own")&&!moment(e,"sheet-shown")&&!moment(e,"work-split-signed"));
  const entry=Object.values(interactionView(e).pages).filter(p=>p.actor==="lead").at(-1)!;
  assert.match(entry.result!.diary,/草稿/);
  const book=offlineReviewBook(),reader=townChronicle(e,life);
  book.begin(at(16,16,20),()=>[]);
  book.complete(e.nowMs,()=>["2026-12-16"],reader.between,(a,b)=>publicBeats(e,a,b));
  assert.ok(book.card?.moments.some(m=>m.includes("莉奈先走")&&m.includes("草稿")));
  assert.ok(book.card!.moments.length<=3);
  assert.doesNotMatch(book.card!.moments.join(""),/饥饿|饿了|interrupt|莉奈那一栏留空/);
  s.close();
});
test("旧正式档照旧推进；新开局答应去找老师，也可能被路程和日程挡住",async()=>{
  const legacy=startInteractionWorld(town.registry,townStart);
  bootTown(legacy,true);
  const old=town.restore(readManualSave(writeManualSave(legacy.snapshot()))),prior=bindMioSession(old,town);
  await prior.advance(DAY_MS*2);
  assert.equal(townStats(old).storyEdition,undefined);
  assert.ok(!moment(old,"book-bought")&&!moment(old,"book-opened"));
  town.restore(old.snapshot());prior.close();
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(DAY_MS*3);
  await s.say("找班主任单独聊聊分组吧");
  assert.ok(moment(e,"teacher-agreed"));
  await s.advance(DAY_MS);
  assert.ok(moment(e,"teacher-missed")&&!moment(e,"teacher-listened"));
  town.restore(e.snapshot());s.close();
});
test("同意只做自己的部分，区分别替她填、别填和无关的作业",async()=>{
  const {e,s}=await fork();
  await s.say("先把自己的作业写了吧。");
  await s.say("别填自己的那一栏。");
  assert.ok(!moment(e,"episode-own"));
  await s.say("先把你自己的写了，别替她填。");
  assert.equal(latestTurn(e).reply?.takeIdea,true);
  assert.ok(moment(e,"episode-own"));
  assert.ok(!moment(e,"sheet-own"));
  s.close();
});
test("问、排练、否定和被拒绝都不会安排另一人，也不会把原因塞给澪",async()=>{
  const {e,s}=await fork();
  for(const [text,pattern] of [["她怎么走了？",/不知道/],["我陪你练习一下该怎么跟莉奈说。",/试试/],
    ["不是让你去找莉奈。我就是怕你一个人坐那儿，心里不好受。",/又只剩我/],
    ["你不会又打算替莉奈把分工表填完吧？",/表|莉奈/],["别再约莉奈了。",/表|莉奈/],
    ["你必须先写自己的那一栏！",/替我定/]] as const){
    await s.say(text);
    const t=latestTurn(e);
    assert.match(t.reply!.text,pattern);
    assert.doesNotMatch(t.reply!.text,/饥饿|吃东西|肚子|interrupt/);
    assert.ok(!t.reply?.takeIdea);
  }
  assert.equal(latestTurn(e).reply?.takeIdea,false);
  assert.ok(!moment(e,"episode-own")&&!moment(e,"episode-recheck"));
  town.restore(e.snapshot());
  s.close();
});
test("接话不是结局：接受建议、填表、下次同堂、日记与重开都能逐步验证",async()=>{
  const {e,s}=await fork();
  await s.say(suggestion);
  const t=latestTurn(e),plan=moment(e,"episode-own")!;
  assert.equal(t.reply?.takeIdea,true);
  assert.equal(plan.causes[0]!.id,moment(e,"sheet-left")!.id);
  assert.ok(!moment(e,"sheet-own"));
  await s.say("你把分工表写好了吗？");
  assert.match(latestTurn(e).reply!.text,/等我/);
  const pending=writeManualSave(e.snapshot()),restored=town.restore(readManualSave(pending));
  const later=bindMioSession(restored,town);
  await later.advance(at(16,18)-restored.nowMs);
  assert.ok(moment(restored,"sheet-own")&&!moment(restored,"sheet-shown"));
  await later.advance(at(17,8,21)-restored.nowMs);
  assert.ok(moment(restored,"sheet-shown")&&!moment(restored,"work-split-signed"));
  const diary=Object.values(interactionView(restored).pages).filter(p=>p.actor==="lead").at(-1)!.result!;
  assert.match(diary.diary,/留给她自己写/);assert.equal(diary.refs.length,2);
  const before=restored.snapshot();
  const highlights=episodeHighlights(publicBeats(restored,at(16,16),restored.nowMs));
  assert.ok(highlights.some(m=>m.line.includes("给莉奈看了")));
  assert.deepEqual(restored.snapshot(),before,"回顾不能修改模拟");
  await s.advance(at(17,8,21)-e.nowMs);
  assert.deepEqual(storyView(e).facts,storyView(restored).facts);
  assert.equal(storyView(e).facts.filter(f=>f.tag==="episode-own").length,1);
  const changed=readManualSave(pending);
  (changed.world.attributes[STATE] as InteractionState).turns[t.id]!.reply!.takeIdea=false;
  assert.throws(()=>town.restore(changed),/是否采纳/);
  const other=readManualSave(pending);
  const led=other.world.attributes[STORY] as StoryState;
  (led.facts[plan.order]!.data as {turn:string}).turn="unknown";
  assert.throws(()=>town.restore(other),/做法/);
  later.close();s.close();
});
test("再约莉奈须经两人答应并完成第二次核对，才有共同填写的证据",async()=>{
  const {e,s}=await fork();
  await s.say("找个时间再约莉奈一起核对分工吧。");
  assert.ok(moment(e,"episode-recheck"));
  assert.equal(storyView(e).active["episode-recheck"]?.slot?.stage,"soft");
  assert.equal(moment(e,"work-split-signed"),undefined);
  await s.advance(at(18,16,25)-e.nowMs);
  const action=observeWorld(e,life).town?.action;
  assert.equal(action?.id,"compare-roles");
  assert.ok(action.partners.includes("rina"));
  assert.ok(!publicBeats(e,at(16,16),e.nowMs).some(b=>b.paper==="both"));
  await s.advance(20*60000);
  const done=moment(e,"work-split-signed")!;
  assert.ok(done.actors.includes("lead")&&done.actors.includes("rina"));
  assert.equal(storyView(e).archive["episode-recheck"]?.status,"completed");
  assert.equal(publicBeats(e,done.at,done.at).find(b=>b.tag===done.tag)?.paper,"both");
  await s.say("莉奈那栏写的什么？");
  assert.match(latestTurn(e).reply!.text,/画图表、排版/);
  const restored=town.restore(readManualSave(writeManualSave(e.snapshot())));
  assert.deepEqual(publicBeats(restored,at(16,16),restored.nowMs).filter(b=>b.paper).map(b=>b.paper),["draft","both"]);
  // A teacher had already helped. Signing and actually using the page in
  // a later lesson are still different occasions in this branch.
  assert.ok(moment(e,"class-roster-held")&&!moment(e,"pact-in-class"));
  await s.say("给下次留张便签，写上「下回照着它来」吧。");
  await s.say("有进展再跟我说吧。");
  await s.advance(at(21,15,59)-e.nowMs);
  assert.equal(moment(e,"pact-in-class"),undefined);
  await s.advance(at(22,7,20)-e.nowMs);
  const used=moment(e,"pact-in-class")!;
  assert.equal(used.causes[0]!.id,done.id);
  assert.ok(publicBeats(e,used.at,used.at).some(b=>b.paper==="both"&&b.point===used.id));
  await s.say("那张分工表后来用上了吗？");
  assert.match(latestTurn(e).reply!.text,/图表不用我画了/);
  await s.say("那张便签呢？");
  assert.match(latestTurn(e).reply!.text,/下回照着它来.*先看自己那一栏/);
  town.restore(e.snapshot());
  s.close();
});
test("角色请求只带本人经历；拒绝、缺少意愿或伪造原句不会产生行动",async()=>{
  const {e,s}=await fork();
  const requests:TaskRequest[]=[];
  s.ordinary({async respond(r){
    requests.push(r);
    const quote=String(r.data.original);
    return {text:JSON.stringify(r.task==="understand"?{items:[{kind:"suggest",quote}],scope:"personal",idea:{key:"own",quote}}:
      {say:"我还没想好，先放着吧。",refs:[],takeIdea:false})};
  }});
  await s.say(suggestion);
  const r=requests.find(r=>r.task==="express")!;
  assert.match(requests.find(r=>r.task==="understand")!.system,/personal.*商量的问句/);
  assert.match(r.system,/takeIdea/);
  assert.match(JSON.stringify(r.data.episode),/我没听到她说为什么/);
  assert.doesNotMatch(JSON.stringify(r.data.episode),/饿|interrupt|分数|饱食|莉奈的心情/);
  assert.equal(latestTurn(e).reply?.mode,"model");
  assert.equal(latestTurn(e).reply?.takeIdea,false);
  s.ordinary({async respond(r){
    const quote=String(r.data.original);
    return {text:JSON.stringify(r.task==="understand"?{items:[{kind:"request",quote}],scope:"personal",idea:{key:"own",quote}}:
      {say:"我这就去。",refs:[]})};
  }});
  await s.say(suggestion);
  const last=latestTurn(e);
  assert.equal(last.reply,null);
  assert.equal(interactionView(e).jobs["v-"+last.id]?.status,"failed");
  assert.ok(!moment(e,"episode-own"));
  assert.throws(()=>recordedHearing({scope:"personal",items:[{kind:"ask",quote:"她怎么走了？"}],
    idea:{key:"own",quote:"先填自己那栏"}},"她怎么走了？"),/原话/);
  assert.throws(()=>recordedHearing({scope:"outside",items:[{kind:"suggest",quote:"先把自己那栏填了吧"}],
    idea:{key:"own",quote:"先把自己那栏填了吧"}},"先把自己那栏填了吧。莉奈的，留着让她自己写。"),/原话/);
  town.restore(e.snapshot());s.close();
});
test("模型用不同说法表达同一个主意：只记一次意愿，行动仍由模拟推进",async()=>{
  const {e,s}=await fork();
  const original="把你负责的内容誊上去，剩下那格空着。";
  s.ordinary({async respond(r){
    if(r.task==="understand"){
      assert.equal(r.data.original,original);
      assert.ok(Object.hasOwn(r.data.ideas as object,"own"));
      return {text:JSON.stringify({items:[{kind:"suggest",quote:original}],scope:"personal",idea:{key:"own",quote:original}})};
    }
    assert.equal(r.task,"express");
    assert.equal((r.data.proposal as {key:string}).key,"own");
    return {text:JSON.stringify({say:"好。剩下那格她自己填，我只写我的。",refs:[],takeIdea:true})};
  }});
  await s.say(original);
  const turn=latestTurn(e);
  assert.equal(turn.reply?.mode,"model");assert.equal(turn.reply?.takeIdea,true);
  assert.ok(moment(e,"episode-own")&&!moment(e,"sheet-own"));
  const restored=town.restore(e.snapshot()),later=bindMioSession(restored,town);
  await later.advance(at(16,18)-restored.nowMs);
  assert.ok(moment(restored,"sheet-own")&&!moment(restored,"work-split-signed"));
  later.close();s.close();
});
test("书不是一条通知：买到才有读物，真正读完一段才夹书签，留下了可以接着猜的问题",async()=>{
  const {e,s,until}=await playUntil("book");
  await until(at(7,18,39));assert.ok(moment(e,"book-bought"));
  const ordinary=town.restore(e.snapshot()),other=bindMioSession(ordinary,town);
  await s.say("夹张书签，下次和我讲讲。");
  assert.ok(!moment(e,"book-marked"));
  await until(at(7,20,25));await other.advance(e.nowMs-ordinary.nowMs);
  assert.ok(moment(e,"book-marked")&&moment(ordinary,"book-opened")&&!moment(ordinary,"book-marked"));
  await s.say("书签夹在哪儿了？");
  assert.match(latestTurn(e).reply!.text,/停电.*门铃/);
  await s.say("也许门铃是用电池的。");
  assert.match(latestTurn(e).reply!.text,/按门铃/);
  town.restore(e.snapshot());s.close();other.close();
});
test("午休：两人见面不等于恢复友情，坐在桌边也不会多发一份午饭",async()=>{
  const {e,s,until}=await playUntil("lunch");
  await until(at(16,13,12));assert.ok(moment(e,"lunch-apart"));
  await s.say("要不要约千夏一起吃午饭？");
  assert.ok(moment(e,"lunch-agreed")&&!moment(e,"lunch-sat"));
  await until(at(17,12,56));
  const a=observeWorld(e,life).town?.action;
  assert.equal(a?.id,"lunch-seat");assert.deepEqual(a.partners,["chinatsu"]);
  const before=townStats(e).day.meals;
  await until(at(17,13,10));
  assert.ok(moment(e,"lunch-sat"));
  assert.equal(before,townStats(e).day.meals);
  assert.equal(moment(e,"friendship-choice"),undefined);
  town.restore(e.snapshot());s.close();
});
test("镜头只接实时变化，暂停和读档不补演；外来事件不能冒充正式进展",async()=>{
  const {e,s,until}=await playUntil("sheet");
  const cue=liveMoments(e);
  assert.match(cue(observeWorld(e,life),true,0)!.line,/莉奈/);
  await until(at(16,16,32));e.setPaused(true);
  const view=observeWorld(e,life),before=e.historySize;
  assert.match(cue(view,true,500)!.line,/先走/);
  assert.equal(cue(view,false,1000),undefined);
  assert.equal(cue(view,true,1200),undefined);
  assert.equal(e.historySize,before);
  const restored=town.restore(e.snapshot());
  assert.equal(liveMoments(restored)(observeWorld(restored,life),true,1300),undefined);
  assert.throws(()=>sendStoryInput(e,{op:"register",id:"episode-seat",request:"not-a-classmate",definition:{}}),/外来故事/);
  s.close();
});
