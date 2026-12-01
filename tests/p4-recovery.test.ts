import assert from "node:assert/strict";
import test from "node:test";
import { DAY_MS } from "../src/core/clock.ts";
import { MINUTE } from "../src/life/types.ts";
import { interactionLife, interactionOptions } from "../src/content/interaction-lab.ts";
import { campusStories } from "../src/content/story-lab.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { mockSettings, requestFor } from "../src/model/tasks.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import { createInteractionRegistry, startInteractionWorld, command, restoreInteractionWorld } from "../src/interaction/runtime.ts";
import { BEGIN, WORK, STATE, interactionView as view } from "../src/interaction/state.ts";
import { sendStoryInput, storyView } from "../src/story/runtime.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { knownBy } from "../src/story/ledger.ts";
import { rank } from "../src/interaction/memory.ts";
import { packet } from "../src/interaction/work.ts";

test("only a message explicitly giving the cause makes it available, including sender provenance after relay",()=>{
  for(const explained of [false,true]){
    const l=world(), observations=[{actor:"lead",channel:"notified",tag:"class-canceled"}];
    if(explained) observations.push({actor:"lead",channel:"notified",tag:"closure-explained"});
    sendStoryInput(l.engine,{op:"register",request:"privacy",id:"example",definition:{id:"notice",version:1,entry:"inspection",
      deadline:10,size:"small",nodes:{inspection:{kind:"objective",start:0,end:1,branches:[{on:"done",tag:"building-inspection",next:"notice"}]},
        notice:{kind:"objective",start:1,end:3,branches:[{on:"done",next:"completed",tag:"class-canceled",observations}]}}}});
    l.engine.advanceVirtual(MINUTE);
    const s=view(l.engine);
    const cue=rank(s.memories.lead!,{actor:"lead",timeline:s.timeline,at:l.engine.nowMs},"校舍安全检查",l.options.memory);
    assert.equal(cue.some(x=>x.m.text.includes("校舍安全检查")),explained);
    assert.ok(!s.memories.friend!.some(m=>m.text.includes("停课")));
    const publicRef=knownBy(storyView(l.engine),"lead",l.engine.nowMs)[0]!.id;
    sendStoryInput(l.engine,{op:"tell",request:"relay-proof",actor:"lead",to:"friend",observation:publicRef});
    const other=view(l.engine).memories.friend!.at(-1)!;
    assert.match(other.text,/转述.*取消/); assert.doesNotMatch(other.text,/检查/);
  }
});

test("two consumers respect a progressing attempt and serial delivery for each character",async()=>{
  const l=world(),order:string[]=[];
  const adapter:TaskPort={async respond(req){order.push(req.task+":"+(req.data.original??req.data.input));
    await new Promise(r=>setImmediate(r));return interactionMock.respond(req);}};
  l.begin("first","你好"); l.begin("second","还好吗");const a=l.connect(adapter),b=l.connect(adapter);
  await Promise.all([a.run(),b.run()]);
  assert.deepEqual(order,["understand:你好","express:你好","understand:还好吗","express:还好吗"]);
  assert.ok(view(l.engine).turns.second!.reply);a.close();b.close();
});

test("weekday backlog shares the world concurrency budget across consumers",async()=>{
  const l=world(); l.engine.advanceVirtual(3*DAY_MS);
  let active=0,peak=0;
  const port:TaskPort={async respond(q){
    active++; peak=Math.max(peak,active);
    try {await new Promise(r=>setImmediate(r));return await interactionMock.respond(q);}
    finally {active--;}
  }};
  const a=l.connect(port),b=l.connect(port);
  await Promise.all([a.run(),b.run()]); await a.run();
  assert.equal(peak,2);
  assert.ok(Object.values(view(l.engine).pages).every(p=>p.result));
  a.close();b.close();
});

test("a direct suggestion can be accepted or declined by P3; high trust alone cannot force an appointment",async()=>{
  for(const willing of [false,true]){
    const life=interactionLife(),options=interactionOptions();
    life.actors.lead!.traits.trust=90;
    const offer=options.offers.read as {nodes:{ask:{score:{threshold:number}}}};
    offer.nodes.ask.score.threshold=willing ? 0 : 100;
    const reg=createInteractionRegistry(life,campusStories(),options);
    const e=startInteractionWorld(reg,{startMs:Date.UTC(2026,11,7,7),seed:9});
    const r=new InteractionRunner(e,options,{defaults:mockSettings},{mock:interactionMock});
    command(e,BEGIN,{id:"read",actor:"lead",input:"我建议一起看书。"});await r.run();
    const t=view(e).turns.read!;
    assert.equal(t.receipt!.chain,"offer-read");
    const receipt=t.receipt!.disposition;
    if(willing) assert.match(receipt,/我接受了/); else assert.match(receipt,/不接受/);
    assert.ok(!storyView(e).facts.some(f=>f.tag==="reading-done"));
    r.close();
  }
});

