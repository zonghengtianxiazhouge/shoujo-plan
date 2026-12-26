// Isolated QA branch only. Observe the existing controls; never call any game
// method, alter the clock, change the render loop, or accept a stalled helper.
import {writeFileSync} from "node:fs";

const path=process.env.G0_CASE_TRACE;
const rows=[];
export function note(phase,data={}){
  if(path)rows.push({at:Date.now(),phase,...data});
}
if(path)process.once("exit",()=>writeFileSync(path,JSON.stringify(rows,null,1)+"\n",{flag:"wx"}));

// Only timing and numeric state. Do not retain URLs, entered text, CDP payloads,
// profile names or network events. Keep observers off the native input path.
function observePage(){
  if(location.protocol!=="shoujo:")return;
  const emit=(kind,fields={})=>console.debug("G0-TIME "+JSON.stringify({
    kind,wall:Math.round(performance.timeOrigin+performance.now()),...fields
  }));
  let tick=performance.now(),last=tick;
  setInterval(()=>{
    const t=performance.now();
    if(t-tick>450)emit("gap",{ms:Math.round(t-tick)});
    tick=t;
  },200);
  document.addEventListener("life-frame",e=>{
    const t=performance.now(),f=e.detail;
    emit("submit",{dt:Math.round(t-last),paused:f.paused,calls:f.drawCalls,triangles:f.triangles});
    last=t;
  },true);
  for(const type of ["longtask","long-animation-frame"]){
    if(!PerformanceObserver.supportedEntryTypes.includes(type))continue;
    new PerformanceObserver(list=>{
      for(const e of list.getEntries())if(e.duration>200)emit(type,{
        since:Math.round(performance.timeOrigin+e.startTime),ms:Math.round(e.duration),
        scriptsMs:e.scripts?.map(s=>Math.round(s.duration)).slice(0,6)
      });
    }).observe({type});
  }
  for(const type of ["pointerdown","pointerup","click"])document.addEventListener(type,e=>{
    if(e.target.closest?.('nav button[data-page="settings"]'))emit(type,{
      trusted:e.isTrusted,queuedMs:Math.round(performance.now()-e.timeStamp)
    });
  },true);
  emit("page");
}

let instance=0;
export async function observeLaunch(page,session,cdp){
  if(!path)return;
  const client=++instance;
  note("attach",{client});
  page.on("console",msg=>{
    const t=msg.text();
    if(msg.type()==="debug"&&t.startsWith("G0-TIME ")&&t.length<480){
      try{note("renderer",{client,...JSON.parse(t.slice(8))});}catch{}
    }
  });
  await page.addInitScript(observePage);
  await page.evaluate(observePage);
  // Browser-process polling is independent of renderer input and the original
  // process/Win32 checks. No sampling beyond this spawned Electron instance.
  let busy=false;
  async function sample(){
    if(busy||page.isClosed())return;
    busy=true;
    try{
      const at=Date.now(),info=await cdp.send("SystemInfo.getProcessInfo").catch(()=>null);
      const cpu={};
      for(const p of info?.processInfo??[])cpu[p.type]=(cpu[p.type]??0)+Math.round(1000*p.cpuTime);
      const b=(await session.send("Browser.getWindowForTarget").catch(()=>null))?.bounds;
      note("browser",{client,elapsed:Date.now()-at,cpu,state:b?.windowState,w:b?.width,h:b?.height});
    }finally{busy=false;}
  }
  const timer=setInterval(sample,800);timer.unref();
  page.once("close",()=>{clearInterval(timer);note("closed",{client});});
}
