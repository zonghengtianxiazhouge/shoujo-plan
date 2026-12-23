import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { readManualSave, readRuntimeCache, writeManualSave } from "../src/storage/schemas.ts";
import { checkpoint,go,loadFile,manualSave,openComposer,openMenu,openPower,settings,startTown } from "./frontend-browser.mjs";

const browserEntry = new URL("../dist/index.html",import.meta.url).href;
const testTimeout=15_000;

async function waitForCommittedTurn(page,text) {
  let timer, waiting=true;
  const timeout=new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(new Error("刷新验证超时：运行缓存中仍未读到本次发言。")),testTimeout);
  });
  try {
    await Promise.race([timeout,(async()=>{
      while(waiting){
        const raw=await checkpoint(page);
        const state=raw&&readRuntimeCache(raw).snapshot.world.attributes["interaction.world"];
        if(Object.values(state?.turns??{}).some(turn=>turn.input===text))return;
        if(waiting)await sleep(50);
      }
    })()]);
  } finally {waiting=false;clearTimeout(timer);}
}
export async function verifyTownDiscovery(browser) {
  const nav = (page,name)=>page.locator('nav button[data-page="'+name+'"]');
  const pause = page=>page.locator("#clock-pause");
  const power = page=>page.locator("#power");
  const dot = page=>nav(page,"diary").locator(".unread-dot");
  const hint = page=>page.locator(".town-discovery-hint");
  const advance = async (page,period)=>{
    await settings(page,"general");
    await page.locator("#advance-"+period).click();
    await page.locator("#settings-note").filter({hasText:period==="hour"?"已推进一小时":"已推进一天"}).waitFor();
    await go(page,"observe");
  };
  const newPowerState=async page=>{
    const {world}=readManualSave(await manualSave(page));
    await go(page,"observe");
    const unlocked=world.attributes["divine.world"].powers;
    const names=[["weather","天象"],["resource","赐予"],["passage","通行"],["oracle","神谕"]]
      .filter(([cap])=>unlocked.includes(cap)).map(([,name])=>name);
    assert.ok(unlocked.includes("weather"),"第一天兜底确保天象可用");
    assert.equal(await page.locator(".town-discovery-power").innerText(),names.join("、")+"已觉醒。",
      "新局通知只列真实授予的权能；首日发生的真实经历可能同时解锁其他权能");
    return unlocked;
  };
  const run=async (use,viewport={width:1200,height:800})=>{
    const context=await browser.newContext({offline:true,acceptDownloads:true,viewport,reducedMotion:"reduce",timezoneId:"Asia/Hong_Kong"});
    context.setDefaultTimeout(testTimeout);
    const page=await context.newPage(),requests=[],errors=[];
    context.on("page",p=>p.on("pageerror",e=>errors.push(e.message)));
    page.on("pageerror",e=>errors.push(e.message));
    await context.route(/^https?:/,r=>{requests.push(r.request().url());return r.abort();});
    await page.clock.install({time:new Date("2026-12-20T06:00:00Z")});
    await page.clock.pauseAt(new Date("2026-12-20T06:00:01Z"));
    try {
      await page.goto(browserEntry);
      await startTown(page);
      await pause(page).press("Enter");
      assert.equal(await pause(page).getAttribute("aria-pressed"),"true");
      await openMenu(page);
      for (const name of ["town","diary","scrapbook","archive"]) assert.ok(!await nav(page,name).isVisible());
      assert.ok(!await power(page).isVisible());
      assert.ok(await nav(page,"settings").isVisible());
      await go(page,"observe");
      await use(page);
      assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    } finally {await context.close();}
  };
  await run(async page=>{
    assert.equal(await hint(page).innerText(),"看看她正在做什么。");
    // Scene input must not swipe into any undiscovered page; the public Settings button still works.
    const rect=await page.locator("#page-observe").boundingBox();
    await page.mouse.move(rect.x+rect.width*.90,rect.y+rect.height*.80);await page.mouse.down();
    await page.mouse.move(rect.x+rect.width*.25,rect.y+rect.height*.80,{steps:9});await page.mouse.up();
    assert.equal(await page.locator("#player").getAttribute("data-page"),"observe");
    assert.ok(await page.locator("#place-map").isDisabled());
    await openMenu(page);await page.locator("#folio-saves").click();
    assert.ok(await page.locator("#settings-saves").isVisible());
    assert.ok(await page.locator(".folio-bookmarks").isHidden());
    await page.keyboard.press("e");
    assert.equal(await page.locator("#player").getAttribute("data-page"),"settings");
    await openMenu(page);assert.ok(!await nav(page,"town").isVisible());await openComposer(page);
    const words=page.locator("#words"),text="你好，我就在这里。";
    await words.fill(text);
    await words.press("Enter");
    await hint(page).filter({hasText:"看看她生活的地方。"}).waitFor();
    await openMenu(page);
    await nav(page,"town").waitFor();
    assert.ok(!await nav(page,"diary").isVisible());
    assert.ok(!await power(page).isVisible());
    await go(page,"observe");
    assert.equal(await page.locator("#reply-preview strong").textContent(),"你","自己的原话已送达，地图不必等澪回复");
    // This part checks restoration of committed progress, not the live unlock above.
    await waitForCommittedTurn(page,text);
    await page.locator("#place-map").click();
    // The surveyed map owns the sheet; the paper bookmarks return on other pages.
    const chartBack=page.locator("#page-town.street-chart .map-return");
    assert.ok(await chartBack.isVisible());
    assert.ok(await page.locator(".folio-bookmarks").isHidden());
    await page.keyboard.press("e");
    assert.ok(await page.locator("#settings-saves").isVisible());
    assert.deepEqual(await page.locator("[data-bookmark]:visible").allTextContents(),["地图","设置"]);
    await page.keyboard.press("q");assert.ok(await page.locator("#page-town").isVisible());
    await go(page,"observe"); // Leave the surveyed map via its own return control.
    await page.reload();await openMenu(page);
    await nav(page,"town").waitFor();
    assert.ok(!await nav(page,"archive").isVisible(),"同一在玩的新局刷新不提前开放档案");
  });
  await run(async page=>{
    await page.getByRole("button",{name:"跳过引导"}).click();
    assert.ok(!await page.getByRole("button",{name:"跳过引导"}).isVisible());
    await openMenu(page);
    assert.ok(!await nav(page,"town").isVisible());
    assert.ok(!await nav(page,"diary").isVisible());
    assert.ok(!await power(page).isVisible());
    await page.reload();
    await page.locator("#folio-toggle").waitFor();
    assert.ok(!await hint(page).isVisible());
    await openMenu(page);await nav(page,"settings").waitFor();
    assert.ok(!await nav(page,"town").isVisible(),"跳过与刷新不提前开放地图");
    await advance(page,"day");
    await openMenu(page);
    for (const name of ["town","diary","scrapbook"]) assert.ok(await nav(page,name).isVisible());
    assert.ok(await nav(page,"archive").isVisible()); // Don't consume the unread entry before testing its marker.
    assert.ok(await power(page).isVisible());await go(page,"observe");
    const unlocked=await newPowerState(page);
    await openPower(page);await page.locator("#tab-oracle").click();
    assert.equal(await page.locator("#wish-text").isVisible(),unlocked.includes("oracle"),"天象不附送神谕资格");
    await page.locator("#tab-gift").click();
    assert.equal(await page.locator("#give-coins").isEnabled(),unlocked.includes("resource"),"不能提前赠予金钱");
    await page.locator("#dismiss").click();
    await page.getByRole("button",{name:"知道了"}).click();
    await go(page,"town");await go(page,"observe");
    assert.ok(!await page.locator(".town-discovery-power").isVisible());
    // With the offline diary implementation, the actual first diary produces a dot.
    if (process.env.REQUIRE_OFFLINE_DIARY==="1") {
      await openMenu(page);await dot(page).waitFor();
      await go(page,"diary");await openMenu(page);
      assert.ok(!await dot(page).isVisible());
      await go(page,"observe");await openMenu(page);
      assert.ok(!await dot(page).isVisible());
      await advance(page,"day");
      await openMenu(page);await dot(page).waitFor();
    }
    await page.reload();
    await openMenu(page);await power(page).waitFor();
    assert.ok(!await dot(page).isVisible(),"刷新不能重报过去的日记");
    await go(page,"observe");
    assert.ok(!await page.locator(".town-discovery-power").isVisible(),"刷新不能重报旧的权限");
    const old=officialTown().start();old.setPaused(true);
    await loadFile(page,writeManualSave(old.snapshot()),/已回到存档|读档成功/);
    await openMenu(page);
    for (const name of ["town","diary","scrapbook"]) assert.ok(await nav(page,name).isVisible(),"旧档保留既有导航");
    await go(page,"town");
    assert.ok(await page.locator("#page-town.town-map-page").isVisible(),"文字旧档继续使用目录地图");
    assert.ok(await page.locator('[data-bookmark="town"][aria-current="page"]').isVisible());
    await go(page,"diary");await openMenu(page);assert.ok(await nav(page,"archive").isVisible(),"旧档保留档案");await go(page,"observe");
    await openPower(page);
    if(await page.locator("#tab-oracle").isVisible())await page.locator("#tab-oracle").click();
    assert.ok(!await page.locator("#wish-text").isVisible(),"旧档也需真实授权才能输入神谕");
    assert.ok(!await page.locator("#give-coins").isEnabled());
    assert.ok(!await page.locator("#call-rain").isEnabled());
  });
  await run(async page=>{
    await openMenu(page);
    assert.ok(!await page.locator(".mobile-power").isVisible());
    await go(page,"observe");
    assert.ok(await pause(page).isEnabled());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await advance(page,"day");
    await openMenu(page);
    assert.ok(await page.locator(".mobile-power").isVisible());
    await go(page,"observe");
    const unlocked=await newPowerState(page);
    const notice=await page.locator(".town-discovery-power").boundingBox();
    assert.ok(notice && notice.x>=0 && notice.x+notice.width<=321);
    await openPower(page);await page.locator("#tab-oracle").click();
    assert.equal(await page.locator("#wish-text").isVisible(),unlocked.includes("oracle"));
  },{width:320,height:568});
  console.log("循序发现 Chromium（桌面和 320px）：可跳过提示、真实发言前后、沉默跨日、观察手势不误开锁定菜单、首次实际权限、旧档及刷新，不调用模型。");
}
if(import.meta.main) {
  const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
  try {await verifyTownDiscovery(browser);} finally {await browser.close();}
}
