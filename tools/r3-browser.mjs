import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const browser=await chromium.launch({...(process.env.SHOUJO_CHROMIUM ? {executablePath:process.env.SHOUJO_CHROMIUM}:{channel:"msedge"}),headless:true});
const out="dist/r3/qa";
await mkdir(out,{recursive:true});
try{
  const context=await browser.newContext({viewport:{width:1280,height:920},acceptDownloads:true});
  await context.setOffline(true);
  const page=await context.newPage(), errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto(pathToFileURL(resolve("dist/r3/index.html")).href);
  assert.equal(await page.locator(".person").count(),4);
  await page.getByRole("button",{name:"推进 1 天"}).click();
  await page.getByRole("status").getByText("已推进 24 个虚拟小时。",{exact:false}).waitFor();
  await page.getByRole("button",{name:"推进 1 小时"}).click();
  await page.getByRole("status").getByText("已推进 1 个虚拟小时。",{exact:false}).waitFor();
  const first=page.locator(".person").filter({has:page.getByRole("heading",{name:"朝仓澪",exact:true})});
  await first.getByText("自主意愿",{exact:true}).click();
  assert.match(await first.innerText(),/先歇一会儿|跟上功课|找个机会闲聊/);
  await page.screenshot({path:out+"/desktop.png"});
  await page.locator("#filter").selectOption("all");
  assert.equal(await page.locator("#timeline li").count(),40);
  await page.getByRole("button",{name:"再显示 40 条"}).click();
  assert.equal(await page.locator("#timeline li").count(),80);
  const event=page.waitForEvent("download");
  await page.getByRole("button",{name:"下载完整日志"}).click();
  const download=await event;
  await download.saveAs(out+"/history.jsonl");
  const text=await readFile(out+"/history.jsonl","utf8");
  assert.match(text,/"id":"r3.focus"/);
  if(process.argv[2]){
    await page.locator("#model").setInputFiles(process.argv[2]);
    await page.locator("#model-records summary").first().waitFor();
    await page.locator("#model-records summary").first().click();
    assert.match(await page.locator("#model-records").innerText(),/accepted|obsolete|未返回/);
  }
  await page.setViewportSize({width:390,height:850});
  await page.evaluate(()=>window.scrollTo(0,0));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  await page.screenshot({path:out+"/mobile.png"});
  assert.deepEqual(errors,[]);
  console.log("R3 观察台：离线可打开、推进、展开意愿、查看时间线、下载日志，窄屏无横向溢出。");
}finally{await browser.close();}
