import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { readManualSave,readRuntimeCache,writeRuntimeCache } from "../src/storage/schemas.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { checkpoint,createFixture,manualSave } from "./frontend-browser.mjs";

const out="dist/p0-evidence";
await mkdir(out,{recursive:true});
await writeFile("dist/p0-cache-setup.html","<!doctype html><meta charset=utf-8><title>Cache test fixture</title>");
const entry=new URL("../dist/index.html",import.meta.url).href;
const setup=new URL("../dist/p0-cache-setup.html",import.meta.url).href;
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const results=[];
try {
  for(const mode of ["program","reconnect"]) {
    const c=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true,reducedMotion:"reduce"});
    c.setDefaultTimeout(12000);
    const p=await createFixture(c),errors=[],requests=[];
    p.on("pageerror",error=>errors.push(error.message));
    const engine=officialTown().start(20261206);engine.setRate("offline",1);
    const initial=engine.nowMs,target=initial+2*DAY_MS;
    // Leave the running app first: its pagehide checkpoint is legitimate and must
    // not race with an injected test cache. Both file pages share the test origin.
    await p.goto(setup);
    const wall=await p.evaluate(()=>Date.now());
    await checkpoint(p,writeRuntimeCache({snapshot:engine.snapshot(),checkpointWallMs:wall-2*DAY_MS,offline:{mode:"model"}}));
    await p.goto(entry);
    await p.locator("#offline-actions:not([hidden])").waitFor();
    assert.equal(Date.parse(await p.locator("#time").getAttribute("datetime")),Math.floor(initial/DAY_MS)*DAY_MS+DAY_MS);
    assert.equal(await p.locator("#words").isDisabled(),true);
    assert.match(await p.locator("#runtime-message").innerText(),/零点/);
    const horizontal=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
    assert.equal(horizontal,false,"return banner fits a mobile viewport");
    await p.screenshot({path:out+"/offline-waiting-390.png"});
    if(mode==="program") await p.locator("#offline-program").click();
    else {
      const cors={"access-control-allow-origin":"null","access-control-allow-methods":"POST,OPTIONS", "access-control-allow-headers":"authorization,content-type"};
      await c.route("https://fixture-model.invalid/v1/chat/completions",async route=>{
        const request=route.request();
        if(request.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
        const body=request.postDataJSON(),prompt=body.messages.at(-1).content;
        let text;
        if(prompt.startsWith("返回 {"))text='{"ok":true}';
        else {
          const data=JSON.parse(prompt),task=body.model==="fixture-story"?"story":typeof data.day==="string"?"daily":data.original?"understand":"express";
          requests.push({task,day:data.day??null});
          text=(await interactionMock.respond({task,data})).text;
        }
        return route.fulfill({status:200,headers:cors,json:{choices:[{finish_reason:"stop",message:{content:text}}]}});
      });
      await p.locator("#offline-connect").click();
      assert.equal(await p.locator("[data-settings-category='models']").getAttribute("aria-selected"),"true");
      await p.locator("#ordinary-provider").selectOption("custom");
      await p.locator("#ordinary-base").fill("https://fixture-model.invalid/v1");
      await p.locator("#ordinary-key").fill("fixture-only-key");
      await p.locator("#ordinary-model").fill("fixture-daily");
      await p.locator("#task-story-model").evaluate(el=>{for(let d=el.closest("details");d;d=d.parentElement?.closest("details"))d.open=true;});
      await p.locator("#task-story-model").fill("fixture-story");
      await p.locator("#ordinary-connect").click();
      await p.locator("#ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
    }
    for(let i=0;i<30;i++) {
      await p.clock.runFor(500);await p.waitForTimeout(10);
      if(Date.parse(await p.locator("#time").getAttribute("datetime"))>=target)break;
    }
    const saved=readManualSave(await manualSave(p));
    assert.ok(saved.world.nowMs>=target&&saved.world.nowMs<target+20000);
    const interaction=saved.world.attributes["interaction.world"],pages=Object.values(interaction.pages);
    assert.equal(pages.length,8);
    if(mode==="program") {assert.ok(pages.every(page=>page.result===null));assert.equal(requests.length,0);}
    else {assert.ok(pages.every(page=>page.result?.mode==="model"));assert.equal(requests.filter(r=>r.task==="story").length,2);assert.equal(requests.filter(r=>r.task==="daily").length,8);}
    const cacheText=await checkpoint(p),cache=readRuntimeCache(cacheText);
    assert.equal(cache.offline?.targetMs,undefined);assert.equal(cacheText.includes("fixture-only-key"),false);
    assert.deepEqual(errors,[]);
    results.push({mode,days:2,pages:pages.length,generated:pages.filter(p=>p.result).length,requests,keysPersisted:false,errors});
    await c.close();
  }
  await writeFile(out+"/browser.json",JSON.stringify(results,null,2)+"\n");
  console.log("P0 正式 HTML：移动端离线边界、连接入口、纯程序待生成日记、重新连接逐日 2 次故事 + 8 次日记、凭证不入缓存通过。");
} finally {await browser.close();}
