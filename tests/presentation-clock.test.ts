import test from "node:test";
import assert from "node:assert/strict";
import { PresentationClock } from "../src/app/presentation-clock.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { readManualRecord, readRuntimeCache } from "../src/storage/schemas.ts";

test("overlapping model/story leases exclude their union; late callbacks cannot release a new lease",()=>{
  let t=100;const edges:boolean[]=[];
  const c=new PresentationClock(()=>t,x=>edges.push(x));
  t+=300;const a=c.hold("model"); t+=3000;const b=c.hold("story"),d=c.hold("model");
  assert.equal(c.reason,"story"); assert.equal(c.eligibleNow(),400);
  a();a();c.clear("story");assert.equal(c.reason,"model");
  t+=2000;d();assert.equal(c.eligibleNow(),400);
  t+=50;const e=c.hold("story");b();d();assert.equal(c.reason,"story");
  c.clear();e();t+=250;assert.equal(c.eligibleNow(),700);
  assert.deepEqual(edges,[true,false,true,false]);
});

function fixture(raw:string|null=null,wall=1_890_000_000_000) {
  let t=0,w=wall;
  const store={read:()=>raw,write(next:string){raw=next;}};
  const start=()=>playerRuntime(new Date(w),()=>t,store,false,true,undefined,()=>w);
  const world=start();
  return {world,start,raw:()=>raw!,elapse:(n:number)=>{t+=n;w+=n;}};
}
for(const paused of [false,true])test("free exploration leaves life, visibility and the pause switch alone: paused="+paused,async()=>{
  const f=fixture(),p=f.world;
  p.submit({type:"rate",channel:"online",rate:120});
  p.submit({type:"rate",channel:"offline",rate:1});
  if(paused)p.submit({type:"pause",paused:true});
  f.elapse(40);
  const end=p.holdExploration()!,before=p.save(),at=p.observe().time;
  assert.equal(p.presentationHold,"explore");assert.equal(p.holdExploration(),undefined);
  assert.equal(readRuntimeCache(f.raw()).presentationBlocked,true);
  f.elapse(30_000);p.tick();p.suspend();f.elapse(120_000);await p.resume();p.tick();
  assert.equal(p.catchingUp,false);
  assert.equal(p.save(),before);
  await assert.rejects(p.interact(g=>g.advance(10_000)));
  end();end();assert.equal(p.presentationHold,null);
  assert.equal(p.save(),before);assert.equal(p.observe().paused,paused);
  f.elapse(250);p.tick();assert.equal(p.observe().time,at+(paused?0:250*120));
  const story=p.acquirePresentationHold("story");assert.equal(p.holdExploration(),undefined);story();
  p.close();
});
for(const rate of [1,120])test('formal story hold at '+rate+'×: labels, scheduler, manual controls, save and release',async()=>{
  const f=fixture(),p=f.world;const start=p.observe().time;
  p.submit({type:"rate",channel:"online",rate});
  f.elapse(125);const end=p.acquirePresentationHold("story");assert.equal(p.observe().time,start+125*rate);
  const snapshot=p.save(); const unblock2=p.acquirePresentationHold("story");
  f.elapse(30_000);p.tick();assert.equal(p.save(),snapshot);
  assert.equal(p.observe().presentationHeld,true);assert.equal(p.observe().paused,false);
  assert.equal(readManualRecord(snapshot).snapshot.clock.onlineRateUnits,rate*1000);
  await assert.rejects(p.interact(game=>game.advance(30_000)));
  end();assert.equal(p.presentationHold,"story");
  p.submit({type:"pause",paused:true});unblock2();assert.equal(p.presentationHold,null);
  f.elapse(500);p.tick();assert.equal(p.observe().time,start+125*rate);assert.equal(p.observe().paused,true);
  p.submit({type:"pause",paused:false});f.elapse(250);p.tick();assert.equal(p.observe().time,start+375*rate);
  const stale=p.acquirePresentationHold("story");p.load(snapshot);assert.equal(p.presentationHold,null);
  const fresh=p.acquirePresentationHold("story");stale();assert.equal(p.presentationHold,"story");fresh();p.close();
});
test("foreground/hidden overlap is counted once; a crashed open hold is not charged as offline, a clean close still is",async()=>{
  const f=fixture(),p=f.world;p.submit({type:"rate",channel:"offline",rate:1});const start=p.observe().time;
  const release=p.acquirePresentationHold("story");f.elapse(10_000);p.suspend();f.elapse(40_000);
  assert.equal(readRuntimeCache(f.raw()).presentationBlocked,true);
  const crashed=fixture(f.raw(),1_890_000_300_000).world;assert.equal(crashed.catchingUp,false);assert.equal(crashed.observe().time,start);crashed.close();
  release();f.elapse(6000);await p.resume();assert.equal(p.observe().time,start+6000);
  const release2=p.acquirePresentationHold("story");p.suspend();f.elapse(3500);await p.settled();
  assert.equal(readRuntimeCache(f.raw()).presentationBlocked,undefined,"normal desktop close preserves genuine subsequent offline time");
  await p.resume();assert.equal(readRuntimeCache(f.raw()).presentationBlocked,true,"cancelled close restores the interrupted marker");
  release2();p.close();
});

