import assert from "node:assert/strict";
import test from "node:test";
import type { TestContext } from "node:test";
import { advanceByDay } from "../src/adapters/offline-simulation.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { reserveOfflineTarget } from "../src/app/session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS, nextVirtualMidnight, OFFLINE_LIMIT_MS } from "../src/core/clock.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import { createDebugRegistry } from "../src/debug/rules.ts";
import { interactionView, STATE } from "../src/interaction/state.ts";
import type { InteractionState } from "../src/interaction/types.ts";
import { MINUTE } from "../src/life/types.ts";
import { flashSettings } from "../src/model/tasks.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { readManualSave, readRuntimeCache, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";

const candidate = {candidate:{activity:"reading",earliest:960,latest:1080}};
const planned: TaskPort = {async respond(req) {
  return req.task === "story" ? {text:JSON.stringify(candidate)} : townInteractionMock.respond(req);
}};
const local = {protocol:"chat",baseURL:"http://127.0.0.1:1234/v1"} as const;
function deferred<T>() {
  let resolve!: (value:T) => void;
  const promise = new Promise<T>(done=>{resolve=done;});
  return {promise,resolve};
}

test("offline day one creates a voluntary appointment that is executed during day two of the same catch-up",async () => {
  const def = officialTown();
  let engine = def.start(), session = bindMioSession(engine,def);
  const initial = engine.snapshot(), first = nextVirtualMidnight(engine.nowMs), target = first + DAY_MS + 18*60*MINUTE;
  const tasks: string[] = [];
  const port: TaskPort = {async respond(req) { tasks.push(req.task); return planned.respond(req); }};
  session.ordinary(port,true);
  await advanceByDay(engine,target,{settleDay:session.settleOfflineDay});
  const full = engine.snapshot(), jobs = Object.values(interactionView(engine).jobs);
  const id = "model-" + jobs.find(j => j.task === "story" && j.created === first)!.id;
  const facts = storyView(engine).facts.filter(f => f.chain === id);
  assert.ok(facts.some(f => f.tag === "activity-promised" && f.at === first));
  assert.ok(facts.some(f => f.tag === "activity-completed" && f.at > first && f.at < first + DAY_MS));
  assert.deepEqual(tasks.filter(t => t === "story"),["story","story"]);
  assert.equal(tasks.filter(t => t === "daily").length,8);
  assert.ok(tasks.every(t => t === "daily" || t === "story"),"offline initiative is only an intent until the player returns");
  assert.ok(jobs.filter(j => j.task === "story").every(j => j.status === "done" && j.attempt === 1));
  session.close();

  engine = def.restore(initial); session = bindMioSession(engine,def); session.ordinary(planned,true);
  await advanceByDay(engine,first,{settleDay:session.settleOfflineDay});
  const checkpoint = writeManualSave(engine.snapshot()); session.close();
  engine = def.restore(readManualSave(checkpoint)); session = bindMioSession(engine,def); session.ordinary(planned,true);
  await advanceByDay(engine,target,{settleDay:session.settleOfflineDay});
  assert.deepEqual(engine.snapshot(),full);
  session.close();
});

test("fractional offline credit and a capped target survive an interrupted checkpoint without doubling the allowance",async () => {
  const registry = createDebugRegistry(), engine = new SimulationEngine(registry,{seed:4,startMs:DAY_MS-6});
  engine.setRate("offline",.333);
  const snap = engine.snapshot(), duration = 53;
  const expected = new SimulationEngine(registry,snap); expected.catchUp(duration);
  const target = reserveOfflineTarget(engine,duration);
  assert.equal(await advanceByDay(engine,target,{settleDay:()=>false}),"waiting");
  const raw = writeRuntimeCache({snapshot:engine.snapshot(),checkpointWallMs:100,offline:{mode:"model",targetMs:target}});
  const stored = readRuntimeCache(raw), resumed = new SimulationEngine(registry,stored.snapshot);
  await advanceByDay(resumed,reserveOfflineTarget(resumed,0,stored.offline!.targetMs));
  assert.deepEqual(resumed.snapshot(),expected.snapshot());
  assert.throws(() => readRuntimeCache(raw.replace('"targetMs":'+target,'"targetMs":'+(engine.nowMs+OFFLINE_LIMIT_MS+1))),/剩余离线目标/);
  const capped = reserveOfflineTarget(resumed,90*DAY_MS);
  assert.equal(capped-resumed.nowMs,OFFLINE_LIMIT_MS);
  const remainder = resumed.snapshot().clock.remainder;
  assert.equal(reserveOfflineTarget(resumed,1,capped),capped);
  assert.equal(resumed.snapshot().clock.remainder,remainder);
  assert.equal(reserveOfflineTarget(resumed,7,capped-1),capped);
  assert.equal(resumed.snapshot().clock.remainder,remainder);
  const before = resumed.nowMs;
  await advanceByDay(resumed,capped);
  assert.equal(resumed.nowMs-before,7*DAY_MS);
  resumed.setPaused(true);
  assert.equal(reserveOfflineTarget(resumed,DAY_MS),resumed.nowMs);
});

