import assert from "node:assert/strict";
import test from "node:test";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { openMioSession } from "../src/app/mio-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { directPower, divineView, outcome } from "../src/divine/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { MARKET, quote } from "../src/life/economy.ts";
import { location, route } from "../src/life/places.ts";
import { sendLifeInput, createLifeRegistry, giftItem, startLifeWorld, storyLifeCommand, freshActor, reconsiderLife } from "../src/life/runtime.ts";
import type { Environment, Person, Stock } from "../src/life/types.ts";
import { MINUTE } from "../src/life/types.ts";
import { crisisIds } from "../src/content/town/stories.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import { calibration, TownSaveError, townEnding, townStart, townStats } from "../src/content/town/simulation.ts";
import { knownBy } from "../src/story/ledger.ts";
import { storyView } from "../src/story/runtime.ts";
import { encodeArchive, readArchive, townArchive } from "../src/player/town-view.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";
import { brokenTownSaves, townAfterGoodEnd, withoutTownEvent } from "./fixtures/town-save-cases.ts";

test("P6 周日正式开局、四份人格和严格分开的前史知情",()=>{
  const def=officialTown(), e=def.start();
  assert.equal(e.nowMs,townStart.startMs);
  assert.equal(new Date(e.nowMs).getUTCDay(),0);
  assert.deepEqual(Object.keys(def.options.cards!),["lead","chinatsu","rina","shiori"]);
  const lead=e.attribute("life.person.lead") as Person;
  assert.deepEqual([lead.place,lead.active[0]?.id,lead.resources.cny],["room","prepare",172]);
  const s=storyView(e), active=Object.keys(s.active);
  assert.ok(crisisIds.every(id=>active.includes(id)));
  assert.ok(crisisIds.every(id=>s.active[id]!.causes.length>0 || s.facts.some(f=>f.chain===id && f.causes.length>0)));
  const tags=(id:string)=>knownBy(s,id,e.nowMs).map(t=>t.tag);
  assert.ok(tags("lead").includes("private-chat-mio"));
  assert.ok(tags("chinatsu").includes("chi-distance-private"));
  assert.ok(!tags("lead").includes("chi-distance-private"));
  assert.ok(!tags("rina").includes("parent-transfer"));
  assert.deepEqual(tags("shiori"),["rumour-heard"]);
  const i=interactionView(e);
  assert.match(i.memories.lead!.find(x=>x.text.includes("收拾烂摊子"))!.text,/千夏/);
  assert.ok(!i.memories.shiori!.some(x=>x.text.includes("前后的说法")||x.text.includes("原想")));
  const older=openMioSession();
  assert.throws(()=>def.restore(older.engine.snapshot()),/正式小镇/);
  older.close();
});

test("步行网络与私人房屋、参考路线、营业时间同源",()=>{
  const {config:{life}}=officialTown();
  const at=townStart.startMs+17*60*MINUTE, env={closed:[]};
  for(const [from,to,m] of [["room","school",15],["room","convenience",5],["room","supermarket",10],["school","commerce",10],
    ["school","river",5],["commerce","leisure",10]] as const) assert.equal(route(life,env,from,to,at,"lead")?.travelMinutes,m);
  assert.equal(route(life,env,"street","room",at,"shiori"),null);
  assert.equal(route(life,env,"street","shiori-home",at,"shiori")?.travelMinutes,8);
  assert.equal(route(life,{closed:["school"]},"classroom","street",at,"lead")?.travelMinutes,14);
  assert.equal(route(life,{closed:["school"]},"street","classroom",at,"lead"),null);
  assert.equal(route(life,env,"room","bookstore",townStart.startMs+6*60*MINUTE,"lead"),null);
  const reachable=Object.keys(life.places).filter(id=>life.edges.some(e=>e.to===id));
  assert.ok(reachable.every(id=>Object.values(life.actions).some(a=>a.place===id || a.facility && life.places[id]!.facilities?.includes(a.facility)) ||
    Object.values(life.economy!.offers).some(o=>o.place===id)));
});