test("production game adapter: player waiting, cancel, late bytes, retry and a concurrent story hold",async t=>{
  const {officialTown}=await import("../src/app/town-session.ts");
  const {writeManualSave}=await import("../src/storage/schemas.ts");
  const {interactionMock}=await import("../src/model/interaction-mock.ts");
  const def=officialTown(),free=def.start();free.advanceVirtual(35*60_000);
  const freeSave=writeManualSave(free.snapshot()),f=fixture(),p=f.world;
  const gate=()=>{let resolve!:()=>void;const promise=new Promise<void>(r=>{resolve=r;});return{resolve,promise};};
  let nextGate=gate(),seen=gate(),count=0,signal:AbortSignal|null|undefined;
  const connect=(w:typeof p)=>w.interact(g=>g.connect("ordinary","fixture","",{},
    {baseURL:"http://127.0.0.1:19090/v1",protocol:"chat"}),true);
  t.mock.method(globalThis,"fetch",async(_url:unknown,init:RequestInit)=>{
    const prompt:string=JSON.parse(String(init.body)).messages.at(-1).content;
    let text='{"ok":true}';
    if(prompt.startsWith("{")){
      count++;signal=init.signal;seen.resolve();await nextGate.promise;
      const data=JSON.parse(prompt);text=(await interactionMock.respond({task:data.original===undefined?"express":"understand",data} as Parameters<typeof interactionMock.respond>[0])).text;
    }
    return Response.json({choices:[{finish_reason:"stop",message:{content:text}}]});
  });
  try {
    // At the original opening Mio is occupied. Her deferred reply is a game
    // choice, not an in-flight generation: time must continue, with no call.
    await connect(p);await p.interact(g=>g.say("我想分享一件事。"));assert.equal(count,0);assert.equal(p.presentationHold,null);
    const busyAt=p.observe().time;f.elapse(1000);p.tick();assert.equal(p.observe().time,busyAt+1000);
    p.load(freeSave);await connect(p);p.submit({type:"rate",channel:"online",rate:120});
    const running=p.interact(g=>g.say("我想分享一件事。"));await seen.promise;
    assert.equal(p.presentationHold,"model");const frozen=p.save(),start=p.observe().time;
    const restored=fixture(f.raw(),1_890_000_300_000).world;
    assert.equal(restored.catchingUp,false);assert.equal(restored.presentationHold,null);
    assert.equal(restored.game!.journal().conversation.at(-1)?.retry,true,"crash restores interrupted turn as retryable, never resends automatically");
    restored.close();
    const end=p.acquirePresentationHold("story");f.elapse(8000);p.tick();assert.equal(p.save(),frozen);
    const first=nextGate;p.cancelModelGeneration();await running;
    assert.equal(signal?.aborted,true);assert.equal(p.presentationHold,"story");
    const turn=p.game!.journal().conversation.at(-1)!;
    assert.equal(turn.reply,null);assert.equal(turn.retry,true);
    const afterCancel=p.save();first.resolve();await new Promise<void>(r=>setImmediate(r));assert.equal(p.save(),afterCancel);
    end();assert.equal(p.presentationHold,null);f.elapse(25);p.tick();assert.equal(p.observe().time,start+25*120);
    seen=gate();nextGate=gate();const retry=p.interact(g=>g.retryConversation(turn.id));await seen.promise;
    assert.equal(p.presentationHold,"model");f.elapse(5000);p.tick();assert.equal(p.observe().time,start+25*120);
    nextGate.resolve();await retry;assert.equal(p.presentationHold,null);
    assert.equal(p.game!.journal().conversation.filter(t=>t.id===turn.id).length,1);
    assert.ok(p.game!.journal().conversation.at(-1)?.reply);assert.ok(count>=3);
  } finally {nextGate.resolve();p.close();}
});

