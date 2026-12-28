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
import { SimulationEngine } from "../src/core/engine.ts";
import { advanceTogether, forkSave, rejectAtomic, rejectEdits } from "./fixtures/world-contract.ts";
import { readRuntimeCache, writeRuntimeCache } from "../src/storage/schemas.ts";

test("正式开局周日：身份、四份人格、前史知情范围与危机来源读档后都一致",()=>{
  const def=officialTown(), e=forkSave(def.start(),def.restore);
  assert.equal(e.nowMs,townStart.startMs);
  assert.equal(new Date(e.nowMs).getUTCDay(),0);
  assert.deepEqual(Object.keys(def.options.cards!),["lead","chinatsu","rina","shiori"]);
  const lead=e.attribute("life.person.lead") as Person;
  assert.deepEqual([lead.place,lead.active[0]?.id,lead.resources.cny],["room","prepare",172]);
  const s=storyView(e);
  for (const id of crisisIds) {
    assert.ok(s.active[id],id);
    assert.ok(s.active[id]!.causes.length || s.facts.some(f=>f.chain===id && f.causes.length>0),id);
  }
  const known = (actor:string)=>knownBy(s,actor,e.nowMs).map(t=>t.tag);
  for (const [actor,tag,allowed] of [
    ["lead","private-chat-mio",true],["chinatsu","chi-distance-private",true],
    ["lead","chi-distance-private",false],["rina","parent-transfer",false]
  ] as const) assert.equal(known(actor).includes(tag),allowed);
  assert.deepEqual(known("shiori"),["rumour-heard"]);
  const i=interactionView(e);
  assert.match(i.memories.lead!.find(x=>x.text.includes("收拾烂摊子"))!.text,/千夏/);
  assert.ok(!i.memories.shiori!.some(x=>x.text.includes("前后的说法")||x.text.includes("原想")));
  const lab=openMioSession();
  try { assert.throws(()=>def.restore(lab.engine.snapshot()),/正式小镇/); }
  finally { lab.close(); }
});

test("由玩家、方向、封闭范围和到达时刻共同决定能否步行到达",()=>{
  const {config:{life}} = officialTown();
  const start = townStart.startMs;
  for (const [from,to,actor,closed,hour,minutes] of [
    ["room","school","lead",false,17,15], ["room","convenience","lead",false,17,5],
    ["room","supermarket","lead",false,17,10], ["school","commerce","lead",false,17,10],
    ["school","river","lead",false,17,5], ["commerce","leisure","lead",false,17,10],
    ["street","room","shiori",false,17,null], ["street","shiori-home","shiori",false,17,8],
    ["classroom","street","lead",true,17,14], ["street","classroom","lead",true,17,null],
    ["room","bookstore","lead",false,6,null]
  ] as const) {
    const path = route(life,{closed:closed?["school"]:[]},from,to,start+hour*60*MINUTE,actor);
    if (minutes===null) assert.equal(path,null);
    else assert.equal(path?.travelMinutes,minutes,from+" → "+to);
  }
  const reachable=Object.keys(life.places).filter(id=>life.edges.some(e=>e.to===id));
  assert.ok(reachable.every(id=>Object.values(life.actions).some(a=>a.place===id || a.facility && life.places[id]!.facilities?.includes(a.facility)) ||
    Object.values(life.economy!.offers).some(o=>o.place===id)));
});

test("按库存逐笔核账：报价、扣钱和入袋一致；跨月只发一次，做饭只消耗材料",()=>{
  const def=officialTown(), e=def.start(83), ec=def.config.life.economy!;
  const stock=e.attribute(MARKET) as Stock;
  assert.equal(quote(ec,stock,"novel",e.nowMs)?.price,35);
  assert.equal(quote(ec,stock,"pudding",e.nowMs)?.price,5);
  assert.equal(quote(ec,stock,"bento",e.nowMs+14*60*MINUTE)?.price,10);
  assert.equal(quote(ec,stock,"bento",e.nowMs+18*60*MINUTE),null);
  e.advanceVirtual(4*DAY_MS);
  directPower(e,"amount",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:220}]});
  const seenSales:string[]=[];
  e.advanceVirtual(28*DAY_MS);
  assert.ok(!e.ended);
  const log=e.historyTail(e.historySize).filter(x=>x.kind==="note"&&x.payload&&typeof x.payload==="object"&&!Array.isArray(x.payload));
  for(const sale of log.filter(x=>x.id==="life.stock" && (x.payload as {source?:string}).source==="sale")){
    const p=sale.payload as {id:string;price:number};
    seenSales.push(p.id);
    const entryIndex=log.indexOf(sale);
    const debit=log[entryIndex+1]!.payload as Record<string,unknown>;
    const gain=log[entryIndex+2]!.payload as Record<string,unknown>;
    assert.deepEqual([debit.resource,debit.delta,debit.source],["cny",-p.price,"purchase:"+p.id]);
    assert.equal(gain.resource,ec.offers[p.id]!.item);
    assert.equal(gain.delta,ec.offers[p.id]!.pack?.count??1);
  }
  assert.ok(seenSales.length>0);
  const lead=e.attribute("life.person.lead") as Person;
  const notes=log.filter(x=>x.id==="life.resource" && (x.payload as {actor?:string}).actor==="lead").map(x=>x.payload as Record<string,unknown>);
  assert.equal(notes.filter(x=>x.source==="monthly-allowance"&&x.delta===1000).length,1);
  assert.equal(notes.filter(x=>x.resource==="cny").reduce((a,x)=>a+Number(x.delta),172),lead.resources.cny);
  assert.ok(notes.some(x=>x.source==="cook:phase-1"&&x.resource==="packed-meal"&&x.delta===1));
  assert.ok(!notes.some(x=>String(x.source).startsWith("cook:")&&x.resource==="cny"));
  assert.ok(notes.some(x=>x.source==="store:room") && notes.some(x=>x.source==="retrieve:room"));
  assert.ok((e.attribute("life.person.chinatsu") as Person).nextRun>0);
});

