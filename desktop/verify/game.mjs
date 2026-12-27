import { eveningPages } from "../../src/player/narrator-copy.ts";
import { scripts } from "../../tests/fixtures/first-meeting.ts";
import { chooseFrameRate,chooseQuality } from "../../tools/life3d/camera-controls.mjs";
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {writeFile,readFile} from "node:fs/promises";
import {join,relative,isAbsolute,sep} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {officialTown} from "../../src/app/town-session.ts";
import {MODE,live} from "../../src/interaction/mind/types.ts";
import {readManualSave,writeManualSave,readRuntimeCache,writeRuntimeCache} from "../../src/storage/schemas.ts";
import {enterTestTown} from "../../tools/model-entry-fixture.mjs";
import {hitClick,go,loadFile,recordAction,checkpoint,disconnectFixture,resumeTestTown} from "../../tools/frontend-browser.mjs";
import {observeWorld} from "../../src/observation/adapter.ts";
import {shotFor} from "../../src/life3d/catalog.ts";
import {frameMetrics,counterSummary,processCpu,rendererProblem} from "./metrics.mjs";
import {sampleWindows,processInfo} from "./process.mjs";
import {activateGameLoad,ownedDialog} from "./native-ui.mjs";
import os from "node:os";

export const hash=x=>createHash("sha256").update(x).digest("hex");
export function fixture(rate=1,minutes=865){
  // Current measured town, independent of the prologue acceptance path.
  const e=officialTown().start(undefined,"aoniwa");
  assert.equal(e.attribute("life.environment").survey,"aoniwa-riverside.v2");
  e.advanceVirtual(minutes*60000);e.setRate("online",rate);e.setPaused(true);
  const data=writeManualSave(e.snapshot());return {data,sha256:hash(data),nowMs:e.nowMs,rate,seed:e.snapshot().world.random.seed};
}
export function tap(){
  if(window.g0Bench)return;
  const state=window.g0Bench={generation:0,last:null,firstEpoch:null,firstReady:null,submitted:null,buffer:null,sceneChanges:[],lost:false,hidden:false};
  // The same canvas survives a trip to the folio. A fence submitted before
  // the dialog opened cannot certify a freshly painted frame on return.
  function invalidate(){state.generation++;state.last=null;}
  document.addEventListener("visibilitychange",()=>{
    if(state.buffer&&document.hidden)state.hidden=true;
    invalidate();
  });
  document.addEventListener("webglcontextlost",()=>{state.lost=true;invalidate();},true);
  document.addEventListener("beforetoggle",({target})=>{
    if(target.id==="scene-sheet"||target.id==="panel")invalidate();
  },true);
  document.addEventListener("life-frame",({target,detail:f})=>{
    const tick=performance.now();
    state.firstDraw??={modelLoadMs:Number(target.dataset.loadMs),startMs:Number(target.dataset.firstDrawStartMs),drawMs:Number(target.dataset.firstDrawMs)};
    state.firstEpoch??=performance.timeOrigin+tick;state.submitted=f;
    const {generation,buffer}=state;
    if(buffer){
      buffer.submissions.push(tick);
      const key=[f.place,f.action,f.frame,f.rain].join("|");
      if(state.sceneChanges.at(-1)?.key!==key)state.sceneChanges.push({key,at:f.time,tick});
    }
    const gl=target.getContext("webgl2"),sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(!sync)return;
    gl.flush();
    // A life-frame is a submission, not proof that the GPU has finished.
    // Poll without blocking input. Require a visible canvas on the following paint.
    const ready=()=>{
      const status=gl.clientWaitSync(sync,0,0);
      if(status===gl.TIMEOUT_EXPIRED){requestAnimationFrame(ready);return;}
      gl.deleteSync(sync);
      if((status!==gl.ALREADY_SIGNALED&&status!==gl.CONDITION_SATISFIED)||gl.isContextLost()){state.lost=true;return;}
      if(generation!==state.generation||document.hidden||!target.isConnected||!target.hasAttribute("data-life-ready")||!target.checkVisibility({opacityProperty:true,visibilityProperty:true}))return;
      const observed=performance.now();
      state.firstReady??=performance.timeOrigin+observed;
      state.last=f;
      if(buffer&&buffer===state.buffer)buffer.completions.push(observed);
    };
    requestAnimationFrame(ready);
  },true);
}
// The first dialog closes asynchronously; until then the old draft is
// still editable. Once cleared, “补一句” may be enabled during the merge
// window. Neither state means the game has settled this submission.
export async function waitForSubmission(p){
  await p.waitForFunction(()=>document.querySelector("#words")?.value===""&&
    document.querySelector("#dialogue .send-button:enabled")?.title==="发送");
}
export async function openGame(app,{fresh=true,meter=true,onScreen,meeting=false,service,connected=false}={}){
  const p=app.page;
  if(fresh)await p.locator("#town-start").waitFor({state:"visible",timeout:90_000});
  const firstInteractiveMs=performance.now()-app.startMono;
  if(meter){
    await p.evaluate(()=>{const u=new URL(location.href);u.searchParams.set("meter","");history.replaceState(null,"",u.href.replace("?meter=","?meter"));});
    await p.evaluate(tap);
  }
  const start=p.locator("#town-start");
  let gated=false;
  if(await start.isVisible()){
    const opening=await p.locator(".town-story-link").isVisible()&&!(await start.innerText()).includes("继续");
    gated=await enterTestTown(p,{service});
    if(opening)for(const [index,text] of eveningPages.entries()){
      const next=p.locator(".evening-page[data-screen=\""+(index+1)+"\"]");
      await next.waitFor();
      assert.equal(await next.locator(".evening-words").innerText(),text);
      if(onScreen)await onScreen(index+1);
      if(index===0)await next.press("Enter");else await next.click();
    }
  }
  await p.locator("#page-heading").waitFor();
  if(gated&&!connected)await disconnectFixture(p);
  if(!meeting&&await p.locator("#player[data-first-meeting]").count()){
    // Normal smoke fixtures have no model connection. Never drive a paid profile.
    assert.equal(await p.locator(".opening-model").innerText(),"连接模型");
    for(const [i,text] of scripts.H1.entries()){
      await p.locator("#words").fill(text);await p.locator("#words").press("Enter");
      if(!i)await p.locator(".slip-send").click();
      await waitForSubmission(p);
      assert.equal(await p.locator("#words").getAttribute("placeholder"),"和澪说点什么…");
    }
    await p.locator("#fold-chat").click();
  }
  const gameReadyMs=performance.now()-app.startMono;
  if(!meter)return {firstInteractiveMs,gameReadyMs};
  try{
    await p.waitForFunction(()=>window.g0Bench?.last?.triangles>0 || Boolean(document.querySelector("#scene-recovery[open]")),null,{timeout:55_000,polling:200});
    if(!await p.evaluate(()=>window.g0Bench?.last?.triangles>0))throw Error("Scene requires recovery");
  }catch(cause){
    const diag=await p.evaluate(()=>{
      const c=document.querySelector("#life-canvas");let gl,renderer;
      try{gl=c?.getContext("webgl2");const ext=gl?.getExtension("WEBGL_debug_renderer_info");if(ext)renderer=gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);}catch{}
      return {url:location.protocol==="file:"?"file://<isolated HTML>":location.href,visibility:document.visibilityState,focused:document.hasFocus(),notice:document.querySelector("#scene-recovery[open] #scene-help,.scene-notice:not([hidden])")?.textContent??null,
        recoveryOffered:Boolean(document.querySelector("#scene-recovery[open]")),canvas:c?{width:c.width,height:c.height,css:[c.clientWidth,c.clientHeight],actorLoaded:!!c.dataset.actorInventory,sceneLoaded:!!c.dataset.inventory}:null,
        meterRequested:new URLSearchParams(location.search).has("meter"),meterObserverInstalled:!!window.g0Bench,firstFrameSeen:!!window.g0Bench?.last,
        firstDraw:window.g0Bench?.firstDraw,firstReadyMs:window.g0Bench?.firstReady==null?null:window.g0Bench.firstReady-performance.timeOrigin,
        firstSubmitMs:window.g0Bench?.firstEpoch==null?null:window.g0Bench.firstEpoch-performance.timeOrigin,
        triangles:window.g0Bench?.submitted?.triangles??null,quality:window.g0Bench?.submitted?.renderQuality??null,
        webgl2Probe:!!gl,probeRenderer:renderer??null,contextLost:gl?.isContextLost()??null};
    }).catch(()=>({inspectionUnavailable:true}));
    const e=Error("No real 3D frame: "+(diag.notice||cause.message));e.frameDiagnostic=diag;e.startupPartial={processToWelcomeObservedMs:firstInteractiveMs,processToGameObservedMs:gameReadyMs,processToFirstRenderSubmitMs:null};throw e;
  }
  const first=await p.evaluate(()=>{
    const gl=document.querySelector("#life-canvas").getContext("webgl2"),ext=gl?.getExtension("WEBGL_debug_renderer_info");
    const {firstDraw:draw,firstEpoch:epoch,firstReady:ready,last}=window.g0Bench;
    return {draw,epoch,ready,action:last.action,place:last.place,quality:last.renderQuality,
      renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null};
  });
  if(app.options.graphics==="hardware"){
    const problem=rendererProblem(first.renderer);
    if(problem)throw Error(problem+": "+first.renderer);
  }
  return {renderer:first.renderer,quality:first.quality,processToWelcomeObservedMs:firstInteractiveMs,processToGameObservedMs:gameReadyMs,
    firstDraw:first.draw,processToFirstRenderSubmitMs:first.epoch-app.spawnAt,processToFirstGpuReadyMs:first.ready-app.spawnAt,firstScene:first.place,firstAction:first.action};
}
export async function assertSceneOnly(p){
  assert.equal(await p.locator('#text-view,#text-place,#text-person,#prose,#pair-notes,#scene-render-mode,.life-modes,[data-mode="text"],#wallpaper-file').count(),0,
    "Desktop renderer contains a legacy text observer");
  assert.equal(await p.locator("#life-canvas").count(),1);
  assert.equal(await p.locator("#scene-camera-toggle").count(),1);
}

