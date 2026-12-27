import test from "node:test";
import assert from "node:assert/strict";
import {fixture,benchmarkCheckpoint} from "../verify/game.mjs";
import {hostedRecovery,assertRecoveredCheckpoint,assertResumedCheckpoint} from "../verify/recovery.mjs";
import {officialTown} from "../../src/app/town-session.ts";
import {bindMioSession} from "../../src/app/mio-session.ts";
import {readRuntimeCache,writeRuntimeCache} from "../../src/storage/schemas.ts";

test("renderer fault probe requires a disposable hosted Windows worker",()=>{
  const hosted={GITHUB_ACTIONS:"true",RUNNER_ENVIRONMENT:"github-hosted",RUNNER_OS:"Windows"};
  assert.ok(hostedRecovery("win32",hosted));
  for(const env of [{},{...hosted,RUNNER_ENVIRONMENT:"self-hosted"},{...hosted,GITHUB_ACTIONS:"false"},{...hosted,RUNNER_OS:"Linux"}])
    assert.equal(hostedRecovery("win32",env),false);
  assert.equal(hostedRecovery("linux",hosted),false);
});
test("recovery is exact before the player clicks; only one real connection may follow",()=>{
  const town=officialTown(),e=town.start(undefined,"aoniwa-opening");
  const session=bindMioSession(e,town),canary=fixture(1,686).data;
  const port={async respond(){throw Error("No requests in this fixture");}};
  session.ordinary(port);session.ordinary(undefined);e.setPaused(true);
  const save=()=>writeRuntimeCache({checkpointWallMs:1234,snapshot:e.snapshot(),
    timeline:{id:"life-"+"b".repeat(32),parent:null,forkAt:null}});
  const before=save();session.ordinary(port);const after=save();
  assert.ok(assertResumedCheckpoint(before,before,after,canary).beforeConnect.paused);
  assert.throws(()=>assertResumedCheckpoint(before,after,after,canary),/differs/);
  assert.throws(()=>assertResumedCheckpoint(before,before,before,canary),/differs/);
  session.ordinary(undefined);session.ordinary(port);
  assert.throws(()=>assertResumedCheckpoint(before,before,save(),canary),/differs/);
});
test("recovery rejects a manual save, wrong timeline, wrong RNG and changed pause",()=>{
  const fx=fixture(120),canary=fixture(1,686).data;
  const seed=readRuntimeCache(benchmarkCheckpoint(fx).text);
  const timeline={id:"life-"+"a".repeat(32),parent:null,forkAt:null};
  const before=writeRuntimeCache({...seed,timeline});
  const after=writeRuntimeCache({...seed,timeline,checkpointWallMs:seed.checkpointWallMs+100});
  const proof=assertRecoveredCheckpoint(before,after,canary);
  assert.equal(proof.paused,true);assert.equal(proof.docBornAt,undefined);
  assert.deepEqual(proof.random,seed.snapshot.world.random);
  assert.throws(()=>assertRecoveredCheckpoint(before,canary,canary),/shoujo\.debug\.cache/);
  assert.throws(()=>assertRecoveredCheckpoint(before,after,fx.data),/different world/);
  assert.throws(()=>assertRecoveredCheckpoint(before,writeRuntimeCache(seed),canary),/timeline/);
  const w=seed.snapshot.world,clock=seed.snapshot.clock;
  const tamper=snapshot=>writeRuntimeCache({...seed,timeline,snapshot});
  assert.throws(()=>assertRecoveredCheckpoint(before,tamper({...seed.snapshot,clock:{...clock,paused:false}}),canary),/differs/);
  assert.throws(()=>assertRecoveredCheckpoint(before,tamper({...seed.snapshot,world:{...w,random:{...w.random,state:(w.random.state^1)>>>0}}}),canary),/differs/);
});
