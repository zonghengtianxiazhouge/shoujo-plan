import assert from "node:assert/strict";
export const median = v => { const a=v.slice().sort((x,y)=>x-y), i=a.length>>1;return a.length?(a.length%2?a[i]:(a[i-1]+a[i])/2):null; };
const mean = v => v.reduce((s,n)=>s+n,0)/v.length;
const round = n => Math.round(n*1000)/1000;
export function frames(ts, start, end) {
  assert.ok(Number.isFinite(start) && end>start);
  assert.ok(ts.every((v,i)=>Number.isFinite(v) && v>=start && v<=end && (!i||v>=ts[i-1])));
  const deltas=ts.slice(1).map((v,i)=>v-ts[i]);
  const sorted=deltas.toSorted((a,b)=>a-b);
  const at=p=>sorted.length?sorted[Math.ceil(p*sorted.length)-1]:null;
  const tail=sorted.slice(-Math.max(1,Math.ceil(sorted.length*.01)));
  return {count:ts.length, durationMs:round(end-start), averageFps:round(ts.length*1000/(end-start)),
    onePercentLowFps:tail.length&&mean(tail)>0?round(1000/mean(tail)):null,
    intervalCount:deltas.length,shortTail:deltas.length<100,p50Ms:at(.50),p95Ms:at(.95),p99Ms:at(.99),
    maxInteriorMs:sorted.at(-1)??null,worstGapIncludingEdgesMs:Math.max(ts[0]===undefined?end-start:ts[0]-start, end-(ts.at(-1)??start), sorted.at(-1)??0),
    gapsOver100Ms:deltas.filter(n=>n>100).length,intervalMs:deltas.map(round)};
}
// Timestamp the observed fence success, not the earlier submission. Neither
// series measures compositor presentation or display refresh.
export function frameMetrics({submissions,completions},start,end){
  assert.ok(completions.length<=submissions.length);
  return {submissions:frames(submissions,start,end),gpuCompletions:frames(completions,start,end)};
}
export function rendererProblem(renderer){
  if(!renderer?.trim()||/^(unknown|webgl|webkit webgl|angle)$/i.test(renderer.trim()))return "unknown-gpu";
  if(/swiftshader|llvmpipe|softpipe|basic render|software rasterizer|\bwarp\b/i.test(renderer))return "missing-hardware-gpu";
  return null;
}
export function assertClientSample(c,rate){
  assert.equal(rendererProblem(c.renderer),null,"Actual hardware WebGL renderer required");
  assert.equal(c.visibility,"visible");
  assert.equal(c.rate,rate);
  assert.deepEqual(c.viewport,[1280,720]);
  assert.deepEqual(c.canvas,[1280,720]);
  assert.equal(c.dpr,1);
  assert.equal(c.quality,"high");
  assert.equal(c.scene.model,"town");
  assert.equal(c.scene.frameRate,"standard");
}
export function originChecks(html,electron,{allowSoftware=false}={}){
  const differences=[];
  for(const field of ["fixtureSha256","rate","viewport","canvas","dpr","quality","renderer","scene","reducedMotion","visibility"]){
    if(html[field]===undefined||electron[field]===undefined || JSON.stringify(html[field])!==JSON.stringify(electron[field]))differences.push(field);
  }
  const problems=[html.renderer,electron.renderer].map(rendererProblem);
  if(problems.includes("unknown-gpu"))differences.push("unknown-gpu");
  else if(!allowSoftware&&problems.includes("missing-hardware-gpu"))differences.push("missing-hardware-gpu");
  return differences;
}
export function processCpu(before,after,wallMs,logical){
  if(!before||!after||wallMs<=0)return null;
  const map=new Map(before.map(p=>[p.id,p.cpuTime]));
  const common=after.filter(p=>map.has(p.id));
  if(!common.length)return null;
  const ms=common.reduce((t,p)=>t+Math.max(0,p.cpuTime-map.get(p.id))*1000,0);
  return {coreEquivalents:round(ms/wallMs),machinePercent:round(ms/wallMs*100/logical),
    stablePidCount:common.length,startedPids:after.length-common.length,endedPids:before.length-common.length};
}
export function counterSummary(samples,name) {
  const v=samples.map(x=>x[name]).filter(Number.isFinite);
  return v.length?{samples:v.length,median:median(v),peak:Math.max(...v)}:{samples:0,unsupported:true};
}
