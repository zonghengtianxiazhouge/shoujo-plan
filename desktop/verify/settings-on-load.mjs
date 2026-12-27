// A real cold scene, not the restart test: keep reading long enough for the
// actor to finish loading while the first town frame would normally be drawn.
import assert from "node:assert/strict";
import {mkdtempDisposable} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {readRuntimeCache} from "../../src/storage/schemas.ts";
import {checkpoint,settings} from "../../tools/frontend-browser.mjs";
import {enterTestTown} from "../../tools/model-entry-fixture.mjs";
import {fixture,benchmarkCheckpoint,requireBenchmarkProfile,requireScene,afterFixtureResume,titleCheckpoint} from "./game.mjs";
import {launch} from "./process.mjs";

assert.equal(process.argv.length,3,"Pass the packaged Windows EXE");
await using tmp=await mkdtempDisposable(join(tmpdir(),"shoujo-settings-"));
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
    document.addEventListener("life-frame",({detail:f})=>window.framesSeen.push({
      covered:!!document.querySelector("#scene-sheet[open]"),triangles:f.triangles,time:f.time,paused:f.paused,
    }),true);
  });
  await p.reload({waitUntil:"domcontentloaded"});
  assert.equal(await titleCheckpoint(p),seed.text,"Title changed the checkpoint before connecting");
  await enterTestTown(p);
  await settings(p,"models");
  await p.locator("#ordinary-off").click();
  await p.locator("#ordinary-status").filter({hasText:"离线示例"}).waitFor();
  await p.locator("#life-canvas[data-actor-inventory]").waitFor({state:"attached"});
  await p.waitForTimeout(7200);
  assert.ok(await p.locator("#scene-sheet[open]").isVisible());
  assert.deepEqual(await p.evaluate(()=>window.framesSeen),[],"Expected no frame before leaving settings");
  await requireScene(p);
  const first=await p.evaluate(()=>window.framesSeen[0]);
  assert.ok(first&&!first.covered&&first.paused&&first.triangles>0);
  assert.equal(first.time,seed.snapshot.world.nowMs);
  assert.deepEqual(readRuntimeCache(await checkpoint(p)).snapshot,afterFixtureResume(seed.snapshot));
  assert.deepEqual(errors,[]);
  console.log("No covered draw. Same paused world after return.",first);
}finally{await app.close();}
