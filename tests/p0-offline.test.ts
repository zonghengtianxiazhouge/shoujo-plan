import { mechanismTown } from "./fixtures/mechanism-town.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { advanceByDay } from "../src/adapters/offline-simulation.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { reserveOfflineTarget } from "../src/app/session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS, nextVirtualMidnight, OFFLINE_LIMIT_MS } from "../src/core/clock.ts";
import { SimulationEngine } from "../src/core/engine.ts";
import { createDebugRegistry } from "../src/debug/rules.ts";
import { interactionView } from "../src/interaction/state.ts";
import { MINUTE } from "../src/life/types.ts";
import type { TaskPort } from "../src/model/tasks.ts";
import { townInteractionMock } from "../src/model/town-mock.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { readManualSave, readRuntimeCache, writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { storyView } from "../src/story/runtime.ts";

const candidate = {candidate:{activity:"reading",earliest:960,latest:1080}};
const planned: TaskPort = {async respond(req) {
  return req.task === "story" ? {text:JSON.stringify(candidate)} : townInteractionMock.respond(req);
}};
test("offline day one creates a voluntary appointment that is executed during day two of the same catch-up",async () => {
  const def = mechanismTown();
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

test("客户端不再接手实验用补算任务：缓存中的意图、日期和倍率都不能推动世界或触发调用",async t=>{
  const network=t.mock.method(globalThis,"fetch",()=>{throw Error("不可补发");});
  const initial=officialTown().start(19,"aoniwa");
  initial.setRate("offline",30);
  for(const mode of ["model","program"] as const){
    const snapshot=initial.snapshot();
    let raw=writeRuntimeCache({snapshot,checkpointWallMs:10,offline:{mode,targetMs:initial.nowMs+DAY_MS}});
    const store={read:()=>raw,write:(s:string)=>{raw=s;}};
    for(let i=1;i<=2;i++){
      const p=playerRuntime(new Date(30*DAY_MS*i),()=>0,store,false,true);
      try{
        p.tick();
        assert.equal(p.observe().time,initial.nowMs);
        assert.equal(p.returnReview,undefined);
        assert.equal(p.busy,false);
        assert.equal(p.game!.journal().diaryEntries.length,0);
        await p.settled();
      }finally{p.close();}
      assert.equal(readRuntimeCache(raw).offline,undefined);
    }
  }
  assert.equal(network.mock.callCount(),0);
});
