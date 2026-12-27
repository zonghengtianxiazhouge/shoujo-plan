import test from "node:test";
import assert from "node:assert/strict";
import {assertClientSample} from "../verify/metrics.mjs";
import {clientRun,acceptancePlan,functionalPlan,runFunctionalJobs,nativeOnlyJob} from "../verify/functional-plan.mjs";
import {graphicsArgs} from "../verify/process.mjs";
import {windowTransitions} from "../verify/native-ui.mjs";
test("one client by default; neither acceptance lane opens an external browser",()=>{
  assert.deepEqual(clientRun({}),{only:"functional",scope:"interaction",compare:false});
  for(const only of ["gpu","cloud","perf","functional","both"])assert.equal(clientRun({only}).compare,false);
  for(const only of ["gpu","cloud"])assert.throws(()=>clientRun({only,html:"old.html"}));
  const sample={rate:120,dpr:1,viewport:[1280,720],canvas:[1280,720],quality:"high",visibility:"visible",
    renderer:"ANGLE (NVIDIA)",scene:{model:"town",frameRate:"standard"}};
  assertClientSample(sample,120);
  for(const change of [{rate:1},{viewport:[1262,720]},{canvas:[921,518]},{visibility:"hidden"},{renderer:"SwiftShader"}])
    assert.throws(()=>assertClientSample({...sample,...change},120));
});
test("a full soak never shares the restart job; smoke omits only the soak",()=>{
  assert.deepEqual(functionalPlan("all",900),["interaction","native-files","title-recovery","model","model-persistence","restart","endurance","assets"]);
  assert.deepEqual(functionalPlan("all",0),["interaction","native-files","title-recovery","model","model-persistence","restart","assets"]);
  assert.deepEqual(functionalPlan("restart",900),["restart"]);
  assert.throws(()=>functionalPlan("endurance",0),/duration|soak/);
  assert.throws(()=>functionalPlan("typo",900),/Unknown/);
});
test("a failed check cannot suppress remaining independent functional launches",async()=>{
  const names=functionalPlan("all",900);
  for(const broken of names){const entered=[],failed=[];
    await runFunctionalJobs(names,async n=>{entered.push(n);if(n===broken)throw Error(n);},async(n,e)=>{assert.equal(e.message,n);failed.push(n);});
    assert.deepEqual(entered,names);assert.deepEqual(failed,[broken]);
  }
});
test("native-io opens distinct sequential top-level profiles and never starts the outer 3D interaction job",async()=>{
 const io=functionalPlan("native-io",900);
 assert.deepEqual(io,["native-files","title-recovery","model","model-persistence"]);assert.ok(io.every(nativeOnlyJob));assert.ok(!nativeOnlyJob("interaction"));
 assert.deepEqual(functionalPlan("title-recovery"),["title-recovery"]);
 assert.deepEqual(functionalPlan("native-files"),["native-files"]);assert.deepEqual(functionalPlan("model"),["model"]);
 for(const f of io)assert.equal(functionalPlan().filter(s=>s===f).length,1);
 let active=0;const ran=[];await runFunctionalJobs(io,async n=>{assert.equal(active,0);active++;ran.push(n);await Promise.resolve();active--;},e=>{throw Error(e);});assert.deepEqual(ran,io);
});
test("window-transition helper reports the failed operation once, without treating timeout as success",async()=>{
  const calls=[];
  const app={cp:{pid:123},page:{keyboard:{press:async key=>calls.push(key)},bringToFront:async()=>calls.push("focus")}};
  const timeout=Object.assign(Error("window helper deadline"),{timedOut:true});
  await assert.rejects(windowTransitions(app,async(file,args,budget)=>{
    calls.push(args[1]);assert.equal(file,"window-modes.ps1");assert.equal(args[0],123);assert.equal(budget,16_000);
    throw timeout;
  }),error=>error===timeout&&error.nativeDiagnostic.operation==="normalize:window"&&
    error.nativeDiagnostic.helperTimedOut&&Number.isFinite(error.nativeDiagnostic.operationElapsedMs));
  assert.deepEqual(calls,["window"]);
  assert.deepEqual(timeout.nativeDiagnostic.checks,{});
});

test("window transitions still require actual helper states after maximize, F11 and Escape",async()=>{
  const calls=[];
  const app={cp:{pid:123},page:{keyboard:{press:async key=>calls.push(key)},bringToFront:async()=>calls.push("focus")}};
  const passed=await windowTransitions(app,async(_file,args)=>{calls.push(args[1]);return '{"matched":true}';});
  assert.deepEqual(calls,["window","max","window","focus","F11","wait-full","Escape","wait-window"]);
  assert.deepEqual(Object.keys(passed.checks),["normal","maximized","restored","fullscreen","exited"]);
});

