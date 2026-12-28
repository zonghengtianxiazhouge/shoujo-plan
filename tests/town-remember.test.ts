import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { usesResult } from "../src/content/town/event-language.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { interactionView } from "../src/interaction/state.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,latestTurn,moment,playUntil,errands as town } from "./fixtures/lived-stories.ts";

import { exchange } from "./fixtures/voice-contract.ts";
import { forkSave } from "./fixtures/world-contract.ts";

test("同一页书签有过猜测与没有猜测两条线：只有本人听到且抽取命中时能引用",async t=>{
  const {e,s,until}=await playUntil("book");
  t.after(()=>s.close());
  await until(at(7,18,39));
  await s.say("夹张书签，下次和我讲讲。");
  await until(at(7,21,2));
  const id=moment(e,"book-marked")!.id;
  const other=forkSave(e,town.restore),fresh=bindMioSession(other,town);
  t.after(()=>fresh.close());
  const missing=await exchange(fresh,"你还记得我猜的是什么吗？",id);
  assert.match(missing.reply.text,/想不起来/);
  assert.doesNotMatch(missing.reply.text,/电池/);
  await s.say("也许门铃是用电池的。",id);
  const original=latestTurn(e);
  const b=forkSave(e,town.restore),session=bindMioSession(b,town);
  t.after(()=>session.close());
  let sent="";
  session.ordinary({async respond(request){
    if(request.task==="express")sent=JSON.stringify(request.data);
    return townInteractionMock.respond(request);
  }});
  const ask=async(w:string,point?:string)=>(await exchange(session,w,point)).reply.text;
  const mine=await ask("那你猜呢？");
  assert.match(mine,/我猜.*屋里/);assert.doesNotMatch(mine,/你先猜/);
  assert.equal(latestTurn(b).receipt?.scene?.fact,id);
  assert.equal(await ask("你还记得我猜的是什么吗？"),"你说的是「也许门铃是用电池的。」");
  await ask("那你刚才说的啥来着？");
  assert.match(await ask("我前面猜的啥？"),/电池/);
  const heard=interactionView(b).memories.lead!.find(m=>m.source==="heard"&&m.original===original.id)!;
  assert.deepEqual(latestTurn(b).reply!.refs,[heard.ref]);
  assert.ok(latestTurn(b).rolls.some(a=>a.ref===heard.ref&&a.draw<a.chance));
  await ask("我觉得画个窗台吧。",moment(b,"happening-tried-sketch")!.id);
  assert.doesNotMatch(sent,/门铃|电池/);
  assert.match(await ask("你记得我刚才说了什么吗？"),/我觉得画个窗台吧/);
  assert.doesNotMatch(sent,/门铃|电池/);
  assert.match(await ask("你记得我刚才猜的什么吗？",id),/电池/);
  assert.doesNotMatch(sent,/窗台/);
  forkSave(b,town.restore);
});

test("买、用、存、取是不同经历；追问只引用当次本人听见或做过的事",async t=>{
  const e=town.start(20261206,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  await s.advance(at(8,18,14)-e.nowMs);
  const rows=experiences(storyView(e),e.nowMs);
  const pick=(name:string)=>rows.filter(r=>r.action===name).at(-1)!;
  assert.ok(pick("store-note")&&!pick("read-note"));
  assert.deepEqual(pick("cook").earlier,[pick("pantry").fact.id]);
  assert.equal(pick("drink-milk").phase,"tried");
  assert.ok(pick("drink-milk").earlier?.includes(pick("milk").fact.id));
  assert.ok(pick("eat-home").fact.at<pick("cook").fact.at);
  for(const [words,answer] of [
    ["前天几点画完的？",/在家.*21:21/],["昨天买的菜后来做了啥呀",/做了一顿饭/],
    ["昨天几点买的小说？",/书店.*18:34/],["那在哪儿买的？",/书店/],
    ["草莓奶几点买的？",/便利店.*13:09/]
  ] as const) assert.match((await exchange(s,words)).reply.text,answer);
  for(const [words,answer] of [
    ["买的那盒牛奶后来喝完了吗",/喝完了草莓牛奶/],
    ["那盒牛奶喝完了吗？",/草莓牛奶.*喝完|喝完.*草莓牛奶/],
    ["今天买的牛奶后来在哪喝完的？",/教室/]
  ] as const) {
    const {reply,receipt}=await exchange(s,words);
    assert.match(reply.text,answer);
    assert.equal(receipt.scene!.fact,pick("drink-milk").fact.id);
  }
  assert.ok(!moment(e,"episode-follow"));
  forkSave(e,town.restore);
});

test("使用结果必须同一实物、正确方向且严格在过期毫秒前",()=>{
  const expiry=town.config.life.economy!.items["packed-meal"]!.shelfMinutes!*60000;
  for(const offset of [-1,0,1])assert.equal(usesResult("cook","eat-home",expiry+offset),offset<0);
  for(const [before,after] of [["staples","cook-fresh"],["read-note","store-note"]] as const)
    assert.ok(!usesResult(before,after,1000));
});
