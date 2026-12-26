import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {scratch} from "../storage.mjs";
import {access,mkdir,readFile,unlink} from "node:fs/promises";
import {resolve,join} from "node:path";
import {pathToFileURL,fileURLToPath} from "node:url";
import {setTimeout as sleep} from "node:timers/promises";
import {chromium} from "playwright-core";

export const helper=name=>fileURLToPath(new URL(name,import.meta.url));
export async function edge() {
  const candidates=[process.env.BROWSER_EXECUTABLE,...["ProgramFiles(x86)","ProgramFiles","LOCALAPPDATA"].filter(k=>process.env[k])
    .map(k=>join(process.env[k],"Microsoft","Edge","Application","msedge.exe"))].filter(Boolean);
  for(const p of candidates){try{await access(p);return p;}catch{}}
  throw Error("Edge not found. Pass --browser C:\\...\\chrome.exe");
}
// Timeout must settle even if a blocked COM/UI Automation surrogate inherited a
// pipe and Windows never emits the helper's 'close'. Accept only OUR spawned ChildProcess.
export function boundedChild(child,timeout,label){
  return new Promise((resolve,reject)=>{
    let done=false,out="",err="";
    child.stdout?.setEncoding("utf8").on("data",chunk=>{out=(out+chunk).slice(-8_000_000);});
    child.stderr?.setEncoding("utf8").on("data",chunk=>{err=(err+chunk).slice(-1500);});
    function release(){child.stdin?.destroy();child.stdout?.destroy();child.stderr?.destroy();child.unref?.();}
    function finish(error,value){if(done)return;done=true;clearTimeout(timer);release();if(error)reject(error);else resolve(value);}
    const timer=setTimeout(()=>{
      if(done)return;
      // A retained foreign pipe must not outlive our deadline. Never kill a name,
      // process collection or borrowed numeric PID here; ChildProcess owns its handle.
      try{if(child.exitCode==null&&child.signalCode==null)child.kill();}catch{}
      const e=Error(label+" reached its "+timeout+"ms deadline");e.timedOut=true;finish(e);
    },timeout);
    child.once("error",e=>finish(e));
    child.once("close",(code,signal)=>finish(null,{code,signal,out,err}));
  });
}
// One interactive window walk, one PowerShell/Add-Type startup. Each request
// still has its own deadline, including startup for the first one. Never replay
// a timed-out key or let a late reply satisfy a subsequent observation.
export function windowModeHelper(start=spawn){
  let child,owner,hwnd,pending,failure,err="";
  function stop(error){
    if(failure)return;
    failure=error;
    pending?.reject(error);
    if(!child)return;
    try{if(child.exitCode==null&&child.signalCode==null)child.kill();}catch{}
    child.stdin.destroy();child.stdout.destroy();child.stderr.destroy();child.unref();
  }
  async function run(file,[pid,op],timeout){
    if(failure)throw failure;
    if(pending||file!=="window-modes.ps1"||(child&&pid!==owner))throw Error("Invalid window helper request");
    const deadline=performance.now()+timeout;
    if(!child){
      owner=pid;
      child=start("powershell.exe",["-NoProfile","-NonInteractive","-File",helper(file),String(pid),"session"],{windowsHide:true});
      child.stderr.setEncoding("utf8").on("data",s=>{err=(err+s).slice(-450);});
      child.once("error",stop);child.stdin.on("error",stop);
      child.once("close",code=>{
        if(pending||!child.stdin.writableEnded)stop(Error("Windows window helper stopped: "+(err||code)));
      });
      createInterface({input:child.stdout,crlfDelay:Infinity}).on("error",stop).on("line",line=>{
        if(!pending)return stop(Error("Unexpected window helper reply"));
        pending.resolve(line);
      });
    }
    const expire=()=>stop(Object.assign(Error("Windows "+file+" reached its "+timeout+"ms deadline"),{timedOut:true}));
    const timer=setTimeout(expire,Math.max(0,deadline-performance.now()));
    try{
      const line=await new Promise((resolve,reject)=>{
        pending={resolve,reject};
        child.stdin.write(op+"\n");
      });
      if(performance.now()>=deadline){expire();throw failure;}
      const state=JSON.parse(line);
      hwnd??=state.hwnd;
      if(state.operation!==op||state.ownerPid!==owner||!hwnd||state.hwnd!==hwnd||state.helperPid!==child.pid||
        typeof state.matched!=="boolean"||state.keyPosted!==op.startsWith("key-"))throw Error("Wrong window helper response");
      return line;
    }catch(e){stop(e);throw e;}
    finally{clearTimeout(timer);pending=null;}
  }
  run.close=()=>{if(!failure)child?.stdin.end();};
  return run;
}
export async function ps(file,args,timeout=30_000){
  // dialog.ps1 still requires a direct shoujo-g0-* child of GetTempPath().
  // Scope that temp root to the helper, not Windows or the player's client.
  const env=file==="dialog.ps1"?{...process.env,TMP:scratch,TEMP:scratch}:process.env;
  const cp=spawn("powershell.exe",["-NoProfile","-NonInteractive","-File",helper(file),...args.map(String)],{stdio:["ignore","pipe","pipe"],windowsHide:true,env});
  const {code,signal,out,err}=await boundedChild(cp,timeout,"Windows "+file);
  if(code!==0||signal){
    const marker=out.split(/\r?\n/).find(x=>x.startsWith("G0-DIAG:"));
    const error=Error("Windows helper failed: "+(marker?"verified native dialog action unavailable":err.slice(-450)||"code "+code+", signal "+signal));
    if(marker)try{error.nativeDiagnostic=JSON.parse(marker.slice(8));}catch{}
    throw error;
  }
  return out.trim();
}
// Only the explicit WebGL failure case disables rendering. Normal functional
// checks, recovery and asset repair must be able to draw the town.
export function graphicsArgs({graphics="hardware",noWebGL=false,only,pacing}){
  if(noWebGL)return ["--disable-gpu","--disable-software-rasterizer"];
  if(graphics==="hardware"){
    const args=["--use-angle=d3d11"];
    // Never change the shipping client or the comparable acceptance runs.
    if(only==="perf"&&pacing==="uncapped")args.push("--disable-frame-rate-limit","--disable-gpu-vsync");
    return args;
  }
  if(!["software","swiftshader"].includes(graphics))throw Error("Unknown graphics mode");
  if(graphics==="swiftshader"&&!(process.env.GITHUB_ACTIONS==="true"&&process.env.RUNNER_ENVIRONMENT==="github-hosted"&&process.env.RUNNER_OS==="Windows"))throw Error("SwiftShader fallback is limited to disposable Windows QA");
  return ["--use-gl=angle","--use-angle="+(graphics==="software"?"d3d11-warp":"swiftshader"),"--disable-features=CalculateNativeWinOcclusion","--disable-backgrounding-occluded-windows"];
}

