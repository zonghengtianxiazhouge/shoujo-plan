// Windows only. From the repository root after desktop:stage:
// node desktop/verify/trace.mjs --require-cuda
// For packaged builds use --exe ".../resources/TownLight.exe".
// Includes native pipe round trips, rasterization, GPU transfers and readback;
// excludes Electron and drawing. The first call also includes process creation.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {readFile} from "node:fs/promises";
import {join,dirname,resolve} from "node:path";
import {parseArgs} from "node:util";

const {values}=parseArgs({options:{exe:{type:"string"},"require-cuda":{type:"boolean"}}});
const exe=resolve(values.exe??"desktop/.stage/TownLight.exe");
const {sites}=JSON.parse(await readFile(join(dirname(exe),"game-assets/life3d/plan.json"),"utf8"));
const centers=Object.values(sites).map(([x,y,z])=>[4*Math.round(x/4),Math.round(y),4*Math.round(z/4)]);
assert.ok(centers.length>0);
const visits=[centers[0],...centers,...centers,...centers];
const bytes=1+64*64*16;
function run(args){
  return new Promise((resolve,reject)=>{
    const samples=[];
    let start=performance.now();
    const child=spawn(exe,args,{windowsHide:true,stdio:["pipe","pipe","inherit"],timeout:30000});
    const fail=e=>{child.kill();reject(e);};
    child.on("error",reject);
    child.stdin.on("error",fail);
    child.stdout.on("error",fail);
    child.once("close",code=>{
      if(code!==0||samples.length!==visits.length||offset)reject(Error("Incomplete town light run"));
      else resolve(samples);
    });
    let offset=0,packet=Buffer.alloc(bytes);
    function request(){
      const data=Buffer.alloc(12);
      visits[samples.length].forEach((v,i)=>data.writeInt32LE(v,4*i));
      if(samples.length)start=performance.now();
      child.stdin.write(data);
    }
    child.stdout.on("data",chunk=>{
      if(offset+chunk.length>bytes||samples.length>=visits.length)return fail(Error("Unexpected light data"));
      packet.set(chunk,offset);
      offset+=chunk.length;
      if(offset!==bytes)return;
      samples.push({ms:performance.now()-start,tag:packet[0],volume:packet.subarray(1)});
      offset=0;
      if(samples.length===visits.length)child.stdin.end();
      else{packet=Buffer.alloc(bytes);request();}
    });
    request();
  });
}
const round=n=>Math.round(n*1000)/1000;
function summary(samples){
  const times=samples.slice(1).map(s=>s.ms).sort((a,b)=>a-b);
  const percentile=p=>times[Math.ceil(times.length*p)-1];
  return {firstMs:round(samples[0].ms),p50Ms:round(percentile(.5)),p95Ms:round(percentile(.95))};
}
const cpu=await run(["--cpu"]),auto=await run([]);
const cuda=auto.every(s=>s.tag===2);
for(const [i,sample] of auto.entries()){
  assert.equal(cpu[i].tag,1);
  assert.ok(sample.tag===1||sample.tag===2);
  assert.ok(sample.volume.equals(cpu[i].volume),"CPU mismatch at "+visits[i].join(","));
  if(i>centers.length)assert.ok(sample.volume.equals(auto[i-centers.length].volume),"Repeated volume changed");
}
assert.ok(cpu.some(s=>s.volume.some(v=>v!==0)),"No blockers in any tested volume");
const a=summary(cpu),b=summary(auto);
console.log(JSON.stringify({sites:centers.length,warmSamples:visits.length-1,equalVolumes:auto.length,
  cpu:a,automatic:b,cudaVolumes:auto.filter(v=>v.tag===2).length,cudaSpeedupP50:cuda?round(a.p50Ms/b.p50Ms):null},null,2));
if(values["require-cuda"])assert.ok(cuda,"Automatic run did not use CUDA for every volume");
