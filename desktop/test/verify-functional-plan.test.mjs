import {test} from "node:test";
import assert from "node:assert/strict";
import {clientRun,acceptancePlan,functionalPlan,runFunctionalJobs,nativeOnlyJob} from "../verify/functional-plan.mjs";
import {graphicsArgs} from "../verify/process.mjs";

const native=["native-files","title-recovery","model","model-persistence"];
const smoke=["interaction",...native,"restart","assets"],long=[...smoke.slice(0,-1),"endurance","assets"];
function plan(opts){
  const {only,scope}=clientRun(opts),mode=opts.mode??"smoke";
  return acceptancePlan(only,mode,opts.graphics??"hardware",{...opts,"functional-scope":scope},mode==="full"?900:0);
}
for(const [label,options,lane,jobs,perf,dpi] of [
  ["default",{},"diagnostic",["interaction"],false,false],
  ["GPU smoke",{only:"gpu"},"hardware-smoke",["interaction"],true,true],
  ["GPU full",{mode:"full"},"hardware-full",["interaction","endurance"],true,true],
  ["cloud WARP",{only:"cloud",graphics:"software"},"cloud-functional",smoke,false,false],
  ["cloud SwiftShader",{only:"cloud",graphics:"swiftshader"},"cloud-functional",smoke,false,false],
  ["I/O",{only:"functional","functional-scope":"native-io"},"diagnostic",native,false,false],
  ["timings",{only:"perf",graphics:"software"},"diagnostic",[],true,false],
  ["mixed",{only:"both",mode:"full"},"diagnostic",long,true,false],
]){
  test("client invocation selects only its permitted jobs: "+label,()=>{
    assert.deepEqual(plan(options),{lane,jobs,perf,dpi});
    for(const name of jobs)assert.equal(nativeOnlyJob(name),native.includes(name));
  });
}
test("an isolated functional failure is recorded before the next profile starts",async()=>{
  assert.deepEqual(functionalPlan(),smoke);
  assert.deepEqual(functionalPlan("all",900),long);
  for(const item of long){
    assert.deepEqual(functionalPlan(item,900),[item]);
    const log=[];
    await runFunctionalJobs(long,async role=>{
      log.push("start "+role);await Promise.resolve();
      if(role===item)throw Error(role);
      log.push("done "+role);
    },async(role,error)=>{assert.equal(role,error.message);log.push("failed "+role);});
    assert.deepEqual(log,long.flatMap(role=>["start "+role,(role===item?"failed ":"done ")+role]));
  }
  for(const args of [["endurance",0],["typo",900],["all",-5],["native-io",1.5]])assert.throws(()=>functionalPlan(...args));
});
test("diagnostic settings cannot weaken a named acceptance preset",()=>{
  for(const only of ["cloud","gpu"])
    for(const field of ["seconds","pairs","soak-seconds","quality","pacing","width","height","functional-scope"])
      assert.throws(()=>plan({only,[field]:"1"}),/presets/);
  assert.throws(()=>plan({only:"cloud",mode:"full"}),/Cloud/);
  for(const graphics of ["swiftshader","software"])assert.throws(()=>plan({only:"gpu",graphics}),/hardware/);
  assert.throws(()=>plan({only:"perf",pacing:"other"}),/pacing/);
});
test("only the WebGL fault removes both renderers, and only a hardware diagnostic removes vsync",()=>{
  const hardware=["--use-angle=d3d11"];
  for(const pacing of ["display","uncapped"]){
    const opts={only:"perf",pacing};
    assert.equal(plan(opts).lane,"diagnostic");
    assert.throws(()=>plan({...opts,graphics:"software"}),/hardware/);
    assert.deepEqual(graphicsArgs(opts),pacing==="display"?hardware:[...hardware,"--disable-frame-rate-limit","--disable-gpu-vsync"]);
    assert.deepEqual(graphicsArgs({...opts,only:"gpu"}),hardware);
    assert.deepEqual(graphicsArgs({...opts,noWebGL:true}),["--disable-gpu","--disable-software-rasterizer"]);
  }
  assert.ok(graphicsArgs({graphics:"software"}).includes("--use-angle=d3d11-warp"));
  assert.throws(()=>graphicsArgs({graphics:"text"}),/Unknown graphics/);
});
