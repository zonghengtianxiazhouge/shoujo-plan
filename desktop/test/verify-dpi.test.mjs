import {test} from "node:test";
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {join} from "node:path";
import {temporary} from "../storage.mjs";
import {captureDeviceScene,readNativeMenus,rectFits,scanImage} from "../verify/dpi.mjs";
import {previewMetrics} from "../verify/process.mjs";

function png(width,height){
  const data=Buffer.alloc(24);
  data.write("89504e470d0a1a0a",0,"hex");
  data.writeUInt32BE(width,16);data.writeUInt32BE(height,20);
  return data;
}
for(const [dpr,high,ultra] of [
  [1,[800,600],[1000,750]],[1.25,[1000,750],[1000,750]],
  [1.5,[1200,900],[1200,900]],[2,[1280,960],[1600,1200]],
]){
  test("DPR "+dpr+": monitor pixels, canvas pixels and input coordinates are independent",()=>{
    const viewport=[800,600],shot=png(800*dpr,600*dpr);
    for(const [quality,buffer] of Object.entries({high,ultra,low:[576,432]})){
      const state={dpr,quality,viewport,canvasCss:viewport,buffer};
      assert.ok(scanImage(shot,state).screenMatches);
      assert.ok(scanImage(shot,state).bufferMatches);
      assert.equal(scanImage(shot,{...state,buffer:[1,1]}).bufferMatches,false);
      assert.equal(scanImage(png(1,1),state).screenMatches,false);
    }
    const client=[Math.round(1262*dpr),Math.round(727*dpr)],m=previewMetrics(2560,1440,...client);
    assert.deepEqual([m.width,m.height,m.scale,m.deviceScaleFactor],[2560,1440,undefined,1]);
    assert.equal(m.viewport.scale,Math.min(client[0]/2560,client[1]/1440));
  });
}
test("portrait windows reach the independent quality height limits; old labels are not presets",()=>{
  const state={dpr:2,viewport:[1000,1200],canvasCss:[1000,1200],buffer:[1200,1440]};
  const image=png(2000,2400);
  for(const [quality,height] of Object.entries({low:720,high:1440,ultra:2160}))
    assert.equal(scanImage(image,{...state,quality}).expectedBuffer[1],height);
  for(const quality of ["town","enhanced","unknown"])assert.throws(()=>scanImage(image,{...state,quality}),/preset/);
  assert.throws(()=>scanImage(Buffer.alloc(24),{...state,quality:"high"}),/PNG/);
});
test("only the first timeout may retry a device capture, preserving both attempts",async()=>{
  for(const outcomes of [["captured"],["timeout","captured"],["timeout","timeout"],["error"]]){
    const attempts=[],image=png(1200,900);
    const page={screenshot:async opts=>{
      const index=attempts.length,timeout=[25000,40000][index];
      assert.deepEqual(opts,{scale:"device",path:"proof.png",type:"png",timeout});
      if(outcomes[index]==="captured")return image;
      throw Object.assign(Error("capture"),{name:outcomes[index]==="timeout"?"TimeoutError":"Closed"});
    }};
    const request=captureDeviceScene(page,"proof.png",attempts);
    if(outcomes.at(-1)==="captured")assert.equal(await request,image);else await assert.rejects(request,/capture/);
    assert.deepEqual(attempts,outcomes.map((status,i)=>({status,timeout:[25000,40000][i]})));
  }
});
test("owned UIA rectangles are mandatory; evidence from a timed-out capture survives but never passes",async()=>{
  await using job=await temporary();
  const stem=join(job.path,"menu"),keys=[];
  const app={cp:{pid:81},page:{bringToFront:async()=>keys.push("focus"),keyboard:{press:async k=>keys.push(k)}}};
  const state={ownerVerified:true,maximized:true,dpi:120,monitor:[-1000,0,0,700],
    menus:{"游戏":[-930,30,-900,50],"窗口":[-875,30,-840,50]}};
  for(const rect of [null,[0,0,1,0],[-1111,30,-800,50],[0,1,50,20]])
    assert.equal(rectFits(rect,state.monitor),false);
  for(const delta of [{ownerVerified:false},{maximized:false},{dpi:0},{menus:{"游戏":state.menus["游戏"]}}])
    await assert.rejects(readNativeMenus(app,stem,async()=>JSON.stringify({...state,...delta})),/menus/);
  await assert.rejects(readNativeMenus(app,stem,async(file,args,ms)=>{
    assert.deepEqual([file,args,ms],["window-modes.ps1",[81,"menus",stem],36000]);
    await writeFile(stem+"-probe.json",JSON.stringify(state));
    throw Object.assign(Error("timeout"),{timedOut:true});
  }),e=>{
    assert.deepEqual(e.nativeDiagnostic,{partial:state,helperTimedOut:true,helperBudgetMs:36000});return true;
  });
  assert.deepEqual(await readNativeMenus(app,stem,async()=>JSON.stringify(state)),state);
  assert.deepEqual(keys,Array(6).fill(["focus","F10","Escape"]).flat());
});
