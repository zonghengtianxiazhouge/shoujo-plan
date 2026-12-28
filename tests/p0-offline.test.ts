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

const offerAt=900;
const candidate={candidate:{kind:"graph",causes:[],nodes:[
  {id:"book",kind:"activity",use:"reading",offerAt,window:[960,1050],next:{done:"completed"}},
]}};
const planned: TaskPort = {async respond(req) {
  return req.task === "story" ? {text:JSON.stringify(candidate)} : townInteractionMock.respond(req);
}};

async function catchUpWithPlans(split:boolean) {
  const def = mechanismTown();
  let engine = def.start();
  const first = nextVirtualMidnight(engine.nowMs), target = first+DAY_MS+18*60*MINUTE;
  const tasks:string[] = [];
  const port: TaskPort = {async respond(req) {tasks.push(req.task);return planned.respond(req);}};
  for (const end of split ? [first,target] : [target]) {
    const session = bindMioSession(engine,def);
    try {
      session.ordinary(port,true);
      assert.equal(await advanceByDay(engine,end,{settleDay:session.settleOfflineDay}),"complete");
    } finally { session.close(); }
    if (end===first) engine = def.restore(readManualSave(writeManualSave(engine.snapshot())));
  }
  const jobs = Object.values(interactionView(engine).jobs);
  const proposals = jobs.filter(j=>j.task==="story");
  assert.deepEqual(tasks.filter(t=>t==="story"),["story","story"]);
  assert.equal(tasks.filter(t=>t==="daily").length,8);
  assert.ok(tasks.every(t=>t==="story" || t==="daily"));
  assert.ok(proposals.every(j=>j.status==="done" && j.attempt===1));
  const id = "model-"+proposals.find(j=>j.created===first)!.id;
  const facts = storyView(engine).facts.filter(f=>f.chain===id);
  assert.equal(facts.filter(f=>f.tag==="proposal-activity-reading-accept" && f.at===first+offerAt*MINUTE).length,1);
  assert.equal(facts.filter(f=>f.tag==="proposal-activity-reading-done" && f.at>=first+960*MINUTE && f.at<first+1050*MINUTE).length,1);
  return engine.snapshot();
}

test("实验补算：第一晚自愿预约，次日履约；午夜读档不重约、不补发主动对话",async()=>{
  const direct = await catchUpWithPlans(false);
  assert.deepEqual(await catchUpWithPlans(true),direct);
});

test("中断时冻结实际午夜，目标时刻和小数余量只结算一次",async()=>{
  const registry = createDebugRegistry(), engine = new SimulationEngine(registry,{seed:4,startMs:DAY_MS-6});
  engine.setRate("offline",.333);
  const snap = engine.snapshot(), duration = 53;
  const expected = new SimulationEngine(registry,snap); expected.catchUp(duration);
  const target = reserveOfflineTarget(engine,duration);
  assert.equal(await advanceByDay(engine,target,{settleDay:()=>false}),"waiting");
  const raw = writeRuntimeCache({snapshot:engine.snapshot(),checkpointWallMs:100,offline:{mode:"model",targetMs:target}});
  const stored = readRuntimeCache(raw), resumed = new SimulationEngine(registry,stored.snapshot);
  assert.equal(resumed.nowMs,DAY_MS);
  const before = resumed.snapshot();
  assert.equal(await advanceByDay(resumed,target,{signal:AbortSignal.abort()}),"canceled");
  assert.deepEqual(resumed.snapshot(),before);
  const remaining = reserveOfflineTarget(resumed,0,stored.offline!.targetMs);
  assert.equal(await advanceByDay(resumed,remaining),"complete");
  assert.deepEqual(resumed.snapshot(),expected.snapshot());
  for (const bad of [DAY_MS-1,DAY_MS+OFFLINE_LIMIT_MS+1]) {
    const edited = JSON.parse(raw);
    edited.data.offline.targetMs = bad;
    assert.throws(()=>readRuntimeCache(JSON.stringify(edited)),/剩余离线目标/);
  }
  const capped = reserveOfflineTarget(resumed,90*DAY_MS);
  assert.equal(capped-resumed.nowMs,OFFLINE_LIMIT_MS);
  const remainder = resumed.snapshot().clock.remainder;
  for (const [elapsed,offset] of [[1,0],[7,1]] as const) {
    assert.equal(reserveOfflineTarget(resumed,elapsed,capped-offset),capped);
    assert.equal(resumed.snapshot().clock.remainder,remainder);
  }
  await advanceByDay(resumed,capped);
  assert.equal(resumed.nowMs-remaining,7*DAY_MS);
  resumed.setPaused(true);
  assert.equal(reserveOfflineTarget(resumed,DAY_MS),resumed.nowMs);
});

test("玩家世界不写补算字段；注入补算请求会阻止启动，正常继续也不追赶现实时间",async t=>{
  const network = t.mock.method(globalThis,"fetch",()=>{throw Error("不可补发");});
  const initial = officialTown().start(19,"aoniwa");
  initial.setRate("offline",30);
  for (const mode of ["model","program"] as const) {
    const offline = {mode,targetMs:initial.nowMs+DAY_MS};
    let raw=writeRuntimeCache({snapshot:initial.snapshot(),checkpointWallMs:10,offline});
    const payload = JSON.parse(raw);
    assert.equal(payload.data.offline,undefined);
    assert.equal(payload.data.snapshot.clock.offlineRateUnits,undefined);
    const {data}=payload;
    for(const changed of [
      {...data,offline},
      {...data,snapshot:{...data.snapshot,clock:{...data.snapshot.clock,offlineRateUnits:30000}}}
    ]){
      const damaged=JSON.stringify({...payload,data:changed});
      let writes=0;
      assert.throws(()=>playerRuntime(new Date(30*DAY_MS),()=>0,{read:()=>damaged,write:()=>{writes++;}},false,true));
      assert.equal(writes,0);
    }
    const store = {read:()=>raw,write:(s:string)=>{raw=s;}};
    for (const date of [30*DAY_MS,60*DAY_MS]) {
      const player = playerRuntime(new Date(date),()=>0,store,false,true);
      try {
        player.tick();
        await player.settled();
        assert.equal(player.observe().time,initial.nowMs);
        assert.equal(player.returnReview,undefined);
        assert.equal(player.busy,false);
        assert.equal(player.game!.journal().diaryEntries.length,0);
      } finally {player.close();}
      const decoded = readRuntimeCache(raw,true);
      assert.equal(decoded.offline,undefined);
      assert.equal(decoded.snapshot.clock.offlineRateUnits,0);
    }
  }
  assert.equal(network.mock.callCount(),0);
});