test("正式档交流和日记解锁后可许愿，重复提交同一愿望不重复结算",async()=>{
  const def=officialTown(), e=def.start(), s=bindMioSession(e,def);
  try {
    assert.deepEqual(divineView(e).stages,["initial"]);
    rejectAtomic(e,()=>directPower(e,"too-early",{operations:[{op:"gift",actor:"lead",key:"cny",quantity:60}]}),/未解锁/);
    await s.say("你好，我想分享一点事。");
    await s.advance(3*DAY_MS);
    const balance=()=>(e.attribute("life.person.lead") as Person).resources.cny!;
    const initial=balance();
    for(let attempt=0;attempt<2;attempt++) {
      assert.equal((await s.submit("town-gift","给澪 60 元")).status,"applied");
      assert.equal(balance(),initial+60);
    }
    assert.ok(divineView(e).stages.includes("discover-gift") && !divineView(e).stages.includes("final"));
    const i=interactionView(e);
    assert.ok(Object.values(i.pages).some(p=>p.actor==="lead"&&p.result?.mode==="mock"));
    assert.ok(Object.values(i.turns).some(t=>t.actor==="lead"&&t.input==="你好，我想分享一点事。"));
    const copy=forkSave(e,def.restore);
    assert.deepEqual(divineView(copy),divineView(e));
  } finally { s.close(); }
});

