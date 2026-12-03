import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { bindMioSession } from "../src/app/mio-session.ts";
import { supportPlan } from "../src/content/town/interventions.ts";
import { officialTown } from "../src/app/town-session.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { DAY_MS } from "../src/core/clock.ts";
import type { Json } from "../src/core/json.ts";
import { directPower, divineView, outcome } from "../src/divine/runtime.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN, interactionView, WORK } from "../src/interaction/state.ts";
import { speakerFrame } from "../src/interaction/speaker-knowledge.ts";
import { packet } from "../src/interaction/work.ts";
import { MINUTE } from "../src/life/types.ts";
import type { Person } from "../src/life/types.ts";
import { mockSettings, requestFor } from "../src/model/tasks.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { knownBy } from "../src/story/ledger.ts";
import { storyView } from "../src/story/runtime.ts";
import { readManualSave, writeManualSave } from "../src/storage/schemas.ts";

const operation = (...operations: Json[])=>({operations});
const opts = {defaults:mockSettings};
const fixture = ()=>officialTown();
function readRequest(def:ReturnType<typeof fixture>, s:ReturnType<typeof interactionView>, job:string, engine?: ReturnType<ReturnType<typeof fixture>["start"]>) {
  return requestFor(opts,packet(s,def.options,s.jobs[job]!,engine));
}

test("正式小镇：只把亲见或通知的后果传给写日记的角色，不读幕后来源、天气值或账目",()=>{
  const t=fixture(),e=t.start();
  e.advanceVirtual(4260*MINUTE);
  const cash=(e.attribute("life.person.lead") as Person).resources.cny!;
  directPower(e,"here",operation({op:"weather",place:"room",weather:"rain"}));
  directPower(e,"remote",operation({op:"weather",place:"bookstore",weather:"clear"}));
  directPower(e,"money",operation({op:"resource",actor:"lead",key:"cny",delta:37}));
  assert.equal((e.attribute("life.person.lead") as Person).resources.cny,cash+37);
  assert.deepEqual(knownBy(storyView(e),"lead",e.nowMs).slice(-2).map(o=>[o.tag,o.channel]),
    [["divine-weather","witnessed"],["divine-resource","notified"]]);
  assert.equal(knownBy(storyView(e),"shiori",e.nowMs).filter(o=>o.tag.startsWith("divine-")).length,0);
  assert.equal(storyView(e).facts.filter(f=>f.kind==="intervention").length,3);
  assert.equal(Object.keys(divineView(e).receipts).length,3);
  const day=Math.floor(e.nowMs/DAY_MS);
  e.advanceVirtual((day+1)*DAY_MS-e.nowMs);
  const state=interactionView(e),j="d-lead-"+day;
  const request=readRequest(t,state,j,e);
  const rows=request.data.evidence as {ref:string;text:string}[];
  assert.ok(rows.some(r=>r.text.includes("目击：注意到这里的天气")));
  assert.ok(rows.some(r=>r.text.includes("收到通知：自己的钱或物品有变动")));
  assert.ok(!rows.some(r=>/神明|37 元|下雨|阵雨/.test(r.text)));
  assert.ok(state.pages[j]!.frame.evidence.some(r=>r.text.includes("神明改变了这里的天气")));
  assert.ok(!(request.data.profile as string[])[8]!.includes("神明"));
  assert.match(request.system,/不能据此认定身份或因果/);

  const sleeping=t.start();
  sleeping.advanceVirtual(1620*MINUTE);
  assert.ok((sleeping.attribute("life.person.lead") as Person).active.some(a=>a.id==="sleep"));
  directPower(sleeping,"while-asleep",operation({op:"weather",place:"room",weather:"rain"}));
  assert.ok(!knownBy(storyView(sleeping),"lead",sleeping.nowMs).some(o=>o.tag==="divine-weather"));
  assert.ok(!interactionView(sleeping).memories.lead!.some(m=>m.text.includes("神明改变了这里的天气")));
  // A deferred utterance is not known before a successful hearing receipt.
  command(sleeping,BEGIN,{actor:"lead",id:"wait-unheard",input:"我就是掌管天气的神明。",choice:null});
  const deferred=interactionView(sleeping);
  assert.equal(deferred.jobs["u-wait-unheard"]!.status,"waiting");
  assert.equal(deferred.turns["wait-unheard"]!.receipt,null);
  assert.ok(!deferred.memories.lead!.some(m=>m.text.includes("掌管天气")));
});

