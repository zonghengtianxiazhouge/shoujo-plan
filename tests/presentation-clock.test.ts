import test from "node:test";
import assert from "node:assert/strict";
import { PresentationClock } from "../src/app/presentation-clock.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { readManualRecord, readRuntimeCache } from "../src/storage/schemas.ts";

function gate(){
  let resolve!:()=>void;
  const promise=new Promise<void>(done=>{resolve=done;});
  return {resolve,promise};
}

test("同类持有可单独释放或整组清除，旧回调不能释放新一轮",()=>{
  let t=100;const edges:boolean[]=[];
  const c=new PresentationClock(()=>t,x=>edges.push(x));
  t+=300;
  const first=c.hold("model");
  t+=3000;
  const oldStory=c.hold("story"),other=c.hold("model");
  assert.equal(c.reason,"story");
  first();first();c.clear("story");
  assert.equal(c.reason,"model");
  t+=2000;other();
  assert.equal(c.eligibleNow(),400);
  t+=50;
  const current=c.hold("story");
  oldStory();other();
  assert.equal(c.reason,"story");
  c.clear();current();t+=250;
  assert.equal(c.eligibleNow(),700);
  assert.deepEqual(edges,[true,false,true,false]);
});

function fixture(raw:string|null=null,wall=1_890_000_000_000) {
  let t=0,w=wall;
  const store={read:()=>raw,write(next:string){raw=next;}};
  const world=playerRuntime(new Date(w),()=>t,store,false,true,undefined,()=>w);
  const elapse=(ms:number)=>{t+=ms;w+=ms;};
  const advance=(ms:number)=>{elapse(ms);world.tick();return world.observe().time;};
  const freeze=(ms:number)=>{
    const before=world.save();
    advance(ms);assert.equal(world.save(),before,"wall delta "+ms);
  };
  return {world,raw:()=>raw!,elapse,advance,freeze};
}

for(const paused of [false,true])test("探索不吞暂停，挂起和恢复不补时："+paused,async t=>{
  const {world:p,elapse,raw,advance,freeze}=fixture();
  t.after(()=>p.close());
  p.submit({type:"rate",channel:"online",rate:24});
  assert.throws(()=>p.submit({type:"rate",channel:"offline",rate:1}));
  if(paused)p.submit({type:"pause",paused:true});
  elapse(40);
  const end=p.holdExploration()!,before=p.save(),at=p.observe().time;
  assert.deepEqual([p.presentationHold,p.holdExploration(),readRuntimeCache(raw()).presentationBlocked],["explore",undefined,true]);
  freeze(30_000);p.suspend();elapse(120_000);await p.resume();freeze(0);
  assert.deepEqual([p.busy,p.save()],[false,before]);
  await assert.rejects(p.interact(g=>g.advance(10_000)));
  end();end();
  assert.deepEqual([p.presentationHold,p.save(),p.observe().paused],[null,before,paused]);
  assert.equal(advance(250),at+(paused?0:6_000));
  const story=p.acquirePresentationHold("story");
  assert.equal(p.holdExploration(),undefined);story();
});

for(const rate of [1,6,24])test("双演出、手动暂停与跨档释放："+rate+"×",async t=>{
  const {world:p,elapse,advance,freeze}=fixture();
  t.after(()=>p.close());
  const start=p.observe().time;
  p.submit({type:"rate",channel:"online",rate});elapse(125);
  const first=p.acquirePresentationHold("story"),snapshot=p.save(),second=p.acquirePresentationHold("story");
  const held=start+125*rate;
  assert.deepEqual([p.observe().time,p.observe().presentationHeld,p.observe().paused],[held,true,false]);
  assert.equal(readManualRecord(snapshot).snapshot.clock.onlineRateUnits,rate*1000);
  for(const delay of [1,999,24_000,5000])freeze(delay);
  await assert.rejects(p.interact(g=>g.advance(30_000)));
  first();assert.equal(p.presentationHold,"story");
  p.submit({type:"pause",paused:true});second();
  assert.deepEqual([p.presentationHold,advance(500),p.observe().paused],[null,held,true]);
  p.submit({type:"pause",paused:false});assert.equal(advance(250),held+rate*250);
  const stale=p.acquirePresentationHold("story");p.load(snapshot);
  assert.equal(p.presentationHold,null);
  const current=p.acquirePresentationHold("story");
  stale();assert.equal(p.presentationHold,"story");current();
});

test("休眠期间崩溃、正常退出与取消关闭使用不同的暂缓标记",async t=>{
  const {world:p,elapse,raw}=fixture();
  t.after(()=>p.close());
  const start=p.observe().time,blocked=()=>readRuntimeCache(raw()).presentationBlocked;
  const leave=p.acquirePresentationHold("story");
  elapse(10_000);p.suspend();elapse(40_000);
  const marks=[blocked()];
  const crashed=fixture(raw(),1_890_000_300_000).world;
  assert.deepEqual([crashed.busy,crashed.observe().time],[false,start]);
  crashed.close();leave();elapse(6000);await p.resume();
  assert.equal(p.observe().time,start);
  const second=p.acquirePresentationHold("story");
  p.suspend();elapse(3500);await p.settled();marks.push(blocked());
  await p.resume();marks.push(blocked());second();
  assert.deepEqual(marks,[true,undefined,true]);
});

