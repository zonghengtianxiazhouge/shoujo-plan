import assert from "node:assert/strict";
import test from "node:test";
import { at,latestTurn,moment,playUntil,suggestion,scenarioTown as town } from "./fixtures/lived-stories.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type {TestContext} from "node:test";
import {sendLifeInput} from "../src/life/runtime.ts";
import { interactionView,STATE } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { sendStoryInput,STORY,storyView } from "../src/story/runtime.ts";
import type { StoryState } from "../src/story/types.ts";
import { townStats } from "../src/content/town/simulation.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { episodeHighlights,liveMoments,publicBeats } from "../src/player/town-moments.ts";
import { townChronicle } from "../src/player/town-chronicle.ts";
import { offlineReviewBook } from "../src/player/offline-review.ts";
import type { TaskRequest } from "../src/model/tasks.ts";
import { recordedHearing } from "../src/model/speech-scope.ts";

const life=town.config.life;
type World=ReturnType<typeof town.start>;
const record=(e:World)=>writeManualSave(e.snapshot());
function open(t:TestContext,file:string){
  const e=town.restore(readManualSave(file));
  assert.equal(record(e),file);
  const s=bindMioSession(e,town);
  t.after(()=>s.close());
  return {e,s,until:(when:number)=>s.advance(when-e.nowMs)};
}
let checkpoint:string;
async function interrupted(t:TestContext){
  if(!checkpoint){
    const scene=await playUntil("sheet");
    try{
      await scene.until(at(16,16,32));
      assert.ok(moment(scene.e,"sheet-stopped"));
      checkpoint=record(scene.e);
    }finally{scene.s.close();}
  }
  return open(t,checkpoint);
}
const entries=(e:World)=>Object.values(interactionView(e).pages).filter(page=>page.actor==="lead");
const progress=(e:World)=>["sheet-own","sheet-shown","work-split-signed"].map(tag=>Boolean(moment(e,tag)));

test("没有玩家意见也会推进到草稿；中途停止的双方只记得各自所见",async t=>{
  const {e,until}=await interrupted(t);
  const left=moment(e,"sheet-stopped")!,story=storyView(e);
  assert.deepEqual(left.causes.map(c=>story.facts.find(f=>f.id===c.id)!.tag),["appointment-started","work-table-blocked"]);
  assert.deepEqual(story.observations.filter(o=>o.fact===left.id).map(o=>[o.observer,o.tag]),
    [["lead","sheet-stopped"],["rina","sheet-stopped-peer"]]);
  await until(at(16,17,10));
  const opening=Object.values(interactionView(e).turns).find(x=>x.actor==="lead"&&x.input===null&&x.at===e.nowMs);
  assert.ok(opening?.reply);
  assert.doesNotMatch(opening.reply.text,/莉奈先走/);
  await until(at(17,16,32));
  const {e:loaded}=open(t,record(e));
  assert.ok(moment(loaded,"sheet-draft"));
  assert.deepEqual(progress(loaded),[false,false,false]);
  assert.match(entries(loaded).at(-1)!.result!.diary,/分工表.*没对完/);
  const book=offlineReviewBook(),reader=townChronicle(loaded,life);
  book.begin(at(16,16,20),()=>[]);
  book.complete(loaded.nowMs,()=>["2026-12-16"],reader.between,(a,b)=>publicBeats(loaded,a,b));
  assert.ok(publicBeats(loaded,left.at,loaded.nowMs).some(b=>b.tag==="sheet-stopped"));
  const lines=book.card?.moments??[];
  assert.ok(lines.length>0&&lines.length<=3);
  assert.doesNotMatch(lines.join(""),/饥饿|饿了|interrupt|莉奈那一栏留空/);
});

