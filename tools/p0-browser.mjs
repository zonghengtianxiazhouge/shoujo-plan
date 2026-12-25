import { playerFixture } from "./player-fixture.mjs";
import assert from "node:assert/strict";
import { mkdir,writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { readManualSave,readRuntimeCache,writeRuntimeCache,writeManualSave } from "../src/storage/schemas.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { checkpoint,createFixture,go,loadFile,manualSave,settings } from "./frontend-browser.mjs";

const out="dist/p0-evidence";
await mkdir(out,{recursive:true});
await writeFile("dist/p0-cache-setup.html","<!doctype html><meta charset=utf-8><title>Cache test fixture</title>");
const entry=await playerFixture();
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
    assert.match(await p.locator("#runtime-message").innerText(),/离开期间有日记尚未生成/);
    const horizontal=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
    assert.equal(horizontal,false,"return banner fits a mobile viewport");
    await p.screenshot({path:out+"/offline-waiting-390.png"});
    if(mode==="program") {
      await c.route(/^https?:/,route=>{requests.push(route.request().url());return route.abort();});
      await p.locator("#offline-program").click();
    }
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
    if(mode==="program") {
      assert.ok(pages.every(page=>page.result?.mode==="mock"));
      await go(p,"diary");
      for(const lead of pages.filter(p=>p.actor==="lead")) {
        await p.locator("#diary-date").selectOption(new Date(lead.day*DAY_MS).toISOString().slice(0,10));
        assert.equal(await p.locator("#diary").innerText(),lead.result.diary);
      }
      assert.deepEqual(requests,[]);
    }
    else {assert.ok(pages.every(page=>page.result?.mode==="model"));assert.equal(requests.filter(r=>r.task==="story").length,2);assert.equal(requests.filter(r=>r.task==="daily").length,8);}
    const cacheText=await checkpoint(p),cache=readRuntimeCache(cacheText);
    assert.equal(cache.offline?.targetMs,undefined);assert.equal(cacheText.includes("fixture-only-key"),false);
    assert.deepEqual(errors,[]);
    results.push({mode,days:2,pages:pages.length,generated:pages.filter(p=>p.result).length,requests,keysPersisted:false,errors});
    await c.close();
  }
  {
    const c=await browser.newContext({offline:true,viewport:{width:320,height:568},acceptDownloads:true,reducedMotion:"reduce"});
    try {
      const errors=[],requests=[];
      await c.route(/^https?:/,route=>{requests.push(route.request().url()); return route.abort();});
      const p=await createFixture(c);
      p.on("pageerror",error=>errors.push(error.message));
      const speed=p.getByRole("combobox",{name:"时间倍率",exact:true});
      const time=async()=>Date.parse(await p.locator("#time").getAttribute("datetime"));
      const pause=p.locator("#clock-pause");
      const dialog=p.getByRole("dialog",{name:"自定义时间倍率"});
      const input=dialog.getByLabel("在线倍率");
      assert.equal(await speed.inputValue(),"1");
      assert.deepEqual(await speed.locator('option:not([disabled])').evaluateAll(options=>options.map(o=>o.value)),
        ["1","6","12","24","30","60","custom"]);
      for(const rate of [6,12,24,30,60]) {
        const before=await time();
        await speed.selectOption(String(rate));
        assert.equal(await p.locator("#player").getAttribute("data-page"),"observe");
        await p.clock.runFor(1000);
        assert.equal(await time()-before,rate*1000);
      }
      await pause.click();
      const stopped=await time();
      await speed.focus();
      await speed.selectOption("custom");await dialog.waitFor();
      assert.equal(await input.evaluate(el=>document.activeElement===el),true);
      await input.fill("120.001");await dialog.getByRole("button",{name:"应用"}).click();
      assert.equal(await input.getAttribute("aria-invalid"),"true");
      assert.match(await dialog.locator("#speed-error").innerText(),/不超过 120/);
      assert.equal(await speed.inputValue(),"60");
      await input.fill("1.0001");await input.press("Enter");
      assert.equal(await input.getAttribute("aria-invalid"),"true");
      await p.keyboard.press("Escape");
      await dialog.waitFor({state:"hidden"});
      assert.equal(await speed.inputValue(),"60");
      assert.equal(await speed.evaluate(el=>document.activeElement===el),true);
      await speed.selectOption("custom");
      await input.fill("119.999");await input.press("Enter");
      await dialog.waitFor({state:"hidden"});
      assert.equal(await speed.locator("option:checked").textContent(),"119.999×");
      const layout=()=>p.evaluate(()=>{
        const r=document.querySelector("#scene-transport").getBoundingClientRect();
        const facts=document.querySelector("#scene-facts").getBoundingClientRect();
        // The page list is folded away at rest. Measure its visible trigger.
        const nav=document.querySelector("#folio-toggle").getBoundingClientRect();
        const last=document.querySelector("#scene-bottom-right").getBoundingClientRect();
        return { factsRight:facts.right, navLeft:nav.left, navRight:nav.right, clockLeft:r.left, clockRight:r.right,
          lastLeft:last.left,lastRight:last.right,width:innerWidth };
      });
      // Browsers on different OSes use different font fallbacks for dates. Stress
      // the narrowing date column in addition to checking the normal clock.
      const fontStress=await p.addStyleTag({content:"#date { font-family: monospace; letter-spacing: 2px; }"});
      for(const bounds of [await layout(),await fontStress.evaluate(el=>el.remove()).then(layout)]){
        assert.ok(bounds.factsRight<=bounds.navLeft && bounds.navLeft<bounds.navRight && bounds.navRight<=bounds.width &&
          bounds.clockLeft>=0 && bounds.clockRight<=bounds.lastLeft && bounds.lastRight<=bounds.width,
          "custom rate and controls fit at 320 px: "+JSON.stringify(bounds));
      }
      await speed.selectOption("custom");
      await input.fill("120");await input.press("Enter");
      await dialog.waitFor({state:"hidden"});
      assert.equal(await speed.locator("option:checked").textContent(),"120×");
      await p.clock.runFor(1000);assert.equal(await time(),stopped);
      await pause.click();await p.clock.runFor(1000);
      assert.equal(await time()-stopped,120000);
      await settings(p,"general");
      assert.equal(await p.locator("#online-rate").inputValue(),"120");
      assert.equal(await p.locator("#offline-rate").getAttribute("max"),"30");
      assert.equal(await p.locator("#offline-rate").inputValue(),"0");
      const source=await manualSave(p);
      await go(p,"observe");await speed.selectOption("1");
      await loadFile(p,source);
      assert.equal(await speed.locator("option:checked").textContent(),"120×");
      await p.reload();
      assert.equal(await speed.locator("option:checked").textContent(),"120×");
      assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
      results.push({mode:"high-rate-menu",presets:[1,6,12,24,30,60],maximum:120,rejects:120.001,mobileWidth:320,requests});
    } finally {await c.close();}
  }
  for (const mode of ["fresh","refresh","manual","manual-with-pending"]) {
    const c=await browser.newContext({offline:true,acceptDownloads:true,reducedMotion:"reduce"});
    try {
      const requests=[];
      await c.route(/^https?:/,route=>{ requests.push(route.request().url()); return route.abort(); });
      const p=await createFixture(c);
      const rate=mode==="fresh"?30:mode==="refresh"?60:120;
      const speed=p.getByRole("combobox",{name:"时间倍率",exact:true});
      if(rate===120) {
        await speed.selectOption("custom");
        const input=p.locator("#speed-value");
        await input.fill(String(rate));await input.press("Enter");
      } else await speed.selectOption(String(rate));
      assert.equal(await speed.locator("option:checked").textContent(),rate+"×");
      let source=await manualSave(p);
      if (mode==="manual-with-pending") {
        const engine=officialTown().restore(readManualSave(source));
        engine.advanceVirtual(DAY_MS);
        source=writeManualSave(engine.snapshot());
      }
      const before=readManualSave(source);
      const midnight=(Math.floor(before.world.nowMs/DAY_MS)+1)*DAY_MS;
      if (mode==="refresh") await p.reload();
      if (mode.startsWith("manual")) await loadFile(p,source);
      await go(p,"diary");
      // Only let the online clock run; no player dialogue, retry or day advance.
      await p.clock.fastForward(Math.ceil((midnight-before.world.nowMs)/rate)+5000);
      await p.clock.runFor(1600);
      const saved=readManualSave(await manualSave(p));
      const old=before.world.attributes["interaction.world"];
      const current=saved.world.attributes["interaction.world"];
      assert.ok(saved.world.nowMs>=midnight && saved.world.nowMs<midnight+DAY_MS,mode);
      const pages=Object.values(current.pages).filter(page=>page.day===midnight/DAY_MS-1);
      assert.equal(pages.length,4,mode+": one page per actor");
      assert.equal(new Set(pages.map(page=>page.actor)).size,4,mode);
      assert.ok(pages.every(page=>page.result?.mode==="mock"),mode+": new diaries are marked offline examples");
      const jobs=Object.values(current.jobs).filter(job=>job.task==="daily" && job.created===midnight);
      assert.equal(jobs.length,4,mode);
      assert.ok(jobs.every(job=>job.status==="done" && job.attempt===1),mode+": generated once");
      if (mode==="manual-with-pending") {
        assert.equal(Object.keys(old.pages).length,4);
        for (const [id,page] of Object.entries(old.pages)) {
          assert.equal(page.result,null,id);
          assert.deepEqual(current.pages[id],page,id+": pending history remains unchanged");
        }
        const backlog=Object.values(old.jobs).filter(job=>job.task==="daily");
        assert.equal(backlog.length,4);
        for (const job of backlog) assert.deepEqual(current.jobs[job.id],job,job.id);
      }
      assert.deepEqual(requests,[],mode+": no provider calls");
      results.push({mode,rate,midnight,generated:pages.length,backlog:Object.keys(old.pages).length,requests});
    } finally { await c.close(); }
  }
  await writeFile(out+"/browser.json",JSON.stringify(results,null,2)+"\n");
  console.log("P0 正式 HTML：移动端离线边界、连接入口、纯程序按日落档、重新连接逐日 2 次故事 + 8 次日记、凭证不入缓存、在线倍率菜单与 60×／120× 跨日写日记通过。");
} finally {await browser.close();}
