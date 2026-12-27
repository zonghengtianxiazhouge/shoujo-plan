import test from "node:test";
import assert from "node:assert/strict";
import {officialTown} from "../../src/app/town-session.ts";
import {writeRuntimeCache} from "../../src/storage/schemas.ts";
import {resumeTestTown} from "../../tools/frontend-browser.mjs";
import {enterTestTown} from "../../tools/model-entry-fixture.mjs";
import {verifyRunningCheckpoint} from "../verify/functional.mjs";
import {requireDialogExit} from "../verify/process.mjs";

test("a heading without a title or a title without verification cannot pass Windows entry",async()=>{
  for(const title of [false,true]){
    const page={locator:selector=>({
      waitFor:async()=>{if(selector==="#town-start:enabled"&&!title)throw Error("No title");},
      innerText:async()=>"继续游戏",count:async()=>selector===".entry-sheet"?0:1,
      isVisible:async()=>selector==="#page-heading"||title,
    })};
    for(const open of [enterTestTown,resumeTestTown])
      await assert.rejects(open(page),title?/verification card/:/No title/);
  }
});

test("running restart compares the actual close commit, not a lower bound on the time at the title",()=>{
  const e=officialTown().start(undefined,"aoniwa");
  const timeline={id:"life-"+"1".repeat(32),forkAt:null,parent:null},from=e.nowMs;
  const write=()=>writeRuntimeCache({snapshot:e.snapshot(),timeline,checkpointWallMs:from+700});
  e.setPaused(false);e.setRate("online",1);e.advanceVirtual(700);
  const actual=write(),bounds={timeline,from,preClose:from+500,elapsed:900};
  assert.equal(verifyRunningCheckpoint(actual,actual,bounds).saved,from+700);
  assert.throws(()=>verifyRunningCheckpoint(undefined,actual,bounds),/No closing checkpoint/);
  e.advanceVirtual(86_400_000);
  const tomorrow=write();
  assert.throws(()=>verifyRunningCheckpoint(actual,tomorrow,bounds),/changed the committed checkpoint/);
  assert.throws(()=>verifyRunningCheckpoint(tomorrow,tomorrow,bounds),/Invalid 1×/);
});

test("a closed WebGL error page is insufficient without a natural zero-code process exit",async()=>{
  const exit=(exitCode,signalCode=null,killed=false)=>requireDialogExit({cp:{exitCode,signalCode,killed}},0);
  assert.deepEqual(await exit(0),{nodeExitCode:0,nodeSignal:null});
  for(const args of [[null],[1],[null,"SIGTERM"],[0,null,true]])
    await assert.rejects(exit(...args),/did not close its game process normally/);
});
