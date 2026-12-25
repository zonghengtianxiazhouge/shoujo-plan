import {test} from "node:test";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {captureDeviceScene,rectFits,scanImage,verifySaveProbe} from "../verify/dpi.mjs";
import {previewMetrics,requireCleanExit} from "../verify/process.mjs";
test("fixed benchmark fits the native preview without reducing the game viewport or scaling mouse coordinates",()=>{
  for(const [w,h] of [[1262,727],[742,412],[1800,660],[1410,1180],[3000,1800]]){
    const m=previewMetrics(2560,1440,w,h),{scale}=m.viewport;
    assert.deepEqual([m.width,m.height,m.deviceScaleFactor,m.scale],[2560,1440,1,undefined]);
    assert.ok(m.width*scale<=w+1e-6&&m.height*scale<=h+1e-6);
    assert.ok(Math.min(w-m.width*scale,h-m.height*scale)<1e-6);
  }
});
function header(w,h){const b=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b;}
test("DPI: physical screenshot follows device scale; formal 3D intentionally caps high quality at 1.6 or 1440 lines",()=>{
  for(const quality of ["town","high","enhanced"])for(const dpr of [1,1.25,1.5,2]){
    const scale=Math.min(dpr,1.6);
    const r=scanImage(header(800*dpr,600*dpr),{viewport:[800,600],dpr,canvasCss:[500,350],quality,buffer:[Math.floor(500*scale),Math.floor(350*scale)]});
    assert.ok(r.screenMatches&&r.bufferMatches);
  }
  const r=scanImage(header(100,100),{viewport:[1000,1000],dpr:2,canvasCss:[1000,1200],quality:"high",buffer:[1200,1440]});
  assert.equal(r.screenMatches,false);assert.equal(r.bufferMatches,true);
  for(const dpr of [1,1.25,1.5,2]){
    const scale=Math.max(1.25,dpr);
    const u=scanImage(header(800*dpr,600*dpr),{viewport:[800,600],dpr,canvasCss:[800,600],quality:"ultra",buffer:[800*scale,600*scale]});
    assert.ok(u.screenMatches&&u.bufferMatches);
  }
  const small={viewport:[1000,1000],dpr:1,canvasCss:[1000,1200],buffer:[600,720]};
  assert.equal(scanImage(header(1000,1000),{...small,quality:"town"}).bufferMatches,false);
  assert.throws(()=>scanImage(header(1000,1000),{...small,quality:"unknown"}),/Unknown rendering preset/);
  const low=scanImage(header(1000,1000),{viewport:[1000,1000],dpr:1,canvasCss:[1000,1200],quality:"low",buffer:[600,720]});assert.ok(low.bufferMatches);
});
test("DPI: missing/offscreen/zero native control rectangles do not pass",()=>{
  const screen=[-1000,0,0,700];assert.ok(rectFits([-900,40,-800,70],screen));
  for(const bad of [null,[0,0,1,0],[-1100,12,-800,50],[0,1,10,10]])assert.equal(rectFits(bad,screen),false);
});
test("DPI: a visible dialog and a posted Cancel are insufficient until this export really finishes",async()=>{
  const box={buttonsVisible:true,monitor:[0,0,800,600],dialog:[20,20,600,500],save:[390,400,440,420],cancel:[450,400,510,420]};
  const page=(text,enabled=true)=>({locator:sel=>{
    if(sel==="#save-file")return {isEnabled:async()=>enabled};
    assert.equal(sel,"#settings-note");
    return {filter:({hasText})=>({waitFor:async({timeout})=>{
      assert.equal(timeout,870);if(!hasText.test(text))throw Error("No cancellation notice");
    }})};
  }});
  await assert.rejects(verifySaveProbe(page("已取消。"),{...box,cancel:null},870),/inside the physical dialog/);
  await assert.rejects(verifySaveProbe(page("已取消。"),box,0),/No time left/);
  await assert.rejects(verifySaveProbe(page("已导出这一刻的存档。"),box,870),/No cancellation/);
  await assert.rejects(verifySaveProbe(page("已取消。",false),box,870),/still pending/);
  assert.deepEqual(await verifySaveProbe(page("已取消。"),box,870),{...box,cancelled:true});
});
test("normal process shutdown requires both real Win32 and observed Node game/wrapper success",()=>{
  const ok={native:{exited:true,closeDelivered:true,exitCode:0,hex:"0x00000000"},nodeExitCode:0,nodeSignal:null,wrapper:false};assert.equal(requireCleanExit(ok),ok);
  for(const changed of [{native:{...ok.native,exitCode:null}},{native:{...ok.native,exitCode:3221225477}},{nodeExitCode:null},{nodeExitCode:1,wrapper:true},{nodeSignal:"SIGTERM"}])
    assert.throws(()=>requireCleanExit({...ok,...changed}),/Normal exit is not verified/);
});

test("DPI: owned menu search stops before descendants and retains real UIA evidence before optional capture",async()=>{
  const ps=await readFile(new URL("../verify/window-modes.ps1",import.meta.url),"utf8");
  const runner=await readFile(new URL("../verify/dpi.mjs",import.meta.url),"utf8");
  assert.match(ps,/while\(\$q\.Count[^\n]+\$labels\.Count -lt 2[^\n]+\$watch\.ElapsedMilliseconds -lt \$menuBudgetMs/);
  assert.match(ps,/while\(\$child[^\n]+\$watch\.ElapsedMilliseconds -lt \$menuBudgetMs/);
  const cap=ps.indexOf("if($labels.Count -eq 2){break} # Both real rectangles");
  assert.ok(cap>=0&&cap<ps.indexOf("$walk.GetFirstChild($node)"));
  assert.match(ps,/ControlType\.MenuBar/);
  assert.match(ps,/\$cur\.ProcessId -ne \$GamePid -or \$role -eq 'ControlType\.Document'/);
  const saved=ps.indexOf("retainProof (proof $phase $null)"),shot=ps.indexOf("(titleProof $h $GamePid $ProofStem");
  assert.ok(saved>=0&&saved<shot);
  assert.match(runner,/helperTimedOut:e\.timedOut===true,helperBudgetMs,partial/);
  assert.match(runner,/v\.ownerVerified===true&&v\.maximized&&v\.dpi>0&&\["游戏","窗口"\]\.every\(k=>rectFits/);
});

test("DPI: retries only the capture deadline, retaining raw evidence and the real device-scale PNG",async()=>{
  const timeout=Object.assign(new Error("playwright timed out"),{name:"TimeoutError"});
  const png=header(1000,750),calls=[],attempts=[];
  const page={screenshot:async options=>{calls.push(options);if(calls.length===1)throw timeout;return png;}};
  assert.equal(await captureDeviceScene(page,"scene.png",attempts),png);
  assert.deepEqual(calls,[25_000,40_000].map(timeout=>({type:"png",scale:"device",path:"scene.png",timeout})));
  assert.deepEqual(attempts,[{timeout:25_000,status:"timeout"},{timeout:40_000,status:"captured"}]);

  const failed=[];
  await assert.rejects(captureDeviceScene({screenshot:async()=>{throw timeout;}},"scene.png",failed),e=>e===timeout);
  assert.deepEqual(failed,[{timeout:25_000,status:"timeout"},{timeout:40_000,status:"timeout"}]);
  const different=new Error("page closed"),closed=[];
  await assert.rejects(captureDeviceScene({screenshot:async()=>{throw different;}},"scene.png",closed),e=>e===different);
  assert.deepEqual(closed,[{timeout:25_000,status:"error"}]);
});