export async function requireScene(p){
  await go(p,"observe");
  await p.locator("#life-canvas[data-life-ready],#scene-recovery[open] #scene-retry:enabled").first().waitFor({timeout:65_000});
  await assertSceneOnly(p);
  assert.ok(await p.locator("#life-canvas[data-life-ready]").isVisible(),"No rendered scene: "+await p.locator("#scene-help").textContent());
  assert.equal(await p.locator("#scene-recovery[open]").count(),0);
}
// Check the real 3D rail, including the two shortcuts without data-leaf.
export async function expectNavigation(p,{records=false,power=false}={}){
  const visible=await p.locator("#wind-nav button:visible").evaluateAll(list=>list.map(b=>b.id||b.dataset.leaf));
  assert.deepEqual(visible,["ask-narrator","town",...records?["diary","scrapbook","archive"]:[],
    ...power?["power"]:[],"folio-saves","settings"]);
  assert.ok(await p.locator("#place-map").isEnabled());
}
export async function openNativeSave(app,source,tmp,activate){
  const path=join(tmp,"load-"+randomUUID()+".json");await writeFile(path,source,{flag:"wx"});
  await ownedDialog(app,"open",path,activate);
}
export async function restore(app,source,tmp,{reject=false}={}){
  const p=app.page;if(app.kind==="html"){await loadFile(p,source);return;}
  await recordAction(p,"load");
  await openNativeSave(app,source,tmp,()=>activateGameLoad(p));
  await p.locator("#settings-note").filter({hasText:reject?/未能读取文件.*当前进度已保留/:"读档成功"}).waitFor();
}
export async function exported(app,tmp){
  const p=app.page;await recordAction(p,"save");
  const path=join(tmp,"save-"+randomUUID()+".json");
  await ownedDialog(app,"save",path,()=>p.locator("#save-file").click());
  for(let i=0;i<100;i++){try{const v=await readFile(path,"utf8");readManualSave(v);return v;}catch{await sleep(60);}}
  throw Error("Native export did not write a valid manual save");
}
export async function returnToScene(p,timeout,paused){
  const generation=await p.evaluate(()=>window.g0Bench.generation);
  await go(p,"observe");
  await assertSceneOnly(p);
  await p.waitForFunction(({expected,paused})=>{
    const {generation,last}=window.g0Bench;
    return generation>=expected&&last?.triangles>0&&last.drawCalls>0&&
      (paused===undefined||last.paused===paused);
  },{expected:generation+1,paused},{polling:200,timeout});
}
// Performance setup may only seed profiles owned by this harness; it never
// uses the player profile, registers an IPC, or changes the import/export path.
export function requireBenchmarkProfile(app,tmp) {
  const prefix="--user-data-dir=";
  const switches=app.cp?.spawnargs?.filter(arg=>arg.startsWith(prefix));
  assert.ok(isAbsolute(tmp)&&switches?.length===1,"Benchmark needs an isolated launched profile");
  const profile=switches[0].slice(prefix.length),child=relative(tmp,profile);
  assert.ok(isAbsolute(profile)&&child&&child!==".."&&!child.startsWith(".."+sep)&&!isAbsolute(child),
    "Benchmark will not write outside its isolated profile root");
  const url=new URL(app.page.url());
  assert.ok(app.kind==="electron"?url.protocol==="shoujo:"&&url.host==="game"&&url.pathname==="/index.html":
    app.kind==="html"&&url.protocol==="file:","Benchmark needs the formal game origin");
}