test("封闭补给与休息点的对照局：坏结局停止推进，档案只读，原开局仍可继续",()=>{
  const def=officialTown(), e=def.start(19);
  const save=e.snapshot();
  // A control, not a natural forecast: sustained closures remove places to
  // rest and replenish. Leave school open so actual social pressure counts.
  for(const place of ["supermarket","convenience","bakery","cafe","park","library","room"])
    sendLifeInput(e,{type:"environment",place,closed:true});
  e.advanceVirtual(8*DAY_MS);
  const loaded=forkSave(e,def.restore);
  advanceTogether(e,loaded,22*DAY_MS);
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

test("正式进度和手动档恢复前都要验证下一次结算、天气、补货、权能和历史",()=>{
  const town=officialTown(),world=town.start(19);
  world.setPaused(true);
  const before=world.snapshot();
  const loaders=[
    (snapshot:typeof before)=>town.restore(readManualSave(writeManualSave(snapshot))),
    (snapshot:typeof before)=>town.restore(readRuntimeCache(writeRuntimeCache({snapshot,checkpointWallMs:0}),true).snapshot)
  ];
  for (const load of loaders) {
    assert.deepEqual(load(before).snapshot(),before);
    for (const {snapshot,message} of brokenTownSaves(before))
      assert.throws(()=>load(snapshot),{constructor:TownSaveError,message});
    for (const [id,reason] of [["town.rain",/天气更新/],["life.delivery",/商店补货/],["divine.grant",/神权解锁/]] as const)
      assert.throws(()=>load(withoutTownEvent(before,id)),reason);
    rejectEdits(before,load,{
      "危机结算挪到明天": s=>{
        const review=s.world.events.find(event=>event.id==="town.review")!;
        Object.assign(review,{atMs:review.atMs+DAY_MS});
      }
    },/每日危机结算的定时事件/);
  }
  assert.deepEqual(world.snapshot(),before);
  world.setPaused(false);
  world.advanceVirtual(DAY_MS);
  const progressed=world.snapshot();
  for (const load of loaders)
    assert.throws(()=>load({...progressed,journal:progressed.journal.filter(e=>e.id!=="town.review")}),/结算次数/);
});

test("好结局与坏结局相反：读回后照常运行，每日结算仍是必需项",()=>{
  const town=officialTown(), world=townAfterGoodEnd(town);
  const snapshot=world.snapshot(), reviewed=townStats(world).reviewed;
  assert.throws(()=>town.restore(withoutTownEvent(snapshot,"town.review")),/缺少下次每日危机结算/);
  const loaded=forkSave(world,town.restore);
  assert.equal(loaded.ended,false);
  advanceTogether(world,loaded,DAY_MS-1,1);
  assert.equal(townStats(loaded).reviewed,reviewed+1);
});

test("援助约定要经过到场和真实时长，错过或拒绝不能留下履约记录",()=>{
  const def=officialTown(), e=def.start(19);
  e.advanceVirtual(6*DAY_MS);
  directPower(e,"help",supportPlan("teacher",e.nowMs,"help"));
  assert.equal(outcome(e,"help"),"pending");
  assert.ok(!storyView(e).facts.some(f=>f.tag==="teacher-listened"));
  const copy=forkSave(e,def.restore);
  e.advanceVirtual(4*DAY_MS);
  copy.advanceVirtual(DAY_MS);
  copy.advanceVirtual(3*DAY_MS);
  assert.deepEqual(copy.snapshot(),e.snapshot());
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

test("同地赠送消耗真实库存，重读后第二次送不出同一本书",()=>{
  const {config:{life}}=officialTown();
  life.actors.lead!.place=life.actors.shiori!.place="library";
  life.actors.shiori!.resources.novel=1;
  const registry=createLifeRegistry(life);
  registry.registerBehavior({id:"test.give",run(ctx){giftItem(life,ctx,"shiori","lead","novel");}});
  const e=startLifeWorld(registry,{...townStart,startMs:Date.UTC(2026,11,6,12)});
  e.runBehavior("test.give",null);
  const copy=forkSave(e,s=>new SimulationEngine(registry,s));
  copy.runBehavior("test.give",null);
  assert.equal((copy.attribute("life.person.lead") as Person).resources.novel,1);
  assert.equal((copy.attribute("life.person.shiori") as Person).resources.novel,0);
  assert.equal(copy.historyTail(20).filter(x=>x.id==="life.resource" &&
    (x.payload as {source:string}).source==="gift:shiori:lead").length,2);
});

test("同刻过期先于机会和赠送；试算不产生回执，实际唤醒只扣一次",()=>{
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
  const before=e.snapshot();
  e.inspectBehavior("test.expiry",null);
  assert.deepEqual(e.snapshot(),before);
  e.runBehavior("test.expiry",null);
  e.advanceVirtual(0);
  e.advanceVirtual(0);
  assert.equal((e.attribute("life.person.shiori") as Person).resources[item],0);
  assert.equal(e.historyTail(100).filter(x=>x.id==="life.resource"&&
    (x.payload as {source:string}).source==="expired").length,1);
});

test("人工天气不取得自然雨的所有权；缺少停止事件或局部篡改都不能读回",()=>{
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
  rejectEdits(snapshot,town.restore,{
    "漏掉停止": s=>{s.world.events.splice(s.world.events.findIndex(x=>x.id==="town.rain"&&x.payload==="clear"),1);},
    "清空自然天气": s=>{(s.world.attributes["life.environment"] as Environment).weather={};},
    "不完整的雨区": s=>{(s.world.attributes["life.environment"] as Environment).weather={residential:"rain"};}
  },/自然降雨与雨停/);
  const next=forkSave(e,town.restore);
  directPower(next,"wet-here",{operations:[{op:"weather.override",place,weather:"rain"}]});
  next.advanceVirtual(stops[0]!.atMs-next.nowMs);
  const cleared=town.restore(next.snapshot()).attribute("life.environment") as Environment;
  assert.equal(cleared.weather?.residential,undefined);
  assert.equal(cleared.weather?.school,undefined);
  assert.equal(cleared.weatherOverrides?.[place],"rain");
});

test("重复降雨和重复放晴没有额外环境信号；在每一刻检查通知数量",()=>{
  const rain=officialTown().registry.event("town.rain");
  const env={weather:{}},signals:unknown[]=[];
  const ctx:import("../src/core/registry.ts").SimulationContext={
    nowMs:townStart.startMs,journalCursor:0,random:()=>0,
    getAttribute:id=>id==="life.environment"?env:id==="story.watch"?{environment:["watch"]}:{schoolEdition:true},
    setAttribute(){},scheduleAt(_at,id,data){if(id==="story.signal")signals.push(data);return 1;},
    cancelEvent(){},note(){},historyBetween:()=>[]
  };
  for(const [weather,count] of [[null,1],[null,1],["clear",2],["clear",2]] as const) {
    rain.handle(ctx,weather);
    assert.equal(signals.length,count);
    assert.deepEqual(signals.at(-1),{keys:["environment"],cause:null});
  }
});
