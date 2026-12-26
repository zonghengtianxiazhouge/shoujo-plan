import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID} from "node:crypto";
import {mkdir,cp,access,readFile} from "node:fs/promises";
import {dirname,join,basename,resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {hitClick,go,settings,checkpoint,resumeTestTown} from "../../tools/frontend-browser.mjs";
import {readManualSave,readRuntimeCache} from "../../src/storage/schemas.ts";
import {fixture,restore,openGame,selectText,returnToScene,hash,initializeBenchmarkFixture,requireBenchmarkProfile,benchmarkCheckpoint,runtimeFixtureProof} from "./game.mjs";
import {exportedNative as exported} from "./manual-json-observation.mjs";
import {windowTransitions} from "./native-ui.mjs";
import {launch,ps,normalExit,requireCleanExit} from "./process.mjs";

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
async function prepareFunctionalFixture(app,tmp,fx,can3d){
  const p=app.page;
  if(can3d)return initializeBenchmarkFixture(app,{quality:app.options.quality??"high"},fx,tmp);
  // A broken 3D renderer must not block independent clock/IDB/restart behavior.
  requireBenchmarkProfile(app,tmp);const seeded=benchmarkCheckpoint(fx);
  await go(p,"observe");if(await p.locator("#clock-pause").getAttribute("aria-pressed")!=="true")await hitClick(p.locator("#clock-pause"));
  await checkpoint(p,seeded.text);assert.equal(await checkpoint(p),seeded.text);await p.reload({waitUntil:"domcontentloaded"});
  await resumeTestTown(p);
  if(app.options.textOnly)await selectText(p);
  await waitPaused(p,fx.nowMs);return runtimeFixtureProof(seeded,await checkpoint(p),fx.sha256);
}
// Executed in a top-level isolated launch. There must be no second game
// behind its native modal. Text is selected with the public UI, not a renderer flag.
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
  await mark("formal-renderer-ready");await selectText(p);
  const pause=p.locator("#clock-pause");if(await pause.getAttribute("aria-pressed")!=="true")await hitClick(pause);
  assert.equal(await pause.getAttribute("aria-pressed"),"true");
  await mark("real-text-interface-active-and-paused");
  if(role==="model")return {startup,textMode:true,...await modelCheck(app,tmp,mark)};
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
  return {startup,textMode:true,fixtureSha256:fx.sha256,engineSaveEqual:true,fixtureSource:"official town in existing native/web manual-save format"};
}
export async function walkthrough(app,tmp,add,{can3d=true}={}){
  const p=app.page;
  if(!app.options.textOnly)await add("offline-formal-3d",async()=>{const f=await p.evaluate(()=>window.g0Bench.last);
    assert.ok(f?.triangles>0&&f?.drawCalls>0,"Formal 3D did not render; text-only cases remain independent");return {place:f.place,action:f.action,drawCalls:f.drawCalls,triangles:f.triangles};});
  await add("text-pause-without-file-picker",async()=>{
    await go(p,"observe");const pause=p.locator("#clock-pause");if(await pause.getAttribute("aria-pressed")!=="true")await hitClick(pause);
    const before=await p.locator("#time").getAttribute("datetime");await hitClick(p.locator('[data-mode=text]'));await p.locator("#text-view").waitFor();
    assert.ok(await p.locator("#life-canvas").isHidden()&&(await p.locator("#text-place").innerText()).trim());await sleep(1100);
    assert.equal(await p.locator("#time").getAttribute("datetime"),before);
    if(can3d)await returnToScene(p,65_000,true);
    return {time:before,switchedBackTo3D:can3d};});
  await add("native-window-modes",async()=>{
    // Exercise the same native window without a concurrent software-rendered frame loop.
    // The 3D frame, 3D/text switching and clock paths have separate checks.
    await go(p,"observe");
    const pause=p.locator("#clock-pause"),text=p.locator('[data-mode="text"]');
    if(await pause.getAttribute("aria-pressed")!=="true")await hitClick(pause);
    await hitClick(text);await p.locator("#text-view").waitFor();
    assert.equal(await pause.getAttribute("aria-pressed"),"true");
    assert.equal(await text.getAttribute("aria-pressed"),"true");
    assert.ok(await p.locator("#life-canvas").isHidden()&&(await p.locator("#text-place").innerText()).trim(),
      "Native window check needs the actual paused text observation");
    return {observation:"paused-text",...await windowTransitions(app)};
  });
  const midnight=fixture(1,359.75);
  await add("120x-real-rollover",async()=>{
    await prepareFunctionalFixture(app,tmp,midnight,can3d);await go(p,"observe");await waitPaused(p,midnight.nowMs);
    await p.locator("#speed").selectOption("custom");await p.locator("#speed-value").fill("120");await p.locator("#speed-value").press("Enter");
    await hitClick(p.locator("#clock-pause"));
    await p.waitForFunction(day=>document.querySelector("#time").dateTime.slice(0,10)!==day,isoDay(midnight.nowMs),{timeout:30_000});
    await hitClick(p.locator("#clock-pause"));
    const cutoff=Date.now()+9500;let s;do{s=readRuntimeCache(await checkpoint(p)).snapshot;if(s.clock.onlineRateUnits===120000&&s.clock.paused&&isoDay(s.world.nowMs)>isoDay(midnight.nowMs))break;await sleep(300);}while(Date.now()<cutoff);assert.equal(s.clock.onlineRateUnits,120000);assert.equal(s.clock.paused,true);
    assert.ok(isoDay(s.world.nowMs)>isoDay(midnight.nowMs));return {before:isoDay(midnight.nowMs),after:isoDay(s.world.nowMs),rate:120};
  });
}
export async function verifyRestart(app,opts,profile,tmp,{can3d=true}={}){
  // Dedicated profile seeded immediately before closing. No 120x sample, native
  // chooser, or earlier failed test can change this checkpoint under our feet.
  const start=fixture(1);await prepareFunctionalFixture(app,tmp,start,can3d);
  await go(app.page,"observe");await waitPaused(app.page,start.nowMs);
  const before=readRuntimeCache(await checkpoint(app.page)),expected=readManualSave(start.data);
  assert.deepEqual(before.snapshot,expected);assert.ok(before.timeline?.id,"No pre-close game timeline");
  const close=requireCleanExit(await normalExit(app));
  await app.close();
  const next=await launch("electron",opts,profile);
  try{
    await resumeTestTown(next.page);
    assert.ok(!await next.page.locator("#town-start").isVisible(),"Startup lost saved runtime and showed first-visit screen");
    assert.equal(await next.page.locator("#clock-pause").getAttribute("aria-pressed"),"true");
    const reopened=readRuntimeCache(await checkpoint(next.page));assert.deepEqual(reopened.snapshot,expected);
    assert.equal(reopened.timeline?.id,before.timeline.id,"Relaunch lost its timeline");
    if(opts.textOnly)await selectText(next.page);
    // Set a different offline multiplier via the genuine settings page. A same-seed fresh
    // start or a missed shutdown checkpoint cannot explain >=60 virtual seconds in the idle gap.
    await settings(next.page,"general");const off=next.page.locator("#offline-rate");
    await off.fill("30");await off.press("Tab");await go(next.page,"observe");
    const play=next.page.locator("#clock-pause");await hitClick(play);
    await next.page.waitForFunction(()=>document.querySelector("#clock-pause").getAttribute("aria-pressed")==="false");
    const preClose=Date.parse(await next.page.locator("#time").getAttribute("datetime"));
    const secondClose=requireCleanExit(await normalExit(next));await next.close();
    await sleep(2600);
    const resumed=await launch("electron",opts,profile);
    try{
      await resumeTestTown(resumed.page);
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
  try{
    await openGame(app,{meter:false});const p=app.page;
    const status=await p.evaluate(async()=>(await fetch("./life3d/mio.glb")).status);
    assert.equal(status,404);
    const note=p.locator(".scene-notice");await note.getByRole("button",{name:"切到文字"}).waitFor({timeout:50_000});
    await note.getByRole("button",{name:"切到文字"}).click();await p.locator("#text-view").waitFor();
    assert.ok((await p.locator("#text-place").innerText()).trim().length>0);
    return {missing:"life3d/mio.glb",actualHttpStatus:status,textStillPlayable:true,originalUnmodified:true};
  }finally{await app.close();}
}
