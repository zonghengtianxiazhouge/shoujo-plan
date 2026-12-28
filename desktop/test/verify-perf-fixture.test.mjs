import {test} from "node:test";
import assert from "node:assert/strict";
import {join,resolve} from "node:path";
import {officialTown} from "../../src/app/town-session.ts";
import {bindMioSession} from "../../src/app/mio-session.ts";
import {readManualSave,readRuntimeCache,writeRuntimeCache} from "../../src/storage/schemas.ts";
import {fixture,benchmarkCheckpoint,runtimeFixtureProof,requireBenchmarkProfile,afterFixtureResume} from "../verify/game.mjs";

test("both rates start from the same generated class scene and accept only matching source data",()=>{
  const normal=fixture(1),fast=fixture(120),a=benchmarkCheckpoint(normal),b=benchmarkCheckpoint(fast);
  assert.equal(normal.data,fixture(1).data);
  assert.equal(a.text,benchmarkCheckpoint(normal).text);
  assert.deepEqual(a.snapshot.world,b.snapshot.world);
  assert.deepEqual(a.scene,b.scene);
  assert.deepEqual([a.scene.lead,a.scene.place,a.scene.action],["澪","classroom","morning-class"]);
  for(const [input,checkpoint] of [[normal,a],[fast,b]]){
    const {snapshot}=readRuntimeCache(checkpoint.text);
    assert.deepEqual(snapshot,readManualSave(input.data));
    assert.equal(snapshot.clock.onlineRateUnits,input.rate*1000);
    assert.equal(snapshot.clock.paused,true);
    assert.throws(()=>readManualSave(checkpoint.text));
    for(const changed of [{nowMs:input.nowMs+1},{rate:2},{sha256:"wrong"},{seed:input.seed+1}])
      assert.throws(()=>benchmarkCheckpoint({...input,...changed}));
  }
});
for(const [rate,at] of [[1,359.75],[1,865],[120,865]]){
  test("paused benchmark journal at "+at+" min ×"+rate+" must record exactly one complete connection cycle",()=>{
    const input=fixture(rate,at),seed=benchmarkCheckpoint(input),town=officialTown();
    const engine=town.restore(readRuntimeCache(seed.text).snapshot),session=bindMioSession(engine,town);
    const port={respond(){throw Error("unexpected model request");}};
    const timeline={id:"life-"+"7".repeat(32),parent:null,forkAt:null};
    const save=(snapshot=engine.snapshot())=>writeRuntimeCache({snapshot,timeline,checkpointWallMs:input.nowMs+100});
    const inspect=raw=>runtimeFixtureProof(seed,raw);
    try{
      assert.throws(()=>inspect(seed.text),/game-authored/);
      assert.throws(()=>inspect(save()),/snapshot differs/);
      for(const [index,online] of [true,false,true,false].entries()){
        session.ordinary(online?port:undefined);
        // Accept only after the first real connect followed by disconnect.
        if(index===1){
          const live=engine.snapshot(),proof=inspect(save());
          assert.deepEqual(live,afterFixtureResume(seed.snapshot));
          assert.deepEqual(proof.random,live.world.random);
          assert.equal(proof.atMs,input.nowMs);assert.equal(proof.fixtureSha256,input.sha256);
          assert.throws(()=>inspect(writeRuntimeCache({snapshot:live,checkpointWallMs:1})),/timeline/);
          const changed=structuredClone(live);changed.world.random.state=(changed.world.random.state^1)>>>0;
          assert.throws(()=>inspect(save(changed)),/snapshot differs/);
          engine.setPaused(false);assert.throws(()=>inspect(save()),/snapshot differs/);engine.setPaused(true);
        }else assert.throws(()=>inspect(save()),/snapshot differs/);
      }
      assert.deepEqual(engine.snapshot(),afterFixtureResume(afterFixtureResume(seed.snapshot)));
      assert.deepEqual(seed.snapshot,readManualSave(input.data));
    }finally{session.close();}
  });
}
test("only the current game origin and one strict child profile permit benchmark setup",()=>{
  const root=resolve("run"),profile=join(root,"profile"),url="shoujo://game/index.html?meter";
  const validate=(dirs,location=url,kind="electron")=>requireBenchmarkProfile({
    kind,page:{url:()=>location},cp:{spawnargs:dirs.map(d=>"--user-data-dir="+d)}
  },root);
  validate([profile]);
  for(const dirs of [[],[profile,profile],[root],[root+"-other"],["relative"]])assert.throws(()=>validate(dirs));
  for(const location of ["file:///index.html","shoujo://other/index.html","shoujo://game/test.html"])assert.throws(()=>validate([profile],location));
  assert.throws(()=>validate([profile],url,"html"));
});

test("a school enrollment during program-only resume is diagnosed and rejected",()=>{
  const input=fixture(1,359.75),seed=benchmarkCheckpoint(input),town=officialTown();
  const engine=town.restore(seed.snapshot),session=bindMioSession(engine,town);
  try{
    session.ordinary({respond(){throw Error("unexpected model request");}});
    session.enablePairs();
    session.ordinary(undefined);
    const timeline={id:"life-"+"7".repeat(32),parent:null,forkAt:null};
    const raw=writeRuntimeCache({snapshot:engine.snapshot(),timeline,checkpointWallMs:input.nowMs+100});
    assert.throws(()=>runtimeFixtureProof(seed,raw),/journal\[\d+\] pair\.edition vs mind\.v1\.online/);
  }finally{session.close();}
});
