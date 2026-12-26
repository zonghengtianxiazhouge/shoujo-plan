import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { sendLifeInput } from "../src/life/runtime.ts";
import { MINUTE, type Fact,type Person } from "../src/life/types.ts";
import { observeWorld } from "../src/observation/adapter.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";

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

test("真实课间只停课一次，不算学习、不生成虚假等待任务；读档后显式模拟与正常回班一致",()=>{
  const e=start();
  time(e,at(9,4));
  const serial=view(e).action!.serial,credit=lead(e).attributes.study_credit!;
  assert.equal(view(e).action!.id,"morning-class");
  assert.equal(lead(e).statuses["class-time"]!.until,at(9,5));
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
  const s=save(e),loaded=town.restore(s);
  (s.world.attributes["life.person.lead"] as Person).suspended[0]!.returnAt!+=MINUTE;
  assert.throws(()=>town.restore(s),/课间/);
  time(e,at(9,14));
  assert.equal(view(e).location,"classroom");
  assert.equal(view(e).action,null);
  // 铃响不等于上课失败，看过书架也不单独生成一段剧情回忆。
  const breakTags=storyView(e).facts.filter(f=>f.at>=at(9,5)).map(f=>f.tag);
  assert.ok(!breakTags.includes("happening-stopped-morning-class"));
  assert.ok(!breakTags.includes("happening-tried-shelf-break"));
  assert.equal(lead(e).attributes.study_credit,credit);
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

test("同一声下课铃：图书馆未开留在教室；回来遇锁门，不在馆里完成上课",()=>{
  const e=start();
  time(e,at(9,4));
  const s=save(e),locked=town.restore(s);
  close(locked,"library");
  time(locked,at(9,6));
  assert.equal(view(locked).location,"classroom");
  assert.equal(view(locked).action?.id,"window-break");
  time(e,at(9,6));
  assert.equal(view(e).location,"library");
  close(e,"classroom");
  const credit=lead(e).attributes.study_credit;
  time(e,at(9,16));
  assert.equal(lead(e).statuses["class-time"],undefined);
  assert.notEqual(view(e).action?.id,"morning-class");
  time(e,at(12));
  const ends=actions(e).filter(f=>f.actor==="lead"&&f.action==="morning-class");
  assert.equal(ends.at(-1)?.phase,"abandon");
  assert.equal(lead(e).attributes.study_credit,credit);
});

test("旧学校开局保留连续课堂；青庭町遇体育课提前下课，不在 11:10 复上上午课",()=>{
  const prev=town.start(undefined,"school");
  time(prev,at(9,7));
  assert.equal(view(town.restore(save(prev))).action?.id,"morning-class");
  const e=start();
  time(e,at(35,10));
  assert.equal(view(e).action?.id,"track");
  assert.ok(!lead(e).suspended.some(r=>r.id==="morning-class"));
  assert.equal(actions(e).filter(f=>f.actor==="lead"&&f.action==="morning-class"&&f.phase==="complete").at(-1)?.at,at(34,55));
});
