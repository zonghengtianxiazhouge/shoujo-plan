// A real cold scene, not the restart test: keep reading long enough for the
// actor to finish loading while the first town frame would normally be drawn.
import assert from "node:assert/strict";
import {temporary} from "../storage.mjs";
import {join,resolve} from "node:path";
import {readRuntimeCache} from "../../src/storage/schemas.ts";
import {checkpoint,settings} from "../../tools/frontend-browser.mjs";
import {enterTestTown} from "../../tools/model-entry-fixture.mjs";
import {fixture,benchmarkCheckpoint,requireBenchmarkProfile,requireScene,closeGame,afterFixtureResume,titleCheckpoint} from "./game.mjs";
import {launch,requireCleanExit,normalExit} from "./process.mjs";

assert.equal(process.argv.length,3,"Pass the packaged Windows EXE");
await using tmp=await temporary("settings-");
const app=await launch("electron",{exe:resolve(process.argv[2]),width:1280,height:720,graphics:"software"},join(tmp.path,"profile"));
const p=app.page,errors=[];
p.on("pageerror",e=>errors.push(e.message));
try{
  await p.locator("#town-start").waitFor();
  requireBenchmarkProfile(app,tmp.path);
  const seed=benchmarkCheckpoint(fixture(1));
  await checkpoint(p,seed.text);
  await p.evaluate(()=>history.replaceState(null,"",location.pathname+"?meter"));
  await p.addInitScript(()=>{
    window.framesSeen=[];
    document.addEventListener("life-frame",({detail:f})=>{
      const covered=!!document.querySelector("#scene-sheet[open]");
      window.framesSeen.push({covered,triangles:f.triangles,time:f.time,paused:f.paused});
    },true);
  });
  await p.reload({waitUntil:"domcontentloaded"});
  assert.equal(await titleCheckpoint(p),seed.text,"Title changed the checkpoint before connecting");
  await enterTestTown(p,{programOnly:true});
  await settings(p,"models");
  await p.locator("#ordinary-off").click();
  await p.locator("#ordinary-status").filter({hasText:"离线示例"}).waitFor();
  await p.locator("#life-canvas[data-actor-inventory]").waitFor({state:"attached",timeout:55_000});
  const expected=afterFixtureResume(seed.snapshot);
  const frozen=async()=>{
    const current=readRuntimeCache(await checkpoint(p));
    assert.deepEqual(current.snapshot,expected);
  };
  for(const category of ["models","general","appearance"]){
    await settings(p,category);
    await p.waitForTimeout(2400);
    assert.ok(await p.locator("#scene-sheet[open]").isVisible());
    assert.equal(await p.evaluate(()=>window.framesSeen.length),0,"Drew under "+category);
    await frozen();
  }
  await requireScene(p);
  await p.waitForFunction(()=>window.framesSeen.length>0);
  const first=await p.evaluate(()=>window.framesSeen[0]);
  assert.ok(!first.covered&&first.paused&&first.triangles>0);
  assert.equal(first.time,seed.snapshot.world.nowMs);
  await frozen();
  assert.deepEqual(errors,[]);
  requireCleanExit(await normalExit(app));
  console.log("No covered draw. Same paused world after return.",first);
}finally{await closeGame(app);}
