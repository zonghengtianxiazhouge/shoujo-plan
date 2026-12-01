import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { checkObservationRecovery } from "./observation-recovery.mjs";
import { campusWorld } from "../src/observation/world.ts";
import { readManualSave,writeManualSave } from "../src/storage/schemas.ts";

const out="dist/observation-evidence";
await mkdir(out,{recursive:true});
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {});
const url=new URL("../dist/index.html",import.meta.url).href;
const errors=[],network=[];
const context=await browser.newContext({offline:true,acceptDownloads:true,timezoneId:"Asia/Hong_Kong",reducedMotion:"reduce"});
context.setDefaultTimeout(8000);
await context.route(/^https?:/,r=>{network.push(r.request().url());return r.abort();});
context.on("page",p=>p.on("pageerror",e=>errors.push(e.message)));
const visibleText=p=>p.locator("body").innerText();
try {
  const page=await context.newPage();
  const t=new Date("2026-12-07T08:20:00Z");
  await page.clock.install({time:t});
  await page.clock.pauseAt(new Date(+t+1000));
  await page.goto(url);
  const button=name=>page.getByRole("button",{name,exact:true});
  const mode=m=>page.locator(`[data-mode="${m}"]`).click();
  async function save() {
    await button("设置").click();
    const [dl]=await Promise.all([page.waitForEvent("download"),button("保存到文件").click()]);
    const source=await readFile(await dl.path(),"utf8");
    await button("关闭").click();return source;
  }
  async function read(source) {
    await button("设置").click();
    await page.locator("#load-file").setInputFiles({name:"campus.json",mimeType:"application/json",buffer:Buffer.from(source)});
    await page.locator("#panel-note").filter({hasText:/已回到|未能读取/}).waitFor();
    const msg=await page.locator("#panel-note").innerText();await button("关闭").click();return msg;
  }
  const overlap=(a,b)=>a.x<b.x+b.width && b.x<a.x+a.width && a.y<b.y+b.height && b.y<a.y+a.height;
  async function layout() {
    const girl=await page.locator('[data-actor="0"]').boundingBox();
    for(const s of [".top",".navigation",".scene-caption",".bottom"])assert.ok(!overlap(girl,await page.locator(s).boundingBox()),s+" covers girl");
    assert.ok(girl.height>93,"character legibility");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth&&document.documentElement.scrollHeight===innerHeight));
  }
  assert.equal(await page.locator("#speed").innerText(),"1×");
  const before=await save();
  for(const [width,height] of [[1920,1080],[1440,900],[1280,720]]) {
    await page.setViewportSize({width,height});
    await mode("scene");await layout();
    assert.equal(await page.locator("#scene-place").innerText(),"高二教室");assert.equal(await page.locator("#scene-action").innerText(),"写作业");
    await page.screenshot({path:`${out}/scene-${width}x${height}.png`});
    await mode("text");
    assert.equal(await page.locator("#text-place").innerText(),"高二教室");assert.equal(await page.locator("#text-action").innerText(),"写作业");
    assert.match(await page.locator("#prose").innerText(),/练习册/);
    assert.ok(!overlap(await page.locator(".reading").boundingBox(),await page.locator(".bottom").boundingBox()));
    await page.screenshot({path:`${out}/text-${width}x${height}.png`});
  }
  assert.equal(await save(),before,"whole save identical across live mode changes, clock held at the same instant");
  assert.equal(await page.locator("#story-world,#log,#life-decision").count(),0);
  const say=async words=>{await page.locator("#words").fill(words);await page.locator("#words").press("Enter");};
  await say("在做什么？");assert.match(await page.locator("#feedback").innerText(),/我在写作业/);
  assert.match(await page.locator("#text-action").innerText(),/和你说话/);
  async function rain() {await button("神权干预").click();await button("唤来阵雨").click();}
  await rain();assert.match(await page.locator("#prose").innerText(),/阵雨/);
  await mode("scene");assert.equal(await page.locator("#stage").getAttribute("data-weather"),"rain");
  await say("立刻放下手里的事");assert.match(await page.locator("#feedback").innerText(),/没有接话/);
  await rain();assert.match(await page.locator("#feedback").innerText(),/阵雨/);
  await button("设置").click();await button("暂停时间").click();await button("关闭").click();
  await page.locator("#words").fill("最近记得什么？");
  const rainy=await save();await mode("text");await mode("scene");
  assert.equal(await page.locator("#words").inputValue(),"最近记得什么？");assert.equal(await save(),rainy);
  assert.match(await read("{}"),/未能读取/);assert.equal(await save(),rainy);
  assert.match(await read(before),/已回到/);assert.equal(await save(),before);
  assert.equal(await page.locator("#stage").getAttribute("data-weather"),"dry");
  for(const title of ["小镇","人物","记忆","历史"]) {
    await button(title).click();assert.ok((await page.locator("#panel-body").innerText()).trim());
    assert.doesNotMatch(await visibleText(page),/待触发|内部决策|campus-loan|触发条件|测试同学|^.*\b[ofk]-\d+/m);
    await page.keyboard.press("Escape");
  }
  await button("设置").click();
  await page.getByLabel("在线倍率").fill("30");await page.getByLabel("在线倍率").press("Tab");await button("关闭").click();
  await mode("text");await page.reload();await page.locator("#text-view:visible").waitFor();
  assert.equal(await page.locator("#speed").innerText(),"30×");
  assert.equal(await page.locator("#text-action").innerText(),"写作业");
  await read(rainy);assert.equal(await page.locator("#speed").innerText(),"已暂停");
  await mode("scene");assert.ok(await page.locator(".puppet.pose-write").isVisible());
  // Natural transitions in the same saved timetable (no hand-edited actor coordinates).
  const day=campusWorld(Date.UTC(2026,11,7,16,20)).restore(readManualSave(before));
  day.advanceVirtual(372*60_000);await read(writeManualSave(day.snapshot()));
  assert.equal(await page.locator("#stage").getAttribute("data-scene"),"street");
  const walker=page.locator('[data-actor="0"]');assert.ok(await walker.locator(".pose-walk").isVisible());
  const from=await walker.getAttribute("transform");
  day.advanceVirtual(3*60_000);await read(writeManualSave(day.snapshot()));
  assert.notEqual(await walker.getAttribute("transform"),from);
  day.advanceVirtual(15*60_000);await read(writeManualSave(day.snapshot()));
  assert.equal(await page.locator("#stage").getAttribute("data-scene"),"room");
  assert.ok(await walker.locator(".pose-sleep").isVisible());await mode("text");assert.match(await page.locator("#prose").innerText(),/躺在床上/);
  // A separate browser clock runs in real time. The frozen observation comparison above
  // must not depend on the machine's click speed.
  const home=await browser.newContext({offline:true,viewport:{width:1440,height:900},timezoneId:"Asia/Hong_Kong",reducedMotion:"reduce"});
  const room=await home.newPage();await room.clock.setFixedTime(new Date("2026-12-07T15:00:00Z"));
  await room.goto(url);await room.locator('[data-scene="room"] .puppet.pose-read').first().waitFor();
  assert.equal(await room.locator("[data-actor]").count(),2);
  await room.screenshot({path:`${out}/room-night.png`});
  await room.getByRole("button",{name:"设置",exact:true}).click();
  const rate=room.getByLabel("在线倍率");await rate.fill("30");await rate.press("Tab");
  await room.getByRole("button",{name:"关闭",exact:true}).click();
  await room.locator("#time").filter({hasText:"23:01"}).waitFor({timeout:8000});
  await home.close();
  await checkObservationRecovery(browser,url,out);
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log(`观察界面实测通过：Chromium ${browser.version()}，离线 file://；三种尺寸、双模式和完整存档一致，交流、阵雨、时钟、读档与夜间起居室均已运行。`);
} finally {await browser.close();}
