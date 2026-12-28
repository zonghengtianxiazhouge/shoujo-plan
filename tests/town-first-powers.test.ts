import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { exactTownIntent } from "../src/content/town/interventions.ts";
import { TOWN_AWAKENING, townPowerFallbacks } from "../src/content/town/power-rules.ts";
import { DAY_MS, nextVirtualMidnight } from "../src/core/clock.ts";
import type { Json } from "../src/core/json.ts";
import type { EngineSnapshot } from "../src/core/world.ts";
import { GRANT, STATE, type DivineState } from "../src/divine/protocol.ts";
import { divineView, directPower, commitPlan } from "../src/divine/runtime.ts";
import { WishService } from "../src/divine/wishes.ts";
import { open, route } from "../src/life/places.ts";
import { MINUTE, type Environment, type Person } from "../src/life/types.ts";
import { entryScope } from "../src/player/model-entry.ts";
import { writeManualSave } from "../src/storage/schemas.ts";
import { STORY, STORY_DAY, storyView } from "../src/story/runtime.ts";
import type { StoryState } from "../src/story/types.ts";
import { townAfterGoodEnd } from "./fixtures/town-save-cases.ts";
import { advanceTogether, forkSave, rejectAtomic, rejectEdits } from "./fixtures/world-contract.ts";

const inspect = (s: EngineSnapshot) => entryScope({ fresh:false, manual:true, source:writeManualSave(s) });
const ledger = (s: EngineSnapshot) => s.world.attributes[STORY] as StoryState;
const purse = (quantity: number) => ({ op:"gift", actor:"lead", key:"cny", quantity });
const pass = (place: string, closed = true) => ({ op:"passage", place, closed, durationMinutes:60 });

test("标题恢复：已结算零点不能再次入队；到点未结算的同一时刻则可以继续", () => {
  const town = officialTown(), a = town.start(19, "aoniwa-opening");
  const due = nextVirtualMidnight(a.nowMs);
  a.advanceVirtual(due - a.nowMs - 1);
  const pending = a.snapshot();
  const waiting = town.restore({ ...pending, world:{ ...pending.world, nowMs:due } });
  assert.equal(storyView(waiting).reports.length, 0);
  waiting.advanceVirtual(0);
  a.advanceVirtual(1);
  assert.deepEqual(waiting.snapshot(), a.snapshot());
  assert.equal(inspect(a.snapshot()).at, due);
  assert.equal(storyView(a).reports.length, 1);
  rejectEdits(a.snapshot(), inspect, {
    "已经消费的零点": s => {
      ledger(s).day!.at = due;
      Object.assign(s.world.events.find(e => e.id === STORY_DAY)!, { atMs:due });
    },
    "漏记结算日": s => { ledger(s).lastDay = null; },
    "只有报告没有日结回执": s => { Object.assign(s,{journal:s.journal.filter(e=>e.id!=="story.daily")}); },
    "日结日期漂移": s => { (s.journal.find(e=>e.id==="story.daily")!.payload as {day:number}).day++; },
  }, /日结/);
  advanceTogether(a, forkSave(a, town.restore), 0, 2 * DAY_MS);
  assert.equal(storyView(a).reports.length, 3);
  rejectEdits(a.snapshot(), town.restore, {
    "缺中间一天": s => { ledger(s).reports.splice(1,1); },
    "缺首日": s => { ledger(s).reports.shift(); },
    "同时删去中间的记录与报告": s => {
      ledger(s).reports.splice(1,1);
      Object.assign(s,{journal:s.journal.filter(e=>e.atMs!==due+DAY_MS || !["story.daily",STORY_DAY].includes(e.id))});
    },
  }, /日结/);
});

test("天气初授不能越权赠款，缺记录、伪造表与同步多发都在读档时拒绝", async () => {
  const town = officialTown(), w = town.start(19, "aoniwa-opening");
  const plan = {operations:[purse(5)]};
  let calls = 0;
  const service = new WishService(w,town.config,{port:{respond:async()=>{calls++;return {text:'{"kind":"impossible"}'};}}});
  for (const at of [w.nowMs, nextVirtualMidnight(w.nowMs)]) {
    w.advanceVirtual(at-w.nowMs);
    rejectAtomic(w,()=>directPower(w,"direct",plan),/尚未解锁/);
    rejectAtomic(w,()=>commitPlan(w,"oracle","wish",plan,"1".repeat(64)),/尚未觉醒/);
    const before=w.snapshot();
    assert.deepEqual(await service.submit("early-"+at,"请给澪一些钱"),{status:"impossible"});
    assert.equal(calls,0);
    assert.deepEqual(w.snapshot(),before);
  }
  const saved=w.snapshot();
  const note=(s:EngineSnapshot)=>s.journal.find(e=>e.id==="divine.granted")!.payload as {stage:string;powers:string[]};
  assert.deepEqual(note(saved),{stage:"discover-weather",powers:["weather"]});
  assert.ok(divineView(w).powers.includes("weather"));
  rejectEdits(saved,inspect,{
    "删授予凭证":s=>{Object.assign(s,{journal:s.journal.filter(e=>e.id!=="divine.granted")});},
    "改授予阶段":s=>{note(s).stage="discover-gift";},
    "多发权能且一同伪造凭证":s=>{
      note(s).powers.push("resource");
      (s.world.attributes[STATE] as DivineState).powers.push("resource");
    },
    "删权能规则版本":s=>{Reflect.deleteProperty(s.world.attributes["town.life"] as object,"powerEdition");},
  },/权能|授予|青庭规则/);
  const loaded=forkSave(w,town.restore);
  rejectAtomic(loaded,()=>directPower(loaded,"still-locked",plan),/尚未解锁/);
});