test("failed Escape retains both real attempts and cleanup cannot turn it into a pass",async()=>{
  const app={cp:{pid:123},page:{keyboard:{press:async()=>{}},bringToFront:async()=>{}}};
  const calls=[];
  const run=async(_file,[,op],budget)=>{
    assert.equal(budget,16_000);calls.push(op);
    const stuck=op==="wait-window"||op==="key-exit";
    return JSON.stringify({matched:!stuck,fullscreen:stuck||op==="wait-full",keyPosted:op==="key-exit"});
  };
  run.close=()=>calls.push("close");
  await assert.rejects(windowTransitions(app,run),error=>{
    assert.match(error.message,/Escape did not restore/);
    const {attempts,operation}=error.nativeDiagnostic;
    assert.equal(operation,"exit-key-fallback:key-exit");
    assert.deepEqual(attempts.slice(-2).map(a=>[a.operation,a.state.matched,a.state.keyPosted]),
      [["exit-fullscreen:wait-window",false,false],["exit-key-fallback:key-exit",false,true]]);
    return true;
  });
  assert.deepEqual(calls.slice(-4),["wait-window","key-exit","window","close"]);
});
test("cloud verifies rendered play, native I/O, reload and assets without a GPU verdict",()=>{
  const cloud=acceptancePlan("cloud","smoke","swiftshader",{},0);
  assert.deepEqual(acceptancePlan("cloud","smoke","software",{},0),cloud);
  assert.deepEqual(cloud,{lane:"cloud-functional",jobs:["interaction","native-files","title-recovery","model","model-persistence","restart","assets"],
    perf:false,dpi:false});
  assert.throws(()=>acceptancePlan("cloud","full","swiftshader",{},900),/Cloud/);
  assert.throws(()=>acceptancePlan("cloud","smoke","software",{"functional-scope":"restart"},0),/scope/);
});
test("GPU acceptance keeps the complete frame, interaction, scale and endurance checks and rejects shortcuts",()=>{
  assert.deepEqual(acceptancePlan("gpu","full","hardware",{},900),{
    lane:"hardware-full",jobs:["interaction","endurance"],perf:true,dpi:true});
  const smoke=acceptancePlan("gpu","smoke","hardware",{},0);
  assert.deepEqual(smoke.jobs,["interaction"]);assert.equal(smoke.lane,"hardware-smoke");
  for(const graphics of ["swiftshader","software"])assert.throws(()=>acceptancePlan("gpu","full",graphics,{},900),/hardware/);
  for(const key of ["seconds","pairs","soak-seconds","quality","pacing","width","height","functional-scope"])
    assert.throws(()=>acceptancePlan("gpu","full","hardware",{[key]:"1"},900),/presets/);
  assert.equal(acceptancePlan("perf","full","software",{},0).lane,"diagnostic");
});

test("only the explicit no-WebGL fault disables both renderers; scene commands keep ANGLE",()=>{
  assert.deepEqual(graphicsArgs({noWebGL:true}),["--disable-gpu","--disable-software-rasterizer"]);
  assert.deepEqual(graphicsArgs({graphics:"hardware"}),["--use-angle=d3d11"]);
  assert.ok(graphicsArgs({graphics:"software"}).includes("--use-angle=d3d11-warp"));
  assert.throws(()=>graphicsArgs({graphics:"text"}),/Unknown graphics mode/);
});

test("display and unsynchronised throughput are diagnostics only",()=>{
  for(const pacing of ["display","uncapped"]){
    assert.equal(acceptancePlan("perf","smoke","hardware",{pacing},0).lane,"diagnostic");
    assert.throws(()=>acceptancePlan("perf","smoke","software",{pacing},0),/hardware/);
    assert.throws(()=>acceptancePlan("cloud","smoke","hardware",{pacing},0),/presets/);
    assert.deepEqual(graphicsArgs({only:"gpu",pacing}),["--use-angle=d3d11"]);
  }
  assert.throws(()=>acceptancePlan("perf","smoke","hardware",{pacing:"fake"},0),/pacing/);
  assert.deepEqual(graphicsArgs({only:"perf",pacing:"display"}),["--use-angle=d3d11"]);
  assert.deepEqual(graphicsArgs({only:"perf",pacing:"uncapped"}),["--use-angle=d3d11","--disable-frame-rate-limit","--disable-gpu-vsync"]);
});
