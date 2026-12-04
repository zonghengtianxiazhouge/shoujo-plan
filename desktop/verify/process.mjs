import {spawn} from "node:child_process";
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
export function ps(file,args,timeout=30_000){
  const cp=spawn("powershell.exe",["-NoProfile","-NonInteractive","-File",helper(file),...args.map(String)],{stdio:["ignore","pipe","pipe"],windowsHide:true});
  return new Promise((ok,no)=>{let s="",e="";const t=setTimeout(()=>cp.kill(),timeout);
    cp.stdout.setEncoding("utf8").on("data",x=>s+=x);cp.stderr.setEncoding("utf8").on("data",x=>e+=x);
    cp.once("error",x=>{clearTimeout(t);no(x);});cp.once("close",n=>{clearTimeout(t);if(n!==0)no(Error("Windows helper failed: "+e.slice(-300)));else ok(s.trim());});
  });
}
export async function launch(kind,opts,profile){
  await mkdir(profile,{recursive:true});
  // Only our mkdtemp-owned profile: a clean relaunch must never attach to its previous endpoint.
  await unlink(join(profile,"DevToolsActivePort")).catch(e=>{if(e.code!=="ENOENT")throw e;});
  const args=["--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--user-data-dir="+profile,
    "--no-first-run","--no-default-browser-check","--disable-background-networking","--force-device-scale-factor=1"];
  const graphics=opts.graphics??"hardware";if(!["hardware","software","swiftshader"].includes(graphics))throw Error("Unknown graphics mode");
  if(graphics==="swiftshader"&&!(process.env.GITHUB_ACTIONS==="true"&&process.env.RUNNER_ENVIRONMENT==="github-hosted"&&process.env.RUNNER_OS==="Windows"))throw Error("SwiftShader fallback is limited to disposable Windows QA");
  if(graphics==="hardware")args.push("--use-angle=d3d11");else args.push("--use-gl=angle","--use-angle="+(graphics==="software"?"d3d11-warp":"swiftshader"),"--disable-features=CalculateNativeWinOcclusion","--disable-backgrounding-occluded-windows");
  if(kind==="html")args.push(pathToFileURL(resolve(opts.html)).href+"?meter");
  const spawnAt=Date.now(),startMono=performance.now();
  const cp=spawn(kind==="html"?opts.browser:opts.exe,args,{stdio:["ignore","ignore","pipe"],windowsHide:false});
  let earlyError,endpoint;
  cp.once("error",e=>earlyError=e);
  cp.stderr.setEncoding("utf8");let tail="";
  cp.stderr.on("data",s=>{tail=(tail+s).slice(-1600);endpoint??=tail.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\da-f-]+)/i)?.[1];});
  let browser,closed=false;
  const close=async()=>{
    if(closed)return;closed=true;
    if(browser?.isConnected())try{await Promise.race([(async()=>{const cdp=await browser.newBrowserCDPSession();await cdp.send("Browser.close");})(),sleep(2500)]);}catch{}
    const waitUntil=Date.now()+4000;while(cp.pid&&cp.exitCode===null&&cp.signalCode===null&&Date.now()<waitUntil)await sleep(100);
    const forced=Boolean(cp.pid&&cp.exitCode===null&&cp.signalCode===null);
    if(forced)await new Promise(done=>{const p=spawn("taskkill",["/PID",String(cp.pid),"/T","/F"],{stdio:"ignore",windowsHide:true});p.once("error",done);p.once("exit",done);});
    if(browser?.isConnected())await Promise.race([browser.close().catch(()=>{}),sleep(2500)]);return {forced};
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
    await session.send("Emulation.setDeviceMetricsOverride",{width:opts.width,height:opts.height,deviceScaleFactor:1,mobile:false});
    await session.send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"no-preference"}]});
    const cdp=await browser.newBrowserCDPSession();
    return {kind,cp,page,context,session,cdp,spawnAt,startMono,close};
  }catch(e){await close();throw e;}
}
export const processInfo=async cdp=>(await cdp.send("SystemInfo.getProcessInfo").catch(()=>({processInfo:null}))).processInfo;
export function sampleWindows(ids,seconds){
  if(!ids?.length)return Promise.resolve({samples:[],error:"CDP process inventory unavailable"});
  return ps("counters.ps1",[ids.map(x=>x.id).join(","),seconds],seconds*1000+20_000)
    .then(s=>({samples:s.split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line))}), e=>({samples:[],error:e.message}));
}
