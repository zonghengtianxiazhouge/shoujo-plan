import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {writeFile,readFile} from "node:fs/promises";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {officialTown} from "../../src/app/town-session.ts";
import {readManualSave,writeManualSave} from "../../src/storage/schemas.ts";
import {go,loadFile,settings} from "../../tools/frontend-browser.mjs";
import {frames,counterSummary,processCpu} from "./metrics.mjs";
import {ps,sampleWindows,processInfo} from "./process.mjs";
import os from "node:os";

export const hash=x=>createHash("sha256").update(x).digest("hex");
export function fixture(rate=1,minutes=865){
  // Same formal world and seed as the existing life3d regression fixture, not a stand-alone viewer.
  const e=officialTown().start(); e.advanceVirtual(minutes*60000);e.setRate("online",rate);e.setPaused(true);
  const data=writeManualSave(e.snapshot());return {data,sha256:hash(data),nowMs:e.nowMs,rate,seed:e.snapshot().world.random.seed};
}
function tap(){
  const state=window.g0Bench={last:null,firstEpoch:null,buffer:null,sceneChanges:[],lost:false,hidden:false};
  document.addEventListener("visibilitychange",()=>{if(state.buffer&&document.hidden)state.hidden=true;});
  document.addEventListener("webglcontextlost",()=>{state.lost=true;},true);
  document.addEventListener("life-frame",({detail:f})=>{
    const tick=performance.now();state.firstEpoch??=performance.timeOrigin+tick;state.last=f;
    if(!state.buffer)return;
    state.buffer.push(tick);
    const key=[f.place,f.action,f.frame,f.rain].join("|");if(state.sceneChanges.at(-1)?.key!==key)state.sceneChanges.push({key,at:f.time,tick});
  },true);
}
export async function openGame(app,{fresh=true,meter=true}={}){
  const p=app.page;
  if(fresh)await p.locator("#town-start").waitFor({state:"visible",timeout:90_000});
  const firstInteractiveMs=performance.now()-app.startMono;
  if(meter){
    await p.evaluate(()=>{const u=new URL(location.href);u.searchParams.set("meter","");history.replaceState(null,"",u.href.replace("?meter=","?meter"));});
    await p.evaluate(tap);
  }
  const start=p.locator("#town-start"); if(await start.isVisible())await start.click();
  await p.locator("#page-heading").waitFor();
  const gameReadyMs=performance.now()-app.startMono;
  if(!meter)return {firstInteractiveMs,gameReadyMs};
  try{
    await p.waitForFunction(()=>window.g0Bench?.last?.triangles>0 || Boolean(document.querySelector(".scene-notice:not([hidden]) button:not([hidden])")),null,{timeout:55_000,polling:200});
    if(!await p.evaluate(()=>window.g0Bench?.last?.triangles>0))throw Error("3D scene offered text fallback");
  }catch(cause){
    const diag=await p.evaluate(()=>{
      const c=document.querySelector("#life-canvas");let gl,renderer;
      try{gl=c?.getContext("webgl2");const ext=gl?.getExtension("WEBGL_debug_renderer_info");if(ext)renderer=gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);}catch{}
      return {url:location.protocol==="file:"?"file://<isolated HTML>":location.href,visibility:document.visibilityState,focused:document.hasFocus(),notice:document.querySelector(".scene-notice p")?.textContent??null,
        fallbackOffered:Boolean(document.querySelector(".scene-notice:not([hidden]) button:not([hidden])")),canvas:c?{width:c.width,height:c.height,css:[c.clientWidth,c.clientHeight],actorLoaded:!!c.dataset.actorInventory,sceneLoaded:!!c.dataset.inventory}:null,
        meterRequested:new URLSearchParams(location.search).has("meter"),meterObserverInstalled:!!window.g0Bench,firstFrameSeen:!!window.g0Bench?.last,webgl2Probe:!!gl,probeRenderer:renderer??null,contextLost:gl?.isContextLost()??null};
    }).catch(()=>({inspectionUnavailable:true}));
    const e=Error("No real 3D frame: "+(diag.notice||cause.message));e.frameDiagnostic=diag;e.startupPartial={processToWelcomeObservedMs:firstInteractiveMs,processToGameObservedMs:gameReadyMs,processToFirstRenderSubmitMs:null};throw e;
  }
  const first=await p.evaluate(()=>({epoch:window.g0Bench.firstEpoch,action:window.g0Bench.last.action,place:window.g0Bench.last.place}));
  return {processToWelcomeObservedMs:firstInteractiveMs,processToGameObservedMs:gameReadyMs,
    processToFirstRenderSubmitMs:first.epoch-app.spawnAt,firstScene:first.place,firstAction:first.action};
}
export async function nativeFile(app,kind,path,click){
  const watch=ps("dialog.ps1",[app.cp.pid,kind,path],28_000);
  await Promise.all([watch,click()]);
}
export async function restore(app,source,tmp){
  const p=app.page;if(app.kind==="html"){await loadFile(p,source);return;}
  await settings(p,"saves");
  const path=join(tmp,"load-"+randomUUID()+".json");await writeFile(path,source,{flag:"wx"});
  // Desktop HTML may keep its accessibility label/input. Click the visible label/button,
  // not setInputFiles: the packaged adapter actually opens a native dialog.
  const pick=p.locator('#load-file-native:visible,#desktop-load-file:visible,button#load-file:visible,label.settings-file:visible,button[data-desktop-import]:visible').first();
  await nativeFile(app,"open",path,()=>pick.click());
  await p.locator("#settings-note").filter({hasText:"读档成功"}).waitFor();
}
export async function exported(app,tmp){
  const p=app.page;await settings(p,"saves");
  const path=join(tmp,"save-"+randomUUID()+".json");
  await nativeFile(app,"save",path,()=>p.locator("#save-file").click());
  for(let i=0;i<100;i++){try{const v=await readFile(path,"utf8");readManualSave(v);return v;}catch{await sleep(60);}}
  throw Error("Native export did not write a valid manual save");
}
export async function waitFrame(p,match){
  await p.waitForFunction(m=>Object.entries(m).every(([k,v])=>window.g0Bench?.last?.[k]===v),match,{timeout:65_000});
  return p.evaluate(()=>window.g0Bench.last);
}
async function conditions(p,fx){
  return p.evaluate(({sha,rate})=>{
    const canvas=document.querySelector("#life-canvas"),gl=canvas.getContext("webgl2"),ext=gl?.getExtension("WEBGL_debug_renderer_info");
    const f=window.g0Bench.last;
    return {fixtureSha256:sha,rate,viewport:[innerWidth,innerHeight],canvas:[canvas.width,canvas.height],dpr:devicePixelRatio,
      quality:document.querySelector('[aria-label="画质"]').value,renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,
      scene:{place:f.place,action:f.action,atMs:f.time,rain:f.rain,lens:f.frame,peers:f.peers},reducedMotion:matchMedia("(prefers-reduced-motion:reduce)").matches,visibility:document.visibilityState};
  },{sha:fx.sha256,rate:fx.rate});
}
export async function measure(app,opts,fx,seconds,tmp){
  const p=app.page;
  await restore(app,fx.data,tmp);await go(p,"observe");
  await p.locator('[aria-label="画质"]').selectOption(opts.quality);
  await waitFrame(p,{paused:true,time:fx.nowMs,rate:fx.rate});
  // Allow lazy classmates/materials and a short GPU warm-up to settle at the frozen start.
  await sleep(1500);const baseline=await conditions(p,fx);
  const before=await processInfo(app.cdp);
  const samples=sampleWindows(before,seconds);
  const t=performance.now();
  // Open and close recording on renderer wall time; not the virtual clock, nor raw rAF.
  let watchdog;
  const acquisition=await Promise.race([p.evaluate(async duration=>{
    const s=window.g0Bench;s.buffer=[];s.sceneChanges=[];s.hidden=document.hidden;
    const start=performance.now();
    document.querySelector("#clock-pause").click();
    await new Promise(resolve=>setTimeout(resolve,duration));
    const end=performance.now(),ts=s.buffer;s.buffer=null;
    const worldAt=s.last?.time,sceneChanges=s.sceneChanges;
    document.querySelector("#clock-pause").click();
    return {start,end,ts,worldAt,sceneChanges,contextLost:s.lost,hidden:s.hidden};
  },seconds*1000),new Promise((_,reject)=>{watchdog=setTimeout(()=>reject(Error("No bounded renderer response at end of timed window")),seconds*1000+30_000);})]).finally(()=>clearTimeout(watchdog));
  const wall=performance.now()-t,after=await processInfo(app.cdp),counters=await samples;
  const render=frames(acquisition.ts,acquisition.start,acquisition.end);
  const r={durationRequestedSeconds:seconds,conditions:baseline,render,cpu:processCpu(before,after,wall,os.cpus().length),
    counters: Object.fromEntries(["workingSetBytes","privateBytes","gpu3dBusiestEnginePct","gpuDedicatedBytes","gpuSharedBytes"].map(k=>[k,counterSummary(counters.samples,k)])),
    rawCounterSamples:counters.samples,counterError:counters.error??null,worldAdvancedMs:acquisition.worldAt-fx.nowMs,
    contextLost:acquisition.contextLost,hidden:acquisition.hidden,scenes:acquisition.sceneChanges.map(s=>({...s,tick:s.tick-acquisition.start}))};
  r.worldRateRatio=r.worldAdvancedMs/((acquisition.end-acquisition.start)*fx.rate);
  r.healthy=render.count>=2&&r.worldAdvancedMs>0&&!r.contextLost&&!r.hidden&&r.worldRateRatio>=.65&&r.worldRateRatio<=1.35;
  return r;
}
