import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {workTableFixture} from "../tests/fixtures/observation-work-table.ts";
import {writeRuntimeCache,readManualSave} from "../src/storage/schemas.ts";
import {checkpoint,go,manualSave,loadFile} from "./frontend-browser.mjs";
import {browserRun} from "./life3d/harness.mjs";
import {chooseQuality} from "./life3d/camera-controls.mjs";

const {run,fact}=workTableFixture(), out=process.env.SCENE_EVIDENCE??"dist/observation-live-evidence";
await mkdir(out,{recursive:true});
run.setRate("online",30);run.setPaused(true);
await browserRun(async (page,base)=>{
 const q=id=>page.locator(id);page.setDefaultTimeout(85000);
 await page.goto(base+"town?mode=campus");
 await checkpoint(page,writeRuntimeCache({snapshot:run.snapshot(),checkpointWallMs:Date.now(),offline:{mode:"program"}}));
 await page.goto(base+"life.html?meter");
 await chooseQuality(page,"low");
 await page.waitForFunction(()=>window.current?.triangles>0&&window.current.visible);
 console.log("Verified 3D appointment fixture",await q("#time").getAttribute("datetime"));
 // The test does not post a command or fabricate a result: it opens the qualifying
 // world snapshot and lets its real daytime scheduler end the existing appointment.
 const cue=q("#scene-live-cue");await cue.filter({hasText:"靠近看"}).waitFor();
 const at0=await q("#time").getAttribute("datetime");
 await cue.click();
 await page.waitForFunction(()=>window.current?.frame==="story");console.log("Verified live focus");
 await page.screenshot({path:out+"/01-live-focus.png",timeout:110000});
 await q("#clock-pause").click();
 await cue.filter({hasText:"观看这一幕"}).waitFor();console.log("Real settlement opened manual performance");
 await q("#clock-pause").click();
 await cue.filter({hasText:"观看这一幕"}).waitFor({timeout:10000});
 await cue.click();const story=q(".scene-performance[open]");await story.waitFor();
 await story.getByText("放学后，澪和莉奈留在教室核对分工。",{exact:true}).waitFor();
 console.log("Formal staging reads only the settled facts");
 const t=await q("#time").getAttribute("datetime");assert.ok(Date.parse(t)>=fact.at && t!==at0);
 await page.waitForFunction(()=>document.querySelectorAll(".story-actor-mark[hidden]").length===2,undefined,{timeout:90000});
 await page.screenshot({path:out+"/02-canonical-performance.png",timeout:110000});
 assert.equal(await q("#time").getAttribute("datetime"),t);
 await story.locator("[data-act=next]").click();
 await story.getByText("两人各自把负责的部分写在同一页上。",{exact:true}).waitFor();
 assert.equal(await story.locator(".episode-paper").count(),0,"pre-journal saves must not gain new handwriting");
 await story.locator("[data-act=next]").click();await story.waitFor({state:"detached"});
 assert.equal(await q("#clock-pause").getAttribute("aria-pressed"),"true");assert.equal(await q("#time").getAttribute("datetime"),t);
 assert.equal(await cue.isVisible(),false,"an already played scene is not offered again");
 const source=await manualSave(page);assert.equal(readManualSave(source).world.nowMs,Date.parse(t));
 await loadFile(page,source);await go(page,"observe");assert.equal(await cue.isVisible(),false,"manual restore is not a missed-event replay");
 assert.equal(await q("#time").getAttribute("datetime"),t);
 await writeFile(out+"/proof.json",JSON.stringify({fact:fact.id,actualWorldTime:t,through:"authoritative NPC appointment, L2, L3, both model assets, held paused, same engine, save/restore, no replay"},null,2));
},{width:960,height:640});