const nextTurn=()=>new Promise<void>(resolve=>setImmediate(resolve));
const endpoint={baseURL:"http://127.0.0.1:19090/v1",protocol:"chat"} as const;
test("忙时来话、排队、崩溃恢复、取消、迟到字节和重试只记一轮",{timeout:20000},async t=>{
  const {officialTown}=await import("../src/app/town-session.ts");
  const {writeManualSave}=await import("../src/storage/schemas.ts");
  const {bindMioSession}=await import("../src/app/mio-session.ts");
  const def=officialTown(),free=def.start(),offline=bindMioSession(free,def);
  offline.ordinary({async respond(){assert.fail("忙时不应发出请求");}});
  try{await offline.say("等忙完再听也可以。");}finally{offline.close();}
  free.advanceVirtual(75*60_000);
  const freeSave=writeManualSave(free.snapshot()),f=fixture(),p=f.world;
  let nextGate=gate(),seen=gate(),count=0,signal:AbortSignal|null|undefined;
  const connect=(w:typeof p)=>w.interact(g=>g.connect("ordinary","fixture","",endpoint),true);
  t.mock.method(globalThis,"fetch",async(_url:unknown,init:RequestInit)=>{
    const prompt:string=JSON.parse(String(init.body)).messages.at(-1).content;
    let text='{"ok":true}';
    if(prompt.startsWith("{")&&JSON.parse(prompt).incoming_messages){
      count++;signal=init.signal;seen.resolve();await nextGate.promise;
      text='{"mind":"我在听。","say":"嗯，你说。","do":null,"mood":null}';
    }
    return Response.json({choices:[{finish_reason:"stop",message:{content:text}}]});
  });
  try {
    // At the original opening Mio is occupied. Her deferred reply is a game
    // choice, not an in-flight generation: time must continue, with no call.
    await connect(p);await p.interact(g=>g.say("我想分享一件事。"));assert.equal(count,0);assert.equal(p.presentationHold,null);
    const busyAt=p.observe().time;
    assert.equal(f.advance(1000),busyAt+1000,"没有生成中的请求就不能冻结时间");
    p.load(freeSave);await connect(p);p.submit({type:"rate",channel:"online",rate:24});
    const running=p.interact(g=>g.advance(1));await seen.promise;
    assert.equal(p.presentationHold,"model");const frozen=p.save(),start=p.observe().time;
    p.checkpoint(true);
    const restored=fixture(f.raw(),1_890_000_300_000).world;
    assert.equal(restored.busy,false);assert.equal(restored.presentationHold,null);
    assert.equal(restored.game!.journal().conversation.at(-1)?.retry,true,"crash restores interrupted turn as retryable, never resends automatically");
    restored.close();
    f.freeze(8000);assert.equal(p.save(),frozen);
    const first=nextGate;p.cancelModelGeneration();await running;
    assert.deepEqual([signal?.aborted,p.presentationHold],[true,null]);
    const turn=p.game!.journal().conversation.at(-1)!;
    assert.deepEqual([turn.reply,turn.retry],[null,true]);
    const afterCancel=p.save();first.resolve();await nextTurn();assert.equal(p.save(),afterCancel);
    assert.equal(f.advance(25),start+25*24);
    seen=gate();nextGate=gate();const retry=p.interact(g=>g.retryConversation(turn.id));await seen.promise;
    assert.equal(p.presentationHold,"model");assert.equal(f.advance(5000),start+25*24);
    nextGate.resolve();await retry;assert.equal(p.presentationHold,null);
    const committed=p.game!.journal().conversation.filter(entry=>entry.id===turn.id);
    assert.deepEqual([count,committed.length,!!committed[0]?.reply],[2,1,true]);
  } finally {nextGate.resolve();p.close();}
});

