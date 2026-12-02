import { mioWorldConfig } from "../src/content/asakura-mio.ts";
import { command,createInteractionRegistry,startInteractionWorld } from "../src/interaction/runtime.ts";
import { BEGIN,WORK,interactionView } from "../src/interaction/state.ts";
import { writeManualSave } from "../src/storage/schemas.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE});
try {
  const context=await browser.newContext({offline:true,acceptDownloads:true,timezoneId:"UTC"});
  const page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.clock.install({time:new Date("2026-12-07T11:59:00Z")});
  await page.clock.pauseAt(new Date("2026-12-07T12:00:00Z"));
  await page.goto(new URL("../dist/index.html",import.meta.url).href);
  await page.getByRole("button",{name:"设置",exact:true}).click();
  await page.getByRole("link",{name:"朝仓澪 · 交流与日记"}).click();
  await page.waitForURL(url=>url.search==="?mode=mio");
  assert.equal(await page.locator("#p4-actor option:checked").innerText(),"朝仓澪");
  await page.locator("#p4-service").click();
  await page.locator("#p4-input").fill("你想看什么书？");
  await page.locator("#p4-send").click();
  await page.locator("#p4-thread").filter({hasText:"固定示例"}).waitFor();
  const delivered=await page.locator("#p4-thread").innerText();
  await page.locator("#p4-day").click();
  await page.locator("#p4-diary").filter({hasText:"固定示例"}).waitFor();
  const download=page.waitForEvent("download");
  await page.locator("#export").click();
  const save=await (await download).path();
  await page.reload();
  await page.locator("#import").setInputFiles(save);
  await page.locator("#status").filter({hasText:"已导入手动存档"}).waitFor();
  assert.ok((await page.locator("#p4-thread").innerText()).includes(delivered));
  assert.equal(await page.locator("#p4-actor option:checked").innerText(),"朝仓澪");
  // Import an actual, already-understood turn; the browser runs expression and
  // renders the judgment through the same offline control a player uses.
  const {life,options,stories}=mioWorldConfig();
  const world=startInteractionWorld(createInteractionRegistry(life,stories,options),
    {seed:19,startMs:Date.UTC(2026,11,7,12)});
  const input="你记得当时看见了什么吗？";
  command(world,BEGIN,{id:"impression",actor:"lead",input});
  const ticket={id:"u-impression",task:"understand",timeline:interactionView(world).timeline};
  command(world,WORK,{...ticket,op:"claim",attempt:0,refs:[]});
  command(world,WORK,{...ticket,op:"result",attempt:1,mode:"mock",value:{items:[],scope:"past"}});
  assert.deepEqual(interactionView(world).turns.impression.frame.evidence,[]);
  await page.reload();
  await page.locator("#import").setInputFiles({name:"past.json",mimeType:"application/json",
    buffer:Buffer.from(writeManualSave(world.snapshot()))});
  await page.locator("#status").filter({hasText:"已导入手动存档"}).waitFor();
  await page.locator("#p4-service").click();
  await page.locator("#p4-thread").filter({hasText:"没有吧。"}).waitFor();
  console.log("file:// 无证据在途回忆 → 启用离线示例 → 主观否认原话送达");
  assert.deepEqual(errors,[]);
  console.log("file:// 设置 → 朝仓澪 → 离线交流 → 日记 → 导出、刷新、导入通过");
} finally {await browser.close();}