test("情境与兜底共享一份授予：先觉醒的阶段到点只消费排程",()=>{
  const town=officialTown(), a=town.start();
  const due=townPowerFallbacks(a.nowMs);
  a.advanceVirtual(52*60*MINUTE);
  advanceTogether(a, forkSave(a,town.restore),5*DAY_MS);
  const end=a.snapshot(), state=divineView(a);
  assert.ok(end.journal.some(e=>e.id===TOWN_AWAKENING));
  for(const power of ["weather","resource","passage","oracle"]) assert.ok(state.powers.includes(power));
  for(const [stage,at] of due){
    const grants=end.journal.filter(e=>[TOWN_AWAKENING,"divine.granted"].includes(e.id)&&(e.payload as {stage:string}).stage===stage);
    assert.equal(grants.length,1,stage);
    assert.ok(grants[0]!.atMs<=at);
    assert.equal(state.stages.filter(s=>s===stage).length,1);
    assert.ok(end.journal.some(e=>e.id===GRANT&&e.atMs===at&&e.payload===stage));
  }
  assert.deepEqual(town.restore(end).snapshot(),end);
  assert.throws(()=>town.restore({...end,journal:end.journal.filter(e=>e.id!==TOWN_AWAKENING)}),/授予|权能/);
});

test("好结局也不能靠原始操作或事件链永久关住宅和学校；合法通行按分钟到期",()=>{
  const town=officialTown(), w=townAfterGoodEnd(town);
  assert.ok(divineView(w).stages.includes("final"));
  assert.ok(!divineView(w).powers.includes("environment"));
  const plan=(effect:Json)=>({op:"chain.create",id:"future",version:1,deadline:90,
    steps:[{kind:"occasion",start:1,end:30,effects:[effect]}]});
  const before=w.snapshot();
  for(const invalid of [pass("room"),pass("school"),{op:"environment",place:"room",closed:true},
    {op:"environment",place:"park",closed:true},{op:"weather",place:"bookstore",weather:"rain"},
    {op:"resource",actor:"lead",key:"cny",delta:-1},{op:"resource",actor:"chinatsu",key:"cny",delta:2},
    plan({type:"resource",actor:"lead",key:"cny",delta:1}),plan({type:"weather",place:"bookstore",value:"rain"}),
    plan({type:"environment",place:"school",closed:true})]){
    assert.throws(()=>directPower(w,"bundle",{operations:[purse(1),invalid]}));
  }
  assert.deepEqual(w.snapshot(),before);
  assert.deepEqual(exactTownIntent("让澪的公寓下雨"),{operations:[{op:"weather.override",place:"room",weather:"rain"}]});
  directPower(w,"bundle",{operations:[purse(1),pass("park")]});
  const resumed=town.restore(w.snapshot());
  const live=()=> (resumed.attribute("life.environment") as Environment).passages?.park;
  advanceTogether(w,resumed,60*MINUTE-1);
  assert.equal(live()?.closed,true);
  advanceTogether(w,resumed,1,7*60*MINUTE);
  assert.equal(live(),undefined);
  assert.deepEqual(town.restore(w.snapshot()).snapshot(),w.snapshot());
});

test("深夜开放公园与赠款分别结算；120 倍等待期间的并发收入不会被覆盖", async()=>{
  const town=officialTown(), w=town.start();
  w.advanceVirtual(5*DAY_MS+8*60*MINUTE);
  const cny=()=>(w.attribute("life.person.lead") as Person).resources.cny!;
  const access=()=>{
    const env=w.attribute("life.environment") as Environment;
    return [open(town.config.life,env,"park",w.nowMs,"lead"),!!route(town.config.life,env,"leisure","park",w.nowMs,"lead")];
  };
  const initial=cny();
  assert.deepEqual(access(),[false,false]);
  directPower(w,"night",{operations:[purse(20),pass("park",false)]});
  assert.equal(cny(),initial+20);
  assert.deepEqual(access(),[true,true]);
  w.setRate("online",120);
  let calls=0;
  const plan=exactTownIntent("给澪 5 元")!;
  const service=new WishService(w,town.config,{acceptExactMatch:true,port:{respond:async()=>{
    w.advanceVirtual(6*MINUTE);
    if(++calls===1) directPower(w,"other",{operations:[purse(7)]});
    return {text:JSON.stringify({kind:"plan",plan})};
  }}},()=>[],exactTownIntent);
  assert.deepEqual(await service.submit("paid","给澪 5 元"),{status:"applied"});
  assert.equal(calls,1);
  assert.equal(cny(),initial+20+7+5);
  assert.equal(w.rate("online"),120);
  directPower(w,"fill",{operations:[purse(1_000_000-cny())]});
  assert.deepEqual(await service.submit("over-cap","给澪 5 元"),{status:"invalid"});
  assert.equal(cny(),1_000_000);
  const delta=(w.attribute("life.environment") as Environment).passages!.park!.until-w.nowMs;
  advanceTogether(w,town.restore(w.snapshot()),delta);
  assert.deepEqual(access(),[false,false]);
});