test("合并来话只在校验后落账；演出与思考重叠，换线后迟到的整轮不生效",{timeout:20000},async t=>{
  const {officialTown}=await import("../src/app/town-session.ts");
  const {writeManualSave}=await import("../src/storage/schemas.ts");
  const def=officialTown(),e=def.start();e.advanceVirtual(35*60_000);
  const f=fixture(),p=f.world;p.load(writeManualSave(e.snapshot()));
  const {resolve:resolveE,promise:ex}=gate(),{resolve:startedE,promise:spoke}=gate();
  let expressSignal:AbortSignal|null|undefined;
  t.mock.method(globalThis,"fetch",async(_url:unknown,init:RequestInit)=>{
    const prompt:string=JSON.parse(String(init.body)).messages.at(-1).content;
    let text='{"ok":true}';
    if(prompt.startsWith("{")){
      expressSignal=init.signal;startedE();await ex;
      text='{"mind":"已经换线。","say":"过时的回复。","do":null,"mood":null}';
    }
    return Response.json({choices:[{finish_reason:"stop",message:{content:text}}]});
  });
  try{
    await p.interact(g=>g.connect("ordinary","fixture","",endpoint),true);
    const turn=p.interact(g=>g.say("我想分享一件事。"));
    const leave=p.acquirePresentationHold("story");await spoke;
    assert.equal(p.presentationHold,"story");const now=p.observe().time;
    const state=()=>[p.presentationHold,p.game!.journal().conversation.length,p.observe().time];
    leave();assert.deepEqual(state(),["model",0,now]);
    f.advance(35_000);assert.deepEqual(state(),["model",0,now]);
    p.game!.disconnect("ordinary");await turn;
    assert.ok(expressSignal?.aborted);
    assert.deepEqual(state(),[null,0,now]);
    await p.interact(g=>g.connect("ordinary","other","",endpoint),true);
    const original=p.save();resolveE();await nextTurn();
    assert.equal(p.save(),original,"changing models cannot publish the delayed old expression");
    assert.equal(p.game!.journal().conversation.length,0);
  }finally{resolveE();p.close();}
});

test("wish planning shares the same freeze; an aborted plan cannot grant anything on the old or successor world",{timeout:20000},async t=>{
  const {officialTown}=await import("../src/app/town-session.ts");
  const {writeManualSave}=await import("../src/storage/schemas.ts");
  const f=fixture(),p=f.world;const e=officialTown().start();e.advanceVirtual(6*86400000);p.load(writeManualSave(e.snapshot()));
  let signal:AbortSignal|null|undefined;
  const {resolve:release,promise:reply}=gate(),{resolve:arrived,promise:seen}=gate();
  t.mock.method(globalThis,"fetch",async(_url:unknown,init:RequestInit)=>{
    const prompt:string=JSON.parse(String(init.body)).messages.at(-1).content;
    if(prompt.startsWith("{")){arrived();signal=init.signal;await reply;}
    const value=prompt.startsWith("{")?{kind:"plan",plan:{operations:[{op:"gift",actor:"lead",key:"cny",quantity:1}]}}:{ok:true};
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(value)}}]});
  });
  try {
    await p.interact(g=>g.connect("wish","fixture","",endpoint),true);
    const work=p.interact(g=>g.wish("希望能安排一次不被打扰的谈话。"));await seen;const original=p.save();
    assert.equal(p.presentationHold,"model");
    for(const delta of [500,1000,28_500])f.freeze(delta);
    assert.equal(p.save(),original);
    p.cancelModelGeneration();await work;
    assert.deepEqual([signal?.aborted,p.presentationHold],[true,null]);
    p.load(original);const restored=p.save();release();await nextTurn();assert.equal(p.save(),restored);
  }finally{release();p.close();}
});

test("阅读与地图的控制权：主动操作只在地图关闭后允许，读档重开阅读要独立计时",async t=>{
  const {world:p,elapse,advance,freeze}=fixture();
  t.after(()=>p.close());
  const initial=p.observe().time;
  elapse(500);
  const leave=p.holdReading()!,source=p.save();
  assert.deepEqual([p.presentationHold,p.observe().time,p.observe().paused],["reading",initial+500,false]);
  freeze(10000);
  assert.ok(p.submit({type:"rate",channel:"online",rate:6}).accepted);
  const map=p.holdMap()!;
  assert.equal(p.presentationHold,"story");
  const act=()=>p.interact(game=>game.advance(30_000));
  await assert.rejects(act());
  elapse(24_000);map();assert.equal(p.presentationHold,"reading");
  await act();
  assert.equal(advance(2000),initial+30_500);
  leave();assert.equal(advance(250),initial+32_000);
  const stale=p.holdReading()!;p.load(source);
  assert.equal(p.presentationHold,null);
  const current=p.holdReading()!;
  stale();assert.equal(advance(10_000),initial+500);
  current();assert.equal(advance(400),initial+900);
});

const priority=["story","explore","model","reading"] as const;
for(const exits of [priority,priority.slice().reverse(),[priority[1],priority[3],priority[0],priority[2]]]){
  test("阅读、请求、探索、剧情重叠，按此顺序解除："+exits,()=>{
    let now=110;
    const states:boolean[]=[];
    const clock=new PresentationClock(()=>now,held=>states.push(held));
    const active=new Map<(typeof priority)[number],()=>void>();
    for(const reason of priority.slice().reverse()){
      active.set(reason,clock.hold(reason));now+=75;
      assert.equal(clock.reason,reason);
    }
    for(const reason of exits){
      now+=100;active.get(reason)!();active.delete(reason);
      assert.equal(clock.reason,priority.find(k=>active.has(k))??null);
      assert.equal(clock.eligibleNow(),110);
    }
    now+=5;assert.equal(clock.eligibleNow(),115);
    assert.deepEqual(states,[true,false]);
  });
}
