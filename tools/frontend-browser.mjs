import { enterTestTown } from "./model-entry-fixture.mjs";
import { playerFixture } from "./player-fixture.mjs";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { readManualSave, readRuntimeCache, writeRuntimeCache } from "../src/storage/schemas.ts";
import { officialTown } from "../src/app/town-session.ts";
import { APPEARANCE_KEY } from "../src/player/appearance.ts";
import { TOWN_RUNTIME_KEY } from "../src/player/runtime.ts";

const fixtureClock = new Date("2026-12-20T06:00:00Z");
const output = "dist/frontend-evidence";
const pages = ["observe", "town", "diary", "scrapbook", "archive", "settings"];
const categories = ["general", "models", "appearance", "saves", "advanced"];
const sizes = [[1920, 1080], [1440, 900], [1280, 720], [390, 844]];

export async function startTown(page) {
  const start = page.locator("#town-start");
  await start.or(page.locator("#page-heading")).first().waitFor();
  let gated=false;
  if (await start.isVisible()) {
    // Existing 3D camera, voice and day-cycle probes compare the undisturbed
    // 18:00 homework timeline. Seed only their empty browser profile, before
    // the title refreshes it. Real fresh starts run via desktop/verify/prologue.
    if (await page.locator(".town-story-link").isVisible() && await checkpoint(page) === undefined) {
      const snapshot=officialTown().start(undefined,"aoniwa").snapshot();
      await checkpoint(page,writeRuntimeCache({snapshot,checkpointWallMs:await page.evaluate(()=>Date.now()),presentationBlocked:true}));
    }
    gated=await enterTestTown(page);
  }
  await page.locator("#page-heading").waitFor();
  if(gated)await disconnectFixture(page);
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
  await start.or(page.locator("#page-heading")).first().waitFor({timeout:60_000});
  if(!await start.isVisible())return; // An older comparison build.
  assert.match(await start.innerText(),/继续/,"Runtime was not detected at launch");
  // Restoring must never seed a missing checkpoint like a fresh test. The
  // heading alone is present before a packaged client finishes starting:
  // don't spend the settings click deadline inside that startup interval.
  const gated=await enterTestTown(page);
  await page.locator("#page-heading").waitFor();
  if(gated){
    if(page.url().startsWith("shoujo:"))await page.locator("#life-canvas[data-life-ready]").waitFor({timeout:65_000});
    await disconnectFixture(page);
  }
  assert.equal(await page.locator("#player[data-first-meeting],.evening-page").count(),0);
}

export async function startExistingTown(page) {
  // General capability tests exercise a known existing life. New-player tests
  // open a fresh player fixture and follow actual discovery.
  const entry=await playerFixture();
  await page.goto(entry+"?mode=campus");
  await checkpoint(page,writeRuntimeCache({snapshot:officialTown().start().snapshot(),checkpointWallMs:await page.evaluate(()=>Date.now())}));
  await page.goto(entry);
  await startTown(page);
}

export async function createFixture(context) {
  const page = await context.newPage();
  await page.clock.install({ time: fixtureClock });
  await page.clock.pauseAt(new Date(+fixtureClock + 1000));
  await startExistingTown(page);
  await page.locator("#hud-place").filter({ hasText: "澪的公寓" }).waitFor();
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

export function checkpoint(page, replacement) {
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
  }, { key: TOWN_RUNTIME_KEY, replacement });
}

async function assertLayout(page, label) {
  const issues = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const problems = [];
    const elements = [document.documentElement, document.body, ...document.querySelectorAll(
      "#player, .shell-header, #page-host, .shell-page:not([inert]), .shell-compose, .shell-sidebar, dialog[open]"
    )];
    for (const el of elements) {
      if (!el.getClientRects().length) continue;
      const rect = el.getBoundingClientRect();
      if (rect.left < -1 || rect.right > width + 1 || el.scrollWidth > el.clientWidth + 1) {
        problems.push({ element: el.id || el.className || el.tagName, width, left: rect.left, right: rect.right,
          content: el.scrollWidth, available: el.clientWidth });
      }
    }
    const form = document.querySelector("#dialogue");
    if (form.getClientRects().length) {
      const rect = form.getBoundingClientRect();
      if (rect.top < 0 || rect.bottom > innerHeight + 1) problems.push("composer outside the viewport");
    }
    return problems;
  });
  assert.deepEqual(issues, [], label + " should fit the viewport");
}