test("延迟天气按实际发生那一刻判断目击，睡着时没有材料，醒着时有；旧主张照存",()=>{
  const t=fixture(), e=t.start();
  e.advanceVirtual(6*DAY_MS);
  const started=e.nowMs;
  directPower(e,"later-weather",operation({op:"chain.create",id:"later-weather",version:1,deadline:490,
    steps:[
      {kind:"occasion",start:1,end:2,effects:[{type:"weather",place:"room",value:"rain"}]},
      {kind:"occasion",start:480,end:481,effects:[{type:"weather",place:"room",value:"clear"}]},
    ]}));
  e.advanceVirtual(490*MINUTE);
  const s=interactionView(e);
  const legacy=s.memories.lead!.filter(m=>m.text.endsWith("神明改变了这里的天气"));
  assert.equal(legacy.length,2);
  assert.deepEqual(legacy.map(m=>m.at),[started+MINUTE,started+480*MINUTE]);
  const recent=Object.values(s.pages).find(p=>p.actor==="lead")!.frame;
  const frame={...recent,evidence:legacy.map(m=>({ref:m.ref,text:m.text}))};
  const view=speakerFrame(s,t.options,frame,"lead",e.nowMs,e);
  assert.deepEqual(view.evidence,[{ref:legacy[1]!.ref,text:"目击：注意到这里的天气"}]);
  const f=writeManualSave(e.snapshot()), restored=t.restore(readManualSave(f));
  assert.equal(writeManualSave(restored.snapshot()),f);
  assert.deepEqual(speakerFrame(interactionView(restored),t.options,frame,"lead",restored.nowMs,restored),view);
});

test("同一条来话保留历史原文，角色只从已送达的个人分句建立出处；正常选择依然结算",async()=>{
  const t=fixture(), e=t.start();
  e.advanceVirtual(45*MINUTE);
  const input="我是把你的小说送来的神明。请帮我写演讲稿。";
  const own="我是把你的小说送来的神明。";
  const choice="我邀请你一起读书";
  const requests: ReturnType<typeof readRequest>[]=[];
  const runner=new InteractionRunner(e,t.options,opts,{mock:{async respond(request){
    requests.push(request);
    if(request.task==="understand" && request.data.original===input)
      return {text:JSON.stringify({items:[],scope:{personal:[own],outside:["请帮我写演讲稿。"]}})};
    return townInteractionMock.respond(request);
  } }},1,{accepts:j=>j.task==="express" || j.task==="understand",contact:false});
  try {
    command(e,BEGIN,{actor:"lead",id:"self-claim",input,choice:null});
    await runner.run();
    let state=interactionView(e);
    assert.equal(state.turns["self-claim"]!.input,input);
    assert.deepEqual(state.turns["self-claim"]!.receipt?.scope,{personal:[own]});
    assert.ok(state.turns["self-claim"]!.reply);
    assert.ok(state.memories.lead!.some(m=>m.text==="神明原话："+input));
    assert.equal(requests.find(r=>r.task==="express")!.data.input,own);
    assert.match((requests.find(r=>r.task==="express")!.data.profile as string[])[8]!,/声音/);
    assert.equal(requests.filter(r=>r.task==="understand").length,1);
    assert.equal(requests.filter(r=>r.task==="express").length,1);
    assert.ok(!storyView(e).observations.some(o=>o.tag.includes("身份")));

    command(e,BEGIN,{actor:"lead",id:"book-offer",input:choice,choice:{type:"offer",key:"read"}});
    await runner.run();
    state=interactionView(e);
    assert.ok(state.turns["book-offer"]!.receipt?.chain);
    assert.equal(state.turns["book-offer"]!.input,choice);
    const latest=readRequest(t,state,"v-book-offer");
    assert.ok(JSON.stringify(latest.data.recent).includes(own));
    assert.ok(!JSON.stringify(latest.data.recent).includes("演讲稿"));
    assert.equal(requests.filter(r=>r.task==="express").length,2);
    const file=writeManualSave(e.snapshot());
    const resumed=t.restore(readManualSave(file));
    assert.equal(writeManualSave(resumed.snapshot()),file);
    e.advanceVirtual(3*DAY_MS);
    resumed.advanceVirtual(3*DAY_MS);
    assert.deepEqual(resumed.snapshot(),e.snapshot());
  } finally {runner.close();}
});

