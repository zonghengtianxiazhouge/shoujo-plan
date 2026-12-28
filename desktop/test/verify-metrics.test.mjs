import {test} from "node:test";
import assert from "node:assert/strict";
import {assertClientSample,rendererProblem,frameMetrics,frames,processCpu,counterSummary} from "../verify/metrics.mjs";

test("frame tails are measured between complete intervals, not inferred from the average",()=>{
  const times=[10];
  for(const delta of [...Array(99).fill(10),200,100])times.push(times.at(-1)+delta);
  const r=frameMetrics({submissions:times,completions:times.slice(2)},0,1600);
  const {submissions:s,gpuCompletions:g}=r;
  assert.equal(s.averageFps,63.75);assert.equal(g.averageFps,62.5);
  assert.equal(s.intervalCount,101);assert.equal(s.onePercentLowFps,6.667);
  assert.equal(s.maxInteriorMs,200);assert.equal(s.worstGapIncludingEdgesMs,300);
  assert.equal(s.shortTail,false);assert.equal(g.shortTail,true);
  assert.equal(s.gapsOver100Ms,1);
  assert.equal(frames([],0,500).worstGapIncludingEdgesMs,500);
  assert.equal(frames([200],0,500).onePercentLowFps,null);
  for(const times of [[100,90],[0,501],[-1],[NaN]])assert.throws(()=>frames(times,0,500));
  assert.throws(()=>frameMetrics({submissions:[1],completions:[2,3]},0,4));
});
test("a counter absent during process churn is unavailable rather than zero",()=>{
  const samples=[{},...([null,0,2,Infinity,undefined].map(load=>({load})))];
  assert.deepEqual(counterSummary(samples,"load"),{samples:2,median:1,peak:2});
  assert.deepEqual(counterSummary(samples,"other"),{samples:0,unsupported:true});
  const start=[{id:1,cpuTime:1},{id:2,cpuTime:100}],end=[{id:1,cpuTime:2},{id:3,cpuTime:60}];
  assert.deepEqual(processCpu(start,end,1000,4),{coreEquivalents:1,machinePercent:25,stablePidCount:1,startedPids:1,endedPids:1});
  for(const before of [null,[],[{id:4,cpuTime:0}]])assert.equal(processCpu(before,end,1000,4),null);
});
test("hardware timing needs physical acceleration and the exact town rendering workload",()=>{
  const base={renderer:"ANGLE (NVIDIA, RTX Direct3D11)",scene:{model:"town",frameRate:"standard"},
    canvas:[1280,720],viewport:[1280,720],visibility:"visible",quality:"high",dpr:1,rate:120};
  assertClientSample(base,120);
  for(const [reason,names] of [
    ["unknown-gpu",[null,"","unknown","ANGLE","WebKit WebGL"]],
    ["missing-hardware-gpu",["Google SwiftShader","ANGLE (Microsoft Basic Render Driver)","WARP","llvmpipe"]]
  ])for(const renderer of names){
    assert.equal(rendererProblem(renderer),reason);
    assert.throws(()=>assertClientSample({...base,renderer},120));
  }
  for(const diff of [{dpr:1.5},{visibility:"hidden"},{rate:1},{quality:"ultra"},{canvas:[920,518]},{viewport:[1260,720]},
    {scene:{...base.scene,frameRate:"display"}},{scene:{...base.scene,model:"test"}}])
    assert.throws(()=>assertClientSample({...base,...diff},120));
});
