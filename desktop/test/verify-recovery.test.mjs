import {test} from "node:test";
import assert from "node:assert/strict";
import {hostedRecovery,assertRecoveredCheckpoint,assertResumedCheckpoint} from "../verify/recovery.mjs";
import {hostedWindows} from "../verify/ordinary-launch.mjs";
import {fixture,benchmarkCheckpoint} from "../verify/game.mjs";
import {officialTown} from "../../src/app/town-session.ts";
import {bindMioSession} from "../../src/app/mio-session.ts";
import {readRuntimeCache,writeRuntimeCache} from "../../src/storage/schemas.ts";
import {resolve} from "node:path";

test("native crash and zero-argument launch are confined to disposable Windows workers",()=>{
  const ci={GITHUB_ACTIONS:"true",RUNNER_OS:"Windows",RUNNER_ENVIRONMENT:"github-hosted",RUNNER_TEMP:resolve("isolated")};
  for(const gate of [hostedWindows,hostedRecovery]){
    assert.equal(gate("win32",ci),true);
    assert.equal(gate("linux",ci),false);assert.equal(gate("win32",{}),false);
    for(const patch of [{GITHUB_ACTIONS:"false"},{RUNNER_OS:"Linux"},{RUNNER_ENVIRONMENT:"self-hosted"}])
      assert.equal(gate("win32",{...ci,...patch}),false);
  }
  assert.equal(hostedWindows("win32",{...ci,RUNNER_TEMP:"relative"}),false);
});

const timeline={id:"life-"+"a".repeat(32),forkAt:null,parent:null};
test("only the wall anchor may change while the recovered title awaits input",()=>{
  const fx=fixture(120),manual=fixture(1,686).data;
  const base={...readRuntimeCache(benchmarkCheckpoint(fx).text),timeline};
  const committed=writeRuntimeCache(base);
  const read=(next,marker=manual)=>assertRecoveredCheckpoint(committed,next,marker);
  const reopened=writeRuntimeCache({...base,checkpointWallMs:base.checkpointWallMs+100});
  const proof=read(reopened);
  assert.equal(proof.timeMs,fx.nowMs);assert.ok(proof.paused&&proof.unforkedTimeline);
  assert.equal(proof.canaryMatchesRuntime,false);assert.equal(proof.onlineRate,120);
  assert.deepEqual(proof.random,base.snapshot.world.random);
  assert.throws(()=>read(manual));assert.throws(()=>read(reopened,fx.data),/different world/);
  for(const change of [
    c=>{c.timeline=undefined;},
    c=>{c.timeline.id="life-"+"b".repeat(32);},
    c=>{c.snapshot.clock.paused=false;},
    c=>{c.snapshot.world.random.state=(c.snapshot.world.random.state^1)>>>0;}
  ]){
    const altered=structuredClone(base);change(altered);
    assert.throws(()=>read(writeRuntimeCache(altered)),/timeline|differs/);
  }
});
test("recovering a disconnected town does not reconnect until the player chooses Continue exactly once",()=>{
  const town=officialTown(),engine=town.start(undefined,"aoniwa-opening"),session=bindMioSession(engine,town);
  const port={respond(){throw Error("unexpected call");}},manual=fixture(1,686).data;
  const save=()=>writeRuntimeCache({snapshot:engine.snapshot(),timeline,checkpointWallMs:1234});
  try{
    session.ordinary(port);session.ordinary(undefined);engine.setPaused(true);
    const before=save();session.ordinary(port);const once=save();
    session.ordinary(undefined);session.ordinary(port);const twice=save();
    const attempts=[[before,before],[before,once],[once,once],[before,twice]];
    for(const [title,play] of attempts){
      const verify=()=>assertResumedCheckpoint(before,title,play,manual);
      if(title===before&&play===once)assert.equal(verify().beforeConnect.paused,true);
      else assert.throws(verify,/differs/);
    }
    assert.notEqual(before,once);assert.notEqual(once,twice);
  }finally{session.close();}
});