test("story can enter before provider dispatch; understanding may settle, expression cannot leak, switching connections cancels only the old flight",async t=>{
  const {officialTown}=await import("../src/app/town-session.ts");
  const {writeManualSave}=await import("../src/storage/schemas.ts");
  const {interactionMock}=await import("../src/model/interaction-mock.ts");
  const def=officialTown(),e=def.start();e.advanceVirtual(35*60_000);
  const f=fixture(),p=f.world;p.load(writeManualSave(e.snapshot()));
  let resolveU!:()=>void,resolveE!:()=>void,startedU!:()=>void,startedE!:()=>void;
  const u=new Promise<void>(r=>{resolveU=r;}),ex=new Promise<void>(r=>{resolveE=r;}),
    heard=new Promise<void>(r=>{startedU=r;}),spoke=new Promise<void>(r=>{startedE=r;});
  let expressSignal:AbortSignal|null|undefined;
  t.mock.method(globalThis,"fetch",async(_url:unknown,init:RequestInit)=>{
    const prompt:string=JSON.parse(String(init.body)).messages.at(-1).content;
    let text='{"ok":true}';
    if(prompt.startsWith("{")){
      const data=JSON.parse(prompt),task=data.original===undefined?"express":"understand";
      if(task==="understand"){startedU();await u;} else {expressSignal=init.signal;startedE();await ex;}
      text=(await interactionMock.respond({task,data} as Parameters<typeof interactionMock.respond>[0])).text;
    }
    return Response.json({choices:[{finish_reason:"stop",message:{content:text}}]});
  });
  try{
    await p.interact(g=>g.connect("ordinary","fixture","",{},{protocol:"chat",baseURL:"http://127.0.0.1:19090/v1"}),true);
    const turn=p.interact(g=>g.say("我想分享一件事。"));
    const leave=p.acquirePresentationHold("story");await heard;
    assert.equal(p.presentationHold,"story");const now=p.observe().time;
    leave();assert.equal(p.presentationHold,"model","story was acquired first and released first");
    resolveU();await spoke;
    const partial=p.game!.journal().conversation.at(-1)!;assert.equal(partial.reply,null);
    const state=readManualRecord(p.save()).snapshot.world.attributes['interaction.world'] as unknown as import("../src/interaction/types.ts").InteractionState;
    assert.ok(state.turns[partial.id]?.receipt);assert.equal(state.jobs['u-'+partial.id]?.status,'done');
    assert.equal(state.jobs['v-'+partial.id]?.status,'running');
    f.elapse(35_000);p.tick();assert.equal(p.observe().time,now);
    p.game!.disconnect("ordinary");await turn;assert.equal(expressSignal?.aborted,true);assert.equal(p.presentationHold,null);
    assert.equal(p.game!.journal().conversation.at(-1)?.retry,true);
    const original=p.save();
    await p.interact(g=>g.connect("ordinary","other","",{},{protocol:"chat",baseURL:"http://127.0.0.1:19090/v1"}),true);
    resolveE();await new Promise<void>(r=>setImmediate(r));
    assert.equal(p.save(),original,"changing models cannot publish the delayed old expression");
    assert.equal(p.game!.journal().conversation.at(-1)?.reply,null);
  }finally{resolveU();resolveE();p.close();}
});

