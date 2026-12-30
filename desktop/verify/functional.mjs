import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID} from "node:crypto";
import {mkdir,cp,access,copyFile} from "node:fs/promises";
import {bytes,largeJob,temporary} from "../storage.mjs";
import {dirname,join,basename,resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {hitClick,go,settings,checkpoint,resumeTestTown} from "../../tools/frontend-browser.mjs";
import {entryServer} from "../../tools/model-entry-fixture.mjs";
import {readManualSave,readRuntimeCache} from "../../src/storage/schemas.ts";
import {TOWN_RUNTIME_KEY} from "../../src/storage/town-format.ts";
import {fixture,restore,openGame,assertSceneOnly,assertRenderedScene,requireScene,returnToScene,initializeBenchmarkFixture,afterFixtureResume,titleCheckpoint,requireBenchmarkProfile} from "./game.mjs";
import {exportedNative as exported} from "./manual-json-observation.mjs";
import {windowTransitions} from "./native-ui.mjs";
import {launch,normalExit,requireCleanExit,requireDialogExit} from "./process.mjs";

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
  // On WARP the clock can appear while first draw still blocks the stable
  // frames needed for a click. Spend the existing scene wait before the
  // click, keeping its own 25 s deadline and normal actionability checks.
  const beforeFold=app.options.graphics==="software"?async()=>{
    await mark("await-scene-before-fold");
    await requireScene(p);
    await mark("scene-ready-before-fold");
  }:undefined;
  await mark("formal-start-via-welcome-button");
  const startup=await openGame(app,{meter:false,beforeFold});
  await mark("formal-renderer-ready");
  if(beforeFold)await assertRenderedScene(p);
  else await requireScene(p);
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
  return {startup,observation:"scene",fixtureSha256:fx.sha256,engineSaveEqual:true,fixtureSource:"current town manual save"};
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
  await add("24x-real-rollover",async()=>{
    await initializeBenchmarkFixture(app,app.options,midnight,tmp);await go(p,"observe");await waitPaused(p,midnight.nowMs);
    assert.deepEqual(await p.locator("#speed option").evaluateAll(items=>items.map(x=>x.value)),["1","6","12","24"]);
    await p.locator("#speed").selectOption("24");
    await hitClick(p.locator("#clock-pause"));
    await p.waitForFunction(day=>document.querySelector("#time").dateTime.slice(0,10)!==day,isoDay(midnight.nowMs),{timeout:30_000});
    await hitClick(p.locator("#clock-pause"));
    const cutoff=Date.now()+9500;let s;do{s=readRuntimeCache(await checkpoint(p)).snapshot;if(s.clock.onlineRateUnits===24000&&s.clock.paused&&isoDay(s.world.nowMs)>isoDay(midnight.nowMs))break;await sleep(300);}while(Date.now()<cutoff);assert.equal(s.clock.onlineRateUnits,24000);assert.equal(s.clock.paused,true);
    assert.ok(isoDay(s.world.nowMs)>isoDay(midnight.nowMs));return {before:isoDay(midnight.nowMs),after:isoDay(s.world.nowMs),rate:24};
  });
}
// Only observe the game's own committed writes in this disposable profile.
// A periodic save, an aborted transaction or the time displayed before the
// Win32 close cannot testify to the instant at which the game actually stopped.
async function observeClosingCheckpoint(app,tmp){
  requireBenchmarkProfile(app,tmp);
  const binding="closeCommit"+randomUUID().replaceAll("-","");
  let committed;
  await app.session.send("Runtime.enable");
  app.session.on("Runtime.bindingCalled",({name,payload})=>{
    if(name===binding)committed=payload;
  });
  await app.session.send("Runtime.addBinding",{name:binding});
  await app.page.evaluate(({binding,key})=>{
    const prototype=IDBObjectStore.prototype,put=prototype.put;
    prototype.put=function(value,k){
      const request=put.apply(this,arguments);
      if(this.transaction.db.name==="shoujo-town"&&this.name==="checkpoints"&&k===key&&document.querySelector("#player").inert){
        this.transaction.addEventListener("complete",()=>window[binding](value),{once:true,capture:true});
      }
      return request;
    };
  },{binding,key:TOWN_RUNTIME_KEY});
  return ()=>committed;
}

export function verifyRunningCheckpoint(committed,title,{timeline,from,preClose,elapsed}){
  assert.equal(typeof committed,"string","No closing checkpoint transaction committed");
  const {snapshot,timeline:origin,checkpointWallMs}=readRuntimeCache(committed,true);
  assert.deepEqual(origin,timeline);
  assert.equal(snapshot.clock.paused,false);
  assert.equal(snapshot.clock.onlineRateUnits,1000);
  const saved=snapshot.world.nowMs;
  assert.ok(saved>=preClose&&saved-from<=elapsed+100,"Invalid 1× time in the closing checkpoint");
  assert.ok(title===committed,"Relaunch changed the committed checkpoint before verification");
  return {checkpointWallMs,saved};
}

