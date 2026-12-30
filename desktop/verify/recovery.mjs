import assert from "node:assert/strict";
import os from "node:os";
import {temporary} from "../storage.mjs";
import {access,mkdir,readFile,readdir,stat,writeFile} from "node:fs/promises";
import {resolve,join,basename,dirname} from "node:path";
import {pathToFileURL} from "node:url";
import {parseArgs} from "node:util";
import {setTimeout as sleep} from "node:timers/promises";
import {launch,processInfo,ps} from "./process.mjs";
import {cleanGameExit} from "./functional-plan.mjs";
import {assertFixtureSnapshot,fixture,hash,openGame,requireScene,requireBenchmarkProfile} from "./game.mjs";
import {entryServer} from "../../tools/model-entry-fixture.mjs";
import {go,settings,checkpoint,hitClick} from "../../tools/frontend-browser.mjs";
import {readManualSave,readRuntimeCache,writeManualSave,writeRuntimeCache} from "../../src/storage/schemas.ts";
import {officialTown} from "../../src/app/town-session.ts";
import {MODE,live} from "../../src/interaction/mind/types.ts";
import {TOWN_RUNTIME_KEY,TOWN_SAVE} from "../../src/storage/town-format.ts";

const home="shoujo://game/index.html";
const isGame=url=>url===home || url===home+"?meter";
const onlineRate=12;
export function hostedRecovery(platform=process.platform,env=process.env){
  return platform==="win32"&&env.GITHUB_ACTIONS==="true"&&env.RUNNER_ENVIRONMENT==="github-hosted"&&env.RUNNER_OS==="Windows";
}
export function assertRecoveredCheckpoint(before,after,canary){
  const expected=readRuntimeCache(before), actual=readRuntimeCache(after);
  const manual=readManualSave(canary);
  assert.ok(expected.timeline&&expected.snapshot.clock.paused,"Recovery sentinel is not a settled, paused runtime");
  assert.notDeepEqual(manual,expected.snapshot,"Manual canary must encode a different world");
  assertFixtureSnapshot(actual.snapshot,expected.snapshot,"Recovered engine state differs from the last settled checkpoint");
  assert.deepEqual(actual.timeline,expected.timeline,"Recovery forked or failed to preserve the live timeline");
  assert.ok(actual.snapshot.clock.paused,"Recovery lost the paused clock");
  assert.notDeepEqual(actual.snapshot,manual,"Recovery substituted the unrelated manual canary");
  return {snapshotSha256:hash(writeManualSave(actual.snapshot)),timeMs:actual.snapshot.world.nowMs,
    random:actual.snapshot.world.random,paused:actual.snapshot.clock.paused,
    onlineRate:actual.snapshot.clock.onlineRateUnits/1000,
    unforkedTimeline:true,canaryMatchesRuntime:false};

}
// The fixture deliberately disconnected before the crash. Recovery itself
// must be exact. Only the player's subsequent click journals a connection.
export function assertResumedCheckpoint(before,atTitle,after,canary){
  const restored=assertRecoveredCheckpoint(before,atTitle,canary);
  const seed=readRuntimeCache(before),expected=officialTown().restore(seed.snapshot);
  assert.equal(live(expected),false,"Recovery fixture must start disconnected");
  expected.runBehavior(MODE,true);
  const reconnected=assertRecoveredCheckpoint(writeRuntimeCache({...seed,snapshot:expected.snapshot()}),after,canary);
  return {...reconnected,beforeConnect:restored};
}
function rendererIds(inventory){
  return (inventory??[]).filter(p=>p.type==="renderer").map(p=>p.id).filter(Number.isSafeInteger).sort((a,b)=>a-b);
}
async function assertManualFiles(root){
  // This scan is bounded and never follows links. Do not inspect anyone's own
  // Documents, Downloads or application profiles. The fixture is the only valid
  // manual game save we intentionally place inside the test root.
  let visited=0;const saves=[];
  async function visit(dir,prefix=""){
    for(const e of await readdir(dir,{withFileTypes:true})){
      if(++visited>10000)throw Error("Isolated test profile exceeds scan bound");
      const child=join(dir,e.name),name=prefix+e.name;
      if(e.isDirectory())await visit(child,name+"/");
      else if(e.isFile()&&/\.json$/i.test(e.name)&&(await stat(child)).size<=64*1024*1024){
        const text=await readFile(child,"utf8");
        if(!text.includes(TOWN_SAVE.kind))continue;
        try{readManualSave(text);saves.push([name,hash(text)]);}catch{/* not a valid manual save */}
      }
    }
  }
  await visit(root);return saves.sort(([a],[b])=>a.localeCompare(b));
}
export async function prepareRecovery(app,service){
  const p=app.page;await openGame(app,{meter:false,programOnly:true,service:{...service,remember:true}});
  const saved=await p.evaluate(async()=> (await window.shoujoDesktop.modelProfiles()).profiles.ordinary);
  assert.ok(saved&&saved.root.model===service.model&&saved.root.provider?.baseURL===service.url&&
    !saved.root.hasKey&&!Object.keys(saved.tasks).length,"Recovery requires the saved loopback service after disconnect");
  await requireScene(p);
  const pause=p.locator("#clock-pause");
  if(await pause.getAttribute("aria-pressed")!=="true")await hitClick(pause);
  await p.waitForFunction(()=>document.querySelector("#clock-pause").getAttribute("aria-pressed")==="true");
  const at=Date.parse(await p.locator("#time").getAttribute("datetime"));
  const target=new Date(at).setUTCHours(31,0,0,0);
  await p.locator("#speed").selectOption(String(onlineRate));
  await settings(p,"general");
  await p.locator("#advance-morning").click();
  await p.locator("#settings-note").filter({hasText:"已到 07:00"}).waitFor({timeout:40_000});
  await go(p,"observe");
  await p.waitForFunction(t=>Date.parse(document.querySelector("#time")?.dateTime)===t,target,{timeout:15_000});
  let raw;
  const end=Date.now()+10_000;
  do{
    raw=await checkpoint(p); // read-only: all writes came from real product controls
    try{
      const {snapshot,timeline}=readRuntimeCache(raw);
      if(timeline&&snapshot.world.nowMs===target&&snapshot.clock.paused&&
        snapshot.clock.onlineRateUnits===onlineRate*1000&&snapshot.clock.offlineRateUnits===0)return raw;
    }catch{/* initial commit can still be pending */}
    await sleep(200);
  }while(Date.now()<end);
  throw Error("UI-authored pause/rate/morning actions did not settle into the official runtime checkpoint");
}
async function crashTarget(app){
  assert.equal(app.kind,"electron");
  const {targetInfo:mine}=await app.session.send("Target.getTargetInfo");
  const {targetInfos}=await app.cdp.send("Target.getTargets");
  const pages=targetInfos.filter(t=>t.type==="page");
  assert.ok(isGame(mine.url)&&pages.length===1&&pages[0].targetId===mine.targetId,"Refusing to fault an unattributed or shared browser target");
  const before=rendererIds(await processInfo(app.cdp));
  await app.cdp.send("Target.setDiscoverTargets",{discover:true});
  await app.session.send("Inspector.enable");
  let resolveCrash;
  const signal=new Promise(r=>resolveCrash=r);
  const exact=event=>{if(event.targetId===mine.targetId)resolveCrash({source:"Target.targetCrashed",status:event.status,errorCode:event.errorCode});};
  const scoped=()=>resolveCrash({source:"Inspector.targetCrashed"});
  let timer;
  try{
    app.cdp.on("Target.targetCrashed",exact);app.session.on("Inspector.targetCrashed",scoped);
    // Standard CDP fault injection affects only this freshly spawned page's
    // renderer, not the browser host, GPU, other Windows programs or profiles.
    const result=app.session.send("Page.crash").then(()=>new Promise(()=>{}),error=>{
      if(/wasn.t found|not supported|not implemented|method not found/i.test(error.message)){
        const e=Error("This Electron CDP build does not support target-scoped Page.crash");e.unsupported=true;throw e;
      }
      return new Promise(()=>{}); // closed transport is not evidence; wait for a crash event.
    });
    const event=await Promise.race([signal,result,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error("No crash event for the dedicated game renderer")),17000);
    })]);
    assert.equal(app.cp.exitCode,null,"Main Electron process exited instead of offering recovery");
    return {targetId:mine.targetId,rendererPidsBefore:before, event};
  }finally{clearTimeout(timer);app.cdp.off("Target.targetCrashed",exact);app.session.off("Inspector.targetCrashed",scoped);}
}
async function liveSnapshot(key){
  // Standalone read-only expression executed in the new renderer. It does not
  // seed, initialize or modify the application's runtime storage.
  const output={at:Date.parse(document.querySelector("#time")?.dateTime),paused:document.querySelector("#clock-pause")?.getAttribute("aria-pressed"),
    appReady:!!document.querySelector("#page-heading"),sceneReady:!!document.querySelector("#life-canvas[data-life-ready]"),opening:!!document.querySelector("#town-start"),
    hasBridge:window.shoujoDesktop?.version===1,origin:location.href,docBornAt:performance.timeOrigin};
  if(output.opening){
    const start=document.querySelector("#town-start:enabled[data-ready]");
    output.quick=!!start;
    if(start?.textContent==="连接并继续"){
      const {left,width,top,height}=start.getBoundingClientRect();
      output.resume={x:left+width/2,y:top+height/2,label:document.querySelector("#entry-change")?.textContent};
    }
  }
  if(!output.appReady&&!output.resume)return output;
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open("shoujo-town",1);
    req.onupgradeneeded=()=>req.transaction.abort();
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  try {
    output.checkpoint=await new Promise((resolve,reject)=>{
      const request=db.transaction("checkpoints").objectStore("checkpoints").get(key);
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
  } finally {db.close();}
  return output;
}
export async function readAfterRecovery(app,crashed,beforeBornAt,expectedTime,service){
  let atTitle,last;
  const until=Date.now()+40_000;
  while(Date.now()<until){
    let probe;
    try{
      // The Playwright Page object still remembers that it crashed; its newly
      // attached raw CDP session can observe the fresh execution context without
      // a test-side navigation, reload, app relaunch or injected product script.
      probe=await app.context.newCDPSession(app.page);
      const {targetInfo}=await probe.send("Target.getTargetInfo");
      assert.equal(targetInfo.targetId,crashed.targetId,"Target identity changed during recovery");
      if(!isGame(targetInfo.url))throw Error("Waiting for the game document");
      const reply=await probe.send("Runtime.evaluate",{expression:"("+liveSnapshot+")("+JSON.stringify(TOWN_RUNTIME_KEY)+")",
        awaitPromise:true,returnByValue:true,timeout:4500});
      const o=reply.result?.value;
      if(o)last={opening:o.opening,quick:o.quick,appReady:o.appReady,sceneReady:o.sceneReady,
        paused:o.paused,at:o.at,hasBridge:o.hasBridge,newDocument:o.docBornAt>beforeBornAt};
      if(!atTitle&&o?.resume&&typeof o.checkpoint==="string"&&o.hasBridge&&isGame(o.origin)&&o.docBornAt>beforeBornAt){
        // A new document requires a new user gesture. Click only the exact
        // fixture profile on the same target; never select a file or reload.
        const {x,y,label}=o.resume;
        assert.equal(label,new URL(service.url).host+"  /  "+service.model+"　·　更改");
        assert.deepEqual(service.counts,{probes:1,unexpected:0},"Recovery connected before the player clicked");
        atTitle=o.checkpoint;
        for(const type of ["mousePressed","mouseReleased"])
          await probe.send("Input.dispatchMouseEvent",{type,x,y,button:"left",clickCount:1});
      }
      if(atTitle&&o?.appReady&&o.sceneReady&&!o.opening&&o.hasBridge&&isGame(o.origin)&&o.docBornAt>beforeBornAt&&
          o.at===expectedTime&&o.paused==="true"&&typeof o.checkpoint==="string"&&
          readRuntimeCache(o.checkpoint).snapshot.journal.at(-1)?.id===MODE){
        const {data}=await probe.send("Page.captureScreenshot",{format:"jpeg",quality:70}).catch(()=>({}));
        return {world:o,atTitle,screenshot:data};
      }
    }catch(error){
      if(error instanceof assert.AssertionError)throw error;
      // The target channel may be briefly unavailable during renderer replacement.
    }
    finally{await probe?.detach().catch(()=>{});}
    await sleep(350);
  }
  throw Error("Native recovery did not restore the same target, original paused time, and a freshly drawn scene: "+
    JSON.stringify({last,clicked:!!atTitle,probes:service.counts.probes}));
}
async function main(){
  const {values}=parseArgs({options:{exe:{type:"string"},out:{type:"string"},graphics:{type:"string"}}});
  if(!hostedRecovery())throw Error("Renderer fault probe is only supported in a disposable GitHub-hosted Windows worker");
  const exe=resolve(values.exe??"desktop/release/win-unpacked/少女计划.exe"),out=resolve(values.out??"desktop/verify-output/recovery");
  await access(exe);await access(join(dirname(exe),"resources","app.asar"));
  const graphics=values.graphics??"swiftshader";
  await mkdir(out,{recursive:true});
  await using job=await temporary("recovery-");
  const tmp=job.path,profile=join(tmp,"profile");
  let app,service;
  const report={schema:1,status:"running",exe:basename(exe),graphics,inducedFault:"CDP Page.crash on one scoped renderer",
    browserOrOsKilled:false,profileScope:"new, disposable and same profile on native recovery",startedAt:new Date().toISOString()};
  try{
    const canary=fixture(1,865).data;
    const manual=join(tmp,"manual");await mkdir(manual);await writeFile(join(manual,"unopened-manual-canary.json"),canary,{flag:"wx"});
    app=await launch("electron",{exe,graphics,width:1000,height:720,quality:"low",nativeAccessibility:true},profile);
    requireBenchmarkProfile(app,tmp);
    await app.session.send("Network.enable");
    await app.session.send("Network.setBlockedURLs",{urls:["http://*","https://*","ws://*","wss://*"]});
    service=await entryServer();
    const before=await prepareRecovery(app,service),snapshot=readRuntimeCache(before).snapshot;
    assert.deepEqual(service.counts,{probes:1,unexpected:0});
    assert.notDeepEqual(snapshot,readManualSave(canary),"Manual canary must be observably different");
    const birth=await app.page.evaluate(()=>performance.timeOrigin);
    const manualBefore=await assertManualFiles(tmp);
    assert.deepEqual(manualBefore,[["manual/unopened-manual-canary.json",hash(canary)]]);
    report.before={observation:"scene",worldMs:snapshot.world.nowMs,random:snapshot.world.random,paused:snapshot.clock.paused,
      checkpointSha256:hash(before),manualFiles:manualBefore,docBornAt:birth};
    const crash=await crashTarget(app);report.crash=crash;
    // Only the owned product's real native recovery prompt may take this step.
    const native=JSON.parse(await ps("recovery-dialog.ps1",[app.cp.pid,"reopen"],22000));report.native=native;
    assert.ok(native.owned&&native.title==="游戏画面已停止"&&native.button==="重新打开",native.error??"Did not invoke owned native Reopen button");
    const recovered=await readAfterRecovery(app,crash,birth,snapshot.world.nowMs,service);
    assert.deepEqual(service.counts,{probes:2,unexpected:0});
    const proof=assertResumedCheckpoint(before,recovered.atTitle,recovered.world.checkpoint,canary);
    assert.equal(app.cp.exitCode,null,"Expected recovery inside the same host process");
    const manualAfter=await assertManualFiles(tmp);
    assert.deepEqual(manualAfter,manualBefore,"Unexpected manual save or changed canary in the isolated profile");
    const dialogs=JSON.parse(await ps("recovery-dialog.ps1",[app.cp.pid,"inspect"],12000));
    assert.equal(dialogs.unexpected,null,"Unexpected owned file or recovery dialog after reopening");
    const pids=rendererIds(await processInfo(app.cdp));
    report.after={...proof,docBornAt:recovered.world.docBornAt,manualFiles:manualAfter,noUnexpectedOwnedFileDialog:true,
      manualActionInvoked:false,pidUnchanged:true,rendererPidsAfter:pids,newRendererPids:pids.filter(p=>!crash.rendererPidsBefore.includes(p))};
    if(recovered.screenshot){
      await writeFile(join(out,"recovered.jpg"),Buffer.from(recovered.screenshot,"base64"));
      report.screenshot="recovered.jpg";
    }
    report.status="pass";
  }catch(e){
    report.status=e.unsupported?"unsupported":"fail";
    report.error=e.message.replaceAll(tmp,"[isolated profile]").replaceAll(os.homedir(),"[home]").slice(0,1200);
    process.exitCode=e.unsupported?2:1;
  }finally{
    try{await service?.close();}
    finally{
      if(app){
        report.cleanup=await app.close().catch(error=>({error:error.message.slice(0,120)}));
        if(!cleanGameExit(report.cleanup)){report.status="fail";process.exitCode=1;}
      }
    }
    report.finishedAt=new Date().toISOString();
    await writeFile(join(out,"recovery.json"),JSON.stringify(report,null,2)+"\n");
    console.log(JSON.stringify(report,null,2));
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
}
