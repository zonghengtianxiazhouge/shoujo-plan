// Real renderer + public town. All assets are local; no model/network mocks or invented view data.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "playwright-core";
import {checkpoint,go,openPower,settings} from "./frontend-browser.mjs";
import {chooseQuality} from "./life3d/camera-controls.mjs";
import {officialTown} from "../src/app/town-session.ts";
import {writeRuntimeCache} from "../src/storage/schemas.ts";

const port=process.env.TEST_PORT??"45267",base="http://127.0.0.1:"+port+"/";
const out=process.env.SCENE_EVIDENCE??"dist/scene-v1-evidence";await mkdir(out,{recursive:true});
const server=spawn(process.execPath,["tools/serve-town-model.mjs"],{env:{...process.env,SHOUJO_TOWN_PORT:port},stdio:["ignore","pipe","inherit"]});
let browser;
const results=[];
try {
 await new Promise((ok,no)=>{server.stdout.once("data",ok);server.once("error",no);server.once("exit",c=>no(Error("server exit "+c)));});
 browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking"]});
 for(const [width,height,deviceScaleFactor] of [[1280,720,1],[390,844,1.5]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor,reducedMotion:"reduce"});
  const blocked=[],errors=[];
  await context.route(/^https?:/,r=>r.request().url().startsWith(base)?r.continue():(blocked.push(r.request().url()),r.abort()));
  const page=await context.newPage();page.setDefaultTimeout(90000);page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>document.addEventListener("life-frame",e=>{window.sceneFrame=e.detail},true));
  // A real formal town snapshot already visited; progressive discovery itself is not disabled or bypassed.
  await page.goto(base+"town?mode=campus",{waitUntil:"domcontentloaded"});
  await checkpoint(page,writeRuntimeCache({snapshot:officialTown().start().snapshot(),checkpointWallMs:await page.evaluate(()=>Date.now())}));
  await page.goto(base+"life.html?meter",{waitUntil:"domcontentloaded"});
  const q=s=>page.locator(s);await q("#clock-pause").waitFor();
  await page.waitForFunction(()=>window.sceneFrame?.triangles>0&&window.sceneFrame?.visible,undefined,{timeout:90000});
  // On HiDPI the low quality control limits software raster cost, not the real scene or camera.
  if(deviceScaleFactor>1)await chooseQuality(page,"low");
  // Pausing or hovering deliberately reveals the transport; measure the playing scene.
  await page.mouse.move(width/2,height/2);
  await page.evaluate(()=>document.activeElement.blur());
  await page.waitForFunction(()=>getComputedStyle(document.querySelector(".wind-tools")).opacity==="0");
  const measure=()=>page.evaluate(()=>{
   const toRect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
   const c=document.querySelector("#life-canvas"),controls=[...document.querySelectorAll("#wind-time,#wind-nav button:not([hidden]),#hud-place,#watch-target,#scene-render-mode .life-modes,#scene-transport,#scene-bottom-right > button,.scene-tools,.town-notices > :not([hidden]),#page-observe > .observe-inspection:not([hidden])")];
   const rectangles=controls.filter(n=>n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})).map(n=>({key:n.id||n.dataset.leaf||n.className,rect:toRect(n)})).filter(i=>i.rect[2]&&i.rect[3]);
   // Geometric union of visible HUD bounding rects, conservative: transparent rounded corners count as covered.
   const clip=r=>[Math.max(0,r[0]),Math.max(0,r[1]),Math.min(innerWidth,r[0]+r[2]),Math.min(innerHeight,r[1]+r[3])];
   const boxes=rectangles.map(i=>clip(i.rect));const xs=[...new Set(boxes.flatMap(b=>[b[0],b[2]]))].sort((a,b)=>a-b);let area=0;
   for(let i=1;i<xs.length;i++){const left=xs[i-1],right=xs[i];const ys=boxes.filter(b=>b[0]<right&&b[2]>left).map(b=>[b[1],b[3]]).sort((a,b)=>a[0]-b[0]);let prior=0,h=0;for(const [a,b] of ys){h+=Math.max(0,b-Math.max(a,prior));prior=Math.max(prior,b);}area+=h*(right-left);}
   const x=window.sceneFrame;return {viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,canvas:toRect(c),buffer:[c.width,c.height],quality:document.querySelector("#life-scene select[aria-label=画质]")?.value??"default",place:x.place,action:x.action,drawCalls:x.drawCalls,triangles:x.triangles,rectangles,uncovered:1-area/(innerWidth*innerHeight)};
  });
  const idle=await measure();console.log("idle",width,idle.uncovered);assert.deepEqual(idle.canvas,[0,0,width,height]);assert(idle.uncovered>=.90);
  assert.equal(await q("#scene-composer").isVisible(),false);
  await q("#clock-pause").click();assert.equal(await q("#clock-pause").getAttribute("aria-pressed"),"true");
  const compactLabels=await page.evaluate(()=>{
   const nodes=[...document.querySelectorAll("#wind-nav button:not([hidden]),#scene-talk-toggle")];
   const nav=document.querySelector("#wind-nav").getBoundingClientRect();
   return {room:nav.left-document.querySelector("#wind-time").getBoundingClientRect().right,
    facts:["#time","#hud-place","#hud-action"].map(id=>document.querySelector(id).innerText.trim()),
    controls:nodes.map(n=>{const r=n.getBoundingClientRect();return {isTalk:n.id==="scene-talk-toggle",name:n.getAttribute("aria-label")??n.textContent.trim(),label:n.querySelector("span")?.textContent.trim(),w:r.width,h:r.height};})};
  });
  assert.ok(compactLabels.room>=0,"scene facts do not collide with the icon menu");
  assert.ok(compactLabels.facts.every(Boolean),"scene still says where she is and what she is doing");
  assert.equal(compactLabels.controls.length,8);
  assert.ok(compactLabels.controls.every(n=>n.name&&n.label&&n.w>=44&&n.h>=44),"scene controls keep names and touch targets");
  assert.equal(await q("#hud-action").evaluate(n=>getComputedStyle(n).clipPath),"inset(50%)","action accessible without duplicating the scene");
  assert.equal(await q("#folio-toggle,#folio-menu").count(),0);
  await page.getByRole("button",{name:"和澪说话",exact:true}).focus();
  assert.equal(await q("#scene-talk-toggle").evaluate(n=>n===document.activeElement),true);
  await page.evaluate(()=>document.activeElement.blur());
  await page.mouse.move(width/2,height/2);
  const underside=await page.evaluate(()=>{
   const fade=getComputedStyle(document.querySelector(".wind-air"));
   return {fade:fade.display==="block"&&fade.backgroundImage.includes("radial-gradient"),hits:fade.pointerEvents,
    pausePaint:getComputedStyle(document.querySelector("#clock-pause")).backgroundColor,
    controls:["#scene-transport","#scene-render-mode .life-modes","#scene-camera-toggle","#scene-talk-toggle","#scene-hud-toggle"].map(id=>{
     const n=document.querySelector(id),style=getComputedStyle(n),box=n.getBoundingClientRect();
     return {id,border:style.borderTopWidth,blur:style.backdropFilter,w:box.width,h:box.height};
    })};
  });
  assert.equal(underside.fade,true);assert.equal(underside.hits,"none");
  assert.equal(underside.pausePaint,"rgba(0, 0, 0, 0)","paused light glyph has no idle fill");
  assert.ok(underside.controls.every(n=>n.border==="0px"&&n.blur==="none"),"outlined groups do not creep back into observation");
  assert.ok(underside.controls.filter(n=>n.id.endsWith("-toggle")).every(n=>n.w>=44&&n.h>=44),"small glyphs retain proper hit targets");
  const virtualTime=await q("#time").getAttribute("datetime");
  await page.screenshot({timeout:150000,path:resolve(out,"room-"+width+".png")});
  await q("#scene-talk-toggle").click();await q("#words").fill("草稿，不发送");await q("#words").press("Escape");
  await q("#scene-talk-toggle").click();assert.equal(await q("#words").inputValue(),"草稿，不发送");await q("#words").press("Escape");
  await q("#scene-hud-toggle").click();assert.equal(await q("#wind-frame").isVisible(),false);
  assert.equal(await q(".life-scene").evaluate(n=>getComputedStyle(n,"::after").display),"none","H also restores the untouched lighting");
  assert.equal(await q(".wind-air").isVisible(),false);
  assert.equal(await q("#scene-hud-toggle span").textContent(),"显示界面");assert.equal(await q(".scene-tools").isVisible(),false);
  await page.keyboard.press("h");assert.equal(await q("#wind-frame").isVisible(),true);
  await go(page,"town");await q("#leaf:not([data-flying]) #terrain[data-ready=true]").waitFor();await page.screenshot({timeout:150000,path:resolve(out,"map-"+width+".png")});
  const map=await measure();assert.deepEqual(map.canvas,idle.canvas);assert.equal(await q("#life-canvas").isVisible(),true);
  assert.equal(await q("#scene-sheet").evaluate(x=>x.matches(":modal")),true);assert.equal(await q("#page-observe").evaluate(x=>x.inert),true);
  await go(page,"diary");await q("#page-diary").waitFor();await go(page,"archive");await q("#page-archive").waitFor();
  await settings(page,"saves");await q("#save-file").waitFor();
  await page.keyboard.press("Escape");assert.equal(await q("#scene-sheet").isVisible(),false);
  await openPower(page);await q("#dismiss").click();assert.equal(await q("#scene-composer").isVisible(),false);
  await q('[data-mode="text"]').click();await q("#text-view").waitFor();assert.ok((await q("#prose").innerText()).trim());
  assert.equal(await q("#wind-nav button:visible").count(),7);
  await q('[data-mode="3d"]').click();await q("#life-canvas").waitFor();assert.equal(await q("#time").getAttribute("datetime"),virtualTime);
  if(width===1280){
    // Exercise the same menu shipped in Electron, not a separately mounted story player.
    const openStory=async id=>{await settings(page,"advanced");await q(id).click();};
    await chooseQuality(page,"low");
    await openStory("#try-story-focus");
    assert.equal(await q("#scene-sheet").isVisible(),false);
    await openStory("#try-story-scene");
    const story=q(".scene-performance[open]");
    await story.waitFor({timeout:90000});await story.locator('[data-act="next"]').waitFor({timeout:90000});
    await page.waitForFunction(()=>document.querySelectorAll(".story-actor-mark[hidden]").length===2,undefined,{timeout:90000});
    assert.equal(await q("#time").getAttribute("datetime"),virtualTime);
    await page.screenshot({timeout:150000,path:resolve(out,"mounted-story.png")});
    await q(".scene-return-observe").click();await story.waitFor({state:"detached"});
    assert.equal(await q("#clock-pause").getAttribute("aria-pressed"),"true");
    assert.equal(await q("#time").getAttribute("datetime"),virtualTime);
    assert.equal(await q("#wind-frame").isVisible(),true);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);results.push({idle,compactLabels,mapCanvas:map.canvas,checks:["usable full-bleed scene", "closed idle composer / preserved draft", "pure observation + H restore", "modal map / diary / archive / settings saves", "power separate from speech","text mode / 3D return", "manual pause unchanged", "no external requests"],errors});
  await writeFile(resolve(out,"scene-"+width+".json"),JSON.stringify(results.at(-1),null,2)+"\n");await context.close();
 }
}finally{await browser?.close();server.kill();}
console.log(JSON.stringify(results.map(r=>({viewport:r.idle.viewport,uncovered:r.idle.uncovered,drawCalls:r.idle.drawCalls}))));