test("wish planning shares the same freeze; an aborted plan cannot grant anything on the old or successor world",async t=>{
  const {officialTown}=await import("../src/app/town-session.ts");
  const {writeManualSave}=await import("../src/storage/schemas.ts");
  const f=fixture(),p=f.world;p.load(writeManualSave(officialTown().start().snapshot()));
  let release!:()=>void,arrived!:()=>void,signal:AbortSignal|null|undefined;
  const reply=new Promise<void>(r=>{release=r;}),seen=new Promise<void>(r=>{arrived=r;});
  t.mock.method(globalThis,"fetch",async(_url:unknown,init:RequestInit)=>{
    const prompt:string=JSON.parse(String(init.body)).messages.at(-1).content;
    if(prompt.startsWith("{")){arrived();signal=init.signal;await reply;}
    const value=prompt.startsWith("{")?{kind:"plan",plan:{operations:[{op:"resource",actor:"lead",key:"cny",delta:1}]}}:{ok:true};
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(value)}}]});
  });
  try {
    await p.interact(g=>g.connect("wish","fixture","",{},{protocol:"chat",baseURL:"http://127.0.0.1:19090/v1"}),true);
    const work=p.interact(g=>g.wish("澪收到一元。"));await seen;const original=p.save();
    assert.equal(p.presentationHold,"model");f.elapse(30_000);p.tick();assert.equal(p.save(),original);
    p.cancelModelGeneration();await work;assert.equal(signal?.aborted,true);assert.equal(p.presentationHold,null);
    p.load(original);const restored=p.save();release();await new Promise<void>(r=>setImmediate(r));assert.equal(p.save(),restored);
  }finally{release();p.close();}
});

test("窗风：阅读只排除流逝时间，主动操作生效；地图和读档不会提前释放暂缓",async()=>{
  const f=fixture(),p=f.world,initial=p.observe().time;
  f.elapse(500);
  const close=p.holdReading()!;
  assert.equal(p.presentationHold,"reading");assert.equal(p.observe().time,initial+500);
  const source=p.save();
  f.elapse(10_000);p.tick();assert.equal(p.save(),source);
  assert.equal(p.observe().paused,false);
  assert.ok(p.submit({type:"rate",channel:"online",rate:6}).accepted);
  const map=p.holdMap()!;
  assert.equal(p.presentationHold,"story");
  await assert.rejects(p.interact(game=>game.advance(30_000)));
  f.elapse(24_000);map();assert.equal(p.presentationHold,"reading");
  await p.interact(game=>game.advance(30_000));
  const after=p.observe().time;
  assert.equal(after,initial+30_500);
  f.elapse(2000);p.tick();assert.equal(p.observe().time,after);
  close();f.elapse(250);p.tick();assert.equal(p.observe().time,after+1500);
  const previous=p.holdReading()!;
  p.load(source);assert.equal(p.presentationHold,null);
  const next=p.holdReading()!;
  previous();f.elapse(10_000);p.tick();assert.equal(p.observe().time,initial+500);
  next();f.elapse(400);p.tick();assert.equal(p.observe().time,initial+900);
  p.close();
});

test("神谕或故事分别结束后，仍在阅读时不会补走或丢失原暂停",()=>{
  let now=110;const states:boolean[]=[];
  const clock=new PresentationClock(()=>now,held=>states.push(held));
  const close=clock.hold("reading");now+=50;
  const model=clock.hold("model");now+=220;
  assert.equal(clock.reason,"model");
  const story=clock.hold("story");now+=100;
  assert.equal(clock.reason,"story");
  story();assert.equal(clock.reason,"model");
  model();assert.equal(clock.reason,"reading");
  now+=150;close();assert.equal(clock.eligibleNow(),110);
  assert.deepEqual(states,[true,false]);
});