test("同意约班主任后关闭图书馆：有失约，无会面",async t=>{
  const {e,s}=open(t,record(town.start(20261206,"aoniwa")));
  await s.advance(3*DAY_MS);
  await s.say("找班主任单独聊聊分组吧");
  assert.ok(moment(e,"teacher-agreed"));
  sendLifeInput(e,{type:"environment",place:"library",closed:true});
  await s.advance(DAY_MS);
  const {e:loaded}=open(t,record(e));
  assert.ok(moment(loaded,"teacher-missed"));
  assert.equal(moment(loaded,"teacher-listened"),undefined);
});

test("区分否定、作业和只做自己的部分：本人同意不等于做完",async t=>{
  const {e,s}=await interrupted(t);
  for(const [line,accepted] of [["先把自己的作业写了吧。",false],["别填自己的那一栏。",false],["先把你自己的写了，别替她填。",true]] as const){
    await s.say(line);
    assert.equal(Boolean(moment(e,"episode-own")),accepted);
    if(accepted)assert.equal(latestTurn(e).reply?.takeIdea,true);
    assert.deepEqual(progress(e),[false,false,false]);
  }
});

test("提出问题、排练、否定或命令：不泄漏同学原因，不获得行动许可",async t=>{
  const {e,s}=await interrupted(t);
  for(const text of ["分工表呢？","我陪你练习一下该怎么跟莉奈说。","不是让你去找莉奈。我就是怕你一个人坐那儿，心里不好受。",
    "你不会又打算替莉奈把分工表填完吧？","别再约莉奈了。","你必须先写自己的那一栏！"]){
    await s.say(text,moment(e,"sheet-stopped")!.id);
    const reply=latestTurn(e).reply;
    assert.ok(reply?.text);
    assert.doesNotMatch(reply.text,/莉奈先走|莉奈离开|莉奈走了|饥饿|吃东西|肚子|interrupt/);
    assert.ok(!reply.takeIdea);
    for(const tag of ["episode-own","episode-recheck"])assert.equal(moment(e,tag),undefined);
  }
  assert.equal(latestTurn(open(t,record(e)).e).reply?.takeIdea,false);
});

test("本人接受后，填表和下次同堂逐步发生；读回、回顾与整段推进相符",async t=>{
  const game=await interrupted(t);
  const {e,s}=game;
  await s.say(suggestion);
  const proposal=latestTurn(e),plan=moment(e,"episode-own")!;
  assert.equal(proposal.reply?.takeIdea,true);
  assert.equal(plan.causes[0]!.id,moment(e,"sheet-stopped")!.id);
  assert.deepEqual(progress(e),[false,false,false]);
  await s.say("你把分工表写好了吗？");
  assert.match(latestTurn(e).reply!.text,/等我/);
  const pending=record(e),later=open(t,pending);
  await later.until(at(16,20));
  assert.deepEqual(progress(later.e),[true,false,false]);
  await later.until(at(17,8,21));
  assert.deepEqual(progress(later.e),[true,true,false]);
  const diary=entries(later.e).at(-1)!.result!;
  assert.match(diary.diary,/分工表.*没对完/);
  assert.ok(diary.refs.length);
  const before=record(later.e);
  const highlights=episodeHighlights(publicBeats(later.e,at(16,16),later.e.nowMs));
  assert.ok(highlights.some(m=>m.line.includes("给莉奈看了")));
  assert.equal(record(later.e),before);
  await game.until(later.e.nowMs);
  assert.deepEqual(storyView(e).facts,storyView(later.e).facts);
  assert.equal(storyView(e).facts.filter(f=>f.tag==="episode-own").length,1);
  const changed=readManualSave(pending);
  (changed.world.attributes[STATE] as InteractionState).turns[proposal.id]!.reply!.takeIdea=false;
  assert.throws(()=>town.restore(changed),/是否采纳/);
  const other=readManualSave(pending);
  const led=other.world.attributes[STORY] as StoryState;
  (led.facts[plan.order]!.data as {turn:string}).turn="unknown";
  assert.throws(()=>town.restore(other),/做法/);
});