test("tight budgets keep the receipt and current utterance; even a real recalled reference is rejected if it was omitted",async()=>{
  const l=world(); l.options.memory.cueFloor=1; l.options.memory.maxChance=1;
  const first=l.connect();
  for(let i=0;i<5;i++) {l.begin("history-"+i,"读书用的海报颜色记号"+i+"群青"+"，慢慢写".repeat(14));await first.run();}
  first.close();
  l.begin("narrow","你还记得读书用的海报颜色吗？");
  const ticket={timeline:"one-line",id:"u-narrow",task:"understand"};
  command(l.engine,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  command(l.engine,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{items:[]}});
  const s=view(l.engine), j=s.jobs["v-narrow"]!, input=packet(s,l.options,j);
  const ref=s.turns.narrow!.frame!.evidence[0]!.ref;
  const minimum=requestFor({defaults:mockSettings},{...input,data:{...input.data,evidence:[],recent:[]}});
  const budget=new TextEncoder().encode(minimum.system+minimum.prompt).length+64;
  let seen=0;
  const r=new InteractionRunner(l.engine,l.options,{defaults:{...mockSettings,inputBudget:budget}}, {mock:{async respond(q){
    seen++;assert.equal(q.data.input,s.turns.narrow!.input);assert.equal(q.data.receipt,s.turns.narrow!.receipt!.disposition);
    assert.deepEqual(q.data.evidence,[]);assert.deepEqual(q.data.recent,[]);
    return {text:JSON.stringify({text:"我想起了",refs:[ref]})};
  }}});
  await r.run();assert.equal(seen,1);assert.equal(view(l.engine).jobs[j.id]!.error,"invalid");r.close();
});

function world(hour=7,minute=0) {
  const life=interactionLife(), options=interactionOptions();
  life.actors.lead!.traits.trust=80;
  const registry=createInteractionRegistry(life,campusStories(),options);
  const engine=startInteractionWorld(registry,{startMs:Date.UTC(2026,11,7,hour,minute),seed:77},"one-line");
  return {life,options,registry,engine,begin:(id:string,input:string)=>command(engine,BEGIN,{id,input,actor:"lead"}),
    connect:(port:TaskPort=interactionMock)=>new InteractionRunner(engine,options,{defaults:mockSettings},{mock:port})};
}
function deferred() {
  let start!:()=>void, finish!:(v:{text:string})=>void;
  const entered=new Promise<void>(r=>{start=r}), result=new Promise<{text:string}>(r=>{finish=r});
  return {entered,result,start,finish};
}

test("midnight invalidates an outstanding parser; a late, duplicate or wrong-line ticket has no effect",async()=>{
  const l=world(23,59), pending=deferred();
  const r=l.connect({async respond(q){if(q.task==="understand"){pending.start();return pending.result;}return interactionMock.respond(q);}});
  l.begin("late","辛苦啦"); const done=r.run(); await pending.entered;
  l.engine.advanceVirtual(2*MINUTE);
  pending.finish({text:'{"items":[{"kind":"praise","quote":"辛苦啦"}]}'});
  await done;
  const s=view(l.engine); assert.equal(s.jobs["u-late"]!.status,"expired");
  assert.equal(s.turns.late!.receipt,null); assert.equal(s.trust.lead,undefined);
  const random=l.engine.snapshot().world.random;
  for(const timeline of ["one-line","other-line"]) command(l.engine,WORK,{op:"result",id:"u-late",attempt:1,
    task:"understand",timeline,mode:"mock",value:{items:[]}});
  assert.deepEqual(view(l.engine),s); assert.deepEqual(l.engine.snapshot().world.random,random); r.close();
});

test("session replacement with identical IDs abandons the old provider and accepts the new attempt only",async()=>{
  const l=world(), pending=deferred();
  const r=l.connect({async respond(q){if(q.task==="express"){pending.start();return pending.result;}return interactionMock.respond(q);}});
  l.begin("switch","辛苦啦"); void r.run(); await pending.entered;
  const snap=l.engine.snapshot(); const restored=restoreInteractionWorld(l.registry,l.life,l.options,snap);
  r.close();
  const rr=new InteractionRunner(restored,l.options,{defaults:mockSettings},{mock:interactionMock});
  rr.recoverInterrupted(); rr.retry("v-switch"); await rr.run(); const settled=view(restored);
  assert.equal(settled.jobs["v-switch"]!.attempt,2);
  pending.finish({text:'{"text":"旧线回包","refs":[]}'});
  await new Promise(r=>setImmediate(r));
  command(restored,WORK,{op:"result",timeline:"one-line",id:"v-switch",task:"express",attempt:1,mode:"mock",value:{text:"旧",refs:[]}});
  assert.deepEqual(view(restored),settled); assert.equal(view(l.engine).turns.switch!.reply,null); rr.close();
});