// The benchmark keeps a fixed CSS viewport and DPR even in a much smaller
// desktop window. Fit the compositor preview, not the game's drawing buffer.
// The top-level 'scale' option would also scale the trusted mouse coordinates.
export function previewMetrics(width,height,clientWidth,clientHeight){
  const scale=Math.min(clientWidth/width,clientHeight/height);
  return {width,height,deviceScaleFactor:1,mobile:false,viewport:{x:0,y:0,width,height,scale}};
}
async function fitPreview(page,session,{width,height}){
  // The menu occupies part of the client area only after the first layout.
  await page.waitForLoadState("domcontentloaded");
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const [w,h,dx,dy]=await page.evaluate(()=>[innerWidth,innerHeight,outerWidth-innerWidth,outerHeight-innerHeight]);
  const fit=(x,y)=>session.send("Emulation.setDeviceMetricsOverride",previewMetrics(width,height,x,y));
  await fit(w,h);
  // A fixed emulated viewport suppresses DOM resize events. Only the native
  // bounds change. Stop tracking them with this isolated launch.
  let lastW=w,lastH=h,busy=false;
  const timer=setInterval(async()=>{
    if(busy||page.isClosed())return;
    busy=true;
    try{
      // During a reload the execution context can disappear between samples.
      const [x,y]=await page.evaluate(([dx,dy])=>[outerWidth-dx,outerHeight-dy],[dx,dy]).catch(()=>[0,0]);
      if(x>0&&y>0&&(x!==lastW||y!==lastH)){await fit(x,y);lastW=x;lastH=y;}
    }catch(error){if(!page.isClosed())console.warn("Preview resize failed:",error.message);}
    finally{busy=false;}
  },250);
  timer.unref();
  return ()=>clearInterval(timer);
}
export async function launch(kind,opts,profile){
  await mkdir(profile,{recursive:true});
  // Only our mkdtemp-owned profile: a clean relaunch must never attach to its previous endpoint.
  await unlink(join(profile,"DevToolsActivePort")).catch(e=>{if(e.code!=="ENOENT")throw e;});
  const args=["--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--user-data-dir="+profile,
    "--no-first-run","--no-default-browser-check","--disable-background-networking"];
  // DPI-only QA may exercise the real responsive window, never change the OS display.
  const scale=opts.scaleOverride??1;if(scale!=="native"){if(![1,1.25,1.5,2].includes(scale))throw Error("Unsupported QA DPI scale");args.push("--force-device-scale-factor="+scale);}
  args.push(...graphicsArgs(opts));
  if(opts.nativeAccessibility)args.push("--force-renderer-accessibility");
  if(kind==="html")args.push(pathToFileURL(resolve(opts.html)).href+"?meter");
  const spawnAt=Date.now(),startMono=performance.now();
  const cp=spawn(kind==="html"?opts.browser:opts.exe,args,{stdio:["ignore","ignore","pipe"],windowsHide:false});
  let earlyError,endpoint;
  cp.once("error",e=>earlyError=e);
  cp.stderr.setEncoding("utf8");let tail="";
  cp.stderr.on("data",s=>{tail=(tail+s).slice(-1600);endpoint??=tail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];});
  let browser,stopPreview,closed=false;
  const close=async()=>{
    if(closed)return;closed=true;
    stopPreview?.();
    if(browser?.isConnected())try{await Promise.race([(async()=>{const cdp=await browser.newBrowserCDPSession();await cdp.send("Browser.close");})(),sleep(2500)]);}catch{}
    const waitUntil=Date.now()+4000;while(cp.pid&&cp.exitCode===null&&cp.signalCode===null&&Date.now()<waitUntil)await sleep(100);
    const forced=Boolean(cp.pid&&cp.exitCode===null&&cp.signalCode===null);
    let treeKill=null;
    if(forced){
      // cp is this launch closure's original child, still not observed exited.
      const killer=spawn("taskkill",["/PID",String(cp.pid),"/T","/F"],{stdio:"ignore",windowsHide:true});
      try{const {code,signal}=await boundedChild(killer,6_000,"Owned game tree cleanup");treeKill={code,signal};}
      catch(e){treeKill={timedOut:e.timedOut===true,unverified:true};try{cp.kill();}catch{}}
    }
    if(browser?.isConnected())await Promise.race([browser.close().catch(()=>{}),sleep(2500)]);
    if(forced){cp.stderr?.destroy();cp.unref?.();}
    return {forced,...(treeKill?{treeKill}:{})};
  };
  try{
    while(!endpoint){
      if(earlyError)throw earlyError;
      if(cp.exitCode!==null||cp.signalCode!==null)throw Error("Packaged/HTML process exited before CDP attachment");
      if(Date.now()-spawnAt>60_000)throw Error("Isolated profile did not expose a local CDP port");
      try{const [p,url]=(await readFile(join(profile,"DevToolsActivePort"),"utf8")).trim().split(/\r?\n/);
        if(/^\d+$/.test(p)&&/^\/devtools\/browser\/[\da-f-]+$/i.test(url))endpoint="ws://127.0.0.1:"+p+url;
      }catch{}if(!endpoint)await sleep(50);
    }
    browser=await chromium.connectOverCDP(endpoint,{timeout:30_000});
    let page;
    const end=Date.now()+90_000;
    const isTarget=p=>kind==="html"?p.url().split("?")[0]===pathToFileURL(resolve(opts.html)).href:/^shoujo:\/\/game\/index\.html(?:[?#]|$)/.test(p.url());
    while(!page&&Date.now()<end){
      page=browser.contexts().flatMap(c=>c.pages()).find(isTarget);
      if(!page)await sleep(50);
    }
    if(!page)throw Error("Formal game document not found in the launched process");
    const context=page.context();page.setDefaultTimeout(25_000);
    await page.bringToFront(); const session=await context.newCDPSession(page);
    if(!opts.nativeViewport)stopPreview=await fitPreview(page,session,opts);
    await session.send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"no-preference"}]});
    const cdp=await browser.newBrowserCDPSession();
    return {kind,cp,page,context,session,cdp,spawnAt,startMono,close,options:opts};
  }catch(e){await close();throw e;}
}
export const processInfo=async cdp=>(await cdp.send("SystemInfo.getProcessInfo").catch(()=>({processInfo:null}))).processInfo;
export function sampleWindows(ids,seconds){
  if(!ids?.length)return Promise.resolve({samples:[],error:"CDP process inventory unavailable"});
  return ps("counters.ps1",[ids.map(x=>x.id).join(","),seconds],seconds*1000+20_000)
    .then(s=>({samples:s.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line))}), e=>({samples:[],error:e.message}));
}
export function requireCleanExit(e) {
  const n=e?.native?.exitCode;
  if(!e?.native?.exited || !e?.native?.closeDelivered || !Number.isInteger(n) || n!==0 || !Number.isInteger(e.nodeExitCode) || e.nodeExitCode!==0 || e.nodeSignal!==null){
    const error=Error("Normal exit is not verified: game/Win32="+(Number.isInteger(n)?n+" ("+e.native.hex+")":"unavailable")+", Node "+(e.wrapper?"wrapper":"game")+"="+String(e?.nodeExitCode)+", signal="+String(e?.nodeSignal)+(e.probeError?", "+e.probeError:""));
    error.exitEvidence=e;throw error;
  }
  return e;
}
export async function normalExit(app,owner=app.cp.pid) {
  const e={native:null,nodeExitCode:null,nodeSignal:null,wrapper:owner!==app.cp.pid};
  try{e.native=JSON.parse(await ps("close-window.ps1",[owner],31_000));}
  catch(error){e.probeError=error.message;}
  const end=Date.now()+(e.native?.exited?22_000:1500);
  while(app.cp.exitCode===null&&app.cp.signalCode===null&&Date.now()<end)await sleep(100);
  e.nodeExitCode=app.cp.exitCode;e.nodeSignal=app.cp.signalCode;
  return e; // caller records evidence before applying the strict assertion.
}