test("同笔交易扣实价、限存货，烹饪不二次扣款；跨月发放一次",()=>{
  const def=officialTown(), e=def.start(83), ec=def.config.life.economy!;
  const stock=e.attribute(MARKET) as Stock;
  assert.equal(quote(ec,stock,"novel",e.nowMs)?.price,35);
  assert.equal(quote(ec,stock,"pudding",e.nowMs)?.price,5);
  assert.equal(quote(ec,stock,"bento",e.nowMs+14*60*MINUTE)?.price,10);
  assert.equal(quote(ec,stock,"bento",e.nowMs+18*60*MINUTE),null);
  e.advanceVirtual(4*DAY_MS);
  directPower(e,"amount",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:220}]});
  e.advanceVirtual(28*DAY_MS);
  assert.ok(!e.ended);
  const log=e.historyTail(e.historySize).filter(x=>x.kind==="note"&&x.payload&&typeof x.payload==="object"&&!Array.isArray(x.payload));
  for(const sale of log.filter(x=>x.id==="life.stock" && (x.payload as {source?:string}).source==="sale")){
    const p=sale.payload as {id:string;price:number};
    const entryIndex=log.indexOf(sale);
    const debit=log[entryIndex+1]!.payload as Record<string,unknown>;
    const gain=log[entryIndex+2]!.payload as Record<string,unknown>;
    assert.deepEqual([debit.resource,debit.delta,debit.source],["cny",-p.price,"purchase:"+p.id]);
    assert.equal(gain.resource,ec.offers[p.id]!.item);
    assert.equal(gain.delta,ec.offers[p.id]!.pack?.count??1);
  }
  const lead=e.attribute("life.person.lead") as Person;
  const notes=log.filter(x=>x.id==="life.resource" && (x.payload as {actor?:string}).actor==="lead").map(x=>x.payload as Record<string,unknown>);
  assert.equal(notes.filter(x=>x.source==="monthly-allowance"&&x.delta===1000).length,1);
  assert.equal(notes.filter(x=>x.resource==="cny").reduce((a,x)=>a+Number(x.delta),172),lead.resources.cny);
  assert.ok(notes.some(x=>x.source==="cook:phase-1"&&x.resource==="packed-meal"&&x.delta===1));
  assert.ok(!notes.some(x=>String(x.source).startsWith("cook:")&&x.resource==="cny"));
  assert.ok(notes.some(x=>x.source==="store:room") && notes.some(x=>x.source==="retrieve:room"));
  assert.ok((e.attribute("life.person.chinatsu") as Person).nextRun>0);
});

test("正式权能逐步开放，交流、日记、许愿只操作同一个正式档",async()=>{
  const def=officialTown(), e=def.start(), s=bindMioSession(e,def);
  try {
    assert.deepEqual(divineView(e).stages,["initial"]);
    const before=e.snapshot();
    assert.throws(()=>directPower(e,"too-early",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:60}]}),/未解锁/);
    assert.deepEqual(e.snapshot(),before);
    await s.say("你好，我想分享一点事。");
    await s.advance(3*DAY_MS);
    const initial=(e.attribute("life.person.lead") as Person).resources.cny!;
    const wish=await s.submit("town-gift","给澪 60 元");
    assert.equal(wish.status,"applied");
    assert.equal((e.attribute("life.person.lead") as Person).resources.cny,initial+60);
    assert.equal((await s.submit("town-gift","给澪 60 元")).status,"applied");
    assert.equal((e.attribute("life.person.lead") as Person).resources.cny,initial+60);
    assert.ok(divineView(e).stages.includes("discover-gift") && !divineView(e).stages.includes("final"));
    const i=interactionView(e);
    assert.ok(Object.values(i.pages).some(p=>p.actor==="lead"&&p.result?.mode==="mock"));
    assert.ok(Object.values(i.turns).some(t=>t.actor==="lead"&&t.input==="你好，我想分享一点事。"));
    const again=def.restore(readManualSave(writeManualSave(e.snapshot())));
    assert.deepEqual(again.snapshot(),e.snapshot());
  } finally { s.close(); }
});

test("持续缺粮和缺少去处时，中途读档和连续推进一致，坏结局停表且保留只读档案",()=>{
  const def=officialTown(), e=def.start(19);
  const save=e.snapshot();
  // A control, not a natural forecast: sustained closures remove places to
  // rest and replenish. Leave school open so actual social pressure counts.
  for(const place of ["supermarket","convenience","bakery","cafe","park","library","room"])
    sendLifeInput(e,{type:"environment",place,closed:true});
  e.advanceVirtual(8*DAY_MS);
  const loaded=def.restore(readManualSave(writeManualSave(e.snapshot())));
  e.advanceVirtual(22*DAY_MS);
  loaded.advanceVirtual(22*DAY_MS);
  assert.deepEqual(loaded.snapshot(),e.snapshot());
  const result=townEnding(e);
  assert.equal(result?.kind,"bad");
  const reviews=e.historyBetween(townStart.startMs,e.nowMs,new Set(["town.review"])).filter(row=>row.kind==="event");
  assert.equal(townStats(e).reviewed,reviews.length);
  assert.equal(reviews.at(-1)?.atMs,result!.at);
  assert.equal(reviews.length,1+Math.floor((result!.at-reviews[0]!.atMs)/DAY_MS));
  assert.equal(result!.at%DAY_MS,calibration.reviewMinute*MINUTE);
  assert.ok(!e.snapshot().world.events.some(event=>event.id==="town.review"));
  assert.ok(result!.causeIds.length>=3);
  assert.equal(e.ended,true);
  const boundary=e.nowMs;
  e.advanceVirtual(90*DAY_MS);
  assert.equal(e.nowMs,boundary);
  const archive=encodeArchive(townArchive(e)!);
  assert.equal(readArchive(archive).endedAtMs,boundary);
  assert.throws(()=>readManualSave(archive));
  assert.equal(def.restore(e.snapshot()).ended,true);
  const playing=def.restore(save);
  playing.advanceVirtual(DAY_MS);
  assert.equal(playing.nowMs,save.world.nowMs+DAY_MS);
  assert.equal(townEnding(playing),null);
});

