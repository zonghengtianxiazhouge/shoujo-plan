import assert from "node:assert/strict";
import test from "node:test";
import { bindMioSession } from "../src/app/mio-session.ts";
import { publicMoment } from "../src/content/town/moments.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { MINUTE, type Fact } from "../src/life/types.ts";
import { leaveForSlot,storyView } from "../src/story/runtime.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { forkSave } from "./fixtures/world-contract.ts";
import { lunchInvitation } from "./fixtures/lunch-invitation.ts";
import { at,latestTurn,moment,scenarioTown as town,town as current } from "./fixtures/lived-stories.ts";

type World = ReturnType<typeof town.start>;
function meals(e:World,from:number) {
  return e.snapshot().journal.filter(row=>row.id==="life.action" && row.atMs>=from)
    .map(row=>row.payload as Fact);
}

for (const open of [true,false]) {
  test(open ? "开门：天台便当、面包店早餐和票据可分别追溯" : "关门：没吃早饭不能借午餐或编造收据",async()=>{
    const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
    try {
      if (!open) {
        await s.advance(at(7,6,56)-e.nowMs);
        sendLifeInput(e,{type:"environment",place:"bakery",closed:true});
      } else {
        await s.advance(at(7,12,8)-e.nowMs);
        assert.equal(moment(e,"lunch-apart"),undefined);
        await s.say("今天午饭在哪儿吃的？");
        assert.match(latestTurn(e).reply!.text,/天台.*还在吃/);
        assert.doesNotMatch(latestTurn(e).reply!.text,/吃完了/);
      }
      await s.advance(at(7,13,5)-e.nowMs);
    } finally {s.close();}
    const back=forkSave(e,town.restore),read=bindMioSession(back,town);
    const food=meals(back,at(7,5)).filter(f=>f.actor==="lead" && f.phase==="complete");
    try {
      if (open) {
        const apart=moment(back,"lunch-apart")!;
        assert.equal(apart.place,"rooftop");
        assert.match(publicMoment(apart)!.line,/天台/);
        assert.equal(moment(back,"lunch-sat"),undefined);
        for (const [question,answer,confusion] of [
          ["今天在哪里吃的午饭？",/天台.*自己做/,/食堂|记不清|图书馆/],
          ["今天早饭在哪儿吃的？",/面包店门口的长椅上.*一片厚切面包/,/中午|12点/]
        ] as const) {
          await read.say(question);
          const text=latestTurn(back).reply!.text;
          assert.match(text,answer);
          assert.doesNotMatch(text,confusion);
        }
      } else {
        assert.ok(!food.some(f=>f.action==="loaf"||f.action==="eat-bread"));
        assert.ok(food.some(f=>f.action==="eat-home"));
        await read.say("今天早饭吃了什么？");
        assert.match(latestTurn(back).reply!.text,/没吃/);
        assert.doesNotMatch(latestTurn(back).reply!.text,/中午|12点|面包/);
      }
      await read.say("今天买面包花了多少钱？");
      const receipt=latestTurn(back).reply!.text;
      if (open) assert.match(receipt,/四片装厚切面包.*4 ?块/);
      else assert.doesNotMatch(receipt,/[0-9一二三四五六七八九十]+ ?[元块]/);
    } finally {read.close();}
  });
}

// At a classroom invitation both pupils can walk straight to the table.
// Keep a separate early-departure control for the observable doorway wait;
// only the departure changes, never the agreement, route or arrival.
current.registry.registerBehavior({id:"test.leave-early",run(ctx,depart){
  leaveForSlot(ctx,"episode-seat",Number(depart));
}});

