import {test} from "node:test";
import assert from "node:assert/strict";
import {finishChild,requireDialogExit,requireCleanExit} from "../verify/process.mjs";
import {watchExits,finishChecks} from "../verify/functional-plan.mjs";
import {verifyRunningCheckpoint} from "../verify/functional.mjs";
import {officialTown} from "../../src/app/town-session.ts";
import {writeRuntimeCache} from "../../src/storage/schemas.ts";
import {resumeTestTown} from "../../tools/frontend-browser.mjs";
import {enterTestTown} from "../../tools/model-entry-fixture.mjs";

const child=(overrides={})=>({pid:7,exitCode:0,signalCode:null,killed:false,kill(){this.killed=true;},...overrides});
const finish=cp=>finishChild(cp,0,()=>assert.fail("unexpected stop"));
const report=()=>({checks:[{name:"interaction",status:"pass"}],failures:[]});

test("successful business checks do not hide a relaunch that needed taskkill",async()=>{
  for(const method of ["timeout","bad-code","terminated"]){
    const r=report(),watch=watchExits(r,"restart");
    watch(5)(await finish(child({pid:5})));
    const hung=child({exitCode:null}),closed=watch(hung.pid);
    const exit=await finishChild(hung,0,async pid=>{
      assert.equal(pid,hung.pid);
      if(method==="timeout")throw Object.assign(Error("deadline"),{timedOut:true});
      if(method==="bad-code")return {code:1,signal:null};
      hung.exitCode=0;
      return {code:0,signal:null};
    });
    closed(exit);
    watch(8)(await finish(child({pid:8})));
    assert.equal(finishChecks(r),"failed");
    assert.deepEqual(r.failures,["restart-window-2-exit-failed"]);
    assert.deepEqual(r.exits.map(w=>w.status),["clean","failed","clean"]);
    assert.equal(exit.forced,true);
    assert.equal(exit.treeKill.unverified,method!=="terminated");
    assert.equal(hung.killed,method!=="terminated");
    if(method==="timeout")assert.equal(r.exits[1].exit.treeKill.timedOut,true);
  }
});
test("an expected scene error does not authorize a host crash, signal, kill or missing exit record",async()=>{
  for(const variant of [{},{exitCode:5},{exitCode:null,signalCode:"SIGTERM"},{killed:true}]){
    const cp=child(variant),r=report(),ok=!Object.keys(variant).length;
    const dialog=requireDialogExit({cp},0);
    if(ok)assert.deepEqual(await dialog,{nodeExitCode:0,nodeSignal:null});
    else await assert.rejects(dialog,e=>e.exitEvidence.nodeExitCode===cp.exitCode);
    watchExits(r,"no-webgl")(cp.pid)(await finish(cp));
    assert.equal(finishChecks(r),ok?"completed":"failed");
  }
  const pending=report();watchExits(pending,"missing-asset")(11);
  assert.equal(finishChecks(pending),"failed");
  assert.deepEqual(pending.failures,["missing-asset-window-1-exit-pending"]);
  await assert.rejects(requireDialogExit({cp:child({exitCode:null})},0),/normally/);
});
test("a real close requires matching native and Node success",()=>{
  const native={closeDelivered:true,exited:true,exitCode:0},ok={native,nodeExitCode:0,nodeSignal:null};
  assert.equal(requireCleanExit(ok),ok);
  for(const change of [{native:null},{nodeSignal:"SIGTERM"},{nodeExitCode:null},{nodeExitCode:1},
    ...[{closeDelivered:false},{exited:false},{exitCode:null},{exitCode:3221225477}].map(patch=>({native:{...native,...patch}}))]){
    const evidence={...ok,...change};
    assert.throws(()=>requireCleanExit(evidence),e=>e.exitEvidence===evidence);
  }
});
test("the time displayed after restart must come from the exact committed running checkpoint",()=>{
  const e=officialTown().start(undefined,"aoniwa");
  const timeline={id:"life-"+"1".repeat(32),parent:null,forkAt:null},from=e.nowMs;
  const bounds={from,timeline,elapsed:900,preClose:from+500};
  const save=()=>writeRuntimeCache({timeline,snapshot:e.snapshot(),checkpointWallMs:from+700});
  e.setRate("online",1);e.setPaused(false);e.advanceVirtual(700);
  const real=save();
  assert.deepEqual(verifyRunningCheckpoint(real,real,bounds),{saved:from+700,checkpointWallMs:from+700});
  e.advanceVirtual(1200);
  const late=save();
  for(const [commit,title,changes] of [[undefined,real,{}],[real,late,{}],[late,late,{}],
    [real,real,{preClose:from+701}],[real,real,{timeline:{...timeline,parent:"different"}}]])
    assert.throws(()=>verifyRunningCheckpoint(commit,title,{...bounds,...changes}));
});
test("neither a mounted game heading nor a continue button is a verified entry",async()=>{
  for(const route of [resumeTestTown,enterTestTown]){
    for(const fail of ["title","verification","remembered"]){
      const page={locator:selector=>({
        waitFor:async()=>{if(fail==="title"&&selector==="#town-start:enabled")throw Error("title pending");},
        innerText:async()=>"继续游戏",getAttribute:async()=>"true",
        count:async()=>selector===".entry-sheet"&&fail==="verification"?0:1,
        isVisible:async()=>true,click:async()=>assert.fail("no profile may be probed")
      })};
      await assert.rejects(route(page),/title pending|verification card|remembered model/);
    }
  }
});