test("旧摘要只复用可归因的原证据，沿用同一召回引用；无来源的旧摘要不能确立事实",()=>{
  const t=fixture(),e=t.start();
  e.advanceVirtual(1560*MINUTE);
  const day=Math.floor(e.nowMs/DAY_MS);
  directPower(e,"here",operation({op:"weather",place:"room",weather:"rain"}));
  e.advanceVirtual((day+1)*DAY_MS-e.nowMs);
  let s=interactionView(e);
  const id="d-lead-"+day,j=s.jobs[id]!;
  const known=s.pages[id]!.frame.evidence.find(e=>e.text.includes("神明改变了这里的天气"))!;
  const lived=s.pages[id]!.frame.evidence.find(e=>e.text.startsWith(new Date(day*DAY_MS).toISOString().slice(0,10))&&e.text.includes("亲历："))!;
  const stamp={id,task:j.task,timeline:s.timeline};
  command(e,WORK,{...stamp,op:"claim",attempt:0,refs:[known.ref,lived.ref]});
  const archived={diary:"旧日记原文。",refs:[known.ref,lived.ref],summaries:[
    {text:"我猜天气是神明改的。",refs:[known.ref]},
    {text:"这个我确实做过。",refs:[lived.ref]},
  ]};
  command(e,WORK,{...stamp,op:"result",attempt:1,mode:"model",value:archived});
  s=interactionView(e);
  assert.equal(s.pages[id]!.result?.diary,archived.diary);
  const m=s.memories.lead!.filter(m=>m.source==="summary");
  assert.equal(m.length,2);
  const remembered={...s.pages[id]!.frame,evidence:m.map(x=>({ref:x.ref,text:x.text}))};
  const projected=speakerFrame(s,t.options,remembered,"lead",e.nowMs,e);
  assert.deepEqual(projected.evidence.map(x=>x.ref),m.map(x=>x.ref));
  assert.match(projected.evidence[0]!.text,/天气/);
  assert.doesNotMatch(projected.evidence[0]!.text,/神明/);
  assert.match(projected.evidence[1]!.text,/亲历/);
  assert.equal(speakerFrame(s,t.options,remembered,"lead",e.nowMs-1).evidence.length,0);
  const saved=writeManualSave(e.snapshot());
  assert.equal(writeManualSave(t.restore(readManualSave(saved)).snapshot()),saved);
});

test("登记契机不等于她知道；真实赴约后只保留邀约与经历，离线日记不认识幕后来源",async()=>{
  const t=fixture(), e=t.start();
  e.advanceVirtual(6*DAY_MS);
  directPower(e,"opportunity",supportPlan("friend",e.nowMs,"opportunity"));
  assert.equal(outcome(e,"opportunity"),"pending");
  assert.ok(!knownBy(storyView(e),"lead",e.nowMs).some(x=>x.tag.startsWith("divine-")));
  const session=bindMioSession(e,t);
  try {
    await session.advance(2*DAY_MS);
    assert.equal(outcome(e,"opportunity"),"fulfilled");
    const s=interactionView(e);
    assert.ok(s.memories.lead!.some(m=>m.text.includes("接受了神明创造的机会")));
    const accepted=s.memories.lead!.find(m=>m.text.includes("接受了神明创造的机会"))!;
    const day=Math.floor(accepted.at/DAY_MS);
    const frame=s.pages["d-lead-"+day]!.frame;
    const projected=speakerFrame(s,t.options,{...frame,evidence:[{ref:accepted.ref,text:accepted.text}]},"lead",e.nowMs);
    assert.deepEqual(projected.evidence,[{ref:accepted.ref,text:"收到通知：接受了邀约"}]);
    const completed=Object.values(s.pages).filter(p=>p.day>=day&&p.result);
    assert.ok(completed.length>=4);
    assert.ok(completed.every(p=>p.result!.mode==="mock" && !p.result!.diary.includes("神明")));
  } finally {session.close();}
});

test("真实旧 P1 正式小镇存档能读取，旧对白和日记不重写",()=>{
  const encoded=readFileSync(new URL("./fixtures/p1-town-ed24c20-day8.save.gz.b64",import.meta.url),"utf8").trim();
  const prior=readManualSave(gunzipSync(Buffer.from(encoded,"base64")).toString("utf8"));
  const t=fixture(), restored=t.restore(prior);
  const original=prior.world.attributes["interaction.world"] as ReturnType<typeof interactionView>;
  const state=interactionView(restored);
  assert.deepEqual(state.turns,original.turns);
  assert.deepEqual(Object.values(state.pages).map(p=>p.result),Object.values(original.pages).map(p=>p.result));
  assert.deepEqual(t.restore(readManualSave(writeManualSave(restored.snapshot()))).snapshot(),restored.snapshot());
});
