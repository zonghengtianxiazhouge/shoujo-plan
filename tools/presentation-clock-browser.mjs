// Exercise the shipped file:// frontend and its production model adapter. All
// provider requests are intercepted by Playwright; no key, fee or Internet.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createFixture, go, settings, checkpoint, loadFile } from "./frontend-browser.mjs";
import { officialTown } from "../src/app/town-session.ts";
import { readRuntimeCache, writeManualSave } from "../src/storage/schemas.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";

const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const gate=()=>Promise.withResolvers();
async function witness(p,label) {
 const timeout=AbortSignal.timeout(6000);
 await Promise.race([p,new Promise((_,reject)=>timeout.addEventListener("abort",()=>reject(Error("Did not observe "+label)),{once:true}))]);
}
const cors={"access-control-allow-origin":"null","access-control-allow-methods":"POST,GET,OPTIONS","access-control-allow-headers":"authorization,content-type"};
const results=[];
try{
 for(const spec of [{rate:1},{rate:120},{rate:120,paused:true}]){
  const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:"reduce"});
  context.setDefaultTimeout(6500);
  try {
   const page=await createFixture(context),id=s=>page.locator("#"+s),issues=[];
   page.on("pageerror",err=>issues.push(String(err)));
   const now=async()=>Date.parse(await id("time").getAttribute("datetime"));
   const pause=async want=>{if((await id("clock-pause").getAttribute("aria-pressed")==="true")!==want)await id("clock-pause").click();};
   // The opening school preparation is genuinely busy; do not change Mio's
   // trust, force an answer, or confuse waiting for her with waiting for an API.
   const def=officialTown(),engine=def.start();
   engine.advanceVirtual(35*60_000); // free homework after the real scheduled activity
   await loadFile(page,writeManualSave(engine.snapshot()));
   await go(page,"observe");await pause(false);
   if(spec.rate!==1){await id("speed").selectOption("custom");await id("speed-value").fill(String(spec.rate));await id("custom-speed").locator('[type=submit]').click();}
   else await id("speed").selectOption("1");
   const probeSeen=gate(),probeDone=gate(), requestSeen=gate(),requestDone=gate();
   let attempted=0, retryFailure=!spec.paused && spec.rate===120;
   await context.route(/^https?:\/\//,async route=>{
    const req=route.request();
    assert.ok(req.url().startsWith("https://fixture.invalid/v1/"));
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
    const body=req.postDataJSON(), prompt=body.messages.at(-1).content;
    let content;
    if(prompt.startsWith("返回 {")){probeSeen.resolve();await probeDone.promise;content='{"ok":true}';}
    else{
     const data=JSON.parse(prompt),task=data.original===undefined?"express":"understand";
     attempted++;
     if(attempted===1){requestSeen.resolve();await requestDone.promise;
       if(retryFailure)return route.fulfill({status:503,headers:cors,body:"offline fixture 503"});}
     content=(await interactionMock.respond({task,data})).text;
    }
    await route.fulfill({status:200,headers:cors,json:{choices:[{finish_reason:"stop",message:{content}}]}});
   });
   await settings(page,"models");
   await id("ordinary-provider").selectOption("custom");await id("ordinary-base").fill("https://fixture.invalid/v1");
   await id("ordinary-model").fill("fixture");await id("ordinary-key").fill("test-only");
   await id("ordinary-connect").click();await witness(probeSeen.promise,"settings probe");
   const probeStart=await now();await page.clock.runFor(1500);
   assert.equal(await now()-probeStart,1500*spec.rate,"a settings probe is not role generation");
   probeDone.resolve();await id("ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
   await go(page,"observe");await pause(!!spec.paused);
   if(!await id("words").isVisible() && await id("scene-talk-toggle").isVisible())await id("scene-talk-toggle").click();
   await id("words").fill("我想分享一件事。");await id("words").press("Enter");await witness(requestSeen.promise,"understand request");
   const before=await now();await page.clock.runFor(1500);
   const s1=readRuntimeCache(await checkpoint(page));assert.equal(s1.presentationBlocked,true);
   await page.clock.runFor(4000);
   const s2=readRuntimeCache(await checkpoint(page));assert.equal(await now(),before);
   assert.deepEqual(s1.snapshot,s2.snapshot,"virtual time, queued events, RNG, actions, attributes + dialogue did not move during held response");
   requestDone.resolve();
   await page.locator("#words:enabled").waitFor();
   if(retryFailure){
     await id("conversation-history").click();
     const retry=page.locator(".retry-conversation:visible");await retry.first().click();
     await page.locator("#words:enabled").waitFor();
     assert.ok(attempted>1,"explicit retry reached provider");
     await id("conversation-close").click();
   }
   await page.clock.runFor(1000);
   assert.equal(await now()-before,spec.paused?0:1000*spec.rate,"only post-response time can advance");
   assert.deepEqual(issues,[]);results.push({rate:spec.rate,originallyPaused:!!spec.paused,providerWaitMs:5500,worldElapsedDuringWait:0,
      elapsedAfterMs:await now()-before,settingsProbeMs:1500,retried:retryFailure});
  } finally {await context.close();}
 }
 console.log(JSON.stringify(results,null,2));
} finally {await browser.close();}