async function checkSizes(page) {
  for (const [width, height] of sizes) {
    const size = width + "x" + height;
    await page.setViewportSize({ width, height });
    for (const name of pages) {
      await go(page, name);
      if(name==="observe")assert.equal(await page.locator("#scene-sheet").isVisible(),false);
      else assert.equal(await page.locator('nav [aria-current="page"]').getAttribute("data-page"), name);
      assert.equal(await page.locator("#page-host > :not([hidden])").count(), 1);
      await assertLayout(page, size + " / " + name);
      if (name === "settings") {
        for (const category of categories) {
          await settings(page, category);
          await assertLayout(page, size + " / settings / " + category);
        }
      }
      if (name === "observe" || width === 390 && name === "town") {
        await page.screenshot({ path: output + "/" + (name === "observe" ? "opening" : name) + "-" + size + ".png" });
      }
    }
    await openPower(page);
    await assertLayout(page, size + " / power");
    await page.keyboard.press("Escape");
    assert.ok(!await page.locator("#panel").isVisible());
    const power = "#folio-toggle";
    assert.ok(await page.locator(power).evaluate(el => el === document.activeElement));
  }
}

async function checkNavigation(page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await go(page, "observe");
  const words = page.locator("#words");
  const draft = "我刚想起一件事";
  await openComposer(page);
  await words.fill(draft);
  await words.press("End");
  await words.press("Shift+Enter");
  await page.keyboard.insertText("下次见面再说。");
  const multiline = draft + "\n下次见面再说。";
  assert.equal(await words.inputValue(), multiline);
  await words.dispatchEvent("compositionstart", { data: "中" });
  await words.dispatchEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, isComposing: true, bubbles: true });
  await words.dispatchEvent("compositionend", { data: "中" });
  await words.dispatchEvent("keydown", { key: "Enter", code: "Enter", keyCode: 229, bubbles: true });
  assert.equal(await words.inputValue(), multiline);
  assert.equal(await page.locator("#thread .message-player").count(), 0);

  const start = Date.parse(await page.locator("#time").getAttribute("datetime"));
  await go(page, "town");
  await page.locator("#town-search").fill("书店");
  const result = page.locator("#town-map-results button");
  assert.equal(await result.count(), 1);
  assert.equal(await result.getAttribute("data-map-result"), "bookstore");
  await result.click();
  const book = page.locator("#town-map-detail");
  assert.equal(await book.innerText(), "镇上书店");
  await go(page, "diary");
  const rate = await page.locator("#speed option:checked").evaluate(option => Number(option.textContent.replace("×", "")));
  await page.clock.runFor(2500);
  assert.equal(Date.parse(await page.locator("#time").getAttribute("datetime")) - start, 2500 * rate);
  await go(page, "town");
  assert.equal(await page.locator("#town-search").inputValue(), "书店");
  assert.ok(await book.isVisible());
  assert.match(await book.locator("h2").innerText(), /镇上书店/);
  await page.locator("#town-search").fill("");
  const map = page.locator("#town-map-svg");
  await page.locator("#town-map-fit").click();
  const overview = await map.getAttribute("viewBox");
  await page.locator("#town-map-zoom-in").click();
  const zoomed = await map.getAttribute("viewBox");
  assert.notEqual(zoomed, overview);
  await history(page);
  assert.equal(await words.inputValue(), multiline);
  await go(page, "town");
  assert.equal(await map.getAttribute("viewBox"), zoomed);
  await go(page,"observe");
  assert.ok(await words.evaluate(e=>e===document.activeElement));
  await words.evaluate(e=>e.setSelectionRange(2,5,"backward"));
  await go(page,"diary");
  const jump = name=>page.locator('[data-bookmark="'+name+'"]').click();
  await jump("power");await page.locator("#tab-gift").click();
  await jump("settings");await jump("power");
  assert.ok(await page.locator("#power-gift").isVisible());
  await page.keyboard.press("q");assert.ok(await page.locator("#page-archive").isVisible());
  await jump("town");
  assert.equal(await map.getAttribute("viewBox"),zoomed);
  await page.locator("#town-search").pressSequentially("qeb");
  assert.equal(await page.locator("#town-search").inputValue(),"qeb");
  await page.locator("#town-search").fill("");
  await jump("diary");await page.keyboard.press("Escape");
  assert.deepEqual(await words.evaluate(e=>[e===document.activeElement,e.selectionStart,e.selectionEnd,e.selectionDirection]),[true,2,5,"backward"]);
  assert.equal(await words.inputValue(),multiline);
  await page.locator("#fold-chat").click();

  await openMenu(page);
  const diary = page.locator('nav button[data-page="diary"]');
  await diary.focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#player").getAttribute("data-page"), "diary");
  assert.equal(await page.evaluate(() => document.activeElement.id), "sheet-title");
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('[inert], [hidden], [aria-hidden="true"]'))), false);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#scene-sheet").isVisible(),false);
  await openMenu(page);
  await page.locator('nav button[data-page="diary"]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#scene-sheet").isVisible(),true);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement.id), "folio-toggle");
  await openMenu(page);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.leaf), "diary");
  await settings(page, "general");
  await page.locator("[data-settings-category=general]").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator('[role=tab][aria-selected=true]').getAttribute("data-settings-category"), "models");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.settingsCategory), "models");
  await page.locator("#ordinary-model").fill("draft-model-for-navigation");
  await go(page, "archive");
  await go(page, "settings");
  assert.equal(await page.locator('[role=tab][aria-selected=true]').getAttribute("data-settings-category"), "models");
  assert.equal(await page.locator("#ordinary-model").inputValue(), "draft-model-for-navigation");
  await page.setViewportSize({ width: 1440, height: 900 });
}

