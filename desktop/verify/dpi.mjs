// Fresh app processes, native windows; does not write Windows display settings.
// node desktop/verify/dpi.mjs --exe <actual-game.exe> --graphics hardware --out dist/g0-dpi
// --native measures the existing monitor without any forced scale; it is not a simulated-DPI result.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdir,mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {parseArgs} from "node:util";
import {launch} from "./process.mjs";
import {openGame} from "./game.mjs";
import {go,settings} from "../../tools/frontend-browser.mjs";

export const dpiScript=String.raw`$ErrorActionPreference='Stop'
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
$pidTarget=[int]$env:G0_DPI_PID
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;using System.Text;using System.Runtime.InteropServices;
public static class DpiProbe {
 [StructLayout(LayoutKind.Sequential)]public struct Rect{public int l,t,r,b;}
 [StructLayout(LayoutKind.Sequential)]public struct Monitor{public int cb;public Rect screen,work;public int flags;}
 [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr x);
 [DllImport("user32.dll")] public static extern int GetDpiForWindow(IntPtr w);
 [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr w,uint nearest);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern bool GetMonitorInfoW(IntPtr m,ref Monitor n);
 [DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr h,int cmd);
 [DllImport("user32.dll")]public static extern bool IsZoomed(IntPtr h);
 [DllImport("user32.dll")]public static extern IntPtr GetMenu(IntPtr h);
 [DllImport("user32.dll")]public static extern int GetMenuItemCount(IntPtr m);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetMenuStringW(IntPtr m,uint p,StringBuilder s,int n,uint f);
 [DllImport("user32.dll")]public static extern bool GetMenuItemRect(IntPtr h,IntPtr m,uint p,out Rect r);
 [DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr w,out uint pid);
}
'@
$null=[DpiProbe]::SetThreadDpiAwarenessContext([IntPtr](-4))
$hw=(Get-Process -Id $pidTarget).MainWindowHandle
[uint32]$owner=0
if ($hw -eq [IntPtr]::Zero -or ![DpiProbe]::GetWindowThreadProcessId($hw,[ref]$owner) -or $owner -ne $pidTarget){throw 'No owned game HWND'}
$ae=[System.Windows.Automation.AutomationElement];$scope=[System.Windows.Automation.TreeScope];$ct=[System.Windows.Automation.ControlType]
function prop($k,$v){New-Object System.Windows.Automation.PropertyCondition($k,$v)}
function uiRect($r){if($r.IsEmpty -or [double]::IsInfinity($r.Left)){return $null};return @($r.Left,$r.Top,$r.Right,$r.Bottom)}
function rawRect($r){return @($r.l,$r.t,$r.r,$r.b)}
function monitor($h){$info=New-Object DpiProbe+Monitor;$info.cb=[Runtime.InteropServices.Marshal]::SizeOf($info);if(![DpiProbe]::GetMonitorInfoW([DpiProbe]::MonitorFromWindow($h,2),[ref]$info)){throw 'No monitor'};return $info}
if($env:G0_DPI_OP -eq 'window'){
 $null=[DpiProbe]::ShowWindowAsync($hw,3)
 for($i=0;$i -lt 30 -and ![DpiProbe]::IsZoomed($hw);$i++){Start-Sleep -Milliseconds 100}
 $m=monitor $hw;$labels=@{};$menu=[DpiProbe]::GetMenu($hw)
 for($i=0;$i -lt [DpiProbe]::GetMenuItemCount($menu);$i++){
  $buf=New-Object Text.StringBuilder 180;$null=[DpiProbe]::GetMenuStringW($menu,$i,$buf,180,0x400);$name=($buf.ToString().Replace('&','') -split [char]9)[0]
  $r=New-Object DpiProbe+Rect;if(($name -in @('游戏','窗口')) -and [DpiProbe]::GetMenuItemRect($hw,$menu,$i,[ref]$r)){$labels[$name]=rawRect $r}
 }
 if($labels.Count -lt 2){
  $root=$ae::FromHandle($hw)
  $items=$root.FindAll($scope::Descendants,(prop $ae::ControlTypeProperty $ct::MenuItem))
  foreach($i in $items){$name=$i.Current.Name.Replace('&','');if(($name -in @('游戏','窗口')) -and !$i.Current.IsOffscreen){$labels[$name]=uiRect $i.Current.BoundingRectangle}}
 }
 [pscustomobject]@{dpi=[DpiProbe]::GetDpiForWindow($hw);maximized=[DpiProbe]::IsZoomed($hw);monitor=(rawRect $m.screen);menus=$labels}|ConvertTo-Json -Depth 6 -Compress;exit 0
}
$end=[datetime]::UtcNow.AddSeconds(20)
do{
 $top=$ae::RootElement.FindAll($scope::Children,(prop $ae::ProcessIdProperty $pidTarget))
 $dialogs=@(foreach($t in $top){if($t.Current.ClassName -eq '#32770'){$t};foreach($d in $t.FindAll($scope::Children,(prop $ae::ClassNameProperty '#32770'))){if($d.Current.ProcessId -eq $pidTarget){$d}}})
 foreach($d in $dialogs){
  if($d.Current.Name -ne '导出 JSON 文件'){continue}
  $save=$null;$cancel=$null;$buttons=$d.FindAll($scope::Descendants,(prop $ae::ControlTypeProperty $ct::Button))
  foreach($b in $buttons){$id=$b.Current.AutomationId;$name=$b.Current.Name.Replace('&','');if($id -eq '1' -or $name -match '^(Save|保存)(\s*\(|$)'){$save=$b};if($id -eq '2' -or $name -match '^(Cancel|取消)(\s*\(|$)'){$cancel=$b}}
  if(!$cancel -or !$save){continue}
  $h=[IntPtr]$d.Current.NativeWindowHandle;$m=monitor $h
  $proof=[pscustomobject]@{dpi=[DpiProbe]::GetDpiForWindow($h);monitor=(rawRect $m.screen);dialog=(uiRect $d.Current.BoundingRectangle);save=(uiRect $save.Current.BoundingRectangle);cancel=(uiRect $cancel.Current.BoundingRectangle);buttonsVisible=(!$save.Current.IsOffscreen -and !$cancel.Current.IsOffscreen)}
  $cancel.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke();$proof|ConvertTo-Json -Depth 6 -Compress;exit 0
 }
 Start-Sleep -Milliseconds 120
}while([datetime]::UtcNow -lt $end)
throw 'Expected owned native Save dialog was not inspectable; no unrelated window was accessed'
`;

