import { enterTestTown } from "./model-entry-fixture.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { writeRuntimeCache } from "../src/storage/schemas.ts";
import { officialTown } from "../src/app/town-session.ts";
import { TOWN_RUNTIME_KEY } from "../src/storage/town-format.ts";

// Component inspection only. Desktop acceptance starts from the actual
// Windows title (openGame) and never synthesizes an initial checkpoint here.
export async function startTown(page) {
  assert.notEqual(new URL(page.url()).protocol,"shoujo:","Use the packaged Windows startup path");
  await page.locator("#town-start:enabled").waitFor();
  if(await checkpoint(page)===undefined){
    const snapshot=officialTown().start(undefined,"aoniwa").snapshot();
    await checkpoint(page,writeRuntimeCache({snapshot,checkpointWallMs:await page.evaluate(()=>Date.now()),presentationBlocked:true}));
    await page.reload({waitUntil:"domcontentloaded"});
  }
  await resumeTestTown(page);
}

// Keep simulations and graphics checks on their original program-only
// fixtures. Stop the temporary port via the same controls as the player.
export async function disconnectFixture(page){
  const opening=page.locator(".opening-model");
  if(await opening.isVisible())await opening.click();
  else await settings(page,"models");
  await page.locator("#ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
  await page.locator("#ordinary-off").click();
  await page.locator("#ordinary-status").filter({hasText:"离线示例"}).waitFor();
  await page.keyboard.press("Escape");
  await page.locator("#settings-models").waitFor({state:"hidden"});
}

export async function resumeTestTown(page){
  const start=page.locator("#town-start");
  await page.locator("#town-start:enabled").waitFor({timeout:60_000});
  assert.match(await start.innerText(),/继续/,"Runtime was not detected at launch");
  // Restoring must never seed a missing checkpoint like a fresh test. The
  // heading alone is present before a packaged client finishes starting:
  // don't spend the settings click deadline inside that startup interval.
  await enterTestTown(page);
  await page.locator("#page-heading").waitFor();
  if(page.url().startsWith("shoujo:"))await page.locator("#life-canvas[data-life-ready]").waitFor({timeout:65_000});
  await disconnectFixture(page);
  assert.equal(await page.locator("#player[data-first-meeting],.evening-page").count(),0);
}

export async function startExistingTown(page) {
  // The isolated fixture uses the verified title and the same stub probe.
  const {playerFixture}=await import("./player-fixture.mjs");
  await page.goto(await playerFixture());
  await startTown(page);
}

export async function createFixture(context) {
  const page = await context.newPage();
  await startExistingTown(page);
  assert.equal(new URL(page.url()).protocol, "file:");
  return page;
}

export async function openComposer(page) {
  await go(page,"observe");
  if(!await page.locator("#words").isVisible())await page.locator("#scene-talk-toggle").click();
}
export async function history(page) {
  await openComposer(page);await page.locator("#conversation-history").click();
  await page.locator("#conversation-log[open]").waitFor();
}
async function leaveChart(page) {
  // Pin → floor list → district → town → live scene. The map deliberately
  // owns the whole screen until the last level is closed.
  const back=page.locator("#scene-sheet[open] #leaf .map-return");
  for(let level=0;level<6&&await back.isVisible();level++)await back.click();
  await back.waitFor({state:"hidden"});
}
// Slow software WebGL can block Playwright's two stable animation frames.
// Hit-test in CSS pixels and require the browser's actual click on this control.
export async function revealControl(control){
  const page=control.page();
  await control.waitFor({state:"visible"});
  // The running town fades its transport to opacity zero until hovered.
  const target=await control.elementHandle();
  const {x,y}=await target.evaluate(el=>{
    const r=el.getBoundingClientRect();
    return {x:Math.floor(r.left+r.width/2),y:Math.floor(r.top+r.height/2)};
  });
  try{
    await page.mouse.move(x,y);
    await page.waitForFunction(el=>el.checkVisibility({opacityProperty:true,visibilityProperty:true}),target,{polling:40});
  }finally{await target.dispose();}
}
export async function hitClick(control){
  const start=performance.now();
  await revealControl(control);
  const proof=await control.evaluateHandle(el=>{
    const r=el.getBoundingClientRect(),x=Math.floor(r.left+r.width/2),y=Math.floor(r.top+r.height/2);
    if(!el.checkVisibility({opacityProperty:true,visibilityProperty:true})||el.matches(":disabled")||
        el.closest('[inert],[aria-disabled="true"]')||!el.contains(document.elementFromPoint(x,y)))
      throw Error("Control not visible, enabled and hit at its center: "+el.outerHTML.slice(0,120));
    const result={x,y,trusted:false};
    el.addEventListener("click",e=>{result.trusted=e.isTrusted&&e.button===0&&el.contains(e.target);},{capture:true,once:true});
    return result;
  });
  try{
    const {x,y}=await proof.jsonValue();
    assert.ok(performance.now()-start<25_000,"Timed out before click on "+control);
    await control.page().mouse.click(x,y);
    assert.equal((await proof.jsonValue()).trusted,true,"No trusted left click on "+control);
    assert.ok(performance.now()-start<25_000,"Click exceeded 25 s on "+control);
  }finally{await proof.dispose();}
}

export async function openMenu(page) {
  if(await page.locator("#wind-frame").count()){
    await leaveChart(page);
    await page.locator("#wind-nav").waitFor();return;
  }
  const back=page.locator("dialog[open] .back-menu");
  if(await back.count())await back.click();
  else if(!await page.locator("#folio-menu[open]").count())await page.locator("#folio-toggle").click();
  await page.locator("#folio-menu[open]").waitFor();
  // The rail is open while its buttons are still outside the viewport.
  // paceEntrance advances the translate transition even while it is paused.
  await page.waitForFunction(()=>{
    const rail=document.querySelector("#folio-menu[open]");
    return rail&&!rail.getAnimations().some(a=>
      a.transitionProperty==="translate"&&a.playState!=="finished"&&a.playState!=="idle");
  },null,{polling:40});
}
export async function go(page, name) {
  if(await page.locator("#conversation-log[open]").count())await page.locator("#conversation-close").click();
  if (name==="observe") {
    await leaveChart(page);
    if(await page.locator("#panel[open]").count())await page.locator("#dismiss").click();
    if(await page.locator("#scene-sheet[open]").count())await page.locator('[data-page="observe"]').click();
    if(await page.locator("#folio-menu[open]").count())await page.locator("#folio-close").click();
  } else if (await page.locator("#player").getAttribute("data-page") !== name) {
    await openMenu(page);
    await hitClick(page.locator('nav button[data-page="' + name + '"]'));
  }
  await page.locator("#page-" + name + ":not([inert])").waitFor();
}

export async function settings(page, category) {
  if(await page.locator("#wind-frame").count()){
    await openMenu(page);
    const saves=page.locator("#settings-saves");
    if(category==="saves"){
      if(!await saves.isVisible())await hitClick(page.locator("#folio-saves"));
      await saves.waitFor();return;
    }
    if(await saves.isVisible())await hitClick(page.locator("#wind-nav [data-leaf=settings]"));
  }
  await go(page, "settings");
  const tab = page.locator('[data-settings-category="' + category + '"]');
  if (await tab.getAttribute("aria-selected") !== "true") await tab.click();
  await page.locator("#settings-" + category).waitFor();
}

export async function downloadText(page, button) {
  const download = page.waitForEvent("download");
  await button.click();
  const file = await download;
  assert.equal(await file.failure(), null);
  return readFile(await file.path(), "utf8");
}

export async function recordAction(page, action) {
  await settings(page, "saves");
  const pick=page.locator('#settings-saves [data-record="'+action+'"]');
  if(await pick.isVisible()&&await pick.getAttribute("aria-pressed")!=="true")await pick.click();
}
export async function manualSave(page) {
  await recordAction(page,"save");
  return downloadText(page, page.locator("#save-file"));
}

export async function loadFile(page, source, expectedNotice = "读档成功") {
  await recordAction(page,"load");
  await page.locator("#load-file").setInputFiles({
    name: "town.json", mimeType: "application/json", buffer: Buffer.from(source),
  });
  await page.locator("#settings-note").filter({ hasText: expectedNotice }).waitFor();
}

export async function openPower(page) {
  await openMenu(page);
  await page.locator("#power").click();
  await page.locator("dialog#panel[open]").waitFor();
}

export function checkpoint(page, replacement, key = TOWN_RUNTIME_KEY) {
  return page.evaluate(async ({ key, replacement }) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("shoujo-town", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("checkpoints");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        if (replacement !== undefined) {
          const transaction = db.transaction("checkpoints", "readwrite");
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error);
          transaction.objectStore("checkpoints").put(replacement, key);
          return;
        }
        const request = db.transaction("checkpoints").objectStore("checkpoints").get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  }, { key, replacement });
}