// Read the real CSS paths inside a single frame. An immediate close or a
// slide left over from the previously opened article must fail this check.
async function sampleFold(page, trigger, surface) {
  return page.evaluate(({trigger,surface})=>{
    const button=document.querySelector(trigger), layer=document.querySelector(surface);
    if(!button.getClientRects().length||button.disabled)throw Error("Unavailable: "+trigger);
    button.focus({preventScroll:true});button.click();
    const trip=layer.getAnimations().find(a=>a.transitionProperty==="translate");
    if(!trip)throw Error("Missing return or entry motion: "+trigger);
    const {delay,duration}=trip.effect.getTiming();
    trip.pause();
    const path=[.15,.5,.85].map(t=>{
      trip.currentTime=delay+duration*t;
      const rect=layer.getBoundingClientRect();
      return [rect.x,rect.y,rect.width,rect.height];
    });
    const pages=[...document.querySelectorAll("#page-host > :not([hidden])")].map(node=>node.id);
    const railWidth=document.querySelector(".folio-edge").getBoundingClientRect().width;
    for(const a of layer.getAnimations())a.finish();
    return {path,pages,railWidth};
  },{trigger,surface});
}

function samePath(enter,leave,axis) {
  const other=1-axis;
  assert.ok(enter.path[0][axis]>enter.path[1][axis]&&enter.path[1][axis]>enter.path[2][axis]);
  for(const [i,rect] of enter.path.entries()){
    assert.equal(rect[other],enter.path[0][other],"no second axis");
    const back=leave.path[2-i];
    assert.ok(rect.every((x,j)=>Math.abs(x-back[j])<1),"the same paper retraces its path without reflow");
  }
}

async function settled(page) {
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1)
    .map(animation => animation.finished.catch(() => {}))));
}

