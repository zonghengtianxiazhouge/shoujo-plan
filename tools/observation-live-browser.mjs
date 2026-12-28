// Shared player interactions only. The Windows verifier supplies a real game
// window and drives its own native save dialogs. No fixture page or ?meter.
import assert from "node:assert/strict";
import {hitClick} from "./frontend-browser.mjs";
import {clickLens,withCameraControls} from "./life3d/camera-controls.mjs";
import {mioPart,rinaPart} from "../src/content/town/moments.ts";

export async function verifyWorkTableFraming(page,mark){
  const focus=page.locator("#scene-live-cue").filter({hasText:"靠近看"});
  const cast=page.locator("#scene-cast");
  await focus.waitFor({timeout:85_000});
  const before=await page.locator("#time").getAttribute("datetime");
  assert.equal(await cast.getAttribute("aria-pressed"),"true");
  await clickLens(page,"close");
  await focus.waitFor({state:"hidden"});
  // A missing first draw isn't evidence. Check again after the close-up
  // has settled and several HUD updates have had time to re-offer the cue.
  await page.waitForTimeout(1800);
  assert.equal(await page.locator('[data-lens="close"]').getAttribute("aria-pressed"),"true");
  assert.ok(await page.locator("#life-canvas[data-life-ready]").isVisible());
  assert.equal(await focus.isVisible(),false,"单人近景不提供双人见证");
  await withCameraControls(page,()=>cast.click());
  await focus.waitFor({timeout:25_000});
  assert.equal(await page.locator("#time").getAttribute("datetime"),before);
  await mark("work-table-close-crop-excluded-pair-restored");
}

export async function playObservation(page,at,mark){
  const cue=page.locator("#scene-live-cue"),pause=page.locator("#clock-pause");
  const clock=async()=>Date.parse(await page.locator("#time").getAttribute("datetime"));
  assert.equal(new URL(page.url()).searchParams.has("meter"),false);
  const focus=cue.filter({hasText:"靠近看"}),performance=cue.filter({hasText:"观看这一幕"});
  await focus.waitFor({timeout:85_000});
  assert.equal(await page.locator("#life-canvas[data-inventory],#life-canvas[data-actor-inventory]").count(),0);
  assert.equal(await pause.getAttribute("aria-pressed"),"true");
  const before=await clock();assert.ok(before<at);
  await hitClick(focus);
  await page.locator('#life-canvas[data-life-ready][aria-label="澪的生活画面 · 近景"]').waitFor({timeout:25_000});
  assert.equal(await clock(),before);
  await mark("live-work-table-focused-without-meter");

  await hitClick(pause);
  await performance.waitFor({timeout:65_000});
  await hitClick(pause);
  await performance.waitFor({timeout:10_000});
  const settled=await clock();assert.ok(settled>=at);
  await hitClick(performance);
  const story=page.locator(".scene-performance[open]");
  await story.getByText("放学后，澪和莉奈留在教室核对分工。",{exact:true}).waitFor({timeout:85_000});
  await page.waitForFunction(()=>document.querySelectorAll(".scene-performance[open] .story-actor-mark[hidden]").length===2,
    undefined,{timeout:90_000});
  assert.equal(await clock(),settled);
  const next=story.locator("[data-act=next]");
  await hitClick(next);
  await story.getByText("两人各自把负责的部分写在同一页上。",{exact:true}).waitFor();
  const sheet=story.locator('.episode-paper[data-kind="both"]');
  await sheet.waitFor();
  assert.deepEqual(await sheet.locator("td").allTextContents(),[mioPart,rinaPart]);
  await hitClick(next);await story.waitFor({state:"detached"});
  assert.equal(await pause.getAttribute("aria-pressed"),"true");
  assert.equal(await clock(),settled);
  assert.equal(await cue.isVisible(),false,"已经看过的结算不再弹出");
  await mark("live-work-table-settled-and-both-actors-shown");
  return settled;
}
