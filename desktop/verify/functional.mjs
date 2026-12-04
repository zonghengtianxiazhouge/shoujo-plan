import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID} from "node:crypto";
import {mkdir,cp,access,readFile} from "node:fs/promises";
import {dirname,join,basename,resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {go,settings,checkpoint} from "../../tools/frontend-browser.mjs";
import {readManualSave,readRuntimeCache} from "../../src/storage/schemas.ts";
import {fixture,restore,exported,openGame,waitFrame,hash} from "./game.mjs";
import {launch,ps} from "./process.mjs";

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
async function modelCheck(app,tmp){
  const m=await mock(),p=app.page;
  try{
    await settings(p,"models");await p.locator("#ordinary-provider").selectOption("custom");
    await p.locator("#ordinary-base").fill(m.url);await p.locator("#ordinary-key").fill(m.marker);
    await Promise.all([ps("dialog.ps1",[app.cp.pid,"grant",m.url]),p.locator("#ordinary-fetch-models").click()]);
    await p.locator("#ordinary-model-list-note").filter({hasText:"找到 1 个模型"}).waitFor();
    await p.locator("#ordinary-model").fill(m.id);await p.locator("#ordinary-connect").click();
    await p.locator("#ordinary-status").filter({hasText:"真实模型已连接"}).waitFor();
    assert.ok(m.seen.lists>=1&&m.seen.queries>=1&&m.seen.other===0&&m.seen.wrongAuth===0,"Local mock did not receive only authenticated expected requests");
    assert.equal(await p.locator("#ordinary-key").inputValue(),"");
    const save=await exported(app,tmp),cache=await checkpoint(p);
    const local=await p.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
    assert.ok(typeof cache==="string"&&[save,cache,local].every(x=>!x.includes(m.marker)),"Test canary present in manual save or browser storage");
    await settings(p,"models");await p.locator("#ordinary-off").click();
    return {method:"local loopback model server; native first-use dialog; actual settings list and connect buttons",...m.seen,credentialScan:"manual save, runtime cache, localStorage, sessionStorage"};
  }finally{await m.close();}
}
const isoDay=t=>new Date(t).toISOString().slice(0,10);
export async function walkthrough(app,tmp,add,{can3d=true}={}){
  const p=app.page,start=fixture(1);
  const waitPaused=ms=>p.waitForFunction(t=>document.querySelector("#clock-pause")?.getAttribute("aria-pressed")==="true"&&Date.parse(document.querySelector("#time").dateTime)===t,ms,{polling:200,timeout:25_000});
  await add("offline-formal-3d",async()=>{const f=await p.evaluate(()=>window.g0Bench.last);
    assert.ok(f?.triangles>0&&f?.drawCalls>0,"Formal 3D did not render; text-only cases remain independent");return {place:f.place,action:f.action,drawCalls:f.drawCalls,triangles:f.triangles};});
  await add("native-window-modes",async()=>JSON.parse(await ps("window-modes.ps1",[app.cp.pid],35_000)));
  await add("native-load-pause-text-export",async()=>{
    await restore(app,start.data,tmp);await go(p,"observe");await waitPaused(start.nowMs);const f=can3d?await waitFrame(p,{time:start.nowMs,paused:true}):null;
    await p.locator('[data-mode=text]').click();await p.locator("#text-view").waitFor();
    assert.ok(await p.locator("#life-canvas").isHidden()&&(await p.locator("#text-place").innerText()).trim());
    const before=await p.locator("#time").getAttribute("datetime");await sleep(1100);
    assert.equal(await p.locator("#time").getAttribute("datetime"),before);
    if(can3d){await p.locator('[data-mode="3d"]').click();await waitFrame(p,{time:start.nowMs,paused:true});}
    const exportedSource=await exported(app,tmp);assert.deepEqual(readManualSave(exportedSource),readManualSave(start.data));
    return {time:before,scene:f?.place??null,switchedBackTo3D:can3d,fixtureSha256:start.sha256,engineSaveEqual:true};
  });
  await add("model-discovery-and-credential-isolation",()=>modelCheck(app,tmp));
  const midnight=fixture(1,359.75);
  await add("120x-real-rollover",async()=>{
    await restore(app,midnight.data,tmp);await go(p,"observe");await waitPaused(midnight.nowMs);
    await p.locator("#speed").selectOption("custom");await p.locator("#speed-value").fill("120");await p.locator("#speed-value").press("Enter");
    await p.locator("#clock-pause").click();
    await p.waitForFunction(day=>document.querySelector("#time").dateTime.slice(0,10)!==day,isoDay(midnight.nowMs),{timeout:30_000});
    await p.locator("#clock-pause").click();
    const s=readManualSave(await exported(app,tmp));assert.equal(s.clock.onlineRateUnits,120000);assert.equal(s.clock.paused,true);
    assert.ok(isoDay(s.world.nowMs)>isoDay(midnight.nowMs));return {before:isoDay(midnight.nowMs),after:isoDay(s.world.nowMs),rate:120};
  });
  // Separate the settled restart fixture from prior test failures. Genuine OS window-close
  // path (not page.reload / kill), then relaunch with the identical dedicated profile.
  await restore(app,start.data,tmp);await go(p,"observe");await waitPaused(start.nowMs);
  return start;
}
export async function verifyRestart(app,opts,profile,tmp,start,add){
  if(!start)throw Error("Cannot verify restart without known persisted starting state");
  const close=await ps("close-window.ps1",[app.cp.pid],30_000);
  assert.equal(close,"closed","Packaged game did not acknowledge a normal window close");
  await app.close();
  const next=await launch("electron",opts,profile);
  try{
    await next.page.locator("#page-heading").waitFor({timeout:60_000});
    assert.ok(!await next.page.locator("#town-start").isVisible(),"Startup lost saved runtime and showed first-visit screen");
    const raw=await exported(next,tmp);
    assert.deepEqual(readManualSave(raw),readManualSave(start.data));
    const cache=await checkpoint(next.page);assert.deepEqual(readRuntimeCache(cache).snapshot,readManualSave(start.data));
    // Set a different offline multiplier via the genuine settings page. A same-seed fresh
    // start or a missed shutdown checkpoint cannot explain >=60 virtual seconds in the idle gap.
    await settings(next.page,"general");const off=next.page.locator("#offline-rate");
    await off.fill("30");await off.press("Tab");await go(next.page,"observe");
    const play=next.page.locator("#clock-pause");await play.click();
    await next.page.waitForFunction(()=>document.querySelector("#clock-pause").getAttribute("aria-pressed")==="false");
    const preClose=Date.parse(await next.page.locator("#time").getAttribute("datetime"));
    assert.equal(await ps("close-window.ps1",[next.cp.pid],30_000),"closed");await next.close();
    await sleep(2600);
    const resumed=await launch("electron",opts,profile);
    try{
      await resumed.page.locator("#page-heading").waitFor({timeout:60_000});
      await resumed.page.waitForFunction(t=>Date.parse(document.querySelector("#time").dateTime)>=t,preClose+60_000,{timeout:30_000});
      const after=Date.parse(await resumed.page.locator("#time").getAttribute("datetime"));
      return {cleanOsWindowClose:true,sameProfile:true,restoredSeed:start.seed,restoredTimeMs:start.nowMs,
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