const pair=[["lead","chinatsu"],["chinatsu","lead"]] as const;
const life=current.config.life;
function alternateArrivals(source:World) {
  const early=forkSave(source,current.restore),closed=forkSave(source,current.restore);
  const slot=storyView(early).active["episode-seat"]!.slot!;
  assert.equal(slot.start,at(8,12,45));
  early.runBehavior("test.leave-early",slot.depart-15000);
  early.advanceVirtual(slot.start-15000-early.nowMs);
  const atDoor=observeWorld(early,life,"lead").town!;
  assert.equal(atDoor.atDoor,early.nowMs);
  assert.equal(atDoor.action,null);
  assert.equal(atDoor.present.find(p=>p.id==="chinatsu")!.atDoor,early.nowMs);
  assert.equal(moment(early,"lunch-sat"),undefined);
  forkSave(early,current.restore);
  sendLifeInput(closed,{type:"environment",place:"canteen",closed:true});
  closed.advanceVirtual(at(8,13,30)-closed.nowMs);
  assert.equal(moment(closed,"lunch-sat"),undefined);
  assert.ok(moment(closed,"lunch-missed"));
  return slot.start;
}

test("同一份午餐邀约分三路：提前到只等候，食堂关门错过，双方走到并坐满才履约",async()=>{
  const {e,s,until}=lunchInvitation();
  try {
    await s.say("要不要约千夏一起吃午饭？");
    assert.equal(moment(e,"lunch-agreed"),undefined);
    await until(at(7,13,23));
    s.ordinary(); // the established appointment still has a physical journey
    assert.ok(moment(e,"lunch-agreed"));
    assert.equal(moment(e,"lunch-sat"),undefined);
    await s.advance(at(8,12,38)-e.nowMs);
    const appointment=alternateArrivals(e);
    await s.advance(at(8,12,44)-e.nowMs);
    const walking=forkSave(e,current.restore);
    for(const [actor,other] of pair) {
      const frame=observeWorld(walking,life,actor);
      assert.equal(frame.town!.location,null);
      assert.equal(frame.town!.action?.id,"walk");
      assert.equal(frame.town!.action?.due,appointment);
      assert.deepEqual(frame.town!.action?.partners,[]);
      assert.deepEqual(frame.town!.passers?.map(p=>p.id),[other]);
      assert.ok(frame.people.some(p=>p.appearance==="student"&&!p.speaking&&p.pose==="walk"));
      assert.match(frame.paragraphs.join(""),actor==="lead"?/千夏/:/澪/);
    }
    assert.equal(moment(walking,"lunch-sat"),undefined);
    await s.advance(appointment-e.nowMs);
    const onTime=observeWorld(e,life,"lead").town!;
    assert.equal(onTime.atDoor,undefined);
    assert.equal(onTime.action?.id,"lunch-seat");
    assert.equal(onTime.action?.started,appointment);
    assert.equal(moment(e,"lunch-sat"),undefined);
    await s.advance(at(8,12,49)-e.nowMs);
    for(const [actor,other] of pair){
      const seat=observeWorld(e,life,actor).town!;
      assert.equal(seat.location,"canteen");
      assert.equal(seat.action?.id,"lunch-seat");
      assert.equal(seat.present.find(o=>o.id===other)!.session?.started,seat.action?.started);
      assert.deepEqual(seat.action?.partners,[other]);
    }
    assert.equal(moment(e,"lunch-sat"),undefined);
    await s.advance(at(8,13,30)-e.nowMs);
    assert.equal(moment(e,"lunch-sat")!.place,"canteen");
    const facts=meals(e,at(8,12,38));
    for(const id of ["lead","chinatsu"]){
      const own=facts.filter(f=>f.actor===id);
      assert.ok(own.some(f=>f.phase==="complete"&&f.action==="walk"&&f.destination==="canteen"));
      assert.ok(own.some(f=>f.phase==="complete"&&f.action==="lunch-seat"));
      assert.ok(!own.some(f=>f.action==="buy-lunch"||f.action.startsWith("eat-")));
      assert.equal(observeWorld(e,life,id).town!.action?.id,"afternoon-class");
    }
    assert.ok(moment(e,"lunch-sat")!.at>=at(8,12,45)+12*MINUTE);
    forkSave(e,current.restore);
  }finally{s.close();}
});
