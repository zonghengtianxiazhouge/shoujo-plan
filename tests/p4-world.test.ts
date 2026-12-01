import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { json } from "../src/core/json.ts";
import { interactionLife, interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { createInteractionRegistry, startInteractionWorld, restoreInteractionWorld, upgradeStoryWorld, command } from "../src/interaction/runtime.ts";
import { interactionView as view, BEGIN, WORK } from "../src/interaction/state.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { mockSettings } from "../src/model/tasks.ts";
import type { TaskPort, TaskRequest } from "../src/model/tasks.ts";
import { createStoryRegistry, startStoryWorld, storyView, sendStoryInput } from "../src/story/runtime.ts";
import { campusLife } from "../src/content/story-lab.ts";
import { HOUR, MINUTE } from "../src/life/types.ts";
import { writeManualSave, readManualSave } from "../src/storage/schemas.ts";
import { knownBy } from "../src/story/ledger.ts";
import type { Choice } from "../src/interaction/types.ts";

const start = { seed:20261201, startMs:Date.UTC(2026,11,7,7) };
function lab(trust = 21, window = 240) {
  const life = interactionLife(), options = interactionOptions();
  life.actors.lead!.traits.trust = trust;
  options.replyWindowMin = window;
  const registry = createInteractionRegistry(life,campusStories(),options);
  const engine = startInteractionWorld(registry,start);
  const begin = (id: string, input: string, pick: Choice | null = null, actor="lead") =>
    command(engine,BEGIN,{id,input,actor,choice:pick});
  const runner = (port: TaskPort = interactionMock, timeout = 2000) => new InteractionRunner(engine,options,
    {defaults:{...mockSettings,timeoutMs:timeout}}, {mock:port});
  return {engine,life,options,registry,begin,runner};
}
function latch<T>() { let resolve!: (v:T) => void; const promise = new Promise<T>(r => {resolve=r}); return {promise, resolve}; }

test("plain chat and grounded compound meanings settle once; repeated or quoted requests cannot transfer claims", async () => {
  const {engine,begin,runner} = lab(70);
  engine.advanceVirtual(2*HOUR);
  const old = json(storyView(engine).observations);
  const calls: string[] = [];
  const service = runner({async respond(q) {
    calls.push(q.task);
    if (q.task === "understand" && String(q.data.original).includes("转述"))
      return {text:JSON.stringify({items:[{kind:"request",quote:"转述"}]})};
    return interactionMock.respond(q);
  }});
  begin("quiet","一起听雨吧");
  await service.run();
  assert.deepEqual(calls,["understand","express"]);
  assert.deepEqual(view(engine).turns.quiet!.receipt!.meanings,[]);
  begin("kind","辛苦啦，我答应明天等你。"); await service.run();
  const receipt=view(engine).turns.kind!.receipt!;
  assert.deepEqual(receipt.meanings.map(x=>x.kind),["care","promise"]);
  assert.ok(receipt.moodChange>0 && receipt.trustChange>0);
  begin("quoted","如果我说‘转述’，你会怎么理解？"); await service.run();
  assert.deepEqual(storyView(engine).observations,old);
  begin("quoted","如果我说‘转述’，你会怎么理解？"); await service.run();
  assert.equal(calls.length,6);
  assert.throws(()=>begin("quoted","另一个输入"));
  service.close();
});

test("actor-local claims retain source, consent and willingness are independent, no hidden cause in either model input", async () => {
  const {engine,begin,runner} = lab(70);
  sendStoryInput(engine,{op:"register",id:"notice-test",request:"notice-start",definition:
    {id:"public-notice",version:1,entry:"secret",deadline:20,size:"small",nodes:{
      secret:{kind:"objective",start:0,end:1,branches:[{on:"done",tag:"secret-inspection",next:"notify"}]},
      notify:{kind:"objective",start:1,end:3,branches:[{on:"done",tag:"class-canceled",next:"completed",
        observations:[{actor:"lead",tag:"class-canceled",channel:"notified"}]}]}
    }}});
  engine.advanceVirtual(2*MINUTE);
  const known=knownBy(storyView(engine),"lead",engine.nowMs).find(x=>x.tag==="class-canceled")!;
  const data: TaskRequest[]=[];
  const service=runner({async respond(q) {data.push(q);return interactionMock.respond(q);}});
  begin("ask","她知道停课的原因了吗？"); await service.run();
  assert.equal(knownBy(storyView(engine),"friend",engine.nowMs).length,0);
  const pick: Choice={type:"relay",to:"friend",observation:known.id};
  begin("relay","请帮我转述那条通知。",pick); await service.run();
  begin("again","请帮我再转达。",pick); await service.run();
  assert.match(view(engine).turns.relay!.receipt!.disposition,/已经转述/);
  assert.match(view(engine).turns.again!.receipt!.disposition,/先前已收到/);
  assert.deepEqual(knownBy(storyView(engine),"friend",engine.nowMs).map(x=>[x.tag,x.channel,x.from]),[["class-canceled","told","lead"]]);
  assert.doesNotMatch(JSON.stringify(data.map(r=>r.data)),/secret-inspection|closureDraft|幕后|f-\d/);
  begin("badref","请转述",{...pick,observation:"k-623"}); await service.run();
  assert.match(view(engine).turns.badref!.receipt!.disposition,/没有收到过/);
  service.close();
  const low=lab();
  low.engine.advanceVirtual(2*HOUR);
  low.begin("refusal","请转述",{type:"relay",observation:"k-0",to:"friend"});
  low.engine.advanceVirtual(80*MINUTE);
  const slow=low.runner(); await slow.run();
  assert.match(view(low.engine).turns.refusal!.receipt!.disposition,/不愿/); slow.close();
});

test("one prompt may suggest a real P3 appointment; action is decided by P3 and later executed by P2", async () => {
  const {engine,begin,runner}=lab(70);
  begin("ask","我们一起看书吗？");
  const service=runner(); await service.run();
  assert.equal(view(engine).turns.ask!.receipt!.chain,null);
  begin("offer","我们一起看书吗？",{type:"offer",key:"read"}); await service.run();
  const receipt=view(engine).turns.offer!.receipt!;
  assert.equal(receipt.chain,"offer-offer");
  const story=storyView(engine);
  assert.ok(story.active["offer-offer"] || story.archive["offer-offer"]);
  assert.match(receipt.disposition,/接受|未确定/);
  assert.ok(!story.facts.some(f=>f.tag==="reading-done"));
  engine.advanceVirtual(8*HOUR);
  assert.ok(storyView(engine).archive["offer-offer"]); service.close();
});

test("low trust can defer during a class; high trust starts both stages without interrupting the action", async () => {
  for (const high of [false,true]) {
    const l=lab(high ? 70 : 10); l.engine.advanceVirtual(130*MINUTE);
    l.begin("class","你好"); const r=l.runner(); await r.run();
    assert.equal(view(l.engine).jobs["u-class"]!.status, high ? "done" : "waiting");
    if (!high) { l.engine.advanceVirtual(60*MINUTE); await r.run(); }
    assert.ok(view(l.engine).turns.class!.reply);
    r.close();
  }
});

test("expression failure preserves hearing, retries reuse recall, accepted inputs replay without a model", async () => {
  const l=lab(70); let bad=true, calls=0;
  const r=l.runner({async respond(q) { calls++; return q.task==="express" && bad ? {text:'{"text":"偷看","refs":["m-ghost"]}'} : interactionMock.respond(q); }});
  l.begin("fail","辛苦啦！"); await r.run();
  let s=view(l.engine);
  assert.equal(s.jobs["v-fail"]!.status,"failed");
  assert.equal(s.jobs["v-fail"]!.error,"invalid");
  const settled=json(s.turns.fail!.receipt), rolls=json(s.turns.fail!.rolls), trust=s.trust.lead;
  bad=false; r.retry("v-fail"); await r.run(); s=view(l.engine);
  assert.deepEqual(s.turns.fail!.receipt,settled); assert.deepEqual(s.turns.fail!.rolls,rolls);
  assert.equal(s.trust.lead,trust); assert.equal(calls,3); r.close();
  const snapshot=l.engine.snapshot();
  const restored=restoreInteractionWorld(l.registry,l.life,l.options,readManualSave(writeManualSave(snapshot)));
  assert.deepEqual(restored.snapshot(),snapshot);
  const replay=startInteractionWorld(l.registry,start);
  for(const h of snapshot.journal.filter(h=>h.kind==="behavior" && [WORK,BEGIN].includes(h.id))) {
    replay.advanceVirtual(h.atMs-replay.nowMs); command(replay,h.id,h.payload);
  }
  assert.deepEqual(replay.snapshot(),snapshot);
});

test("concurrent actor calls, timeout, delayed payload, session switch and persisted in-flight recovery",async()=>{
  const l=lab(70), entered=latch<void>(), delayed=latch<{text:string}>(); let stalled=true;
  const r=l.runner({async respond(q){
    if(stalled && q.task==="understand" && q.data.original==="一号"){entered.resolve();return delayed.promise;}
    return interactionMock.respond(q);
  }},50);
  l.begin("one","一号"); l.begin("two","你好",null,"friend");
  const finished=r.run(); await entered.promise; l.engine.advanceVirtual(2*MINUTE);
  const saved=l.engine.snapshot();
  await finished; const failed=view(l.engine);
  assert.equal(failed.jobs["u-one"]!.error,"timeout");
  assert.ok(failed.turns.two!.reply);
  stalled=false; r.retry("u-one"); await r.run();
  const before=view(l.engine); delayed.resolve({text:'{"items":[{"kind":"praise","quote":"一号"}]}'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(view(l.engine),before); r.close();
  const clone=restoreInteractionWorld(l.registry,l.life,l.options,saved);
  const res=new InteractionRunner(clone,l.options,{defaults:mockSettings},{mock:interactionMock});
  res.recoverInterrupted(); res.retry("u-one"); await res.run();
  assert.ok(view(clone).turns.one!.reply); res.close();
});

test("calendar freezes per-day evidence, ungenerated pages survive offline, mock results immutable; old saves import observed claims only", async()=>{
  const l=lab(70); l.begin("earlier","辛苦啦。");
  let service=l.runner(); await service.run(); service.close();
  l.engine.advanceVirtual(DAY_MS);
  const pending=view(l.engine), first=Object.keys(pending.pages).find(k=>pending.pages[k]!.actor==="lead")!;
  assert.equal(pending.pages[first]!.result,null);
  l.begin("future","明天的新暗号仙人掌");
  l.engine.advanceVirtual(DAY_MS*2);
  const frozen=view(l.engine).pages[first]!.frame;
  const calls: TaskRequest[]=[];
  service=l.runner({async respond(q){calls.push(q);return interactionMock.respond(q);}});
  await service.run(); const s=view(l.engine);
  assert.equal(Object.keys(s.pages).length,6);
  assert.equal(calls.filter(q=>q.task==="daily").length,6);
  assert.ok(Object.values(s.pages).every(p=>p.result?.mode==="mock"));
  assert.doesNotMatch(JSON.stringify(frozen),/仙人掌/);
  const written=json(s.pages[first]!.result); await service.run(); assert.deepEqual(view(l.engine).pages[first]!.result,written);
  const p3=startStoryWorld(createStoryRegistry(campusLife(),campusStories()),start);
  p3.advanceVirtual(DAY_MS*2);
  const imported=upgradeStoryWorld(l.registry,l.life,l.options,p3.snapshot());
  assert.equal(Object.keys(view(imported).pages).length,0);
  assert.equal(Object.keys(view(imported).turns).length,0);
  assert.ok(view(imported).memories.lead!.every(m=>m.source==="claim")); service.close();
});