test("正式小镇恢复当场拒绝缺少下一次危机结算或每日记录不是对象的文件",()=>{
  const town=officialTown(), world=town.start(19);
  world.setPaused(true);
  const before=world.snapshot();
  for(const {snapshot,message} of brokenTownSaves(before)) {
    assert.throws(()=>town.restore(readManualSave(writeManualSave(snapshot))),{constructor:TownSaveError,message});
  }
  assert.deepEqual(world.snapshot(),before);
});

test("检查正式小镇必需的未来事件及已结算记录，不改写时间线",()=>{
  const town=officialTown(), world=town.start(19);
  const initial=world.snapshot();
  for(const [id,message] of [["town.rain",/天气更新/],["life.delivery",/商店补货/],["divine.grant",/神权解锁/]] as const)
    assert.throws(()=>town.restore(withoutTownEvent(initial,id)),message);
  const wrongTime={...initial,world:{...initial.world,events:initial.world.events.map(event=>
    event.id==="town.review"?{...event,atMs:event.atMs+DAY_MS}:event)}};
  assert.throws(()=>town.restore(wrongTime),/每日危机结算的定时事件/);
  world.advanceVirtual(DAY_MS);
  const progressed=world.snapshot();
  assert.throws(()=>town.restore({...progressed,journal:progressed.journal.filter(e=>e.id!=="town.review")}),/结算次数/);
});

test("好结局不是停表：读回后继续每日危机结算，缺结算事件则拒绝",()=>{
  const town=officialTown(), world=townAfterGoodEnd(town);
  const snapshot=world.snapshot(), reviewed=townStats(world).reviewed;
  assert.throws(()=>town.restore(withoutTownEvent(snapshot,"town.review")),/缺少下次每日危机结算/);
  const loaded=town.restore(readManualSave(writeManualSave(snapshot)));
  assert.equal(loaded.ended,false);
  loaded.advanceVirtual(DAY_MS);
  world.advanceVirtual(DAY_MS);
  assert.equal(townStats(loaded).reviewed,reviewed+1);
  assert.deepEqual(loaded.snapshot(),world.snapshot());
});

test("合法邀约不是传送或立刻履约",()=>{
  const def=officialTown(), e=def.start(19);
  e.advanceVirtual(6*DAY_MS);
  directPower(e,"help",supportPlan("teacher",e.nowMs,"help"));
  assert.equal(outcome(e,"help"),"pending");
  assert.ok(!storyView(e).facts.some(f=>f.tag==="teacher-listened"));
  e.advanceVirtual(4*DAY_MS);
  const s=storyView(e);
  const facts=s.facts.filter(f=>f.chain==="divine.help");
  const arrive=facts.find(f=>f.tag==="appointment-started"), done=facts.find(f=>f.tag==="divine-activity-completed");
  if(outcome(e,"help")==="fulfilled"){
    assert.ok(arrive && done && done.at-arrive.at>=24*MINUTE);
    assert.ok(s.facts.some(f=>f.tag==="teacher-listened" && f.at>=arrive.at));
  }else {
    assert.equal(outcome(e,"help"),"failed");
    assert.ok(facts.some(f=>["divine-activity-missed","divine-offer-declined"].includes(f.tag)));
    assert.ok(!s.facts.some(f=>f.tag==="teacher-listened"));
  }
});

test("同处赠送转移真物品，不重复赠送",()=>{
  const {config:{life}}=officialTown();
  life.actors.lead!.place=life.actors.shiori!.place="library";
  life.actors.shiori!.resources.novel=1;
  const registry=createLifeRegistry(life);
  registry.registerBehavior({id:"test.give",run(ctx){giftItem(life,ctx,"shiori","lead","novel");}});
  const e=startLifeWorld(registry,{...townStart,startMs:Date.UTC(2026,11,6,12)});
  e.runBehavior("test.give",null);
  e.runBehavior("test.give",null);
  assert.equal((e.attribute("life.person.lead") as Person).resources.novel,1);
  assert.equal((e.attribute("life.person.shiori") as Person).resources.novel,0);
  assert.equal(e.historyTail(20).filter(x=>x.id==="life.resource" &&
    (x.payload as {source:string}).source==="gift:shiori:lead").length,2);
});

