import { chooseQuality, toggleFullscreen } from "./camera-controls.mjs";
import {startTown} from "../frontend-browser.mjs";
import assert from "node:assert/strict";
import { cpus,totalmem } from "node:os";
import {execFileSync} from "node:child_process";
import { main,previewPose } from "../../src/life3d/preview.ts";
import {browserRun,studio,wait,report} from "./harness.mjs";

const duration=Number(process.env.SAMPLE_MS||8000);
const ids=process.argv.slice(2);
const timing=(page)=>page.evaluate(async duration=>{
  const canvas=document.querySelector("canvas");
  const gl=canvas.getContext("webgl2"),ext=gl.getExtension("WEBGL_debug_renderer_info");
  const series=[];
  const elapsed=await new Promise(resolve=>{
    const start=performance.now();
    let last=0;
    function log(){
      const now=performance.now();
      if(now-start<850)return;
      if(last)series.push(now-last);
      last=now;
      if(now-start>duration+850){
        canvas.removeEventListener("life-frame",log);
        resolve(series.reduce((a,b)=>a+b,0));
      }
    }
    canvas.addEventListener("life-frame",log);
  });
  series.sort((a,b)=>a-b);
  const q=p=>+series[Math.floor((series.length-1)*p)].toFixed(2);
  const {place,action,clip,peers,drawCalls,triangles,files,textures,geometries}=window.current;
  return {place,action,clip,peers,drawCalls,triangles,files,textures,geometries,
    gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):"unknown",
    width:canvas.width,height:canvas.height,frames:series.length,duration:Math.round(elapsed),
    fps:+(series.length*1000/elapsed).toFixed(2),p50:q(.5),p95:q(.95),p99:q(.99),
    over25:series.filter(t=>t>25).length,
    glbMs:+canvas.dataset.loadMs,model:JSON.parse(canvas.dataset.inventory),
    actor:JSON.parse(canvas.dataset.actorInventory),
  };
},duration);

await browserRun(async(page,base,context)=>{
  const client=await context.newCDPSession(page);
  const system=await context.browser().newBrowserCDPSession();
  const rows=[];
  await client.send("Network.enable");
  await client.send("Network.setCacheDisabled",{cacheDisabled:true});
  await page.goto(base+"life.html?meter");
  await startTown(page);
  await wait(page,{clip:"write"});
  const firstFrame=await page.evaluate(()=>window.firstMs);
  await toggleFullscreen(page);
  const measure=async label=>{
    const row=await timing(page);
    row.label=label;
    row.heap=await client.send("Runtime.getHeapUsage");
    if(process.platform==="win32"){
      const {processInfo}=await system.send("SystemInfo.getProcessInfo");
      const pids=processInfo.map(p=>p.id).filter(Number.isInteger);
      row.workingSet=Number(execFileSync("powershell.exe",["-NoProfile","-Command",
        "(Get-Process -Id "+pids.join(",")+" -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum"],{encoding:"utf8"}));
    }
    rows.push(row);
    console.log(label,row.place,row.width,row.height,row.fps,row.p95,row.glbMs);
    return row;
  };
  const hi=await measure("game-high");
  assert.deepEqual([hi.width,hi.height],[1920,1080]);
  await chooseQuality(page,"low");
  await measure("game-low");
  await page.goto(base+"studio.html?meter&single");
  await wait(page,{clip:"write"});
  await page.addStyleTag({content:"header,footer,#info{display:none}"});
  for(const id of ids.length?ids:Object.keys(main)){
    await studio(page,id,main[id],previewPose(id,main[id]),id==="river"?18:9);
    await measure("studio-high");
  }
  await report(ids.length?"perf-subset":"perf",{firstFrame,rows,cpu:cpus()[0].model,ram:totalmem(),browser:context.browser().version()});
},{width:1920,height:1080});
