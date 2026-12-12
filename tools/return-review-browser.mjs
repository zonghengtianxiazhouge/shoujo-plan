import { chooseQuality } from "./life3d/camera-controls.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import { createFixture, startTown, go, settings, manualSave, loadFile } from "./frontend-browser.mjs";

const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
try{
  const c=await browser.newContext({offline:true,acceptDownloads:true,timezoneId:"Asia/Hong_Kong"}), requests=[],errors=[];
  c.on("request",r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  const packed=process.env.RETURN_REVIEW_3D;
  const p=packed ? await c.newPage() : await createFixture(c);
  p.on("pageerror",e=>errors.push(e.message));
  if (packed) {
    const date=new Date("2026-12-20T06:00:00Z");
    await p.clock.install({time:date}); await p.clock.pauseAt(new Date(+date+1000));
    await p.goto(pathToFileURL(packed).href+"?meter");
    await startTown(p);
    await chooseQuality(p,"low");
    await p.locator("canvas[data-inventory]").waitFor({timeout:30_000});
  }
  const card=p.locator("#offline-review");
  assert.ok(!await card.isVisible());
  await settings(p,"general");await p.locator("#offline-rate").fill("1");await p.locator("#offline-rate").press("Enter");
  const original=await manualSave(p);await go(p,"observe");
  const away=async n=>{
    await p.evaluate(()=>dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})));
    await p.clock.fastForward(n);
    await p.evaluate(()=>dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
  };
  await away(3*86400000);await card.waitFor();
  const t=await card.innerText();assert.match(t,/离开的这段时间/);assert.match(t,/分组/);
  assert.doesNotMatch(t,/对你的|现金|睡眠|饱腹|行动记录|待生成|增加了|喝水/);
  assert.ok(await card.locator("time[datetime]").count()>0);
  await card.getByRole("button",{name:/翻开日记/}).click();
  assert.equal(await p.locator("#diary-date").inputValue(),"2026-12-06");
  await go(p,"observe");
  await card.getByRole("button",{name:"继续观察"}).click();await p.evaluate(()=>dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
  assert.ok(!await card.isVisible());
  await p.locator("#clock-pause").click();await away(86400000);assert.ok(!await card.isVisible());
  await loadFile(p,original);await go(p,"observe");assert.ok(!await card.isVisible());assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
  console.log("PASS 正式 file:// 断网，真实离开/回来补算→已发生事实回顾；关闭、重复恢复、暂停与手动读档无误报，零外部请求。");
}finally{await browser.close();}
