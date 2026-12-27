import { playerFixture } from "./player-fixture.mjs";
import { chooseQuality } from "./life3d/camera-controls.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { MINUTE } from "../src/life/types.ts";
import { writeManualSave, writeRuntimeCache } from "../src/storage/schemas.ts";
import { TOWN_RUNTIME_KEY } from "../src/storage/town-format.ts";
import { checkpoint, loadFile, manualSave, settings } from "./frontend-browser.mjs";

const now = new Date("2026-12-20T06:00:00Z");
const welcome = page => page.locator(".town-opening-card");
const place = page => page.locator("#hud-place");
const start = page => page.getByRole("button", { name: "开始", exact: true });
const worldClock = async page => Date.parse(await page.locator("#time").getAttribute("datetime"));
const output = "artifacts/opening";

export async function verifyTownOpening(browser, {file3d, screenshots=false}={}) {
  const text=await playerFixture();
  if (screenshots) await mkdir(output, {recursive:true});
  const baseTown=officialTown(), initial=baseTown.start().nowMs;
  const contextRun=async (run, viewport={width:1440,height:900})=>{
    const context=await browser.newContext({offline:true,acceptDownloads:true,viewport,timezoneId:"Asia/Hong_Kong"});
    context.setDefaultTimeout(20_000);
    const requests=[], errors=[];
    await context.route(/^https?:/,route=>{requests.push(route.request().url());return route.abort();});
    context.on("page",page=>page.on("pageerror",error=>errors.push(error.message)));
    try {
      const page=await context.newPage();
      await page.clock.install({time:now});
      await page.clock.pauseAt(new Date(+now+1000));
      await run(page);
      assert.deepEqual(errors,[]);
      assert.deepEqual(requests,[],"开场不能请求远程资源或模型");
    } finally { await context.close(); }
  };
  for (const {url, width, height, label} of [
    {url:text,width:1440,height:900,label:"text"},
    {url:text,width:320,height:520,label:"mobile"},
    ...(file3d?[{url:file3d+"?meter",width:960,height:640,label:"3d"}]:[]),
  ]) {
    await contextRun(async page=>{
      await page.goto(url);
      await welcome(page).waitFor();
      assert.equal(await welcome(page).getByRole("heading").innerText(),"少女计划");
      assert.equal(await welcome(page).locator("p").innerText(),"在一座平凡的小镇里，生活着一名叫作朝仓澪的少女。");
      assert.equal(await start(page).count(),1);
      assert.equal(await page.title(),"少女计划");
      assert.ok(await welcome(page).getByRole("heading").evaluate(el=>document.activeElement===el));
      assert.equal(await page.locator("#page-host, #time, canvas").count(),0,"未开始时不挂载世界");
      assert.equal(await checkpoint(page),undefined);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const card=await welcome(page).boundingBox();
      assert.ok(card && Math.abs(card.y+card.height/2-height/2)<2,"开场在可读屏幕中居中");
      if (screenshots) await page.screenshot({path:output+"/"+label+"-opening.png"});
      // Spend three wall days on the intro and refresh; none of that counts as play.
      await page.clock.fastForward(3*24*60*MINUTE);
      assert.equal(await checkpoint(page),undefined);
      await page.reload();
      await welcome(page).waitFor();
      assert.equal(await checkpoint(page),undefined,"刷新开场不能自动开局");
      await page.keyboard.press("Tab");
      assert.ok(await start(page).evaluate(el=>document.activeElement===el));
      await page.keyboard.press("Enter");
      await place(page).waitFor({state:label==="3d"?"attached":"visible"});
      assert.equal(await place(page).textContent(),"澪的公寓");
      assert.equal(await worldClock(page),initial);
      assert.ok(await page.locator("#page-heading").evaluate(el=>document.activeElement===el));
      if (label==="3d") {
        await chooseQuality(page,"low");
        await page.locator("canvas[data-inventory]").waitFor();
      }
      await page.locator("#clock-pause").click();
      await settings(page,"saves");
      const saved=await manualSave(page);
      assert.ok(saved.includes("asakura-town.v1"));
      await page.waitForFunction(key=>{
        const request=indexedDB.open("shoujo-town",1);
        return new Promise(resolve=>request.onsuccess=()=>{
          const db=request.result, read=db.transaction("checkpoints").objectStore("checkpoints").get(key);
          read.onsuccess=()=>{db.close();resolve(typeof read.result==="string");};
        });
      },TOWN_RUNTIME_KEY);
      await page.reload();
      await place(page).waitFor({state:label==="3d"?"attached":"visible"});
      assert.equal(await welcome(page).count(),0,"有效进度不应该再出现开场");
      assert.equal(await worldClock(page),initial);
    },{width,height});
  }
  await contextRun(async page=>{
    // Corrupt caches have to reach the existing import flow and must not be replaced.
    await page.goto(text);
    await welcome(page).waitFor();
    for (const invalid of ["broken JSON", {invalid:true}]) {
      await checkpoint(page,invalid);
      await page.reload();
      await place(page).waitFor();
      assert.equal(await welcome(page).count(),0);
      await page.locator("#runtime-notice:not([hidden])").waitFor();
      await settings(page,"saves");
      assert.ok(await page.locator("#load-file").isEnabled());
      assert.deepEqual(await checkpoint(page),invalid);
    }
    const world=baseTown.start();
    world.advanceVirtual(60*MINUTE);world.setPaused(true);
    await loadFile(page,writeManualSave(world.snapshot()),/已回到存档|读档成功/);
    assert.equal(await worldClock(page),world.nowMs);
  });
  await contextRun(async page=>{
    await page.addInitScript(()=>Object.defineProperty(window,"indexedDB",{get(){throw Error("storage blocked");}}));
    await page.goto(text);
    await place(page).waitFor();
    assert.equal(await welcome(page).count(),0,"不能确定无缓存时直接提供存档管理");
    await settings(page,"saves");
    assert.ok(await page.locator("#load-file").isEnabled());
    const world=baseTown.start();world.advanceVirtual(60*MINUTE);world.setPaused(true);
    await loadFile(page,writeManualSave(world.snapshot()),/已回到存档|读档成功/);
    assert.equal(await worldClock(page),world.nowMs);
  });
  await contextRun(async page=>{
    await page.goto(text);
    await welcome(page).waitFor();
    const world=baseTown.start();world.advanceVirtual(26*MINUTE);world.setPaused(true);
    const wall=await page.evaluate(()=>Date.now());
    await checkpoint(page,writeRuntimeCache({snapshot:world.snapshot(),checkpointWallMs:wall}));
    await start(page).click();
    await place(page).waitFor();
    assert.equal(await worldClock(page),world.nowMs,"开场打开期间产生的新进度也应被识别");
  });
  await contextRun(async page=>{
    // Campus previews are intentionally a different, unchanged standalone player.
    await page.goto(text+"?mode=campus");
    await page.locator('button[data-panel="town"]').click();
    assert.ok(await page.locator("#panel-body .listing").isVisible());
    assert.equal(await welcome(page).count(),0);
  });
  console.log("正式开场 Chromium 通过：新档、键盘、320px、阅读期间不推进、已玩/坏档/存储不可用、旧预览隔离"+(file3d?"、3D 离线包":"")+"；无远程请求。");
}

if(import.meta.main) {
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
  try {
    await verifyTownOpening(browser,{
      file3d:process.env.OPENING_3D_PATH?pathToFileURL(process.env.OPENING_3D_PATH).href:undefined,
      screenshots:process.argv.includes("--screenshots"),
    });
  } finally {await browser.close();}
}
