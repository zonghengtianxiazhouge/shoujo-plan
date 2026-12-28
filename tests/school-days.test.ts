import assert from "node:assert/strict";
import test from "node:test";
import { townStats } from "../src/content/town/simulation.ts";
import { schoolWords } from "../src/content/town/school.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower } from "../src/divine/runtime.ts";
import { dayNumber } from "../src/life/calendar.ts";
import { weatherAt } from "../src/life/places.ts";
import { INPUT } from "../src/life/runtime.ts";
import { MINUTE,type Person,type Environment } from "../src/life/types.ts";
import { publicBeats } from "../src/player/town-moments.ts";
import { storyView } from "../src/story/runtime.ts";
import { at,town } from "./fixtures/lived-stories.ts";
import { interactionView as view } from "../src/interaction/state.ts";
import { voiceTopic } from "../src/interaction/voice-book.ts";
import { forkSave } from "./fixtures/world-contract.ts";

type TownEngine=ReturnType<typeof town.start>;
const reloaded=(e:TownEngine)=>forkSave(e,town.restore);
const tuesday=dayNumber(at(8,0));
const today=(e:TownEngine,minute:number)=>e.advanceVirtual(tuesday*DAY_MS+minute*MINUTE-e.nowMs);
const start=(seed=20261206,minute=656)=>{
  const e=town.start(seed,"aoniwa");
  today(e,minute);
  return e;
};
const p=(e:TownEngine,id="lead")=>e.attribute("life.person."+id) as Person;
const tasks=(e:TownEngine,id="lead")=>p(e,id).active.map(r=>r.id);
const news=(e:TownEngine,id="lead")=>storyView(e).facts.filter(f=>Object.hasOwn(schoolWords,f.tag)&&f.actors.includes(id));
const change=(e:TownEngine,weather="rain")=>{
  directPower(e,"sky-"+e.historySize,{operations:[{op:"weather.override",place:p(e).place,weather}]});
  e.advanceVirtual(0);
};
const tags=(e:TownEngine)=>news(e).map(f=>f.tag);

test("同一节课的晴雨对照：路线不同，课时只算一次；雨停不反复结算",()=>{
  const dry=start(),wet=start(7);
  assert.equal(view(wet).intents.lead?.topic===voiceTopic,false);
  today(dry,667);
  assert.equal(p(dry).active[0]!.route?.nodes.at(-1),"field");
  for(const [e,rain] of [[dry,false],[wet,true]] as const){
    assert.deepEqual(tags(e),[rain?"pe-rain":"pe-next"]);
    today(e,673);
    for(const who of ["lead","chinatsu","rina","shiori"]){
      assert.equal(p(e,who).place,rain?"classroom":"field");
      assert.equal(tasks(e,who).includes("track"),!rain);
    }
    if(rain)for(const id of ["lead","rina"])assert.ok(tasks(e,id).includes("homework"));
    assert.equal(townStats(e).day.lessons,1);
    today(e,711);
    assert.deepEqual(tags(reloaded(e)),rain?["pe-rain","study-homework"]:["pe-next","pe-ran"]);
  }
  assert.ok(p(dry).attributes.fitness_credit!>p(wet).attributes.fitness_credit!);
  const cards=publicBeats(wet,at(8,10),wet.nowMs).filter(b=>b.thread==="life:pe");
  assert.deepEqual(cards.map(b=>b.tag),tags(wet));
  assert.ok(cards.every(b=>b.point));
  assert.equal(news(wet)[1]!.causes[0]!.id,news(wet)[0]!.id);
  today(wet,780);
  assert.equal(weatherAt(town.config.life,wet.attribute("life.environment") as Environment,"field"),"clear");
});

test("跑步中途下雨：沿原路线返回，不算完成也不给体能",()=>{
  const e=start();
  today(e,675);
  assert.ok(tasks(e).includes("track"));
  const before=p(e).attributes.fitness_credit;
  change(e);
  assert.deepEqual([p(e).place,tasks(e).includes("track"),p(e).active[0]!.route?.nodes.at(-1)],["field",false,"classroom"]);
  for(const branch of [e,reloaded(e)]){
    today(branch,684);
    assert.equal(p(branch).place,"classroom");
    assert.ok(tasks(branch).includes("desk-rest"));
    today(branch,711);
    assert.deepEqual(tags(branch),["pe-next","pe-stop"]);
    assert.equal(p(branch).attributes.fitness_credit,before);
  }
});

test("请假只取消本人的课；世界仍有校铃，不能从存档抹去",()=>{
  const e=start(7,438);
  e.runBehavior(INPUT,{type:"schedule",actor:"lead",id:"morning-class",day:tuesday,override:null});
  e.advanceVirtual(0);
  today(e,678);
  const saved=reloaded(e);
  assert.equal(p(saved).plans[tuesday+":morning-class"],"canceled");
  assert.deepEqual(news(saved),[]);
  assert.ok(news(saved,"rina").some(f=>f.tag==="pe-rain"));
  const altered=e.snapshot();
  const events=altered.world.events.filter(v=>v.id!=="town.bell");
  assert.ok(events.length<altered.world.events.length);
  assert.throws(()=>town.restore({...altered,world:{...altered.world,events}}),/学校铃声/);
  const changed=e.snapshot();
  delete (changed.world.attributes["town.life"] as Record<string,unknown>).schoolEdition;
  assert.throws(()=>town.restore(changed),/当前青庭规则/);
});
