import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { publicMoment } from "../src/content/town/moments.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { MINUTE, type Fact } from "../src/life/types.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { at,latestTurn,moment,town } from "./fixtures/lived-stories.ts";

// Dialogue is the shipped offline adapter. It proposes; success requires
// both consents, both arrivals and both completions under ordinary rules.
const life=town.config.life;
const snapshot=(e:ReturnType<typeof town.start>)=>readManualSave(writeManualSave(e.snapshot()));

test("便当吃在天台，话题、纸页和活动账都不能误写成食堂；早饭另算",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  try{
    await s.advance(at(7,12,8)-e.nowMs);
    assert.equal(moment(e,"lunch-apart"),undefined);
    await s.say("今天午饭在哪儿吃的？");
    assert.match(latestTurn(e).reply!.text,/天台.*还在吃/);
    assert.doesNotMatch(latestTurn(e).reply!.text,/吃完了/);
    await s.advance(at(7,13,5)-e.nowMs);
    const apart=moment(e,"lunch-apart")!;
    assert.equal(apart.place,"rooftop");
    assert.match(publicMoment(apart)!.line,/天台/);
    assert.equal(moment(e,"lunch-sat"),undefined);
    const back=town.restore(snapshot(e)),read=bindMioSession(back,town);
    try{
      await read.say("今天在哪里吃的午饭？");
      assert.match(latestTurn(back).reply!.text,/天台.*自己做/);
      assert.doesNotMatch(latestTurn(back).reply!.text,/食堂|记不清|图书馆/);
      await read.say("今天早饭在哪儿吃的？");
      assert.match(latestTurn(back).reply!.text,/面包店门口的长椅上.*一片厚切面包/);
      assert.doesNotMatch(latestTurn(back).reply!.text,/中午|12点/);
      await read.say("今天买面包花了多少钱？");
      assert.match(latestTurn(back).reply!.text,/四片装厚切面包.*4 ?块/);
    }finally{read.close();}
  }finally{s.close();}
});

test("面包店关门，没吃早餐不能拿午饭来补，更不能编一张收据",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  try{
    await s.advance(at(7,6,56)-e.nowMs);
    sendLifeInput(e,{type:"environment",place:"bakery",closed:true});
    await s.advance(at(7,13,5)-e.nowMs);
    const food=e.snapshot().journal.filter(x=>x.id==="life.action"&&x.atMs>=at(7,5,0))
      .map(x=>x.payload as Fact).filter(f=>f.actor==="lead"&&f.phase==="complete");
    assert.ok(!food.some(f=>f.action==="loaf"||f.action==="eat-bread"));
    assert.ok(food.some(f=>f.action==="eat-home"));
    await s.say("今天早饭吃了什么？");
    assert.match(latestTurn(e).reply!.text,/没吃/);
    assert.doesNotMatch(latestTurn(e).reply!.text,/中午|12点|面包/);
    await s.say("今天买面包花了多少钱？");
    assert.doesNotMatch(latestTurn(e).reply!.text,/[0-9一二三四五六七八九十]+ ?[元块]/);
  }finally{s.close();}
});

test("午饭不是约定。提议再坐一次，要真的走到食堂；临时关门不算见面",async()=>{
  const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  try{
    await s.advance(at(7,13,5)-e.nowMs);
    await s.say("要不要约千夏一起吃午饭？");
    assert.equal(latestTurn(e).receipt?.scene?.idea,"seat");
    assert.ok(moment(e,"lunch-agreed"));
    assert.equal(moment(e,"lunch-sat"),undefined);
    await s.advance(at(8,12,38)-e.nowMs);
    const closed=town.restore(snapshot(e));
    sendLifeInput(closed,{type:"environment",place:"canteen",closed:true});
    closed.advanceVirtual(at(8,13,30)-closed.nowMs);
    assert.equal(moment(closed,"lunch-sat"),undefined);
    assert.ok(moment(closed,"lunch-missed"));
    await s.advance(at(8,12,44)-e.nowMs);
    const walking=town.restore(snapshot(e));
    for(const [actor,other] of [["lead","chinatsu"],["chinatsu","lead"]] as const){
      const frame=observeWorld(walking,life,actor);
      assert.equal(frame.town!.location,null);
      assert.equal(frame.town!.action?.id,"walk");
      assert.deepEqual(frame.town!.action?.partners,[]);
      assert.deepEqual(frame.town!.passers?.map(p=>p.id),[other]);
      assert.ok(frame.people.some(p=>p.appearance==="student"&&!p.speaking&&p.pose==="walk"));
      assert.match(frame.paragraphs.join(""),actor==="lead"?/千夏/:/澪/);
    }
    assert.equal(moment(walking,"lunch-sat"),undefined);
    await s.advance(at(8,12,45)-e.nowMs-15000);
    const atDoor=observeWorld(e,life,"lead").town!;
    assert.equal(atDoor.atDoor,e.nowMs);
    assert.equal(atDoor.action,null);
    assert.equal(atDoor.present.find(p=>p.id==="chinatsu")!.atDoor,e.nowMs);
    assert.equal(moment(e,"lunch-sat"),undefined);
    await s.advance(at(8,12,49)-e.nowMs);
    for(const [actor,other] of [["lead","chinatsu"],["chinatsu","lead"]] as const){
      const seat=observeWorld(e,life,actor).town!;
      assert.equal(seat.location,"canteen");
      assert.equal(seat.action?.id,"lunch-seat");
      assert.equal(seat.present.find(o=>o.id===other)!.session?.started,seat.action?.started);
      assert.deepEqual(seat.action?.partners,[other]);
    }
    assert.equal(moment(e,"lunch-sat"),undefined);
    await s.advance(at(8,13,30)-e.nowMs);
    assert.equal(moment(e,"lunch-sat")!.place,"canteen");
    const facts=e.snapshot().journal.filter(x=>x.id==="life.action"&&x.atMs>=at(8,12,38)).map(x=>x.payload as Fact);
    for(const id of ["lead","chinatsu"]){
      const own=facts.filter(f=>f.actor===id);
      assert.ok(own.some(f=>f.phase==="complete"&&f.action==="walk"&&f.destination==="canteen"));
      assert.ok(own.some(f=>f.phase==="complete"&&f.action==="lunch-seat"));
      assert.ok(!own.some(f=>f.action==="buy-lunch"||f.action.startsWith("eat-")));
      assert.equal(observeWorld(e,life,id).town!.action?.id,"afternoon-class");
    }
    assert.ok(moment(e,"lunch-sat")!.at>=at(8,12,45)+12*MINUTE);
    town.restore(snapshot(e));
  }finally{s.close();}
});
