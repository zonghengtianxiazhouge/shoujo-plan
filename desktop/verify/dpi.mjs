// Fresh app processes, native windows; does not write Windows display settings.
// node desktop/verify/dpi.mjs --exe <actual-game.exe> --graphics hardware --out dist/g0-dpi
// --native measures the existing monitor without any forced scale; it is not a simulated-DPI result.
import assert from "node:assert/strict";
import {mkdir,mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {parseArgs} from "node:util";
import {launch,ps} from "./process.mjs";
import {ownedDialog} from "./native-ui.mjs";
import {openGame,returnToScene} from "./game.mjs";
import {hitClick,revealControl,settings} from "../../tools/frontend-browser.mjs";

export function rectFits(r,b,tolerance=2){
  return Array.isArray(r)&&Array.isArray(b)&&r.length===4&&b.length===4&&[...r,...b].every(Number.isFinite)&&r[2]>r[0]&&r[3]>r[1]&&r[0]>=b[0]-tolerance&&r[1]>=b[1]-tolerance&&r[2]<=b[2]+tolerance&&r[3]<=b[3]+tolerance;
}
export function scanImage(buffer,data){
  assert.ok(buffer.length>=24&&buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),"Screenshot is not PNG");
  const screenshot=[buffer.readUInt32BE(16),buffer.readUInt32BE(20)];
  const expectedScreen=data.viewport.map(n=>Math.round(n*data.dpr));
  // scanImage also reads older standalone DPI captures. The live GPU run separately requires the town and its three current menu options.
  assert.ok(["town","enhanced","high","low","ultra"].includes(data.quality),"Unknown rendering preset");
  const ratio=data.quality==="low"?Math.min(.72,data.dpr,720/data.canvasCss[1]):
    data.quality==="ultra"?Math.min(2,Math.max(1.25,data.dpr),2160/data.canvasCss[1]):Math.min(1.6,data.dpr,1440/data.canvasCss[1]);
  const expectedBuffer=data.canvasCss.map(n=>Math.floor(n*ratio));
  const near=(x,y)=>x.every((k,i)=>Math.abs(k-y[i])<=2);
  return {screenshot,expectedScreen,screenMatches:near(screenshot,expectedScreen),expectedBuffer,bufferMatches:near(data.buffer,expectedBuffer)};
}
// A busy software compositor can miss a single capture deadline after the
// first real frame was observed. Retry only that capture, never its assertions.
export async function captureDeviceScene(page,path,attempts){
  for(const timeout of [25_000,40_000]){
    try{
      const png=await page.screenshot({type:"png",scale:"device",path,timeout});
      attempts.push({timeout,status:"captured"});return png;
    }catch(error){
      const timedOut=error?.name==="TimeoutError";
      attempts.push({timeout,status:timedOut?"timeout":"error"});
      if(!timedOut||timeout===40_000)throw error;
    }
  }
}
async function hit(p,sel){
  const el=p.locator(sel);await revealControl(el);
  const result=await el.evaluate(n=>{const r=n.getBoundingClientRect(),cover=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    return {rect:[r.left,r.top,r.right,r.bottom],viewport:[0,0,innerWidth,innerHeight],hit:!!cover&&(n===cover||n.contains(cover))};});
  assert.ok(result.hit&&rectFits(result.rect,result.viewport),sel+" is clipped or covered");return result;
}
async function layout(p){
  return p.evaluate(()=>({viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,
    overflow:[document.documentElement,document.body,document.querySelector("#player"),document.querySelector("#page-host")].filter(n=>n&&n.scrollWidth-n.clientWidth>2).map(n=>n.id||n.tagName),
    quality:document.querySelector('[aria-label="画质"]').value,
    canvasCss:[document.querySelector("#life-canvas").clientWidth,document.querySelector("#life-canvas").clientHeight],
    buffer:[document.querySelector("#life-canvas").width,document.querySelector("#life-canvas").height]}));
}
export async function verifySaveProbe(p,d,remainingMs){
  assert.ok(d.buttonsVisible&&rectFits(d.save,d.monitor)&&rectFits(d.cancel,d.monitor)&&rectFits(d.save,d.dialog)&&rectFits(d.cancel,d.dialog),"Save and Cancel must be inside the physical dialog and screen");
  // Dispatching a click to the native control is not proof that the modal
  // closed. Require the game's own completion signal within the same budget.
  assert.ok(remainingMs>0,"No time left for native cancellation");
  await p.locator("#settings-note").filter({hasText:/^已取消。$/}).waitFor({timeout:remainingMs});
  assert.ok(await p.locator("#save-file").isEnabled(),"Save is still pending after Cancel");
  return {...d,cancelled:true};
}
export async function runDpi(argv){
  const options=parseArgs({args:argv,options:{exe:{type:"string"},out:{type:"string"},graphics:{type:"string"},native:{type:"boolean"}}}).values;
  const exe=resolve(options.exe??"desktop/release/win-unpacked/少女计划.exe"),out=resolve(options.out??"dist/g0-dpi"),graphics=options.graphics??"hardware";
  const requested=options.native?["native"]:[1,1.25,1.5,2];
  const report={utc:new Date().toISOString(),mode:options.native?"actual-monitor-no-scale-override":"per-process-simulated-dpi-not-OS-settings",graphics,runs:[],failures:[]};
  await mkdir(out,{recursive:true});const tmp=await mkdtemp(join(tmpdir(),"g0-dpi-"));const flush=()=>writeFile(join(out,"dpi-report.json"),JSON.stringify(report,null,2)+"\n");
  try{
    assert.equal(process.platform,"win32","Native DPI verification requires Windows");
    for(const scale of requested){
      const run={requestedScale:scale,checks:[]};report.runs.push(run);let app;
      const check=async(n,fn)=>{try{const detail=await fn();run.checks.push({name:n,status:"pass",detail});return detail;}catch(e){run.checks.push({name:n,status:"fail",error:e.message?.split("\n")[0],...(e.nativeDiagnostic?{nativeDiagnostic:e.nativeDiagnostic}:{})});report.failures.push(scale+":"+n);return null;}finally{await flush();}};
      try{
        app=await launch("electron",{exe,graphics,scaleOverride:scale,nativeViewport:true,nativeAccessibility:true,out},join(tmp,"profile-"+scale));const p=app.page;
        const win=await check("native-maximized-window-and-menu",async()=>{
          await p.bringToFront();await p.keyboard.press("F10");
          const stem=join(out,"dpi-"+scale+"-menu"),helperBudgetMs=36_000;
          // Keep cold PowerShell startup and the title-only capture outside the
          // seven-second in-helper UIA search budget. Never pass on a screenshot.
          await rm(stem+"-probe.json",{force:true});
          let v;
          try{v=JSON.parse(await ps("window-modes.ps1",[app.cp.pid,"menus",stem],helperBudgetMs));}
          catch(e){
            const partial=await readFile(stem+"-probe.json","utf8").then(JSON.parse).catch(()=>null);
            e.nativeDiagnostic={...e.nativeDiagnostic,helperTimedOut:e.timedOut===true,helperBudgetMs,partial};
            throw e;
          }finally{await p.keyboard.press("Escape").catch(()=>{});}
          run.nativeWindow=v;
          assert.ok(v.ownerVerified===true&&v.maximized&&v.dpi>0&&["游戏","窗口"].every(k=>rectFits(v.menus[k],v.monitor)),"Expected both native menus within the monitor");
          return v;
        });
        await app.session.send("Network.enable");await app.session.send("Network.setBlockedURLs",{urls:["http://*","https://*"]});
        let three=true;try{run.startup=await openGame(app);}catch(e){if(!e.frameDiagnostic)throw e;run.firstFrameDiagnostic=e.frameDiagnostic;three=false;report.failures.push(scale+":first-3d");}
        await check("same-formal-game-and-device-pixel-screenshot",async()=>{
          assert.ok(three,"No rendered scene to inspect");run.layout=await layout(p);const d=run.layout;
          assert.equal(d.overflow.length,0);if(scale!=="native")assert.ok(Math.abs(d.dpr-scale)<.02,"Requested per-process scale was not observed");
          const name="scene-"+scale+".png";run.sceneCaptureAttempts=[];
          const png=await captureDeviceScene(p,join(out,name),run.sceneCaptureAttempts);
          const proof=scanImage(png,d);run.sceneProof={name,...proof};assert.ok(proof.screenMatches&&proof.bufferMatches,"Unexpected screenshot/Three.js drawing-buffer dimensions");return {file:name,place:await p.evaluate(()=>window.g0Bench.last.place)};
        });
        await check("HUD-camera-and-settings-controls",async()=>{
          const controls={};for(const sel of ["#clock-pause","#speed","#scene-camera-toggle","#scene-hud-toggle"])controls[sel]=await hit(p,sel);
          await hitClick(p.locator("#scene-camera-toggle"));
          controls.camera=await hit(p,'[data-camera-mode="fixed"]');
          assert.equal((await layout(p)).overflow.length,0);
          await p.screenshot({path:join(out,"camera-"+scale+".png"),scale:"device",timeout:20_000});
          await p.keyboard.press("Escape");await p.locator("#scene-camera-panel").waitFor({state:"hidden"});
          await settings(p,"saves");controls.save=await hit(p,"#save-file");assert.equal((await layout(p)).overflow.length,0);return controls;
        });
        await check("real-save-dialog-visible-and-cancelled",async()=>{
          await settings(p,"saves");
          const start=performance.now();
          run.nativeDialog=await ownedDialog(app,"saveprobe","",()=>p.locator("#save-file").click());
          run.nativeDialog=await verifySaveProbe(p,run.nativeDialog,Math.floor(36_000-(performance.now()-start)));
          return run.nativeDialog;
        });
        if(three)await check("return-to-rendered-scene",async()=>{
          await returnToScene(p,24_000);return {rendered:true};});
        run.observedDpr=await p.evaluate(()=>devicePixelRatio);run.osWindowDpi=run.nativeWindow?.dpi??win?.dpi??null;
        run.scope=scale==="native"?(run.osWindowDpi>96&&run.observedDpr>1?"native-high-dpi":"native-normal-or-undetermined"):"simulation-only";
      }catch(e){run.error=e.message?.split("\n")[0];report.failures.push(scale+":startup-or-driver");}finally{await app?.close();await flush();}
    }
  }catch(e){report.failures.push(e.message);}
  finally{report.status=report.failures.length?"failed-or-unverified":"pass";await flush();await rm(tmp,{recursive:true,force:true,maxRetries:3}).catch(()=>{});}
  return report;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const r=await runDpi(process.argv.slice(2));console.log(r.status,r.mode);if(r.failures.length)process.exitCode=1;
}
