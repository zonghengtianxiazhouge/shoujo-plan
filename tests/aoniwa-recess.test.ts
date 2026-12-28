import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { MINUTE, type Fact,type Person } from "../src/life/types.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";
import { advanceTogether, forkSave, rejectEdits } from "./fixtures/world-contract.ts";

const town=officialTown(),life=town.config.life;
const start=()=>town.start(undefined,"aoniwa");
type Game=ReturnType<typeof start>;
const person=(e:Game,actor:string)=>e.attribute("life.person."+actor) as Person;
const time=(e:Game,at:number)=>e.advanceVirtual(at-e.nowMs);
const monday=Date.UTC(2026,11,7);
const at=(h:number,m=0)=>monday+(h*60+m)*MINUTE;
const view=(e:Game,actor="lead")=>observeWorld(e,life,actor).town!;
const save=(e:Game)=>readManualSave(writeManualSave(e.snapshot()));
const actions=(e:Game)=>e.snapshot().journal.filter(h=>h.id==="life.action")
  .map(h=>({at:h.atMs,...h.payload as Fact}));

const close=(e:Game,place:string)=>sendLifeInput(e,{type:"environment",place,closed:true});
const lead=(e:Game)=>person(e,"lead");

function beforeBreak() {
  const school=start();
  time(school,at(9,4));
  assert.equal(view(school).action?.id,"morning-class");
  assert.equal(lead(school).statuses["class-time"]?.until,at(9,5));
  return school;
}

test("三次课间只结算一节课；毫秒边界、手动重启与显式离线模拟一致",()=>{
  const e=beforeBreak();
  const serial=view(e).action!.serial,credit=lead(e).attributes.study_credit!;
  time(e,at(9,5)-1);
  assert.equal(view(e).action?.serial,serial);
  time(e,at(9,5));
  assert.deepEqual(view(e).journey?.nodes,["classroom","library"]);
  assert.equal(lead(e).statuses["class-time"],undefined);
  time(e,at(9,6));
  const shelf=observeWorld(e,life);
  assert.equal(shelf.town!.action?.id,"shelf-break");
  assert.equal(shelf.people[0].activity,"看书架");
  e.setRate("offline",1);
  const pause=lead(e).suspended.find(r=>r.serial===serial)!;
  assert.equal(pause.returnAt,at(9,15));
  assert.equal(pause.elapsed,45*MINUTE);
  const snapshot=save(e);
  const loaded=town.restore(snapshot);
  rejectEdits(snapshot,town.restore,{
    "擅自延长课间": s=>{(s.world.attributes["life.person.lead"] as Person).suspended[0]!.returnAt!+=MINUTE;}
  },/课间/);
  time(e,at(9,14));
  assert.equal(view(e).location,"classroom");
  assert.equal(view(e).action,null);
  const facts=storyView(e).facts.filter(f=>f.at>=at(9,5));
  for (const tag of ["happening-stopped-morning-class","happening-tried-shelf-break"])
    assert.ok(!facts.some(f=>f.tag===tag),tag);
  assert.equal(lead(e).attributes.study_credit,credit);
  time(e,at(9,15)-1);
  assert.equal(view(e).action,null);
  time(e,at(9,15));
  assert.equal(view(e).action!.serial,serial);
  assert.equal(view(e).action!.due,at(12));
  assert.equal(lead(e).statuses["class-time"]!.until,at(10));
  time(e,at(11,10));
  const r=lead(e).active.find(r=>r.serial===serial)!;
  assert.equal(r.elapsed,135*MINUTE);
  assert.equal(r.duration,185*MINUTE);
  time(e,at(12));
  assert.equal(lead(e).attributes.study_credit,credit+1);
  const rows=actions(e).filter(f=>f.actor==="lead"&&f.serial===serial);
  assert.deepEqual(rows.map(f=>f.phase),["start","interrupt","resume","interrupt","resume","interrupt","resume","complete"]);
  assert.equal(rows.at(-1)!.at,at(12));
  assert.equal(loaded.catchUp(at(12)-loaded.nowMs).advancedMs,0);
  assert.equal(loaded.nowMs,at(9,6));
  loaded.setRate("offline",1); // Standalone simulation, not a saved player setting.
  loaded.catchUp(at(12)-loaded.nowMs);
  assert.deepEqual(loaded.snapshot(),e.snapshot());
});

test("临时锁门改变地点和上课结果：图书馆关门就地休息，教室关门不应异地获学分",()=>{
  const e=beforeBreak(),locked=forkSave(e,town.restore);
  close(locked,"library");
  for (const [world,place,action] of [[locked,"classroom","window-break"],[e,"library","shelf-break"]] as const) {
    time(world,at(9,6));
    assert.equal(view(world).location,place);
    assert.equal(view(world).action?.id,action);
  }
  close(e,"classroom");
  const restored=forkSave(e,town.restore);
  const credit=lead(e).attributes.study_credit;
  advanceTogether(e,restored,at(9,16)-e.nowMs);
  assert.equal(lead(e).statuses["class-time"],undefined);
  assert.notEqual(view(e).action?.id,"morning-class");
  advanceTogether(e,restored,at(12)-e.nowMs);
  const ends=actions(e).filter(f=>f.actor==="lead"&&f.action==="morning-class");
  assert.equal(ends.at(-1)?.phase,"abandon");
  assert.equal(lead(e).attributes.study_credit,credit);
});

test("次日体育提前下课：铃响前存读仍只在 10:55 结课，11:10 不恢复上午课",()=>{
  const e=start();
  time(e,at(34,55)-1);
  const mirror=forkSave(e,town.restore);
  advanceTogether(e,mirror,1,15*MINUTE);
  assert.equal(view(e).action?.id,"track");
  assert.ok(!lead(e).suspended.some(r=>r.id==="morning-class"));
  const completed=actions(e).filter(f=>f.actor==="lead" && f.at>=at(24) &&
    f.action==="morning-class" && f.phase==="complete");
  assert.deepEqual(completed.map(f=>f.at),[at(34,55)]);
});