async function checkMotion(page) {
  await go(page,"observe");
  const scene=page.locator("#page-observe"),before=await scene.boundingBox();
  await go(page,"town");
  assert.deepEqual(await scene.boundingBox(),before,"Modal did not move or shrink the world");
  assert.equal(await page.locator("#scene-sheet").evaluate(e=>e.getAnimations().length),0);
  await go(page,"observe");
  // Motion now follows presented frames; let the fixture's frame clock run.
  await page.clock.resume();
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.locator("html[data-motion=full]").waitFor();
  // A slow software renderer must not spend seven multi-second frames
  // moving the settings button into reach. Drive only the entry's frame clock.
  const slow=await page.evaluate(()=>{
    const rail=document.querySelector("#folio-menu"),raf=window.requestAnimationFrame,queue=[];
    window.requestAnimationFrame=fn=>queue.push(fn);
    try{
      document.querySelector("#folio-toggle").click();
      const trip=rail.getAnimations().find(a=>a.transitionProperty==="translate");
      const start=performance.now(),step=ms=>queue.splice(0).forEach(cb=>cb(start+ms));
      step(0);step(80);
      const afterHitch=trip.currentTime;
      step(2800);
      const target=rail.querySelector('button[data-page="settings"]').getBoundingClientRect();
      return {afterHitch,state:trip.playState,visible:target.left>=0&&target.right<=innerWidth+1};
    }finally{
      window.requestAnimationFrame=raf;
      for(const callback of queue)raf.call(window,callback);
    }
  });
  assert.ok(slow.afterHitch>0&&slow.afterHitch<=1000/30+.01);
  assert.equal(slow.state,"finished");
  assert.ok(slow.visible);
  await page.locator("#folio-close").click();await settled(page);
  const rail=await sampleFold(page,"#folio-toggle","#folio-menu");
  for(const name of ["scrapbook","diary","town","settings","archive","power"]){
    const surface=name==="power"?"#panel":"#scene-sheet";
    const enter=await sampleFold(page,'[data-leaf="'+name+'"]',surface);
    if(name!=="power")assert.deepEqual(enter.pages,["page-"+name],"no flash of the last page");
    const leave=await sampleFold(page,surface+" .back-menu",surface);
    samePath(enter,leave,0);
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.leaf),name);
    assert.equal(await page.locator("#folio-menu").evaluate(el=>el.getAnimations().some(a=>a.transitionProperty==="translate")),false,"back reveals the stationary menu");
  }
  const exit=await sampleFold(page,"#folio-close","#folio-menu");
  samePath(rail,exit,0);
  assert.equal(exit.railWidth,rail.railWidth,"the menu must not collapse while leaving");
  const chat=await sampleFold(page,"#scene-talk-toggle","#scene-composer");
  const log=await sampleFold(page,"#conversation-history","#conversation-log");
  samePath(log,await sampleFold(page,"#conversation-close","#conversation-log"),1);
  samePath(chat,await sampleFold(page,"#fold-chat","#scene-composer"),1);
  // Reverse in the middle, then catch the retreating page. Neither turn
  // should jump to an endpoint, reopen the previous article or queue a close.
  await openMenu(page);
  await settled(page);
  const turn=await page.evaluate(()=>{
    const sheet=document.querySelector("#scene-sheet");
    const diary=document.querySelector('[data-leaf="diary"]');
    function midway(){
      const travel=sheet.getAnimations().find(a=>a.transitionProperty==="translate");
      travel.currentTime=travel.effect.getTiming().duration*.5;
      return sheet.getBoundingClientRect().x;
    }
    diary.click();
    const beforeBack=midway();
    sheet.querySelector(".back-menu").click();
    const afterBack=sheet.getBoundingClientRect().x,retreat=midway();
    diary.click();
    return {beforeBack,afterBack,retreat,reopen:sheet.getBoundingClientRect().x};
  });
  assert.ok(turn.beforeBack>0&&turn.retreat>turn.beforeBack);
  assert.ok(Math.abs(turn.beforeBack-turn.afterBack)<1&&Math.abs(turn.retreat-turn.reopen)<1);
  await settled(page);
  assert.ok(await page.locator("#scene-sheet[open] #page-diary").isVisible());
  // Even fast cross-dialog turns leave the header and the underlying menu in place.
  const turns=await page.evaluate(()=>{
    const row=document.querySelector(".folio-bookmarks"),start=row.getBoundingClientRect();
    return ["scrapbook","archive","power","settings","power","diary"].map(name=>{
      row.querySelector('[data-bookmark="'+name+'"]').click();
      const paper=document.querySelector("dialog[open]:not(#folio-menu)");
      const rect=row.getBoundingClientRect();
      const folds=["#folio-menu","#panel","#scene-sheet"].some(id=>
        document.querySelector(id).getAnimations().some(a=>a.transitionProperty==="translate"));
      const turn=paper.getAnimations({subtree:true}).find(a=>a.animationName==="leaf-turn");
      const active=paper.querySelector("[data-bookmark][aria-current]")?.dataset.bookmark;
      return [active,folds,rect.x-start.x,rect.y-start.y,turn?.effect.target.id||turn?.effect.target.className];
    });
  });
  assert.deepEqual(turns,["scrapbook","archive","power","settings","power","diary"]
    .map(name=>[name,false,0,0,name==="power"?"divine-desk":"page-"+name]));
  await page.keyboard.press("b");
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.leaf),"diary");
  await page.keyboard.press("Enter");
  await go(page,"settings");await go(page,"observe");await go(page,"diary");
  await settled(page);
  assert.equal(await page.locator("#page-diary").isVisible(),true);
  assert.deepEqual(await scene.boundingBox(),before);
}

