import test from "node:test";
import assert from "node:assert/strict";
import {join,resolve} from "node:path";
import {officialTown} from "../../src/app/town-session.ts";
import {readManualSave,readRuntimeCache,writeManualSave,writeRuntimeCache} from "../../src/storage/schemas.ts";
import {fixture,hash,benchmarkCheckpoint,runtimeFixtureProof,requireBenchmarkProfile} from "../verify/game.mjs";

test("the two rate fixtures preserve an identical official town at the same virtual time",()=>{
  const one=fixture(1),fast=fixture(120);
  const a=benchmarkCheckpoint(one),b=benchmarkCheckpoint(fast);
  assert.equal(a.snapshot.world.nowMs,b.snapshot.world.nowMs);
  assert.equal(a.snapshot.clock.onlineRateUnits,1000);assert.equal(b.snapshot.clock.onlineRateUnits,120000);
  assert.equal(a.snapshot.clock.paused,true);assert.equal(b.snapshot.clock.paused,true);
  assert.deepEqual(a.snapshot.world,b.snapshot.world);
  assert.deepEqual(a.scene,b.scene);
  assert.equal(a.scene.lead,"澪");assert.equal(a.scene.place,"classroom");assert.equal(a.scene.action,"morning-class");
  assert.deepEqual(readRuntimeCache(a.text).snapshot,readManualSave(one.data));
  assert.equal(hash(a.text),hash(benchmarkCheckpoint(one).text));
  assert.throws(()=>benchmarkCheckpoint({...one,sha256:"wrong"}),/source digest mismatch/);
  assert.throws(()=>readManualSave(a.text),/手动存档|shoujo\.debug\.save/);
});

test("restored checkpoint proof requires a game-shaped write and checks full world identity",()=>{
  const fx=fixture(120),seeded=benchmarkCheckpoint(fx);
  const resumed=officialTown().restore(readRuntimeCache(seeded.text).snapshot).snapshot();
  const liveText=writeRuntimeCache({checkpointWallMs:fx.nowMs+1000,snapshot:resumed,
    timeline:{id:"life-"+"1".repeat(32),forkAt:null,parent:null},offline:{mode:"program"}});
  assert.throws(()=>runtimeFixtureProof(seeded,seeded.text,fx.sha256),/No game-authored/);
  assert.throws(()=>runtimeFixtureProof(seeded,writeRuntimeCache({snapshot:resumed,checkpointWallMs:100}),fx.sha256),/timeline/);
  const proof=runtimeFixtureProof(seeded,liveText,fx.sha256);
  assert.equal(proof.fixtureSha256,hash(writeManualSave(resumed)));
  assert.deepEqual(proof.random,resumed.world.random);assert.equal(proof.atMs,fx.nowMs);
  const copy=readRuntimeCache(liveText);
  const tampered=writeRuntimeCache({...copy,snapshot:{...copy.snapshot,
    world:{...copy.snapshot.world,random:{...copy.snapshot.world.random,state:(copy.snapshot.world.random.state^1)>>>0}}}});
  assert.throws(()=>runtimeFixtureProof(seeded,tampered,fx.sha256),/snapshot digest mismatch/);
});

test("fixture preparation requires the launched, nested temporary profile and formal origin",()=>{
  const root=resolve("benchmark-dir"),profile=join(root,"proof-profile"),s="--user-data-dir=";
  const app=(kind,url,args=[s+profile])=>({kind,page:{url:()=>url},cp:{spawnargs:args}});
  assert.doesNotThrow(()=>requireBenchmarkProfile(app("electron","shoujo://game/index.html?meter"),root));
  assert.doesNotThrow(()=>requireBenchmarkProfile(app("html","file:///bench/entry.html?meter"),root));
  assert.throws(()=>requireBenchmarkProfile(app("electron","shoujo://game/index.html",[s+root]),root),/outside/);
  assert.throws(()=>requireBenchmarkProfile(app("electron","shoujo://game/index.html",[s+resolve("benchmark-dir-other")]),root),/outside/);
  assert.throws(()=>requireBenchmarkProfile(app("electron","shoujo://game/index.html",[]),root),/isolated/);
  assert.throws(()=>requireBenchmarkProfile(app("electron","file:///bench/entry.html?meter"),root),/formal game/);
});
