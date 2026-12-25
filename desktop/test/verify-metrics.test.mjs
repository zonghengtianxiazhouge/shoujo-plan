import {test} from "node:test";
import assert from "node:assert/strict";
import {tmpdir} from "node:os";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {rendererProblem,frames,originChecks,processCpu,counterSummary} from "../verify/metrics.mjs";
import {compareEmbedded} from "../verify/assets.mjs";
import {fixture} from "../verify/game.mjs";
import {readManualSave} from "../../src/storage/schemas.ts";
test("real frame throughput includes edge stalls; 1% low averages worst ceil(N*.01) complete intervals",()=>{
  const ts=Array.from({length:102},(_,i)=>10+i*10);ts[100]+=90;ts[101]+=280;
  const r=frames(ts,0,1600);assert.equal(r.averageFps,63.75);assert.equal(r.onePercentLowFps,6.667);
  assert.equal(r.maxInteriorMs,200);assert.equal(r.worstGapIncludingEdgesMs,300);assert.equal(r.shortTail,false);
  assert.equal(frames([],0,500).worstGapIncludingEdgesMs,500);assert.equal(frames([200],0,500).onePercentLowFps,null);
  assert.throws(()=>frames([500,501],0,500));
});
test("absent counters, mismatch and software rendering never silently count as zero/a comparable hardware result",()=>{
  assert.deepEqual(counterSummary([{x:0},{x:2},{x:null}],"x"),{samples:2,median:1,peak:2});
  assert.equal(counterSummary([],"x").unsupported,true);
  const valid={fixtureSha256:"a",rate:120,viewport:[1280,720],canvas:[1100,500],dpr:1,quality:"high",renderer:"x",scene:{place:"classroom"},reducedMotion:false,visibility:"visible"};
  assert.deepEqual(originChecks(valid,valid),[]);assert.deepEqual(originChecks(valid,{...valid,quality:"low"}),["quality"]);
  assert.ok(originChecks(valid,{...valid,renderer:"Google SwiftShader"}).includes("missing-hardware-gpu"));
  const sw={...valid,renderer:"Google SwiftShader"};assert.deepEqual(originChecks(sw,sw,{allowSoftware:true}),[]);assert.deepEqual(originChecks(sw,valid,{allowSoftware:true}),["renderer"]);
  assert.equal(processCpu([{id:1,cpuTime:1}],[{id:1,cpuTime:2},{id:2,cpuTime:3}],1000,4).machinePercent,25);
  assert.equal(processCpu(null,[],1000,4),null);
});
test("both editions use the same paused formal fixture including time, random state, and school scene",()=>{
  const a=fixture(1),b=fixture(1),fast=fixture(120);
  assert.equal(a.sha256,b.sha256);assert.deepEqual(readManualSave(a.data).world,readManualSave(fast.data).world);
  assert.ok(readManualSave(a.data).clock.paused);assert.equal(readManualSave(fast.data).clock.onlineRateUnits,120000);
});
test("embedded file parity refuses silent, missing, duplicate, extra and changed model data",async()=>{
  const tmp=await mkdtemp(join(tmpdir(),"g0-assets-"));const p=join(tmp,"example.html");
  try{
    const m={files:{"life3d/mio.glb":{size:3,sha256:createHash("sha256").update("abc").digest("hex")}}};
    const tag=(n,b)=>'<script type="application/octet-stream" id="life3d:'+n+'">'+Buffer.from(b).toString("base64")+'</script>';
    for(const [s,pass] of [[tag("mio.glb","abc"),true],[tag("mio.glb","axc"),false],["",false],[tag("mio.glb","abc")+tag("mio.glb","abc"),false],[tag("mio.glb","abc")+tag("other","x"),false]]){
      await writeFile(p,s);assert.equal((await compareEmbedded(p,m)).matching,pass);
    }
  }finally{await rm(tmp,{recursive:true,force:true});}
});

test("an actual renderer is required even for a standalone hardware first frame",()=>{
  for(const name of [null,"","unknown","WebKit WebGL"])assert.equal(rendererProblem(name),"unknown-gpu");
  for(const name of ["Google SwiftShader","ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)","WARP","llvmpipe"])
    assert.equal(rendererProblem(name),"missing-hardware-gpu");
  assert.equal(rendererProblem("ANGLE (NVIDIA, NVIDIA GeForce RTX 5080 Laptop GPU Direct3D11)"),null);
});