function restoredPlayer(mode?: "model" | "program") {
  const def = officialTown(), engine = def.start();
  const start = engine.nowMs, elapsed = 2 * DAY_MS, target = start + elapsed;
  engine.setRate("offline",1); engine.setRate("online",0);
  const original = writeManualSave(engine.snapshot());
  let wall = 10 * DAY_MS;
  let cache = writeRuntimeCache({checkpointWallMs:wall-elapsed,snapshot:engine.snapshot(),...(mode ? {offline:{mode}} : {})});
  if (!mode) { const v1 = JSON.parse(cache); v1.version = 1; cache = JSON.stringify(v1); }
  const store = {read:()=>cache, write:(value:string)=>{cache=value;}};
  const open = () => playerRuntime(new Date(wall),()=>0,store,false,true,undefined,()=>wall);
  return {open, cache:()=>readRuntimeCache(cache), later:(ms:number)=>{wall+=ms;}, original, start,target};
}
const savedState = (p: ReturnType<typeof playerRuntime>) => readManualSave(p.save()).world.attributes[STATE] as InteractionState;

test("legacy and explicitly program-only operating caches advance with zero provider calls and write local diaries on each elapsed date",async t => {
  const network = t.mock.method(globalThis,"fetch",()=>{throw Error("离线测试意外请求了服务");});
  for (const mode of [undefined,"program"] as const) {
    const f = restoredPlayer(mode), p = f.open();
    await p.continueOffline(); p.tick(); await new Promise(resolve=>setImmediate(resolve));
    assert.equal(p.observe().time,f.target);
    const pages = Object.values(savedState(p).pages);
    assert.equal(pages.length,8); assert.ok(pages.every(page => page.result?.mode === "mock"));
    assert.ok(p.game!.journal().diaryEntries.every(page => page.complete && page.source !== "真实模型"));
    p.close();
  }
  assert.equal(network.mock.callCount(),0);
});

test("cold model restore waits at the first midnight; refresh retains its target and the player can finish without a model",async () => {
  const f = restoredPlayer("model"); let p = f.open();
  await p.continueOffline();
  const midnight = nextVirtualMidnight(f.start);
  assert.equal(p.observe().time,midnight); assert.ok(p.waitingForModel); assert.ok(!p.busy);
  assert.equal(f.cache().offline?.targetMs,f.target);
  p.close();
  p = f.open(); await p.continueOffline();
  assert.equal(p.observe().time,midnight); assert.ok(p.waitingForModel);
  await p.useProgramOffline();
  assert.equal(p.observe().time,f.target); assert.ok(!p.catchingUp);
  assert.deepEqual(f.cache().offline,{mode:"program"});
  assert.ok(Object.values(savedState(p).pages).every(page=>page.result?.mode === "mock"));
  p.close();
});

function transport(t: TestContext, complete: (data: {day?: number|string}) => unknown | Promise<unknown>) {
  return t.mock.method(globalThis,"fetch",async (_url: unknown, init: RequestInit) => {
    const prompt = JSON.parse(String(init.body)).messages.at(-1).content as string;
    const result = prompt.startsWith("{") ? await complete(JSON.parse(prompt)) : {ok:true};
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(result)}}]});
  });
}
const connect = (p: ReturnType<typeof playerRuntime>) =>
  p.interact(g=>g.connect("ordinary","fixture","",{story:"fixture"},local),true);
const page = {diary:"我记下了今天。",refs:[],summaries:[]};

