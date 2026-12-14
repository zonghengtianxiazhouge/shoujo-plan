import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { usesResult } from "../src/content/town/event-language.ts";
import { experiences } from "../src/content/town/experiences.ts";
import { interactionView } from "../src/interaction/state.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,latestTurn,moment,playUntil,town } from "./fixtures/lived-stories.ts";

test("门铃：你猜、我猜、问刚才说的话；换到速写不能借书签里的原话，旧猜法要过本人的回忆抽取",async()=>{
  const {e,s,until}=await playUntil("book");
  await until(at(7,18,39));await s.say("夹张书签，下次和我讲讲。");
  await until(at(7,20,25));
  const id=moment(e,"book-marked")!.id;
  const before=writeManualSave(e.snapshot());
  await s.say("也许门铃是用电池的。",id);
  const original=latestTurn(e);
  const b=town.restore(readManualSave(writeManualSave(e.snapshot()))),session=bindMioSession(b,town);
  s.close();
  let sent="";
  session.ordinary({async respond(request){
    if(request.task==="express")sent=JSON.stringify(request.data);
    return townInteractionMock.respond(request);
  }});
  const ask=async(w:string,point?:string)=>{
    await session.say(w,point);
    assert.equal(latestTurn(b).input,w);
    return latestTurn(b).reply!.text;
  };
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
  town.restore(b.snapshot());session.close();
  const other=town.restore(readManualSave(before)),fresh=bindMioSession(other,town);
  await fresh.say("你还记得我猜的是什么吗？",id);
  assert.match(latestTurn(other).reply!.text,/想不起来/);
  assert.doesNotMatch(latestTurn(other).reply!.text,/电池/);
  fresh.close();
});

test("没嘱咐过也能问下文：取出便笺、做饭和吃完、买牛奶中断又喝完是不同时间地点",async()=>{
  const e=town.start(20261206,true),s=bindMioSession(e,town);
  await s.advance(at(8,18,14)-e.nowMs);
  const rows=experiences(storyView(e),e.nowMs);
  const pick=(name:string)=>rows.filter(r=>r.action===name).at(-1)!;
  assert.deepEqual(pick("read-note").earlier,[pick("store-note").fact.id]);
  assert.deepEqual(pick("cook").earlier,[pick("staples").fact.id]);
  assert.equal(pick("drink-milk").phase,"later");
  assert.ok(pick("drink-milk").earlier?.includes(pick("milk").fact.id));
  assert.ok(pick("eat-home").fact.at<pick("cook").fact.at);
  const ask=async(w:string)=>{
    await s.say(w);assert.equal(latestTurn(e).input,w);
    return latestTurn(e).reply!.text;
  };
  assert.match(await ask("那张旧便笺后来有没有再拿出来呀"),/柜子里取出/);
  assert.match(await ask("前天几点画完的？"),/在家.*20:45/);
  assert.match(await ask("中午买的菜后来做了啥呀"),/做了一顿饭/);
  assert.match(await ask("昨天做的饭吃完了吗？"),/吃完.*7日 16:57/);
  assert.match(await ask("昨天几点买的小说？"),/书店.*18:36/);
  assert.match(await ask("那在哪儿买的？"),/书店/);
  assert.match(await ask("草莓奶几点买的？"),/便利店.*13:10/);
  assert.match(await ask("牛奶喝到一半是什么时候？"),/便利店.*13:14/);
  assert.match(await ask("买的那盒牛奶后来喝完了吗"),/喝完了草莓牛奶/);
  assert.equal(latestTurn(e).receipt!.scene!.fact,pick("drink-milk").fact.id);
  assert.match(await ask("那盒牛奶喝完了吗？"),/草莓牛奶.*喝完|喝完.*草莓牛奶/);
  assert.equal(latestTurn(e).receipt!.scene!.fact,pick("drink-milk").fact.id);
  assert.match(await ask("今天买的牛奶后来在哪喝完的？"),/教室/);
  assert.equal(latestTurn(e).receipt!.scene!.fact,pick("drink-milk").fact.id);
  assert.ok(!moment(e,"episode-follow"));
  town.restore(e.snapshot());s.close();
});

test("食物过期边界和取放方向不能串到另一件实物",()=>{
  const expiry=town.config.life.economy!.items["packed-meal"]!.shelfMinutes!*60000;
  assert.ok(usesResult("cook","eat-home",expiry-1));
  assert.ok(!usesResult("cook","eat-home",expiry));
  assert.ok(!usesResult("staples","cook-fresh",1000));
  assert.ok(!usesResult("read-note","store-note",1000));
});
