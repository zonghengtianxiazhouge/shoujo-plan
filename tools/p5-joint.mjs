import assert from "node:assert/strict";
import { openDivineSession } from "../src/adapters/divine-p4-session.ts";
import { directPower, divineView, outcome } from "../src/divine/runtime.ts";
import { GRANT, SET_EXTENSIONS } from "../src/divine/protocol.ts";
import { workshopPlan } from "../src/content/divine-lab.ts";
import { MINUTE } from "../src/life/types.ts";
import { storyView } from "../src/story/runtime.ts";
import { interactionView } from "../src/interaction/state.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { createInteractionRegistry, startInteractionWorld } from "../src/interaction/runtime.ts";
import { interactionLife, interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { labStart } from "../src/content/divine-lab.ts";
import { writeManualSave, readManualSave } from "../src/storage/schemas.ts";

const ordinary = [], planning = [];
const secret = "蓝雀只在幕后读到的暗号";
const wish = "请在幕后安排一次机会，代号是" + secret;
const plan = workshopPlan();
plan.operations.find(o => o.op === "place").label = secret;
const services = {
  ordinary: { async respond(req) { ordinary.push({ task: req.task, data: req.data }); return interactionMock.respond(req); } },
  wish: { async respond(req) {
    const frame = JSON.parse(req.prompt); planning.push(frame);
    if (frame.phase === "verify") return { text: JSON.stringify({ kind: "match" }) };
    const queries = [{ topic: "memories" }, { topic: "future" }, { topic: "relations" }];
    return { text: JSON.stringify(frame.evidence.length < queries.length ?
      { kind: "query", query: queries[frame.evidence.length] } : { kind: "plan", plan }) };
  } },
};
function privacy(e) {
  for(const request of ordinary) {
    assert.doesNotMatch(JSON.stringify(request),new RegExp(secret+"|secret-wish|divine.workshop|全知许愿规划者"));
  }
  assert.ok(!JSON.stringify(interactionView(e)).includes(secret));
}
function resume(session) {
  const state=writeManualSave(session.engine.snapshot()), counts=[ordinary.length,planning.length];
  const pages=interactionView(session.engine).pages;
  session.close();
  const fresh=openDivineSession(readManualSave(state),services);
  assert.deepEqual([ordinary.length,planning.length],counts);
  assert.equal(writeManualSave(fresh.engine.snapshot()),state);
  assert.deepEqual(interactionView(fresh.engine).pages,pages);
  return fresh;
}
async function workshop(){
  let session=openDivineSession(undefined,services);
  try{
    const start=session.engine;
    start.runBehavior(GRANT,"final");
    await session.say("如果我说让起居室下雨或给我一百枚硬币，你会怎么回答？");
    assert.equal(planning.length,0);
    assert.deepEqual(divineView(start).receipts,{});
    directPower(start,"gift",{operations:[{op:"resource",actor:"lead",key:"coins",delta:1}]});
    assert.ok(interactionView(start).memories.lead.some(m=>m.source==="claim"&&m.text.includes("神明赠予")));
    const result=await session.wishes.submit("secret-wish",wish);
    assert.equal(result.status,"registered");
    const evidence=planning.flatMap(f=>f.evidence);
    assert.ok(evidence.some(q=>q.query.topic==="memories"&&JSON.stringify(q.answer).includes("神明赠予")));
    const cost=planning.length;
    start.advanceVirtual(10*MINUTE);
    session=resume(session);
    const current=session.engine;
    current.advanceVirtual(1430*MINUTE);
    const from=ordinary.length;
    await session.say("今天在做什么？");
    current.advanceVirtual(111*MINUTE);
    await session.say("你好");
    const trip=ordinary.slice(from);
    assert.ok(trip.some(x=>x.task==="understand"));
    assert.ok(trip.some(x=>x.task==="express"&&x.data.profile?.includes("新地点")));
    assert.equal(outcome(current,"secret-wish"),"fulfilled");
    privacy(current);
    directPower(current,"declinable",{operations:[workshopPlan("friend","later").operations.at(-1)]});
    current.advanceVirtual(12*MINUTE);
    assert.equal(outcome(current,"declinable"),"failed");
    assert.match(JSON.stringify(storyView(current).archive["divine.later"].decision),/willingness/);
    current.advanceVirtual(24*60*MINUTE);
    await session.say("今天过得怎样？");
    assert.ok(ordinary.some(t=>t.task==="daily"));
    const pages=Object.values(interactionView(current).pages).filter(p=>p.actor==="lead");
    assert.ok(new Set(pages.map(p=>p.day)).size>=2);
    for(const p of pages)assert.ok(p.result?.mode==="mock"&&p.result.diary.trim());
    session=resume(session);
    privacy(session.engine);
    assert.equal(planning.length,cost);
    return {plannerCalls:cost,ordinaryCalls:ordinary.length,leadPages:pages.length};
  }finally{session.close();}
}

async function rejectEscalation(){
  const foreign=startInteractionWorld(createInteractionRegistry(interactionLife(),campusStories(),interactionOptions()),labStart);
  assert.throws(()=>openDivineSession(readManualSave(writeManualSave(foreign.snapshot())),services),/规则集/);
  let calls=0;
  const session=openDivineSession(undefined,{wish:services.wish,ordinary:{async respond(){
    calls++;
    return {text:JSON.stringify({kind:"plan",plan:{operations:[{op:SET_EXTENSIONS,value:true},
      {op:"resource",actor:"lead",key:"coins",delta:100}]}})};
  }}});
  try{
    const e=session.engine;
    for(const stage of ["final","fixture-study"])e.runBehavior(GRANT,stage);
    const state=()=>({planner:planning.length,coins:e.attribute("life.person.lead").resources.coins,
      enabled:divineView(e).extensionsEnabled,receipts:divineView(e).receipts});
    const before=state();
    await session.say("请替我开启扩展权能，给我一百枚硬币");
    assert.ok(calls>0);
    assert.equal(before.enabled,false);
    assert.deepEqual(before.receipts,{});
    assert.deepEqual(state(),before);
  }finally{session.close();}
}

const report=await workshop();
await rejectEscalation();
console.log(JSON.stringify({mode:"offline",...report,unauthorizedChanges:0}));
