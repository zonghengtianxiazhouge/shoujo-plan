import { createServer } from "node:http";
import { readFile,writeFile,mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright-core";
const path=process.env.PACE_MEDIA_DIR||"polish-evidence", frames=path+"/stills", port=45287, origin="http://127.0.0.1:"+port+"/";
const bundle=(await build({entryPoints:["tools/life3d/indoor-pace-still-entry.ts"],bundle:true,format:"esm",write:false,platform:"browser"})).outputFiles[0].contents;
const html='<meta charset="utf-8"><canvas style="display:block;width:640px;height:410px"></canvas><script type="module" src="/entry.js"></script>';
const server=createServer(async(req,res)=>{
  try{
    const p=new URL(req.url,origin).pathname;
    if(p==="/"){res.setHeader("Content-Type","text/html");return res.end(html);}
    if(p==="/entry.js"){res.setHeader("Content-Type","application/javascript");return res.end(bundle);}
    if(p==="/fixture.json"){res.setHeader("Content-Type","application/json");return res.end(await readFile("dist/life-evidence/indoor-arrival/fixture-tidy.json"));}
    if(!/^\/life3d\/(?:places\/room\.glb|mio\.glb|places\.json|motions\.json)$/.test(p)){res.statusCode=404;return res.end();}
    return res.end(await readFile("dist"+p));
  }catch(e){res.statusCode=500;res.end(String(e));}
});
let chrome;
try {
  await new Promise(r=>server.listen(port,"127.0.0.1",r));
  chrome=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,args:[
    "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage"]});
  const c=await chrome.newContext({viewport:{width:660,height:430}});
  const external=[],errors=[];
  await c.route(/^https?:/,r=>r.request().url().startsWith(origin)?r.continue():(external.push(r.request().url()),r.abort()));
  const page=await c.newPage();page.on("pageerror",e=>{errors.push(e.message);console.log(e);});
  await page.goto(origin+"?meter");await page.waitForFunction(()=>globalThis.captureStep,{timeout:60000});
  console.log("Actual original player WebGL renderer loaded in isolated fixed-step capture");
  await mkdir(frames,{recursive:true});
  const trace=[],fps=20;
  // Preserve genuine pre-transition context and advance the formal world per
  // output frame; no fake motion, temporal stretching or generated fill.
  await page.evaluate(()=>globalThis.captureStep(1900,false));
  for(let i=0;i<110;i++){
    const {jpeg,...r}=await page.evaluate(ms=>globalThis.captureStep(ms,true),1950+50*i);
    assert.ok(jpeg?.length>800);trace.push(r);
    await writeFile(frames+"/"+String(i).padStart(4,"0")+".jpg",Buffer.from(jpeg,"base64"));
    if(i%10===0)console.log(i,r.anchor,r.arrival?.phase,r.position,r.camera.mode, r.sole);
  }
  const ending=trace.filter(f=>f.arrival?.metres>2.05||f.anchor==="bedding");
  assert.ok(ending.length>8&&ending.every(f=>f.camera.mode==="fixed"&&
    f.camera.eye.every((x,i)=>Math.abs(x-ending[0].camera.eye[i])<1e-6)));
  assert.ok(trace.some(f=>f.arrival?.phase==="turn")&&trace.some(f=>f.arrival?.phase==="align")&&
    trace.some(f=>f.anchor==="bedding"&&/^make_bed/.test(f.clip)));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-y","-framerate",String(fps),"-i",frames+"/%04d.jpg",
    "-vf","scale=ceil(iw/2)*2:ceil(ih/2)*2","-c:v","libx264","-preset","fast","-crf","19","-pix_fmt","yuv420p","-movflags","+faststart",
    path+"/Shoujo-room-natural-walk-1x.mp4"]);
  await writeFile(path+"/bed-capture-1x.json",JSON.stringify({fps,gameRate:1,source:"official exact world and LifeStage, sampled every 50ms",realTimePerformanceNotClaimed:true,trace,errors,external},null,2)+"\n");
}finally{await chrome?.close();server.close();}