test("retry of a failed earlier turn after a newer receipt expires; invalid structured effects are atomic",async()=>{
  const l=world();
  const r=l.connect({async respond(q){return q.data.original==="旧问题" ?
    {text:'{"items":[],"delta":99,"op":"tell"}'}:interactionMock.respond(q);}});
  l.begin("old","旧问题"); await r.run();
  assert.equal(view(l.engine).jobs["u-old"]!.error,"invalid");
  assert.equal(view(l.engine).turns.old!.receipt,null);
  l.begin("new","你好"); await r.run(); const trust=view(l.engine).trust;
  r.retry("u-old"); await r.run();
  assert.equal(view(l.engine).jobs["u-old"]!.status,"expired");
  assert.equal(view(l.engine).turns.old!.receipt,null); assert.deepEqual(view(l.engine).trust,trust); r.close();
});

test("proactive intent survives offline time, rechecks quiet/busy conditions and cooldown before expressing",async()=>{
  const l=world(); l.engine.advanceVirtual((10*60+10)*MINUTE);
  const s=view(l.engine);
  assert.ok(s.intents.lead); assert.equal(Object.keys(s.turns).length,0);
  const expired=restoreInteractionWorld(l.registry,l.life,l.options,l.engine.snapshot()); expired.advanceVirtual(5*60*MINUTE);
  const off=new InteractionRunner(expired,l.options,{defaults:mockSettings},{mock:interactionMock});
  await off.run(); assert.equal(Object.values(view(expired).turns).filter(t=>t.actor==="lead").length,0);off.close();
  const r=l.connect(); await r.run(); await r.run();
  const proactive=Object.values(view(l.engine).turns).filter(t=>t.actor==="lead");
  assert.equal(proactive.length,1); assert.equal(proactive[0]!.input,null); assert.ok(proactive[0]!.reply);
  assert.equal(view(l.engine).jobs["u-"+proactive[0]!.id],undefined); r.close();
});

test("only verified future story activities reach P3; proposals cannot write history or bypass role choice",async()=>{
  for(const bad of [false,true]) {
    const l=world(); l.engine.advanceVirtual(17*60*MINUTE); // midnight
    const earlier=storyView(l.engine).facts;
    const candidate=bad ? {activity:"bookstore",earliest:5,latest:140,delta:200} : {activity:"read",earliest:720,latest:960};
    const r=l.connect({async respond(q){return q.task==="story" ? {text:JSON.stringify({candidate})} : interactionMock.respond(q);}});
    await r.run();
    const state=storyView(l.engine), j=Object.values(view(l.engine).jobs).find(j=>j.task==="story")!;
    assert.deepEqual(state.facts.slice(0,earlier.length),earlier);
    assert.equal(j.status,bad ? "failed":"done");
    if(!bad) {
      assert.ok(state.facts.some(f=>f.chain?.startsWith("model-s-") && f.tag==="choice-presented"));
      assert.ok(!state.facts.some(f=>f.tag==="activity-completed"));
    } else assert.ok(!state.facts.some(f=>f.chain?.startsWith("model-s-")));
    r.close();
  }
});

test("restoring inconsistent sources, a private extra field, a lost wake, or cross-day evidence rejects the whole import",async()=>{
  const l=world(); l.begin("a","你好"); const r=l.connect(); await r.run(); r.close();
  l.engine.advanceVirtual(2*DAY_MS);
  const snap=l.engine.snapshot();
  const tamper=(edit:(s:InteractionState)=>void)=>{
    const bad=structuredClone(snap); edit(bad.world.attributes[STATE] as InteractionState);
    assert.throws(()=>restoreInteractionWorld(l.registry,l.life,l.options,bad));
  };
  tamper(s=>{s.memories.lead![0]!.actor="friend";});
  tamper(s=>{s.turns.a!.frame!.profile[2]="幕后检查校舍";});
  tamper(s=>{const p=Object.values(s.pages).find(p=>p.frame.evidence.length)!;
    Object.assign(p.frame.evidence[0]!,{privateFact:"other person's claim"});});
  tamper(s=>{const ps=Object.values(s.pages).filter(p=>p.actor==="lead");ps[0]!.frame.evidence=ps[1]!.frame.evidence;});
  tamper(s=>{delete s.jobs["v-a"];});
  const cut={...snap,world:{...snap.world,events:snap.world.events.filter(e=>e.id!=="interaction.calendar")}};
  assert.throws(()=>restoreInteractionWorld(l.registry,l.life,l.options,cut));
  assert.ok(knownBy(storyView(l.engine),"lead",l.engine.nowMs).length);
});
