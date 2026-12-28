import {verifyTownQuality} from "./town-quality.mjs";
import assert from "node:assert/strict";
import os from "node:os";
import {temporary} from "../storage.mjs";
import {access,mkdir,writeFile,readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {resolve,join,basename,dirname} from "node:path";
import {parseArgs} from "node:util";
import {launch} from "./process.mjs";
import {checkClientAssets} from "./assets.mjs";
import {fixture,openGame,measure} from "./game.mjs";
import {runDpi} from "./dpi.mjs";
import {acceptancePlan,clientRun,runFunctionalJobs,nativeOnlyJob,watchExits,finishChecks} from "./functional-plan.mjs";
import {walkthrough,verifyRestart,missingAsset,noWebGL,runNativeRole} from "./functional.mjs";
import {verifyModelPersistence} from "./model-persistence.mjs";
import {verifyTitleRecovery} from "./title-recovery.mjs";
import {verifyLiveObservation} from "./live-observation.mjs";
import {assertClientSample} from "./metrics.mjs";

const values=parseArgs({options:Object.fromEntries(["exe","out","mode","width","height","quality","pacing","seconds","pairs","soak-seconds","only","power-note","graphics-note","graphics","functional-scope"].map(k=>[k,{type:"string"}]))}).values;
const {only,scope}=clientRun(values);
const opts={...values,exe:resolve(values.exe??"desktop/release/win-unpacked/少女计划.exe"),
  out:resolve(values.out??"dist/desktop-g0-evidence"),mode:values.mode??"smoke",quality:values.quality??"high",graphics:values.graphics??"hardware",only,
  width:+(values.width??1280),height:+(values.height??720)};
assert.ok(["hardware","software","swiftshader"].includes(opts.graphics)&&["smoke","full"].includes(opts.mode)&&["both","functional","perf","cloud","gpu"].includes(opts.only)&&["low","high","ultra"].includes(opts.quality));
// CPU-only hosted rendering can spend an entire eight-second interval with
// no frame under load. Use a longer observation window for both speeds.
const smokeSeconds=opts.graphics==="swiftshader"?30:8;
const full=opts.mode==="full", runs=+(values.pairs??1),secs=+(values.seconds??(full?45:smokeSeconds)),soak=+(values["soak-seconds"]??(full?900:0));
for(const [n,min,max] of [[opts.width,640,7680],[opts.height,480,4320],[runs,1,10],[secs,3,900],[soak,0,86400]])assert.ok(Number.isInteger(n)&&n>=min&&n<=max,"Unsupported numeric option");
const plan=acceptancePlan(opts.only,opts.mode,opts.graphics,{...values,"functional-scope":scope},soak);
const {jobs:scopes,perf}=plan;
if(opts.only==="perf"&&values["functional-scope"])throw Error("--functional-scope requires functional execution");
const report={version:2,acceptance:{lane:plan.lane,hardware:plan.dpi?"pending":"not-assessed"},frameTiming:"life-frame submissions and observed GPU fence completions; neither measures display presentation",utc:new Date().toISOString(),platform:process.platform,system:{os:os.release(),arch:os.arch(),cpu:os.cpus()[0]?.model,logical:os.cpus().length,ramBytes:os.totalmem(),powerNote:values["power-note"]??"unrecorded",graphicsNote:values["graphics-note"]??"unrecorded"},
  config:{mode:opts.mode,only:opts.only,width:opts.width,height:opts.height,quality:opts.quality,pacing:opts.pacing??"standard",graphics:opts.graphics,clientRuns:perf?runs:0,seconds:perf?secs:0,soakSeconds:soak,functionalJobs:scopes},runs:[],checks:[],failures:[],verdict:"incomplete"};
await mkdir(opts.out,{recursive:true});
await using job=await temporary();
const tmp=job.path;
const flush=()=>writeFile(join(opts.out,"report.json"),JSON.stringify(report,null,2)+"\n");
const clean=e=>{
  const str=(e?.message??String(e)).replaceAll(tmp,"[isolated profile]").replaceAll(os.homedir(),"[home]").replace(/fixture-[\da-f-]{36}/ig,"[test canary]");
  return str.split("\n").slice(0,5).join("\n").slice(0,550);
};
async function check(name,fn){const result={name};report.checks.push(result);console.log("Check:",name);
  try{result.detail=await fn();result.status="pass";return result.detail;}
  catch(e){result.status="fail";result.error=clean(e);if(e.exitEvidence)result.exitEvidence=e.exitEvidence;if(e.nativeDiagnostic)result.nativeDiagnostic=e.nativeDiagnostic;report.failures.push(name);return null;}
  finally{await flush();}
}
async function fileHash(p){const h=createHash("sha256");for await(const chunk of createReadStream(p))h.update(chunk);return h.digest("hex");}
async function blockRemote(app){
  await app.session.send("Network.enable");
  await app.session.send("Network.setBlockedURLs",{urls:["http://*","https://*","ws://*","wss://*"]});
}
async function run(number,wantsPerf,role=null){
  const kind="electron";
  const r={kind,number,...(role?{functionalJob:role}:{}),profileLabel:"profile-"+number+"-"+kind,phases:[],errors:[],outsideNetworkRequests:[]};report.runs.push(r);
  const profile=join(tmp,"profile-"+number+"-"+kind);let app;
  try{
    const nativeIO=nativeOnlyJob(role);
    const mark=async stage=>{r.progress??=[];r.progress.push({stage,utc:new Date().toISOString()});console.log("Stage:",role,stage);await flush();};
    if(nativeIO)await mark("launch-sole-native-game-process");
    app=await launch(kind,{...opts,watchExit:watchExits(report,role??"perf-"+number),
      nativeAccessibility:role==="interaction"||nativeIO,...(nativeIO?{nativeViewport:true}:{})},profile);
    if(nativeIO)await mark("attached-to-formal-game-window");
    await blockRemote(app);
    app.page.on("pageerror",e=>r.errors.push(clean(e)));app.page.on("crash",()=>r.errors.push("renderer crashed"));
    app.page.on("request",req=>{if(/^https?:/.test(req.url()))r.outsideNetworkRequests.push(new URL(req.url()).origin);});
    r.gpuMessages=[];app.page.on("console",m=>{if(r.gpuMessages.length<12&&/webgl|gl_context|THREE\.|ANGLE|shader|场景|资源/i.test(m.text()))r.gpuMessages.push(clean(m.text()));});
    if(nativeIO){
      // Native roles use their own scene with no outer benchmark or metrics emulation.
      // Record each step separately in case a system dialog stops responding.
      if(role==="model-persistence")await check("remember-models-windows-relaunch",()=>verifyModelPersistence(app,tmp,profile,mark));
      else if(role==="title-recovery")await check("protected-title-recovery",()=>verifyTitleRecovery(app,tmp,mark));
      else if(role==="native-files"){
        const saved=await check("native-json-roundtrip",()=>runNativeRole(app,tmp,role,mark));
        if(saved)await check("live-observation",()=>verifyLiveObservation(app,tmp,mark));
      }else await check("model-discovery-and-credential-isolation",()=>runNativeRole(app,tmp,role,mark));
      await mark("native-case-returned");
      assert.deepEqual(r.errors,[],"Uncaught renderer error or crash");assert.deepEqual(r.outsideNetworkRequests,[],"Offline player attempted outside HTTP");
      return;
    }
    try{r.startup=await openGame(app);}catch(e){if(!e.frameDiagnostic)throw e;
      r.firstFrameDiagnostic=e.frameDiagnostic;r.startup=e.startupPartial;r.startup3DError=clean(e);report.failures.push(kind+"-"+number+"-first-3d");return;}
    r.chromium=(await app.cdp.send("Browser.getVersion")).product;
    r.userAgent=await app.page.evaluate(()=>navigator.userAgent);
    const machine=await app.cdp.send("SystemInfo.getInfo").catch(()=>null);
    r.gpuDrivers=machine?.gpu?.devices?.map(d=>({vendor:d.vendorString,device:d.deviceString,vendorId:d.vendorId,deviceId:d.deviceId,driverVendor:d.driverVendor,driverVersion:d.driverVersion}))??null;
    if(wantsPerf){
      for(const rate of [1,120]){
        const fx=fixture(rate);
        await check(kind+"-"+number+"-"+rate+"x",async()=>{
          const result=await measure(app,opts,fx,secs,tmp);r.phases.push(result);
          if(plan.dpi)assertClientSample(result.conditions,rate);
          assert.ok(result.healthy,"Missing frames, hidden tab, context loss or world clock did not progress at requested rate");return {submissionFps:result.submissions.averageFps,gpuCompletionFps:result.gpuCompletions.averageFps};});
      }
    }
    if(role==="interaction"){
      await walkthrough(app,tmp,check);
      if(plan.dpi)await check("one-town-three-qualities",()=>verifyTownQuality(app,tmp));
    }
    if(role==="restart")await check("restart-isolated-profile",()=>verifyRestart(app,app.options,profile,tmp));
    if(role==="endurance")await check("packaged-120x-endurance",async()=>{
      const result=await measure(app,opts,fixture(120),soak,tmp);r.endurance=result;
      if(plan.dpi)assertClientSample(result.conditions,120);
      assert.ok(result.healthy,"Timed enclosure lost visibility/context or stopped progressing");
      return {submissionFps:result.submissions.averageFps,gpuCompletionFps:result.gpuCompletions.averageFps,duration:result.submissions.durationMs,isolatedProcessAndProfile:true};
    });
    assert.deepEqual(r.errors,[],"Uncaught renderer error or crash");assert.deepEqual(r.outsideNetworkRequests,[],"Offline player attempted outside HTTP");
  }catch(e){r.failure=clean(e);report.failures.push(kind+"-"+number+"-launch-or-play");}
  finally{
    if(nativeOnlyJob(role)&&app)r.progress.push({stage:"closing-sole-native-game-process",utc:new Date().toISOString()});
    if(app)r.exit=await app.close();
    await flush();
  }
}
try{
  assert.equal(process.platform,"win32","Execute on Windows with the packaged EXE");
  await access(opts.exe);assert.equal(basename(opts.exe),"少女计划.exe","Pass the game executable from the extracted ZIP");
  report.package={exeName:basename(opts.exe),exeSha256:await fileHash(opts.exe),asarSha256:await fileHash(join(dirname(opts.exe),"resources","app.asar")),
    manifestSha256:await fileHash(join(dirname(opts.exe),"resources","game-assets","manifest.json"))};
  if(opts.only==="cloud"||plan.dpi){
    const root=join(dirname(opts.exe),"resources","game-assets");
    report.assetParity=await checkClientAssets(root,JSON.parse(await readFile(join(root,"manifest.json"),"utf8")));
    assert.ok(report.assetParity.matching,"Desktop package differs from its required asset inventory or manifest");
  }
  if(perf)for(let i=1;i<=runs;i++){
    console.log("Launch",i,"electron");
    await run(i,true);
  }
  if(opts.only!=="perf"){
    await runFunctionalJobs(scopes,async role=>{
      if(role==="assets"){
        await check("missing-real-asset-retry",()=>missingAsset({...opts,watchExit:watchExits(report,"missing-asset")}));
        await check("webgl-unavailable",()=>noWebGL({...opts,watchExit:watchExits(report,"no-webgl")},tmp));
      }
      else await run(role,false,role);
    },(role,error)=>check("functional-"+role+"-unexpected",async()=>{throw error;}));
  }
  if(plan.dpi)await check("four-application-scales",async()=>{
    const dpi=await runDpi(["--exe",opts.exe,"--out",join(opts.out,"dpi"),"--graphics","hardware"]);
    assert.deepEqual(dpi.failures,[]);assert.equal(dpi.runs.length,4);
    return {mode:dpi.mode,report:"dpi/dpi-report.json"};
  });
}catch(e){report.failures.push(clean(e));}
finally{
  report.verdict=finishChecks(report);
  if(plan.dpi)report.acceptance.hardware=report.failures.length?"failed":full?"awaiting-human-review":"smoke-only";
  await flush();}
console.log(report.acceptance.lane,report.verdict,report.acceptance.hardware,join(opts.out,"report.json"));if(report.failures.length)process.exitCode=1;