async function checkPreferences(page) {
  await settings(page, "general");
  await page.locator("#pause-world").click();
  assert.equal(await page.locator("#clock-pause").getAttribute("aria-pressed"), "true");
  const initial = await manualSave(page);
  await settings(page, "appearance");
  const choose = (name, value) => page.locator('label:has(input[name="' + name + '"][value="' + value + '"])').click();
  await choose("theme", "light");
  await choose("text-size", "standard");
  await go(page, "observe");
  await settled(page);
  const sample = () => page.locator("#page-observe:not([hidden]):not([inert]) #prose p").first().evaluate(el => ({
    size: parseFloat(getComputedStyle(el).fontSize), background: getComputedStyle(document.body).backgroundColor,
  }));
  await page.locator("#page-observe:not([hidden]):not([inert]) #prose p").first().waitFor();
  const before = await sample();
  const picture = await page.locator("#scene-facts").screenshot();
  await settings(page, "appearance");
  await choose("theme", "dark");
  await choose("text-size", "large");
  await choose("motion", "reduced");
  await page.locator("#wallpaper-file").setInputFiles({ name: "my-background.png", mimeType: "image/png", buffer: picture });
  await page.locator("html[data-wallpaper]").waitFor();
  const source = "data:image/png;base64," + picture.toString("base64");
  assert.ok((await page.locator("html").evaluate(el => el.style.getPropertyValue("--ui-wallpaper"))).includes(source));
  await page.locator("#wallpaper-file").setInputFiles({ name: "bad.png", mimeType: "image/png", buffer: Buffer.from("not an image") });
  await page.locator("#settings-note").filter({ hasText: "PNG" }).waitFor();
  const prefs = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), APPEARANCE_KEY);
  assert.deepEqual(prefs, { version: 1, theme: "dark", textSize: "large", motion: "reduced", wallpaper: source });
  await go(page,"observe");
  assert.equal(await page.locator("#page-observe,#scene-sheet,#folio-menu").evaluateAll(
    layers=>layers.flatMap(el=>el.getAnimations()).length),0,"reduced motion closes both layers immediately");
  await settled(page);
  await page.locator("html[data-theme=dark][data-text-size=large]").waitFor();
  await page.locator("#page-observe:not([hidden]):not([inert]) #prose p").first().waitFor();
  const after = await sample();
  assert.ok(after.size > before.size, `Visible text size should increase: ${before.size} → ${after.size}`);
  assert.notEqual(after.background, before.background);
  const afterPrefs = await manualSave(page);
  assert.equal(afterPrefs, initial, "reading preferences leave the paused game save byte-for-byte identical");
  const cache = await checkpoint(page);
  assert.deepEqual(readRuntimeCache(cache).snapshot, readManualSave(initial));
  assert.ok(!cache.includes(source));

  const rejected = /当前进度已保留|当前世界没有改变/;
  await loadFile(page, "{", rejected);
  assert.equal(await manualSave(page), initial);
  const wrongType = JSON.parse(initial);
  wrongType.kind = "shoujo.history";
  await loadFile(page, JSON.stringify(wrongType), rejected);
  assert.equal(await manualSave(page), initial);
  await loadFile(page, initial);
  await page.reload();
  await page.locator("html[data-theme=dark][data-motion=reduced][data-text-size=large][data-wallpaper]").waitFor();
  // A successful manual restore starts a new archive branch; the simulation is unchanged.
  assert.deepEqual(readManualSave(await manualSave(page)), readManualSave(initial));
  await settings(page, "appearance");
  await page.emulateMedia({ colorScheme: "dark" });
  await choose("theme", "system");
  await page.locator("html[data-theme=dark]").waitFor();
  await page.emulateMedia({ colorScheme: "light" });
  await page.locator("html[data-theme=light]").waitFor();
  await page.locator("#clear-wallpaper").click();
  assert.equal(await page.locator("html").getAttribute("data-wallpaper"), null);
  assert.equal(await page.locator("html").evaluate(el => el.style.getPropertyValue("--ui-wallpaper")), "none");
}

export async function verifyFrontend(browser) {
  await mkdir(output, { recursive: true });
  const context = await browser.newContext({ offline: true, acceptDownloads: true, reducedMotion: "reduce", timezoneId: "Asia/Hong_Kong" });
  const errors = [], requests = [];
  context.setDefaultTimeout(12_000);
  context.on("page", page => page.on("pageerror", e => errors.push(e.message)));
  await context.route(/^https?:/, route => { requests.push(route.request().url()); return route.abort(); });
  try {
    const page = await createFixture(context);
    await checkSizes(page);
    await checkNavigation(page);
    await checkMotion(page);
    await checkPreferences(page);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log("Formal frontend Chromium: 4 viewports, 6 formal routes, 5 settings tabs, keyboard/IME, draft and map viewport retention, running clock, transitions, local imagery, appearance/save isolation, invalid files.");
  } finally {
    await context.close();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE });
  try { await verifyFrontend(browser); } finally { await browser.close(); }
}
