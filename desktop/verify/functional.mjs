import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID} from "node:crypto";
import {mkdir,cp,access,copyFile} from "node:fs/promises";
import {dirname,join,basename,resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {hitClick,go,settings,checkpoint,resumeTestTown} from "../../tools/frontend-browser.mjs";
import {entryServer} from "../../tools/model-entry-fixture.mjs";
import {readManualSave,readRuntimeCache} from "../../src/storage/schemas.ts";
import {fixture,restore,openGame,assertSceneOnly,requireScene,returnToScene,initializeBenchmarkFixture} from "./game.mjs";
import {exportedNative as exported} from "./manual-json-observation.mjs";
import {windowTransitions} from "./native-ui.mjs";
import {launch,normalExit,requireCleanExit} from "./process.mjs";
import {note} from "./warp-sample.mjs";

async function mock(){
  const marker="fixture-"+randomUUID(),id="g0-local-fixture",seen={lists:0,queries:0,wrongAuth:0,other:0};
  const s=createServer(async (req,res)=>{
    const ok=req.headers.authorization==="Bearer "+marker;
    if(!ok)seen.wrongAuth++;
    res.setHeader("Content-Type","application/json");res.setHeader("Connection","close");
    if(!ok){res.writeHead(401).end("{}");return;}
    if(req.method==="GET"&&req.url==="/v1/models"){seen.lists++;res.end(JSON.stringify({data:[{id}]}));return;}
    if(req.method==="POST"&&req.url==="/v1/chat/completions"){
      let data="";for await(const part of req){data+=part;if(data.length>12000){res.writeHead(413).end();return;}}
      try{if(JSON.parse(data).model!==id || data.includes(marker))throw Error();}catch{res.writeHead(400).end();return;}
      seen.queries++;res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{role:"assistant",content:'{"ok":true}'}}]}));return;
    }
    seen.other++;res.writeHead(404).end("{}");
  });await new Promise((ok,no)=>s.once("error",no).listen(0,"127.0.0.1",ok));
  return {marker,id,seen,url:"http://127.0.0.1:"+s.address().port+"/v1",close:()=>new Promise(ok=>s.close(ok))};
}
async function modelCheck(app,tmp,mark){
  const m=await mock(),p=app.page,credential={};
  try{
    await mark("model-settings");await settings(p,"models");await p.locator("#ordinary-provider").selectOption("custom");
    await p.locator("#ordinary-base").fill(m.url);await p.locator("#ordinary-key").fill(m.marker);
    await mark("reject-synthetic-and-accept-real-list-click");
    await p.locator("#ordinary-fetch-models").evaluate(b=>b.click());
    await p.locator("#ordinary-model-list-note").filter({hasText:"未能选择模型服务"}).waitFor();
    assert.equal(m.seen.lists,0);await p.locator("#ordinary-fetch-models").click();
    await p.locator("#ordinary-model-list-note").filter({hasText:"找到 1 个模型"}).waitFor();
    await mark("real-list-no-native-prompt");await p.locator("#ordinary-model").fill(m.id);await p.locator("#ordinary-connect").click();
    await p.locator("#ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
    assert.ok(m.seen.lists>=1&&m.seen.queries>=1&&m.seen.other===0&&m.seen.wrongAuth===0,"Local mock did not receive only authenticated expected requests");
    credential.memoryInputCleared=await p.locator("#ordinary-key").inputValue()==="";assert.ok(credential.memoryInputCleared);
    const cache=await checkpoint(p);const local=await p.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
    credential.runtimeAndWebStorageCanaryAbsent=typeof cache==="string"&&[cache,local].every(x=>!x.includes(m.marker));assert.ok(credential.runtimeAndWebStorageCanaryAbsent,"Canary in game cache or local/session storage");
    await mark("connected-and-memory-canary-checked");await mark("await-model-native-json-export");const save=await exported(app,tmp);credential.manualExportCanaryAbsent=!save.includes(m.marker);assert.ok(credential.manualExportCanaryAbsent,"Canary in manual save");
    await mark("model-native-file-written-and-canary-absent");await settings(p,"models");await p.locator("#ordinary-off").click();
    return {method:"local loopback model server; trusted click without confirmation dialog; actual settings list and connect buttons",...m.seen,credential,credentialScan:"manual save, runtime cache, localStorage, sessionStorage"};
  }catch(e){e.nativeDiagnostic={...e.nativeDiagnostic,credential,localMockValidatedRequests:{...m.seen}};throw e;}finally{await m.close();}
}
const isoDay=t=>new Date(t).toISOString().slice(0,10);
const waitPaused=(p,ms)=>p.waitForFunction(t=>document.querySelector("#clock-pause")?.getAttribute("aria-pressed")==="true"&&Date.parse(document.querySelector("#time").dateTime)===t,ms,{polling:200,timeout:25_000});
// The native modal must have one isolated game window, with no second app behind it.
export async function runNativeRole(app,tmp,role,mark){
  const p=app.page;assert.equal(app.kind,"electron");
  if(role==="model"){
    await mark("title-requires-a-provider");
    await p.locator("#town-start:enabled").waitFor({timeout:60_000});
    await p.locator("#town-start").click();
    await p.locator(".entry-sheet").waitFor();
    assert.equal(await p.locator("#ordinary-provider").inputValue(),"");
    await p.locator("#ordinary-connect").click();
    await p.locator("#ordinary-status").filter({hasText:"请先选择模型服务商"}).waitFor();
    assert.equal(await p.locator(".evening-page,#time,canvas").count(),0);
    assert.equal(await checkpoint(p),undefined);
    await p.locator("#entry-back").click();
  }
  await mark("formal-start-via-welcome-button");const startup=await openGame(app,{meter:false});
  await mark("formal-renderer-ready");await requireScene(p);
  const pause=p.locator("#clock-pause");if(await pause.getAttribute("aria-pressed")!=="true")await hitClick(pause);
  assert.equal(await pause.getAttribute("aria-pressed"),"true");
  await mark("real-scene-active-and-paused");
  if(role==="model")return {startup,observation:"scene",...await modelCheck(app,tmp,mark)};
  // Keep a sub-minute timestamp in the paused native round trip. The dial shows HH:mm, not the seconds.
  assert.equal(role,"native-files");const fx=fixture(1,865.125);
  await mark("existing-manual-schema-fixture-ready");await mark("await-native-json-open-and-confirm");
  await restore(app,fx.data,tmp);
  await mark("real-open-closed-and-game-reported-loaded");await mark("await-native-json-save-and-confirm");
  const saved=await exported(app,tmp);await mark("native-save-written-and-parsed");
  assert.deepEqual(readManualSave(saved),readManualSave(fx.data));
  const persisted=readRuntimeCache(await checkpoint(p)).snapshot.world.nowMs;
  assert.equal(persisted,fx.nowMs);
  const iso=new Date(persisted).toISOString();
  assert.equal(await p.locator("#time").getAttribute("datetime"),iso,"Wind clock must preserve the exact checkpoint instant");
  assert.equal(await p.locator("#time .clock-label").textContent(),iso.slice(11,16));
  await mark("exact-world-roundtrip-verified");
  return {startup,observation:"scene",fixtureSha256:fx.sha256,engineSaveEqual:true,fixtureSource:"official town in existing native/web manual-save format"};
}
export async function walkthrough(app,tmp,add){
  const p=app.page;
  await add("offline-formal-3d",async()=>{
    await requireScene(p);
    const f=await p.evaluate(()=>window.g0Bench.last);
    assert.ok(f?.triangles>0&&f?.drawCalls>0,"Formal 3D did not render");
    return {place:f.place,action:f.action,drawCalls:f.drawCalls,triangles:f.triangles};
  });
  await add("scene-pause-across-settings",async()=>{
    const pause=p.locator("#clock-pause");
    if(await pause.getAttribute("aria-pressed")!=="true")await hitClick(pause);
    const before=await p.locator("#time").getAttribute("datetime");
    await settings(p,"appearance");
    assert.equal(await p.locator('#settings-appearance input[name="text-size"]').count(),2);
    await sleep(1100);
    await returnToScene(p,65_000,true);
    assert.equal(await p.locator("#time").getAttribute("datetime"),before);
    return {time:before,freshFrame:true};
  });
  await add("native-window-modes",async()=>{
    await requireScene(p);
    assert.equal(await p.locator("#clock-pause").getAttribute("aria-pressed"),"true");
    return {observation:"paused-scene",...await windowTransitions(app)};
  });
  await add("context-loss-retry",async()=>{
    await requireScene(p);
    const before=await p.locator("#time").getAttribute("datetime");
    const draft="等一下，刚才说到哪儿了？";
    await hitClick(p.locator("#scene-talk-toggle"));await p.locator("#words").fill(draft);
    await p.locator("#life-canvas").evaluate(c=>c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
    await p.locator("#scene-recovery[open]").waitFor();
    await assertSceneOnly(p);
    await hitClick(p.locator("#scene-saves"));
    await p.locator("#save-file").waitFor();
    await go(p,"observe");
    await hitClick(p.locator("#scene-retry"));
    await requireScene(p);
    assert.equal(await p.locator("#time").getAttribute("datetime"),before);
    assert.equal(await p.locator("#clock-pause").getAttribute("aria-pressed"),"true");
    assert.equal(await p.locator("#words").inputValue(),draft);
    await p.locator("#words").fill("");await p.locator("#fold-chat").click();
    return {draftPreserved:true,pausedAt:before,savesReachable:true};
  });
  const midnight=fixture(1,359.75);
  await add("120x-real-rollover",async()=>{
    await initializeBenchmarkFixture(app,app.options,midnight,tmp);await go(p,"observe");await waitPaused(p,midnight.nowMs);
    await p.locator("#speed").selectOption("custom");await p.locator("#speed-value").fill("120");await p.locator("#speed-value").press("Enter");
    await hitClick(p.locator("#clock-pause"));
    await p.waitForFunction(day=>document.querySelector("#time").dateTime.slice(0,10)!==day,isoDay(midnight.nowMs),{timeout:30_000});
    await hitClick(p.locator("#clock-pause"));
    const cutoff=Date.now()+9500;let s;do{s=readRuntimeCache(await checkpoint(p)).snapshot;if(s.clock.onlineRateUnits===120000&&s.clock.paused&&isoDay(s.world.nowMs)>isoDay(midnight.nowMs))break;await sleep(300);}while(Date.now()<cutoff);assert.equal(s.clock.onlineRateUnits,120000);assert.equal(s.clock.paused,true);
    assert.ok(isoDay(s.world.nowMs)>isoDay(midnight.nowMs));return {before:isoDay(midnight.nowMs),after:isoDay(s.world.nowMs),rate:120};
  });
}
export async function verifyRestart(app,opts,profile,tmp){
  // Dedicated profile seeded immediately before closing. No 120x sample, native
  // chooser, or earlier failed test can change this checkpoint under our feet.
  note("initialize");
  const start=fixture(1);await initializeBenchmarkFixture(app,opts,start,tmp);
  note("seeded");
  await go(app.page,"observe");await waitPaused(app.page,start.nowMs);
  const before=readRuntimeCache(await checkpoint(app.page)),expected=readManualSave(start.data);
  assert.deepEqual(before.snapshot,expected);assert.ok(before.timeline?.id,"No pre-close game timeline");
  note("snapshot-verified");
  const close=requireCleanExit(await normalExit(app));
  note("first-exit");
  await app.close();
  const next=await launch("electron",opts,profile);
  try{
    note("first-resume");
    await resumeTestTown(next.page);
    note("first-resumed");
    assert.ok(!await next.page.locator("#town-start").isVisible(),"Startup lost saved runtime and showed first-visit screen");
    assert.equal(await next.page.locator("#clock-pause").getAttribute("aria-pressed"),"true");
    const reopened=readRuntimeCache(await checkpoint(next.page));assert.deepEqual(reopened.snapshot,expected);
    assert.equal(reopened.timeline?.id,before.timeline.id,"Relaunch lost its timeline");
    note("timeline-verified");
    await requireScene(next.page);
    note("offline-settings");
    // Set a different offline multiplier via the genuine settings page. A same-seed fresh
    // start or a missed shutdown checkpoint cannot explain >=60 virtual seconds in the idle gap.
    await settings(next.page,"general");const off=next.page.locator("#offline-rate");
    note("in-settings");
    await off.fill("30");await off.press("Tab");await go(next.page,"observe");
    const play=next.page.locator("#clock-pause");await hitClick(play);
    await next.page.waitForFunction(()=>document.querySelector("#clock-pause").getAttribute("aria-pressed")==="false");
    const preClose=Date.parse(await next.page.locator("#time").getAttribute("datetime"));
    note("playing");
    const secondClose=requireCleanExit(await normalExit(next));await next.close();
    note("second-exit");
    await sleep(2600);
    const resumed=await launch("electron",opts,profile);
    try{
      note("second-resume");
      await resumeTestTown(resumed.page);await requireScene(resumed.page);
      note("second-resumed");
      await resumed.page.waitForFunction(t=>Date.parse(document.querySelector("#time").dateTime)>=t,preClose+60_000,{timeout:30_000});
      const after=Date.parse(await resumed.page.locator("#time").getAttribute("datetime"));
      return {cleanOsWindowClose:true,closeEvidence:[close,secondClose],sameProfile:true,sameTimeline:true,fixtureSha256:start.sha256,restoredSnapshotEqual:true,restoredSeed:start.seed,restoredTimeMs:start.nowMs,
        offlineIdleWallMsAtLeast:2600,offlineRate:30,observedWorldAdvanceIncludingRestartMs:after-preClose};
    }finally{await resumed.close();}
  }finally{await next.close();}
}
export async function missingAsset(opts,tmp){
  const original=dirname(resolve(opts.exe));
  const missing=join("resources","game-assets","life3d","mio.glb"),src=join(original,missing);
  await access(src);const clone=join(tmp,"missing-copy");await mkdir(clone,{recursive:true});
  await cp(original,clone,{recursive:true,filter:p=>resolve(p)!==src});
  const app=await launch("electron",{...opts,exe:join(clone,basename(opts.exe))},join(tmp,"profile-missing"));
  const service=await entryServer();
  try{
    const p=app.page;
    await openGame(app,{meter:false,meeting:true,connected:true,service});
    await p.locator("#scene-recovery[open]").waitFor({timeout:50_000});
    const status=await p.evaluate(async()=>(await fetch("./life3d/mio.glb")).status);
    assert.equal(status,404);await assertSceneOnly(p);
    const before=await p.locator("#time").getAttribute("datetime");
    await hitClick(p.locator("#scene-retry"));
    await p.locator("#scene-recovery[open] #scene-retry:enabled").waitFor({timeout:50_000});
    await copyFile(src,join(clone,missing));
    await hitClick(p.locator("#scene-retry"));
    await requireScene(p);
    assert.equal(await p.locator("#time").getAttribute("datetime"),before);
    assert.equal(await p.locator("#player[data-first-meeting]").count(),1);
    assert.deepEqual(service.counts,{probes:1,unexpected:0});
    return {missing:"life3d/mio.glb",actualHttpStatus:status,retryAfterRepair:true,originalUnmodified:true,probes:service.counts.probes};
  }finally{await service.close();await app.close();}
}

export async function noWebGL(opts,tmp){
  const app=await launch("electron",{...opts,noWebGL:true},join(tmp,"profile-no-webgl"));
  try{
    const p=app.page;
    await openGame(app,{meter:false,meeting:true,connected:true});
    await p.locator("#scene-recovery[open]").waitFor();
    assert.equal(await p.evaluate(()=>!!document.createElement("canvas").getContext("webgl2")),false);
    await assertSceneOnly(p);
    assert.match(await p.locator("#scene-help").innerText(),/图形加速/);
    await hitClick(p.locator("#scene-retry"));
    await p.locator("#scene-recovery[open] #scene-retry:enabled").waitFor();
    assert.equal(await p.locator("#life-canvas[data-life-ready]").count(),0);
    await Promise.all([p.waitForEvent("close",{timeout:20_000}),p.locator("#scene-exit").click()]);
    return {webgl2:false,canRetry:true,exitFromDialog:true};
  }finally{await app.close();}
}
