import assert from "node:assert/strict";
import {workTableFixture} from "../../tests/fixtures/observation-work-table.ts";
import {readManualSave,writeManualSave} from "../../src/storage/schemas.ts";
import {playObservation,verifyWorkTableFraming} from "../../tools/observation-live-browser.mjs";
import {exportedNative} from "./manual-json-observation.mjs";
import {restore,requireScene} from "./game.mjs";

export async function verifyLiveObservation(app,tmp,mark){
  assert.equal(app.kind,"electron");
  const {run,fact}=workTableFixture();
  // Settle through the live player at normal speed. Do not inject a signed
  // sheet, fabricate a camera event or let a tiny high-speed window race input.
  run.advanceVirtual(fact.at-run.nowMs-5_000);
  run.setRate("online",1);run.setPaused(true);
  const p=app.page,cue=p.locator("#scene-live-cue");
  await restore(app,writeManualSave(run.snapshot()),tmp);
  assert.equal(await cue.isVisible(),false,"读档页不能作证");
  await requireScene(p);
  await verifyWorkTableFraming(p,mark);
  const settled=await playObservation(p,fact.at,mark);
  const saved=await exportedNative(app,tmp),snapshot=readManualSave(saved);
  assert.equal(snapshot.world.nowMs,settled);
  assert.equal(snapshot.journal.filter(row=>row.id==="story.fact"&&row.atMs===fact.at&&
    row.payload?.tag==="work-split-signed"&&row.payload.id===fact.id).length,1);
  await restore(app,saved,tmp);
  await requireScene(p);
  await p.waitForTimeout(1100); // include two ordinary HUD pulses after the load
  assert.equal(Date.parse(await p.locator("#time").getAttribute("datetime")),settled);
  assert.equal(await cue.isVisible(),false,"手动读回不补播旧事件");
  return {meter:false,focus:true,fact:fact.id,settled,manualRestore:"no-replay"};
}