export function benchmarkCheckpoint(fx) {
  assert.equal(hash(fx.data),fx.sha256,"Benchmark fixture source digest mismatch");
  const snapshot=readManualSave(fx.data),town=officialTown(),engine=town.restore(snapshot);
  const observation=observeWorld(engine,town.config.life), moment=observation.town;
  assert.ok(moment&&moment.id==="lead"&&!engine.ended,"Benchmark requires the official playable town");
  assert.equal(snapshot.clock.onlineRateUnits,fx.rate*1000);
  assert.equal(snapshot.clock.paused,true);
  assert.equal(snapshot.world.nowMs,fx.nowMs);
  assert.equal(snapshot.world.random.seed,fx.seed);
  const shot=shotFor(moment);
  // Its offline clock cannot advance while paused. Using a fixed anchor instead
  // of the wall clock makes the seeded runtime file identical for both origins.
  const text=writeRuntimeCache({snapshot,checkpointWallMs:fx.nowMs,offline:{mode:"program"}});
  return {text,snapshot,fixtureSha256:fx.sha256,scene:{place:shot.place,action:moment.action?.id??null,
    rain:observation.weather==="rain",lead:observation.people[0].name,visible:!shot.private}};
}

export async function titleCheckpoint(p) {
  await p.locator("#town-start:enabled").filter({hasText:"继续"}).waitFor({timeout:60_000});
  return checkpoint(p);
}

