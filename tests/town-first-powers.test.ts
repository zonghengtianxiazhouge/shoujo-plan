import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { divineView, directPower, commitPlan } from "../src/divine/runtime.ts";
import { WishService } from "../src/divine/wishes.ts";
import { townPowerFallbacks, TOWN_AWAKENING } from "../src/content/town/power-rules.ts";
import { exactTownIntent } from "../src/content/town/interventions.ts";
import { townStart } from "../src/content/town/simulation.ts";
import { open, route } from "../src/life/places.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Environment, Person } from "../src/life/types.ts";

test("新局四权独立；早期神谕直调不调用模型、不增加世界历史", async () => {
  const d=officialTown(),e=d.start(undefined,true);
  let calls=0;
  const service=new WishService(e,d.config,{port:{respond:async()=>{calls++;return {text:'{"kind":"impossible"}'};}}});
  const before=e.snapshot(), gift={operations:[{op:"gift",actor:"lead",key:"cny",quantity:20}]};
  assert.throws(()=>directPower(e,"gift-early",gift),/尚未解锁/);
  assert.throws(()=>commitPlan(e,"oracle-early","wish",gift,"1".repeat(64)),/尚未觉醒/);
  assert.deepEqual(await service.submit("w-early","请给澪一些钱"),{status:"impossible"});
  assert.equal(calls,0);
  assert.deepEqual(e.snapshot(),before);
  const first=townPowerFallbacks(e.nowMs,true).get("discover-weather")!;
  e.advanceVirtual(first-e.nowMs);
  assert.ok(divineView(e).powers.includes("weather"));
  assert.ok(!divineView(e).powers.includes("oracle"));
  assert.deepEqual(await service.submit("w-still-early","请给澪一些钱"),{status:"impossible"});
  assert.equal(calls,0);
});

test("真实情境与兜底在同一个时钟上，重复事件不多授予；读档后确定性重放",()=>{
  const d=officialTown(),a=d.start(undefined,true);
  a.advanceVirtual(52*60*MINUTE);
  const mid=a.snapshot(), b=d.restore(mid);
  a.advanceVirtual(5*DAY_MS); b.advanceVirtual(5*DAY_MS);
  assert.deepEqual(a.snapshot(),b.snapshot());
  const powers=divineView(a).powers;
  for(const power of ["weather","resource","passage","oracle"]) assert.ok(powers.includes(power),power);
  for (const stage of townPowerFallbacks(townStart.startMs,true).keys()) {
    assert.equal(divineView(a).stages.filter(s=>s===stage).length,1,stage);
  }
  const firsts=a.snapshot().journal.filter(e=>e.id===TOWN_AWAKENING);
  assert.ok(firsts.length>=1,"正常游玩轨迹至少要产生一次早于兜底的真实觉醒");
  for (const e of firsts) {
    const stage=(e.payload as {stage:string}).stage;
    assert.ok(e.atMs<=townPowerFallbacks(townStart.startMs,true).get(stage)!,stage);
  }
  const before=a.snapshot();
  const broken={...before,journal:before.journal.filter(e=>e.id!==TOWN_AWAKENING)};
  assert.throws(()=>d.restore(broken),/权能与阶段授予记录不符/);
});

test("赠予实际到账且不冒充接受，通行真实延长开放并在到期恢复",()=>{
  const d=officialTown(),e=d.start(undefined,true);
  e.advanceVirtual(5*DAY_MS+8*60*MINUTE); // 02:00，公园正常关闭。
  const p=()=>e.attribute("life.person.lead") as Person;
  const env=()=>e.attribute("life.environment") as Environment;
  const {life}=d.config;
  const money=p().resources.cny!;
  directPower(e,"gift-real",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:20}]});
  assert.equal(p().resources.cny,money+20);
  const snapshot=e.snapshot();
  assert.throws(()=>directPower(e,"bundle-rejected",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:20},
    {op:"passage",place:"room",closed:false,durationMinutes:60}]}));
  assert.deepEqual(e.snapshot(),snapshot);
  assert.equal(open(life,env(),"park",e.nowMs,"lead"),false);
  assert.equal(route(life,env(),"leisure","park",e.nowMs,"lead"),null);
  directPower(e,"open-park",{operations:[{op:"passage",place:"park",closed:false,durationMinutes:60}]});
  assert.equal(open(life,env(),"park",e.nowMs,"lead"),true);
  assert.ok(route(life,env(),"leisure","park",e.nowMs,"lead"));
  const loaded=d.restore(e.snapshot());
  e.advanceVirtual(60*MINUTE); loaded.advanceVirtual(60*MINUTE);
  assert.deepEqual(e.snapshot(),loaded.snapshot());
  assert.equal(open(life,env(),"park",e.nowMs,"lead"),false);
});