export async function verifyRestart(app,opts,profile,tmp){
  // Dedicated profile seeded immediately before closing. No rollover sample, native
  // chooser, or earlier failed test can change this checkpoint under our feet.
  const start=fixture(1);await initializeBenchmarkFixture(app,opts,start,tmp);
  await go(app.page,"observe");await waitPaused(app.page,start.nowMs);
  const before=readRuntimeCache(await checkpoint(app.page));
  assert.deepEqual(before.snapshot,afterFixtureResume(readManualSave(start.data)));
  assert.ok(before.timeline?.id,"No pre-close game timeline");
  const close=requireCleanExit(await normalExit(app));
  await app.close();
  const next=await launch("electron",opts,profile);
  try{
    const pausedTitle=readRuntimeCache(await titleCheckpoint(next.page));
    assert.deepEqual(pausedTitle.snapshot,before.snapshot,"Relaunch changed the paused world before connecting");
    assert.deepEqual(pausedTitle.timeline,before.timeline,"Relaunch changed the timeline before connecting");
    await resumeTestTown(next.page);
    assert.ok(!await next.page.locator("#town-start").isVisible(),"Startup lost saved runtime and showed first-visit screen");
    assert.equal(await next.page.locator("#clock-pause").getAttribute("aria-pressed"),"true");
    const reopened=readRuntimeCache(await checkpoint(next.page));
    assert.deepEqual(reopened.snapshot,afterFixtureResume(before.snapshot),"Paused resume did not record exactly one more connection cycle");
    assert.deepEqual(reopened.timeline,before.timeline,"Relaunch lost its timeline");
    await requireScene(next.page);
    await settings(next.page,"general");
    assert.equal(await next.page.locator("#offline-rate").count(),0);
    await go(next.page,"observe");
    const committed=await observeClosingCheckpoint(next,tmp);
    const play=next.page.locator("#clock-pause"),runningSince=performance.now();await hitClick(play);
    await next.page.waitForFunction(()=>document.querySelector("#clock-pause").getAttribute("aria-pressed")==="false");
    const preClose=Date.parse(await next.page.locator("#time").getAttribute("datetime"));
    const secondClose=requireCleanExit(await normalExit(next)),elapsed=performance.now()-runningSince;
    await next.close();
    await sleep(2600);
    const resumed=await launch("electron",opts,profile);
    try{
      // No credential was saved in this fixture. The title is usable without
      // data-ready (that flag means "connect without opening the form").
      const {saved,checkpointWallMs}=verifyRunningCheckpoint(committed(),await titleCheckpoint(resumed.page),
        {timeline:before.timeline,from:start.nowMs,preClose,elapsed});
      const startWall=performance.now();
      await resumeTestTown(resumed.page);await requireScene(resumed.page);
      await resumed.page.waitForFunction(t=>Date.parse(document.querySelector("#time").dateTime)>t,saved,{timeout:30_000});
      const after=Date.parse(await resumed.page.locator("#time").getAttribute("datetime"));
      assert.ok(after-saved<=performance.now()-startWall+100,"The closed interval advanced a 1× life");
      return {cleanOsWindowClose:true,closeEvidence:[close,secondClose],sameProfile:true,sameTimeline:true,fixtureSha256:start.sha256,restoredSnapshotEqual:true,restoredSeed:start.seed,restoredTimeMs:start.nowMs,
        closedWallMsAtLeast:2600,checkpointWallMs,committedAtMs:saved,titleEqualsCommit:true,resumedFromMs:saved,liveAdvanceMs:after-saved};
    }finally{await resumed.close();}
  }finally{await next.close();}
}
export async function missingAsset(opts){
  const original=dirname(resolve(opts.exe));
  await using lock=await largeJob(bytes(original));
  await using job=await temporary("missing-");
  const tmp=job.path;
  const missing=join("resources","game-assets","life3d","mio.glb"),src=join(original,missing);
  await access(src);const clone=join(tmp,"missing-copy");await mkdir(clone,{recursive:true});
  await cp(original,clone,{recursive:true,filter:p=>resolve(p)!==src});
  const app=await launch("electron",{...opts,exe:join(clone,basename(opts.exe))},join(tmp,"profile-missing"));
  const service=await entryServer().catch(async e=>{await app.close();throw e;});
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
  }finally{try{await service.close();}finally{await app.close();}}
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
    const exit=await requireDialogExit(app);
    return {webgl2:false,canRetry:true,exitFromDialog:true,exit};
  }finally{await app.close();}
}