test("两人重约后从会合到签字再到课堂使用，各有独立依据",async t=>{
  const {e,s,until}=await interrupted(t);
  await s.say("找个时间再约莉奈一起核对分工吧。");
  const id="episode-recheck";
  assert.ok(moment(e,id));
  assert.equal(storyView(e).active[id]?.slot?.stage,"soft");
  assert.equal(moment(e,"work-split-signed"),undefined);
  await until(at(18,16,8));
  const action=observeWorld(e,life).town?.action;
  assert.equal(action?.id,"compare-roles");
  assert.ok(action.partners.includes("rina"));
  assert.ok(!publicBeats(e,at(16,16),e.nowMs).some(b=>b.paper==="both"));
  await until(at(18,16,28));
  const done=moment(e,"work-split-signed")!;
  assert.ok(["lead","rina"].every(a=>done.actors.includes(a)));
  assert.equal(storyView(e).archive[id]?.status,"completed");
  assert.equal(publicBeats(e,done.at,done.at).find(b=>b.tag===done.tag)?.paper,"both");
  await s.say("莉奈那栏写的什么？");
  assert.match(latestTurn(e).reply!.text,/画图表、排版/);
  const resumed=open(t,record(e));
  const {e:next}=resumed;
  assert.deepEqual(publicBeats(next,at(16,16),next.nowMs).filter(b=>b.paper).map(b=>b.paper),["draft","both"]);
  assert.ok(moment(next,"class-roster-held")&&!moment(next,"pact-in-class"));
  await resumed.s.say("给下次留张便签，写上「下回照着它来」吧。");
  await resumed.s.say("有进展再跟我说吧。");
  await resumed.until(at(21,10,54));
  assert.equal(moment(next,"pact-in-class"),undefined);
  await resumed.until(at(22,7,20));
  const used=moment(next,"pact-in-class")!;
  assert.equal(used.causes[0]!.id,done.id);
  assert.ok(publicBeats(next,used.at,used.at).some(b=>b.paper==="both"&&b.point===used.id));
  for(const [line,pattern] of [["那张分工表后来用上了吗？",/图表不用我画了/],["那张便签呢？",/下回照着它来.*先看自己那一栏/]] as const){
    await resumed.s.say(line);
    assert.match(latestTurn(next).reply!.text,pattern);
  }
  town.restore(readManualSave(record(next)));
});

for(const decision of [false,undefined,true])test("本人材料和采纳权限分开核对，takeIdea="+decision,async t=>{
  const {e,s}=await interrupted(t);
  const input=decision?"把你负责的内容誊上去，剩下那格空着。":suggestion;
  const requests:TaskRequest[]=[];
  s.ordinary({async respond(r){
    requests.push(r);
    const kind=decision===undefined?"request":"suggest";
    const say=decision?"好。剩下那格她自己填，我只写我的。":decision===false?"我还没想好，先放着吧。":"我这就去。";
    return {text:JSON.stringify(r.task==="understand"?
      {items:[{kind,quote:input}],scope:"personal",idea:{key:"own",quote:input}}:{say,refs:[],takeIdea:decision})};
  }});
  await s.say(input);
  const hear=requests.find(x=>x.task==="understand")!,reply=requests.find(x=>x.task==="express")!;
  assert.equal(hear.data.original,input);
  assert.ok(Object.hasOwn(hear.data.ideas as object,"own"));
  assert.match(hear.system,/personal.*商量的问句/);
  assert.match(reply.system,/takeIdea/);
  assert.equal((reply.data.proposal as {key:string}).key,"own");
  assert.match(JSON.stringify(reply.data.episode),/中途停了下来/);
  assert.doesNotMatch(JSON.stringify(reply.data.episode),/饿|interrupt|分数|饱食|莉奈的心情/);
  const turn=latestTurn(e);
  if(decision===undefined){
    assert.equal(turn.reply,null);
    assert.equal(interactionView(e).jobs["v-"+turn.id]?.status,"failed");
  }else assert.deepEqual([turn.reply?.mode,turn.reply?.takeIdea],["model",decision]);
  const loaded=open(t,record(e));
  assert.equal(Boolean(moment(loaded.e,"episode-own")),decision===true);
  assert.equal(moment(loaded.e,"sheet-own"),undefined);
  if(decision){
    await loaded.until(at(16,20));
    assert.deepEqual(progress(loaded.e),[true,false,false]);
  }
});