test("同刻过期先于机会和赠送；失败的试算不发过期回执，唤醒只扣一次",()=>{
  const {config:{life}}=officialTown(),item="packed-meal";
  life.actors.lead!.place=life.actors.shiori!.place="library";
  life.opportunities.consume={label:"用餐",bonus:0,resource:{[item]:-1}};
  const registry=createLifeRegistry(life);
  registry.registerBehavior({id:"test.expiry",run(ctx){
    const p=ctx.getAttribute("life.person.shiori") as Person;
    p.resources[item]=1;p.supplies!.held[item]=[{units:1,until:ctx.nowMs}];
    ctx.setAttribute("life.person.shiori",p as unknown as import("../src/core/json.ts").Json);
    assert.equal(freshActor(ctx,"shiori").resources[item],0);
    assert.equal(giftItem(life,ctx,"shiori","lead",item),false);
    storyLifeCommand(life,ctx,{type:"opportunity",actor:"shiori",id:"consume"});
    assert.equal((ctx.getAttribute("life.person.shiori") as Person).opportunities.includes("consume"),false);
    reconsiderLife(ctx,"shiori","pending-expiry");
  }});
  const e=startLifeWorld(registry,{...townStart,startMs:Date.UTC(2026,11,6,12)});
  e.runBehavior("test.expiry",null);
  e.advanceVirtual(0);
  assert.equal((e.attribute("life.person.shiori") as Person).resources[item],0);
  assert.equal(e.historyTail(100).filter(x=>x.id==="life.resource"&&
    (x.payload as {source:string}).source==="expired").length,1);
});

test("自然雨必须恰有一个雨停事件；本地人工天气不拥有也不取消这个事件",()=>{
  const town=officialTown();
  const rainyMorning=()=>{
    for(let seed=1;seed<=32;seed++){
      const e=town.start(seed);
      e.advanceVirtual(Date.UTC(2026,11,7,10)-e.nowMs);
      if((e.attribute("life.environment") as Environment).weather?.residential==="rain")return e;
    }
    return assert.fail("虚构周一需要自然降雨");
  };
  const e=rainyMorning(),place=location(e.attribute("life.person.lead") as Person);
  assert.ok(place);
  directPower(e,"dry-here",{operations:[{op:"weather.override",place,weather:"clear"}]});
  const snapshot=e.snapshot();
  const stops=snapshot.world.events.filter(x=>x.id==="town.rain"&&x.payload==="clear");
  assert.equal(stops.length,1);
  const missing={...snapshot,world:{...snapshot.world,events:snapshot.world.events.filter(x=>x.id!=="town.rain"||x.payload!=="clear")}};
  assert.throws(()=>town.restore(missing),/自然降雨与雨停/);
  const dry=e.snapshot();
  (dry.world.attributes["life.environment"] as Environment).weather={};
  assert.throws(()=>town.restore(dry),/自然降雨与雨停/);
  const split=e.snapshot();
  (split.world.attributes["life.environment"] as Environment).weather={residential:"rain"};
  assert.throws(()=>town.restore(split),/自然降雨与雨停/);
  const next=town.restore(snapshot);
  directPower(next,"wet-here",{operations:[{op:"weather.override",place,weather:"rain"}]});
  next.advanceVirtual(stops[0]!.atMs-next.nowMs);
  const cleared=town.restore(next.snapshot()).attribute("life.environment") as Environment;
  assert.equal(cleared.weather?.residential,undefined);
  assert.equal(cleared.weather?.school,undefined);
  assert.equal(cleared.weatherOverrides?.[place],"rain");
});

test("天然降雨和放晴仅在天气有实际变化时通知环境订阅者",()=>{
  const rain=officialTown().registry.event("town.rain");
  const env={weather:{}},signals:unknown[]=[];
  const ctx:import("../src/core/registry.ts").SimulationContext={
    nowMs:townStart.startMs,journalCursor:0,random:()=>0,
    getAttribute:id=>id==="life.environment"?env:id==="story.watch"?{environment:["watch"]}:{schoolEdition:true},
    setAttribute(){},scheduleAt(_at,id,data){if(id==="story.signal")signals.push(data);return 1;},
    cancelEvent(){},note(){},historyBetween:()=>[]
  };
  rain.handle(ctx,null);rain.handle(ctx,null);
  assert.deepEqual(signals,[{keys:["environment"],cause:null}]);
  rain.handle(ctx,"clear");rain.handle(ctx,"clear");
  assert.equal(signals.length,2);
});
