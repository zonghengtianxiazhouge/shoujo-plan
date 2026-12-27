import test from "node:test";
import assert from "node:assert/strict";
import {join,resolve} from "node:path";
import {officialTown} from "../../src/app/town-session.ts";
import {bindMioSession} from "../../src/app/mio-session.ts";
import {readManualSave,readRuntimeCache,writeRuntimeCache} from "../../src/storage/schemas.ts";
import {fixture,hash,benchmarkCheckpoint,runtimeFixtureProof,requireBenchmarkProfile,afterFixtureResume} from "../verify/game.mjs";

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

for(const [rate,minutes] of [[1,359.75],[1,865],[120,865]])test("paused "+minutes+" min / "+rate+"×: one connection cycle per resume, no other change",()=>{
  const fx=fixture(rate,minutes),seed=benchmarkCheckpoint(fx),town=officialTown();
  const engine=town.restore(readRuntimeCache(seed.text).snapshot),session=bindMioSession(engine,town);
  const port={async respond(){throw Error("No model requests in a paused fixture");}};
  const timeline={id:"life-"+"1".repeat(32),forkAt:null,parent:null};
  const save=(snapshot=engine.snapshot())=>writeRuntimeCache({checkpointWallMs:fx.nowMs+1000,snapshot,timeline});
  const reject=()=>assert.throws(()=>runtimeFixtureProof(seed,save()),/snapshot differs/);
  assert.deepEqual(engine.snapshot(),seed.snapshot);
  assert.throws(()=>runtimeFixtureProof(seed,seed.text),/No game-authored/);
  reject(); // A new timeline with no connection is not a valid resume.
  session.ordinary(port);reject();
  session.ordinary(undefined);
  const once=engine.snapshot(),proof=runtimeFixtureProof(seed,save());
  assert.equal(proof.fixtureSha256,fx.sha256);
  assert.deepEqual(proof.random,once.world.random);assert.equal(proof.atMs,fx.nowMs);
  assert.throws(()=>runtimeFixtureProof(seed,writeRuntimeCache({snapshot:once,checkpointWallMs:100})),/timeline/);
  const random=once.world.random;
  const changed={...once,world:{...once.world,random:{...random,state:(random.state^1)>>>0}}};
  assert.throws(()=>runtimeFixtureProof(seed,save(changed)),/snapshot differs/);
  engine.setPaused(false);reject();engine.setPaused(true);
  session.ordinary(port);session.ordinary(undefined);
  reject(); // Two cycles only belong to the second resume.
  assert.deepEqual(engine.snapshot(),afterFixtureResume(once));
  assert.deepEqual(seed.snapshot,readManualSave(fx.data));
  session.close();
});

test("fixture preparation requires the launched, nested temporary profile and formal origin",()=>{
  const root=resolve("benchmark-dir"),profile=join(root,"proof-profile"),s="--user-data-dir=";
  const app=(kind,url,args=[s+profile])=>({kind,page:{url:()=>url},cp:{spawnargs:args}});
  assert.doesNotThrow(()=>requireBenchmarkProfile(app("electron","shoujo://game/index.html?meter"),root));
  assert.throws(()=>requireBenchmarkProfile(app("html","file:///bench/entry.html?meter"),root),/formal game/);
  assert.throws(()=>requireBenchmarkProfile(app("electron","shoujo://game/index.html",[s+root]),root),/outside/);
  assert.throws(()=>requireBenchmarkProfile(app("electron","shoujo://game/index.html",[s+resolve("benchmark-dir-other")]),root),/outside/);
  assert.throws(()=>requireBenchmarkProfile(app("electron","shoujo://game/index.html",[]),root),/isolated/);
  assert.throws(()=>requireBenchmarkProfile(app("electron","file:///bench/entry.html?meter"),root),/formal game/);
});