function inspect(pid,op){
  const p=spawn("powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(dpiScript,"utf16le").toString("base64")],{env:{...process.env,G0_DPI_PID:String(pid),G0_DPI_OP:op},windowsHide:true,stdio:["ignore","pipe","pipe"]});
  let s="",e="";p.stdout.setEncoding("utf8").on("data",x=>s+=x);p.stderr.setEncoding("utf8").on("data",x=>e+=x);
  return new Promise((ok,no)=>{const t=setTimeout(()=>p.kill(),28_000);p.once("error",x=>{clearTimeout(t);no(x);});
    p.once("close",n=>{clearTimeout(t);if(n!==0)no(Error("Native DPI probe failed: "+e.trim().slice(-220)));else try{ok(JSON.parse(s));}catch{no(Error("Native DPI probe returned no usable JSON"));}});});
}
export function rectFits(r,b,tolerance=2){
  return Array.isArray(r)&&Array.isArray(b)&&r.length===4&&b.length===4&&[...r,...b].every(Number.isFinite)&&r[2]>r[0]&&r[3]>r[1]&&r[0]>=b[0]-tolerance&&r[1]>=b[1]-tolerance&&r[2]<=b[2]+tolerance&&r[3]<=b[3]+tolerance;
}
export function scanImage(buffer,data){
  assert.ok(buffer.length>=24&&buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),"Screenshot is not PNG");
  const screenshot=[buffer.readUInt32BE(16),buffer.readUInt32BE(20)];
  const expectedScreen=data.viewport.map(n=>Math.round(n*data.dpr));
  const ratio=data.quality==="high"?Math.min(1.6,data.dpr,1440/data.canvasCss[1]):Math.min(.72,720/data.canvasCss[1]);
  const expectedBuffer=data.canvasCss.map(n=>Math.floor(n*ratio));
  const near=(x,y)=>x.every((k,i)=>Math.abs(k-y[i])<=2);
  return {screenshot,expectedScreen,screenMatches:near(screenshot,expectedScreen),expectedBuffer,bufferMatches:near(data.buffer,expectedBuffer)};
}
async function hit(p,sel){
  const el=p.locator(sel);await el.scrollIntoViewIfNeeded();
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
      const check=async(n,fn)=>{try{const detail=await fn();run.checks.push({name:n,status:"pass",detail});return detail;}catch(e){run.checks.push({name:n,status:"fail",error:e.message?.split("\n")[0]});report.failures.push(scale+":"+n);return null;}finally{await flush();}};
      try{
        app=await launch("electron",{exe,graphics,scaleOverride:scale,nativeViewport:true},join(tmp,"profile-"+scale));const p=app.page;
        const win=await check("native-maximized-window-and-menu",async()=>{const v=await inspect(app.cp.pid,"window");run.nativeWindow=v;
          assert.ok(v.maximized&&v.dpi>0&&["游戏","窗口"].every(k=>rectFits(v.menus[k],v.monitor)),"Expected both native menus within the monitor");return v;});
        await app.session.send("Network.enable");await app.session.send("Network.setBlockedURLs",{urls:["http://*","https://*"]});
        let three=true;try{run.startup=await openGame(app);}catch(e){if(!e.frameDiagnostic)throw e;run.firstFrameDiagnostic=e.frameDiagnostic;three=false;report.failures.push(scale+":first-3d");}
        await check("same-formal-game-and-device-pixel-screenshot",async()=>{
          assert.ok(three,"No rendered scene to inspect");run.layout=await layout(p);const d=run.layout;
          assert.equal(d.overflow.length,0);if(scale!=="native")assert.ok(Math.abs(d.dpr-scale)<.02,"Requested per-process scale was not observed");
          const name="scene-"+scale+".png",png=await p.screenshot({type:"png",scale:"device",path:join(out,name),timeout:25_000});
          const proof=scanImage(png,d);run.sceneProof={name,...proof};assert.ok(proof.screenMatches&&proof.bufferMatches,"Unexpected screenshot/Three.js drawing-buffer dimensions");return {file:name,place:await p.evaluate(()=>window.g0Bench.last.place)};
        });
        await check("HUD-text-mode-and-settings-controls",async()=>{
          const controls={};for(const sel of ["#clock-pause","#speed","[data-mode=text]"])controls[sel]=await hit(p,sel);
          await p.locator("[data-mode=text]").click();await p.locator("#text-view").waitFor();assert.equal((await layout(p)).overflow.length,0);
          await p.screenshot({path:join(out,"text-"+scale+".png"),scale:"device",timeout:20_000});
          await settings(p,"saves");controls.save=await hit(p,"#save-file");assert.equal((await layout(p)).overflow.length,0);return controls;
        });
        await check("real-save-dialog-visible-and-cancelled",async()=>{
          await settings(p,"saves");const [d]=await Promise.all([inspect(app.cp.pid,"dialog"),p.locator("#save-file").click()]);
          run.nativeDialog=d;assert.ok(d.buttonsVisible&&rectFits(d.save,d.monitor)&&rectFits(d.cancel,d.monitor)&&rectFits(d.save,d.dialog)&&rectFits(d.cancel,d.dialog),"Save and Cancel must be inside the physical dialog and screen");
          return d;
        });
        if(three)await check("return-to-rendered-scene",async()=>{await go(p,"observe");await hit(p,'[data-mode="3d"]');await p.evaluate(()=>{window.g0Bench.last=null;});
          await p.locator('[data-mode="3d"]').click();await p.waitForFunction(()=>window.g0Bench?.last?.triangles>0,null,{polling:200,timeout:24_000});return {rendered:true};});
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
