// node tools/lived-stories.ts && node tools/build.mjs && node tools/scrapbook-browser.mjs
import assert from "node:assert/strict";
import { mkdir,readFile,readdir } from "node:fs/promises";
import { browserRun } from "./life3d/harness.mjs";
import { checkpoint,go,loadFile,manualSave,openComposer,startTown } from "./frontend-browser.mjs";
import { readManualSave,writeRuntimeCache } from "../src/storage/schemas.ts";
import { latestTurn,town } from "../tests/fixtures/lived-stories.ts";

const dir="dist/lived-stories",out="dist/scrapbook-evidence";
await mkdir(out,{recursive:true});
const files=await readdir(dir);
const file=id=>readFile(dir+"/"+files.find(f=>f.startsWith(String(id).padStart(2,"0")+" ")),"utf8");
const entry=new URL("../dist/index.html",import.meta.url).href;
await browserRun(async page=>{
  const q=sel=>page.locator(sel),pause=q("#clock-pause");
  const turn=label=>q(".scrap-index header button").filter({hasText:label}).click();
  const choose=label=>q(".scrap-picker select").selectOption(label);
  const stage=q(".album-stage[open]"),still=q("#open-still");
  const current=q(".scrap-page"),sheet=current.locator("table tr:last-child td");
  const see=async name=>{
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.images].filter(i=>i.getClientRects().length&&i.closest(".album-stage,#page-scrapbook"))
        .map(i=>i.decode()));
      await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})));
    });
    await page.screenshot({path:out+"/"+name+".png"});
  };
  async function open(id){
    await loadFile(page,typeof id==="string"?id:await file(id));
    await go(page,"observe");
    assert.ok(await still.isHidden());
    assert.equal(await pause.getAttribute("aria-pressed"),"true");
  }
  async function book(){
    await go(page,"scrapbook");
    await current.waitFor();
    await choose("那张分工表");
  }
  page.setDefaultTimeout(16000);
  await page.goto(entry+"?mode=campus");
  await checkpoint(page,writeRuntimeCache({snapshot:readManualSave(await file(2)),checkpointWallMs:Date.now(),offline:{mode:"program"}}));
  await page.goto(entry);await startTown(page);
  const original=await manualSave(page);
  await book();await see("02-one");
  assert.equal(await sheet.textContent(),"");
  assert.equal(await q("button.scrap-photo").count(),0);
  await open(6);await pause.click();
  await still.filter({hasText:"放学后"}).click();
  await stage.waitFor();
  await see("06-scene");
  const frozen=await q("#time").textContent();
  await page.waitForTimeout(1300);
  assert.equal(await q("#time").textContent(),frozen);
  await page.keyboard.press("Escape");
  assert.ok(await stage.isHidden());
  assert.equal(await pause.getAttribute("aria-pressed"),"false");
  await page.waitForFunction(stamp=>document.querySelector("#time").textContent!==stamp,frozen);
  await pause.click();
  await book();assert.equal(await sheet.textContent(),"画图表、排版");
  await current.locator(".scrap-echo").filter({hasText:"再约莉奈"}).waitFor();
  await see("06-both");
  const both=await manualSave(page);
  await open(original);await book();assert.equal(await sheet.textContent(),"");assert.equal(await q("button.scrap-photo").count(),0);
  await open(both);await book();assert.equal(await sheet.textContent(),"画图表、排版");
  assert.equal(await current.locator(".scrap-reply").count(),0);
  await open(20);await book();await see("20-monday");
  assert.match(await current.innerText(),/下回照着它来[\s\S]*先看自己那一栏/);
  await q("button.scrap-photo").click();await see("20-pause");
  await page.keyboard.press("ArrowRight");await see("20-relieved");
  const spoken=await stage.locator(".album-caption p").textContent();
  assert.match(spoken,/图表不用我画/);
  await page.keyboard.press("h");assert.ok(!await stage.locator(".album-caption").isVisible());
  await page.keyboard.press("h");await stage.locator(".album-next").click();
  assert.equal(await pause.getAttribute("aria-pressed"),"true");
  await current.locator("summary").click();
  assert.ok((await current.locator(".scrap-reply").innerText()).includes(spoken));
  await turn("按日子");assert.equal(await q(".scrap-picker select").inputValue(),"2026-12-21");
  await choose("2026-12-18");await q(".scrap-timeline button").filter({hasText:"那张分工表"}).click();
  assert.equal(await current.locator(".second-hand").textContent(),"");
  await turn("按事情");assert.equal(await q(".scrap-picker select").inputValue(),"那张分工表");
  await q(".scrap-timeline button").filter({hasText:"上课时"}).click();
  await page.setViewportSize({width:390,height:844});await see("20-narrow");
  assert.equal(await q("#scene-sheet").evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);
  await q("button.scrap-photo").click();await see("20-stage-narrow");await page.keyboard.press("Escape");
  await go(page,"diary");await q(".diary-title").waitFor();
  await go(page,"archive");await q("#archive-kind").waitFor();
  await go(page,"observe");
  await openComposer(page);await q("#words").fill("我还有半句话");
  await go(page,"scrapbook");await current.locator(".scrap-ask").click();
  assert.equal(await q("#words").inputValue(),"我还有半句话");
  assert.ok(await q("#talk-subject").isHidden());
  await q("#words").fill("");await go(page,"scrapbook");
  await current.locator(".scrap-ask").click();
  await q("#talk-subject").filter({hasText:"两种笔迹"}).waitFor();
  assert.equal(await q("#words").inputValue(),"");
  await q("#words").fill("那你呢？");await q("#dialogue .send-button").click();
  await page.waitForFunction(()=>!document.querySelector("#words").value);
  const save=await manualSave(page);
  assert.equal(latestTurn(town.restore(readManualSave(save))).pointedAt,latestTurn(town.restore(readManualSave(await file(20)))).pointedAt);
  console.log("Offline: single-sided / both / reload, live hold, Monday SD and exact speech, both indexes, 390px, diary/archive, protect draft and ask.");
},{width:1440,height:900},{fileOnly:true});