// A paused clock freezes the world, not the journal. The title connects once;
// the fixture then explicitly disconnects in Settings before observation.
export function afterFixtureResume(snapshot) {
  const expected=officialTown().restore(snapshot);
  assert.ok(expected.paused&&!live(expected),"Expected a paused, disconnected fixture");
  expected.runBehavior(MODE,true);
  expected.runBehavior(MODE,false);
  return expected.snapshot();
}

export function runtimeFixtureProof(seeded,raw) {
  assert.ok(typeof raw==="string"&&raw!==seeded.text,"No game-authored runtime write after reload");
  const recovered=readRuntimeCache(raw);
  assert.ok(recovered.timeline,"Restored town did not write its own timeline checkpoint");
  assert.deepEqual(recovered.timeline,{id:recovered.timeline.id,parent:null,forkAt:null},"Seeded town unexpectedly forked");
  assert.deepEqual(recovered.snapshot,afterFixtureResume(seeded.snapshot),"Resumed engine snapshot differs after connect/disconnect");
  return {fixtureSha256:seeded.fixtureSha256,seededCheckpointSha256:hash(seeded.text),
    random:recovered.snapshot.world.random,atMs:recovered.snapshot.world.nowMs};
}

const meteredReloads=new WeakSet();
export async function initializeBenchmarkFixture(app,opts,fx,tmp) {
  requireBenchmarkProfile(app,tmp);
  const p=app.page,seed=benchmarkCheckpoint(fx);
  await go(p,"observe");
  const clock=p.locator("#clock-pause");
  if(await clock.getAttribute("aria-pressed")!=="true")await hitClick(clock);
  await p.waitForFunction(()=>document.querySelector("#clock-pause").getAttribute("aria-pressed")==="true");
  if(!meteredReloads.has(p)){await p.addInitScript(tap);meteredReloads.add(p);}
  // Electron launches without this query on purpose; openGame may already have
  // set it, but a direct invocation to prepare another test is valid too.
  await p.evaluate(()=>{
    const u=new URL(location.href);
    if(!u.searchParams.has("meter"))history.replaceState(null,"",u.href.split("#")[0]+"?meter");
  });
  await checkpoint(p,seed.text);
  assert.equal(await checkpoint(p),seed.text,"Seeded runtime checkpoint read-back mismatch");
  await p.reload({waitUntil:"domcontentloaded"});
  assert.equal(await titleCheckpoint(p),seed.text,"Title changed the seeded checkpoint before connecting");
  await resumeTestTown(p);
  assert.equal(await p.locator("#town-start").isVisible(),false,"Town did not restore the seeded runtime");
  await chooseQuality(p,opts.quality);
  const frameRate=opts.pacing?"display":"standard";
  if(opts.pacing)await chooseFrameRate(p,frameRate);
  // Do not accept a late fence from the previous quality preset.
  await p.waitForFunction(({at,rate,scene,quality,frameRate})=>{
    const f=window.g0Bench?.last;
    // Historical ZIP diagnostics predate this control. A modern player must
    // actually render at the requested pace, not just change the select value.
    const paceMatches=f?.frameRate===frameRate||
      frameRate==="standard"&&f?.frameRate===undefined&&!document.querySelector('select[aria-label="帧率"]');
    return f?.triangles>0&&f.renderQuality===quality&&paceMatches&&f.paused===true&&f.time===at&&f.rate===rate&&f.place===scene.place&&
      (f.action??null)===scene.action&&f.rain===scene.rain&&f.visible===scene.visible;
  },{at:fx.nowMs,rate:fx.rate,scene:seed.scene,quality:opts.quality,frameRate},{timeout:65_000});
  assert.equal(await p.locator("#life-canvas").getAttribute("aria-label"),seed.scene.lead+"的生活画面","Wrong player character");
  const frame=await p.evaluate(()=>window.g0Bench.last);
  if(opts.only==="gpu")assert.equal(frame.sceneModel,"town","An older single-location model cannot certify the current town");
  const latest=await checkpoint(p);
  return {frame,proof:runtimeFixtureProof(seed,latest)};
}