test("旧正式存档保留原授权和余下调度，不加新界面权能或改写历史",()=>{
  const d=officialTown(),e=d.start();
  e.advanceVirtual(10*60*MINUTE);
  const before=e.snapshot(), restored=d.restore(before);
  assert.deepEqual(restored.snapshot(),before);
  assert.ok(divineView(restored).powers.includes("weather"));
  assert.ok(!divineView(restored).powers.includes("oracle"));
  assert.throws(()=>directPower(restored,"not-in-legacy",{operations:[{op:"passage",place:"park",closed:false,durationMinutes:60}]}),/不使用情境权能/);
});


test("情境权能拒绝旧指令和间接写入，整批回滚；既有权能版仍可读",()=>{
  const d=officialTown(),e=d.start(19,true);
  e.advanceVirtual(6*DAY_MS);
  const before=e.snapshot();
  const grant={op:"gift",actor:"lead",key:"cny",quantity:1};
  const old=[{op:"resource",actor:"lead",key:"cny",delta:-1},{op:"resource",actor:"chinatsu",key:"cny",delta:2},
    {op:"weather",place:"bookstore",weather:"rain"}];
  for(const op of old)assert.throws(()=>directPower(e,"reject",{operations:[grant,op]}),/旧式/);
  for(const effect of [{type:"resource",actor:"lead",key:"cny",delta:-1},{type:"weather",place:"bookstore",value:"rain"}]){
    const plan={op:"chain.create",id:"future",version:1,deadline:90,steps:[{kind:"occasion",start:1,end:30,effects:[effect]}]};
    assert.throws(()=>directPower(e,"reject",{operations:[plan]}),/旧式/);
  }
  assert.deepEqual(e.snapshot(),before);
  assert.deepEqual(exactTownIntent("让澪的公寓下雨"),{operations:[{op:"weather.override",place:"room",weather:"rain"}]});
  const legacy=d.start(19);legacy.advanceVirtual(4*DAY_MS);
  directPower(legacy,"existing",exactTownIntent("给澪 2 元",false)!);
  assert.deepEqual(d.restore(legacy.snapshot()).snapshot(),legacy.snapshot());
});

test("120× 下明确赠款以结算时余额为准，不把等待误报成世界冲突",async()=>{
  const d=officialTown(),e=d.start(undefined,true);
  e.advanceVirtual(5*DAY_MS+8*60*MINUTE);
  e.setRate("online",120);
  const lead=()=>e.attribute("life.person.lead") as Person;
  const before=lead().resources.cny!;
  let calls=0;
  const port={respond:async()=> {
    calls++;
    e.advanceVirtual(6*MINUTE); // 等待 3 秒；世界保持 120×，不中途暂停。
    if(calls===1) directPower(e,"other-gift-first",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:7}]});
    return {text:JSON.stringify({kind:"plan",plan:exactTownIntent("给澪 5 元")})};
  }};
  const service=new WishService(e,d.config,{port,acceptExactMatch:true},()=>[],exactTownIntent);
  assert.deepEqual(await service.submit("high-speed","给澪 5 元"),{status:"applied"});
  assert.equal(calls,1);
  assert.equal(lead().resources.cny,before+7+5);
  assert.equal(e.rate("online"),120);

  // A current inventory-cap failure still rejects, and a different proposal cannot use the exemption.
  directPower(e,"fill",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:1_000_000-lead().resources.cny!}]});
  assert.deepEqual(await service.submit("over-cap","给澪 5 元"),{status:"invalid"});
  assert.equal(lead().resources.cny,1_000_000);
});
