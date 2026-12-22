import { chooseQuality } from "./camera-controls.mjs";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readManualSave} from "../../src/storage/schemas.ts";
import {go,loadFile,manualSave,openPower,settings,startTown} from "../frontend-browser.mjs";
import {surveyedMap} from "../town-map-browser.mjs";
import {browserRun,out,report} from "./harness.mjs";
import {samplesAt} from "./samples.mjs";

export async function verifyFileTransfers(pack){
  const cases=[[1096.25,"staples",22,30,"staples"],[1096.25,"staples",22,120,"staples"],
    [1471,"buy-novel",37,1,"novel"],[14090.7355667,"buy-lunch",314,1,"lunch"]];
  const {samples}=samplesAt(cases.map(c=>c[0]));
  await browserRun(async page=>{
    page.setDefaultTimeout(20000);
    const el=s=>page.locator(s),results=[];
    await page.clock.install();
    await page.goto(pathToFileURL(resolve(pack,"打开3D.html")).href+"?meter");
    await startTown(page);
    assert.equal(new URL(page.url()).protocol,"file:");
    await el("canvas[data-inventory]").waitFor();
    await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+1000));
    // The loading notice covers the camera menu until the first rendered frame.
    await page.clock.fastForward(17);
    await chooseQuality(page,"low");
    const show=async (file,verifySnapshot=false)=>{
      await loadFile(page,file);
      if(verifySnapshot)assert.deepEqual(readManualSave(await manualSave(page)),readManualSave(file));
      await go(page,"observe");
      await page.evaluate(()=>{window.current=null;window.events=[]});
      for(let i=0;i<100;i++){
        await page.clock.fastForward(17);
        const f=await page.evaluate(()=>window.current);
        if(f)return f;
        await page.waitForTimeout(50);
      }
      throw Error("读档后没有渲染游戏画面");
    };
    for(const [minute,id,serial,rate,offer] of cases){
      const original=samples.get(minute),first=await show(original);
      assert.deepEqual([first.action,first.serial,first.clip],[id,serial,"buy"]);
      let paid=first;
      for(let i=0;i<70&&paid.clip==="buy";i++){
        await page.clock.fastForward(100);paid=await page.evaluate(()=>window.current);
      }
      assert.match(paid.clip,/^buy__/);
      if(rate===1)await el("#clock-pause").click();
      else if(rate===30)await el("#speed").selectOption("30");
      else{
        await el("#speed").selectOption("custom");await el("#speed-value").fill("120");
        await el("#speed-value").press("Enter");
      }
      // No extra world tick between changing speed and exporting the actual UI file.
      const file=await manualSave(page), saved=readManualSave(file);
      assert.equal(saved.clock.onlineRateUnits,rate*1000);
      assert.equal(saved.clock.paused,rate===1);
      const restored=await show(file,true);
      assert.deepEqual([restored.serial,restored.action,restored.clip],[serial,id,paid.clip]);
      assert.ok(restored.elapsed>=paid.elapsed);
      await page.clock.fastForward(500);
      const seen=await page.evaluate(()=>window.events.map(f=>f.clip));
      assert.ok(!seen.includes("buy"),"读回后重播付款："+seen);
      await settings(page,"general");await el("#advance-hour").click();
      await el("#settings-note").filter({hasText:"已推进一小时"}).waitFor();
      const settled=readManualSave(await manualSave(page));
      const entries=settled.journal.filter(e=>e.atMs>saved.world.nowMs &&
        e.id==="life.resource"&&e.payload.actor==="lead"&&e.payload.source==="purchase:"+offer);
      assert.equal(entries.length,2);
      assert.equal(entries[0].payload.resource,"cny");assert.ok(entries[0].payload.delta<0);
      assert.equal(entries[1].payload.delta,1);
      results.push({id,serial,rate,paid:paid.clip,restored:restored.clip,debit:entries[0].payload.delta,
        item:entries[1].payload.resource,itemCount:entries[1].payload.delta});
      console.log("文件读档：",id,serial,rate,paid.clip,"→",restored.clip);
    }
    // Wind uses a paused, layered town map. The live road marker belongs
    // to the older text layout, covered by verifyTownMap.
    await page.emulateMedia({reducedMotion:"reduce"});
    await surveyedMap(page,(p,n)=>p.screenshot({path:out+"/file-"+n+".jpg"}));
    await go(page,"diary");assert.ok(await el("#page-diary").isVisible());
    await go(page,"archive");assert.equal(await el("#archive-kind").inputValue(),"");
    await openPower(page);assert.equal(await el("#holdings").textContent(),"");
    await el("#tab-gift").click();
    assert.equal(await el("#give-coins").innerText(),"赠予 60 元");
    await report("file-transfers",{entry:"file://打开3D.html",network:"offline",results});
    console.log("file:// 独立离线包通过：超市换速、书店与食堂暂停存读档、单笔结算、分层地图和页面重置。");
  },{width:960,height:640},{fileOnly:true});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  await verifyFileTransfers(process.env.TEST_PACK??"dist/少女计划");
