// Measure the first real page turns, not steady-state FPS or a screen recording.
// Use the current desktop world and a new isolated profile on each run.
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {temporary} from "../storage.mjs";
import {join,resolve} from "node:path";
import {parseArgs} from "node:util";
import {beginFolio,endFolio} from "./folio-meter.mjs";
import {fixture,openGame,restore,closeGame} from "./game.mjs";
import {launch,normalExit,requireCleanExit} from "./process.mjs";
import {go} from "../../tools/frontend-browser.mjs";

const {values}=parseArgs({options:{exe:{type:"string"},out:{type:"string"},hd:{type:"boolean"}}});
const exe=resolve(values.exe??"desktop/release/win-unpacked/少女计划.exe");
const out=resolve(values.out??"dist/folio-performance");
const [width,height]=values.hd?[1920,1080]:[1280,720];
const sample=fixture(1,3*1440);
await using job=await temporary();
const tmp=job.path;
const app=await launch("electron",{exe,width,height,graphics:"hardware"},join(tmp,"profile"));
try{
  const page=app.page,errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await app.context.route(/^https?:/,r=>{errors.push("Unexpected network request");return r.abort();});
  await openGame(app);
  await restore(app,sample.data,tmp);
  await go(page,"observe");
  await page.waitForFunction(()=>window.g0Bench.last?.paused&&document.querySelector("#life-canvas[data-life-ready]"));
  await page.waitForTimeout(750);
  const {webgl,gpu_compositing,rasterization}=(await app.cdp.send("SystemInfo.getInfo")).gpu.featureStatus;
  const scene=await page.evaluate(()=>{
    const canvas=document.querySelector("#life-canvas"),gl=canvas.getContext("webgl2");
    const ext=gl.getExtension("WEBGL_debug_renderer_info"),{time,place,action}=window.g0Bench.last;
    return {viewport:[innerWidth,innerHeight],canvas:[canvas.width,canvas.height],dpr:devicePixelRatio,
      gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),motion:document.documentElement.dataset.motion,time,place,action};
  });
  assert.deepEqual(scene.viewport,[width,height]);assert.deepEqual(scene.canvas,scene.viewport);
  assert.equal(scene.motion,"full");assert.equal(webgl,"enabled");assert.equal(gpu_compositing,"enabled");
  assert.equal(scene.time,sample.nowMs,"Expected the imported paused scene");
  await page.evaluate(beginFolio);
  const tab=name=>"#wind-nav [data-leaf="+name+"]";
  // Every input has to land on a concrete route. Sampling a stuck page
  // multiple times can otherwise look like an especially fast page turn.
  const leaf=(name,route=name)=>({name,route,selector:tab(route)});
  const sceneStep=(name,selector)=>({name,selector,route:"observe"});
  const path=[
    leaf("book","scrapbook"),leaf("diary"),leaf("archive"),leaf("book-again","scrapbook"),
    sceneStep("ask",".scrap-entry .scrap-ask:visible"),sceneStep("fold","#fold-chat"),
    leaf("diary-again","diary"),leaf("book-warm","scrapbook"),leaf("archive-warm","archive"),
    leaf("town"),sceneStep("return","#leaf .map-return"),leaf("power"),leaf("settings"),
    sceneStep("scene","#scene-sheet [data-page=observe]")
  ];
  await page.waitForTimeout(450);
  for(const {name,selector,route} of path){
    await page.locator(selector).first().click();
    await page.waitForTimeout(565);
    assert.equal(await page.locator("#player").getAttribute("data-page"),route,name);
    if(name==="ask")assert.equal(await page.evaluate(()=>document.activeElement.id),"words");
    if(route==="power")assert.ok(await page.locator("#panel[open]").isVisible());
    else if(route!=="observe")assert.ok(await page.locator("#scene-sheet[open]").isVisible());
  }
  const {ticks,clicks,draws,until}=await page.evaluate(endFolio);
  assert.equal(clicks.length,path.length);assert.deepEqual(errors,[]);
  // Attribute a straddling interval to the click even when the previous
  // callback predates the input. A stall must not vanish at a step boundary.
  function gaps(samples,start,end){
    const delays=[];
    for(let i=1;i<samples.length;i++)if(samples[i]>start&&samples[i]<=end)delays.push(samples[i]-samples[i-1]);
    assert.ok(delays.length,"Missing callbacks");
    return {maxMs:Math.round(Math.max(...delays)*10)/10,over50:delays.filter(n=>n>50).length};
  }
  const steps=path.map(({name:step,route},i)=>{
    const end=clicks[i+1]??until;
    const live=route==="observe";
    // The game no longer submits frames while reading. Keep the measurement
    // for every live interval; check for runaway draws under the veil instead.
    const submissions=draws.filter(t=>t>clicks[i]&&t<=end),count=submissions.length;
    const ui=gaps(ticks,clicks[i],end);
    if(!live){
      assert.ok(count<=1,step+" continued to render behind the menu");
      return {step,ui,webgl:null,count};
    }
    // The interval before a resume includes the user's entire reading time.
    // Report the wait for the first new frame separately, then require real
    // consecutive live submissions. Keep the straddling interval for fold.
    const resume=step!=="fold";
    const webgl=gaps(resume?submissions:draws,clicks[i],end);
    const resumeMs=resume?Math.round((submissions[0]-clicks[i])*10)/10:null;
    return {step,ui,webgl,count,resumeMs};
  });
  requireCleanExit(await normalExit(app));
  await mkdir(out,{recursive:true});
  await writeFile(join(out,"folio.json"),JSON.stringify({scene,webgl,gpu_compositing,rasterization,steps,clicks,ticks,draws,until})+"\n");
  console.log(scene,{webgl,gpu_compositing,rasterization});
  console.table(steps.map(({step,ui,webgl,resumeMs})=>({step,uiMs:ui.maxMs,uiOver50:ui.over50,resumeMs:resumeMs??"—",submitMs:webgl?.maxMs??"held",submitOver50:webgl?.over50??"held"})));
}finally{await closeGame(app);}