test("the shipped runtime reconnects before advancing, and retains that connection across a hidden tab interval",async t => {
  const days: number[] = [];
  transport(t,data => {
    if (typeof data.day === "number") { days.push(data.day); return candidate; }
    assert.equal(typeof data.day,"string");
    return page;
  });
  const f = restoredPlayer("model"), p = f.open(); await p.continueOffline();
  await connect(p); await p.continueOffline();
  assert.equal(p.observe().time,f.target);
  assert.equal(days.length,2); assert.equal(new Set(days).size,2);
  assert.ok(Object.values(savedState(p).pages).every(d=>d.result?.mode === "model"));
  p.suspend(); f.later(DAY_MS); p.tick(); p.checkpoint(); assert.equal(p.observe().time,f.target);
  await p.resume();
  assert.equal(p.observe().time,f.target+DAY_MS);
  assert.equal(days.length,3); assert.deepEqual(f.cache().offline,{mode:"model"});
  p.close();
});

test("a failed provider lets later days advance with pending diaries; a timed-out day cannot commit a late response",async t => {
  const f = restoredPlayer("model"), p = f.open(); await p.continueOffline();
  const calls = transport(t,()=>{throw Error("离线故障注入");});
  await connect(p); await p.continueOffline();
  assert.equal(p.observe().time,f.target);
  assert.equal(calls.mock.callCount(),3); // One probe, then one failed attempt for each configured task type.
  const jobs = Object.values(savedState(p).jobs);
  assert.ok(jobs.some(j=>j.task === "daily" && j.error === "unavailable"));
  assert.ok(jobs.some(j=>j.task === "daily" && j.status === "ready" && j.attempt === 0));
  p.close();

  const def = officialTown(), engine = def.start();
  const first = nextVirtualMidnight(engine.nowMs), target = first+DAY_MS;
  const late = deferred<{text:string}>(), callsAt: number[] = [];
  await advanceByDay(engine,target,{settleDay:async midnight => {
    const r = new InteractionRunner(engine,def.options,{defaults:{...flashSettings,timeoutMs:5}},
      {deepseek:{async respond() { callsAt.push(engine.nowMs); return late.promise; }}},1,
      {contact:false,accepts:j=>j.task === "story" && j.created === midnight});
    try { await r.run(); } finally { r.close(); }
  }});
  assert.deepEqual(callsAt,[first,target]);
  assert.ok(Object.values(interactionView(engine).jobs).filter(j=>j.task === "story").every(j=>j.error === "timeout"));
  const before = engine.snapshot();
  late.resolve({text:JSON.stringify(candidate)}); await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(engine.snapshot(),before);
});

test("loading a manual save during offline work discards the old ticket and target, including a late reply",async t => {
  const started = deferred<void>(), late = deferred<unknown>();
  transport(t,async () => {started.resolve();return late.promise;});
  const f = restoredPlayer("model"), p = f.open(); await p.continueOffline(); await connect(p); await started.promise;
  const old = p.continueOffline();
  p.checkpoint();
  assert.ok(Object.values((f.cache().snapshot.world.attributes[STATE] as InteractionState).jobs).some(j=>j.status === "running"));
  p.load(f.original); late.resolve(page); await old; await new Promise(resolve=>setImmediate(resolve));
  // The archive branch changes, but the loaded simulation must be exact and ignore the old ticket.
  assert.deepEqual(readManualSave(p.save()),readManualSave(f.original));
  assert.deepEqual(f.cache().offline,{mode:"program"}); assert.ok(!p.catchingUp);
  p.close();
});

test("after closing during a provider call, the restored target reclaims only unfinished work and ignores the old result",async t => {
  const started = deferred<void>(), late = deferred<unknown>();
  let firstStory = true;
  transport(t,async data => {
    if (typeof data.day === "number") {
      if (firstStory) {firstStory=false;started.resolve();return late.promise;}
      return candidate;
    }
    return page;
  });
  const f = restoredPlayer("model");
  let p = f.open(); await p.continueOffline(); await connect(p); await started.promise;
  const old = p.continueOffline();
  p.close();
  const first = Object.values((f.cache().snapshot.world.attributes[STATE] as InteractionState).jobs).find(j=>j.status === "running")!;
  assert.equal(first.task,"story");
  p = f.open(); await p.continueOffline(); await connect(p); await p.continueOffline();
  assert.equal(p.observe().time,f.target);
  assert.equal(savedState(p).jobs[first.id]?.attempt,2);
  const cache = f.cache(); late.resolve({candidate:null}); await old;
  assert.deepEqual(f.cache(),cache);
  p.close();
});
