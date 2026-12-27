import { playerFixture } from "./player-fixture.mjs";
import { chooseQuality } from "./life3d/camera-controls.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { MINUTE } from "../src/life/types.ts";
import { open, route } from "../src/life/places.ts";
import { writeManualSave, readManualSave } from "../src/storage/schemas.ts";
import { startTown, loadFile, openPower, manualSave, go } from "./frontend-browser.mjs";

const issues=[], hits=[];
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,
  args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const fixture=officialTown(), initial=fixture.start(undefined,"aoniwa");
initial.advanceVirtual(5*DAY_MS+8*60*MINUTE);
initial.setPaused(true);
const old=fixture.start();
old.advanceVirtual(10*60*MINUTE); old.setPaused(true);
const until=initial.nowMs+60*MINUTE;
const home=(snap)=>snap.world.attributes["life.person.lead"];
const environment=(snap)=>snap.world.attributes["life.environment"];

async function play(kind) {
  const context=await browser.newContext({offline:true,acceptDownloads:true,
    viewport:kind==="3d"?{width:900,height:680}:{width:390,height:844},
    timezoneId:"Asia/Shanghai",reducedMotion:"reduce"});
  context.setDefaultTimeout(20_000);
  const page=await context.newPage();
  page.on("pageerror",e=>issues.push(e.message));
  await context.route(/^https?:/,route=>{hits.push(route.request().url());return route.abort();});
  const url=kind==="3d"?new URL("../dist/少女计划/打开3D.html",import.meta.url).href:await playerFixture();
  await page.goto(url);
  await startTown(page);
  await loadFile(page,writeManualSave(initial.snapshot()));
  await go(page,"observe");
  if(kind==="3d"){
    await page.locator("#life-canvas").waitFor();
    const quality=page.locator('select[aria-label="画质"]');
    if(await quality.count())await chooseQuality(page,"low");
    await page.locator("#life-canvas[data-life-ready]").waitFor({timeout:60_000});
    const action=page.locator("#hud-action").filter({hasText:/./});
    await action.waitFor();
    assert.equal(await action.innerText(),await page.locator("#scene-action").textContent());
    await page.locator(".scene-notice").waitFor({state:"hidden",timeout:60_000});
    assert.equal(await page.locator("#life-canvas").evaluate(canvas=>!!canvas.getContext("webgl2")),true);
  }
  const note=page.locator("#panel-note");
  const outcome=t=>note.filter({hasText:t}).waitFor();
  const click=id=>page.locator("#"+id).click();
  await openPower(page);
  const select=async id=>{
    await click("tab-"+id);
    assert.equal(await page.locator("#"+id+"-controls").isVisible(),true,id);
    assert.equal(await page.locator("#panel .power-card:visible").count(),1);
  };
  await select("weather");
  await click("call-rain");await outcome("阵雨");
  await click("call-clear");await outcome("放晴");
  await click("release-rain");await outcome("解除");
  await select("gift");await click("give-coins");await outcome("60 元已到账");
  await page.locator("#gift-custom summary").click();
  await page.locator("#gift-key").selectOption("pudding");
  await page.locator("#gift-quantity").fill("1");
  await click("give-selected");await outcome("布丁");
  await select("passage");await page.locator("#passage-place").selectOption("park");
  await page.locator("#passage-duration").selectOption("60");
  await click("apply-passage");await outcome("已临时开放");
  await select("oracle");await page.locator("#wish-text").fill("给澪 20 元");
  await page.locator("#wish-form button").click();await outcome("神谕已生效");
  await mkdir("dist/first-powers-evidence",{recursive:true});
  await page.screenshot({path:`dist/first-powers-evidence/${kind}-powers.png`});
  await click("dismiss");
  const save=await manualSave(page), snapshot=readManualSave(save);
  assert.equal(home(snapshot).resources.cny,home(initial.snapshot()).resources.cny+80);
  assert.equal(home(snapshot).resources.pudding,(home(initial.snapshot()).resources.pudding??0)+1);
  assert.equal(environment(snapshot).weatherOverrides,undefined);
  assert.equal(environment(snapshot).passages.park.until,until);
  assert.equal(open(fixture.config.life,environment(snapshot),"park",snapshot.world.nowMs,"lead"),true);
  assert.ok(route(fixture.config.life,environment(snapshot),"leisure","park",snapshot.world.nowMs,"lead"));
  assert.deepEqual(fixture.restore(snapshot).snapshot(),snapshot);
  await loadFile(page,save);
  const loaded=readManualSave(await manualSave(page));
  assert.deepEqual(loaded.world.attributes["life.environment"],snapshot.world.attributes["life.environment"]);
  await loadFile(page,writeManualSave(old.snapshot()));
  await openPower(page);
  assert.equal(await page.locator("#call-rain").isVisible(),true);
  assert.equal(await page.locator("#tab-passage").isVisible(),false);
  await select("oracle");
  assert.equal(await page.locator("#wish-form").isVisible(),true,"不收回旧档原有神谕资格");
  await context.close();
  console.log(kind+" actual file:// world: all four controls, live ledger and legacy import passed");
}
try {
  await play("text");
  await play("3d");
  assert.deepEqual(issues,[]);assert.deepEqual(hits,[]);
  console.log("Four formal powers: actual new ruleset in text + WebGL, save/reload, 0 external HTTP(S).");
} finally {await browser.close();}