async function conditions(p,proof,rate){
  return p.evaluate(({proof,rate})=>{
    const canvas=document.querySelector("#life-canvas"),gl=canvas.getContext("webgl2"),ext=gl?.getExtension("WEBGL_debug_renderer_info");
    const f=window.g0Bench.last;
    const quality=document.querySelector('[aria-label="画质"]').value;
    if(f.renderQuality!==quality)throw Error("Visible frame and selected quality differ");
    return {...proof,rate,viewport:[innerWidth,innerHeight],canvas:[canvas.width,canvas.height],dpr:devicePixelRatio,
      quality,renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,
      scene:{model:f.sceneModel,frameRate:f.frameRate,lead:canvas.getAttribute("aria-label").replace(/的生活画面$/,""),place:f.place,action:f.action,atMs:f.time,rain:f.rain,lens:f.frame,
        peers:f.peers,castAssets:([...f.castAssets]).sort(),visible:f.visible,leadSkinned:JSON.parse(canvas.dataset.actorInventory).skinned,
        random:proof.random,seededCheckpointSha256:proof.seededCheckpointSha256},
      reducedMotion:matchMedia("(prefers-reduced-motion:reduce)").matches,visibility:document.visibilityState};
  },{proof,rate});
}
export async function measure(app,opts,fx,seconds,tmp){
  const p=app.page,{proof}=await initializeBenchmarkFixture(app,opts,fx,tmp);
  // Allow lazy classmates/materials and a short GPU warm-up to settle at the frozen start.
  await sleep(1500);const baseline=await conditions(p,proof,fx.rate);
  assert.ok(baseline.scene.leadSkinned>0&&baseline.scene.atMs===fx.nowMs,"Benchmark start lost its verified scene or actor");
  const before=await processInfo(app.cdp);
  const samples=sampleWindows(before,seconds);
  const t=performance.now();
  // Open and close recording on renderer wall time; not the virtual clock, nor raw rAF.
  let watchdog;
  const clock=p.locator("#clock-pause");
  const record=async()=>{
    await clock.evaluate((el,duration)=>el.addEventListener("click",e=>{
      if(!e.isTrusted)return;
      const s=window.g0Bench;
      s.buffer={submissions:[],completions:[]};s.sceneChanges=[];s.hidden=document.hidden;
      const start=performance.now();
      s.recording=new Promise(resolve=>setTimeout(()=>{
        const end=performance.now(),ts=s.buffer;s.buffer=null;
        resolve({start,end,ts,worldAt:s.last?.time,sceneChanges:s.sceneChanges,contextLost:s.lost,hidden:s.hidden});
      },duration));
    },{once:true,capture:true}),seconds*1000);
    await hitClick(clock);
    assert.equal(await clock.getAttribute("aria-pressed"),"false","World did not resume");
    const result=await p.evaluate(()=>window.g0Bench.recording);
    await hitClick(clock);
    assert.equal(await clock.getAttribute("aria-pressed"),"true","World did not pause");
    return result;
  };
  const acquisition=await Promise.race([record(),new Promise((_,reject)=>{watchdog=setTimeout(()=>reject(Error("No bounded renderer response at end of timed window")),seconds*1000+30_000);})]).finally(()=>clearTimeout(watchdog));
  const wall=performance.now()-t,after=await processInfo(app.cdp),counters=await samples;
  const {submissions,gpuCompletions}=frameMetrics(acquisition.ts,acquisition.start,acquisition.end);
  const r={durationRequestedSeconds:seconds,conditions:baseline,submissions,gpuCompletions,cpu:processCpu(before,after,wall,os.cpus().length),
    counters: Object.fromEntries(["workingSetBytes","privateBytes","gpu3dBusiestEnginePct","gpuDedicatedBytes","gpuSharedBytes"].map(k=>[k,counterSummary(counters.samples,k)])),
    rawCounterSamples:counters.samples,counterError:counters.error??null,worldAdvancedMs:acquisition.worldAt-fx.nowMs,
    minimized:counters.samples.some(s=>s.minimized),contextLost:acquisition.contextLost,hidden:acquisition.hidden,scenes:acquisition.sceneChanges.map(s=>({...s,tick:s.tick-acquisition.start}))};
  r.worldRateRatio=r.worldAdvancedMs/((acquisition.end-acquisition.start)*fx.rate);
  r.healthy=submissions.count>=2&&gpuCompletions.count>=2&&r.worldAdvancedMs>0&&!r.contextLost&&!r.hidden&&!r.minimized&&r.worldRateRatio>=.65&&r.worldRateRatio<=1.35;
  return r;
}