test("未听取的安排与范围外原文不能伪造做法",()=>{
  assert.throws(()=>recordedHearing({scope:"personal",items:[{kind:"ask",quote:"她怎么走了？"}],
    idea:{key:"own",quote:"先填自己那栏"}},"她怎么走了？"),/原话/);
  assert.throws(()=>recordedHearing({scope:"outside",items:[{kind:"suggest",quote:"先把自己那栏填了吧"}],
    idea:{key:"own",quote:"先把自己那栏填了吧"}},"先把自己那栏填了吧。莉奈的，留着让她自己写。"),/原话/);

});

test("购书后同一进度分支选择是否留书签，读完一段才出现差异",async t=>{
  const {e,s,until}=await playUntil("book");
  t.after(()=>s.close());
  await until(at(7,18,39));
  assert.ok(moment(e,"book-bought"));
  const other=open(t,record(e));
  await s.say("夹张书签，下次和我讲讲。");
  assert.equal(moment(e,"book-marked"),undefined);
  await until(at(7,21,2));
  await other.until(e.nowMs);
  assert.ok(moment(e,"book-marked"));
  assert.ok(moment(other.e,"book-opened"));
  assert.equal(moment(other.e,"book-marked"),undefined);
  for(const [line,pattern] of [["书签夹在哪儿了？",/停电.*门铃/],["也许门铃是用电池的。",/按门铃/]] as const){
    await s.say(line);
    assert.match(latestTurn(e).reply!.text,pattern);
  }
  town.restore(readManualSave(record(e)));
});

test("午休约定、同桌、友情变化和食物消耗分开结算",async t=>{
  const {e,s,until}=await playUntil("lunch");
  t.after(()=>s.close());
  await until(at(7,13,12));
  assert.ok(moment(e,"lunch-apart"));
  await s.say("要不要约千夏一起吃午饭？");
  assert.ok(moment(e,"lunch-agreed")&&!moment(e,"lunch-sat"));
  await until(at(8,12,50));
  const action=observeWorld(e,life).town?.action;
  assert.equal(action?.id,"lunch-seat");
  assert.deepEqual(action.partners,["chinatsu"]);
  const before=townStats(e).day.meals;
  await until(at(8,13,10));
  const loaded=open(t,record(e)).e;
  assert.ok(moment(loaded,"lunch-sat"));
  assert.equal(townStats(loaded).day.meals,before);
  assert.equal(moment(loaded,"friendship-choice"),undefined);
});

test("画面中断只播一次：回看、暂停与载入不能制造进展",async t=>{
  const {e,s,until}=await playUntil("sheet");
  t.after(()=>s.close());
  const cue=liveMoments(e);
  assert.match(cue(observeWorld(e,life),true,0)!.line,/莉奈/);
  await until(at(16,16,32));
  e.setPaused(true);
  const view=observeWorld(e,life),before=record(e);
  assert.match(cue(view,true,500)!.line,/没能对完|停了/);
  assert.deepEqual([cue(view,false,1000),cue(view,true,1200)],[undefined,undefined]);
  assert.equal(record(e),before);
  const restored=town.restore(readManualSave(before));
  assert.equal(liveMoments(restored)(observeWorld(restored,life),true,1300),undefined);
  assert.throws(()=>sendStoryInput(e,{op:"register",id:"episode-seat",request:"not-a-classmate",definition:{}}),/外来故事/);
});
