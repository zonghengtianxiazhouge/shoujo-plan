// Real renderer + public town. All assets are local; no model/network mocks or invented view data.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "playwright-core";
import {checkpoint} from "./frontend-browser.mjs";
import {chooseQuality} from "./life3d/camera-controls.mjs";
import {officialTown} from "../src/app/town-session.ts";
import {writeRuntimeCache} from "../src/storage/schemas.ts";

const port=process.env.TEST_PORT??"45351",base="http://127.0.0.1:"+port+"/";
const out=process.env.SCENE_EVIDENCE??"dist/page-edge";await mkdir(out,{recursive:true});
const server=spawn(process.execPath,["tools/serve-town-model.mjs"],{env:{...process.env,SHOUJO_TOWN_PORT:port},stdio:["ignore","pipe","inherit"]});
let browser;

try {
 await new Promise((ok,no)=>{server.stdout.once("data",ok);server.once("error",no);server.once("exit",c=>no(Error("server exit "+c)));});
 browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking"]});
 for(const [width,height,deviceScaleFactor] of [[1280,720,1],[390,844,1]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor,reducedMotion:"reduce"});
  const blocked=[],errors=[];
  await context.route(/^https?:/,r=>r.request().url().startsWith(base)?r.continue():(blocked.push(r.request().url()),r.abort()));
  const page=await context.newPage();page.setDefaultTimeout(90_000);page.on("pageerror",e=>errors.push(e.message));
  await page.addInitScript(()=>document.addEventListener("life-frame",e=>{window.sceneFrame=e.detail},true));
  // A real formal town snapshot already visited; progressive discovery itself is not disabled or bypassed.
  await page.goto(base+"town?mode=campus",{waitUntil:"domcontentloaded"});
  await checkpoint(page,writeRuntimeCache({snapshot:officialTown().start(undefined,"school").snapshot(),checkpointWallMs:await page.evaluate(()=>Date.now())}));
  await page.goto(base+"life.html?meter",{waitUntil:"domcontentloaded"});
  const q=s=>page.locator(s);await q("#clock-pause").waitFor();if(await q("#clock-pause").getAttribute("aria-pressed")!=="true")await q("#clock-pause").click();
  await page.waitForFunction(()=>window.sceneFrame?.triangles>0&&window.sceneFrame?.visible,undefined,{timeout:90000});

  // Keep software WebGL captures in the same budget as scene-first-browser.
  // The ordinary packaged game still boots at its chosen display quality.
  await chooseQuality(page,"low");
  const shot=async id=>{await page.screenshot({path:resolve(out,id+"-"+width+".png"),timeout:150_000});};
  const active=async leaf=>assert.equal(await q("#wind-nav [aria-pressed=true]").getAttribute("data-leaf"),leaf);
  const time=await q("#time").getAttribute("datetime");
  await shot("observe");
  await page.keyboard.press("Escape");await q("#settings-general").waitFor();await active("settings");
  await page.keyboard.press("b");await q("#scene-sheet").waitFor({state:"hidden"});
  await q("#wind-nav [data-leaf=scrapbook]").click();
  await q("#page-scrapbook").waitFor();await active("scrapbook");
  await page.keyboard.press("e");await active("archive");
  await page.keyboard.press("q");await active("scrapbook");await shot("scrapbook");
  for(const leaf of ["diary","archive","town","settings"]){
    await q('#wind-nav [data-leaf="'+leaf+'"]').click();
    await q("#page-"+leaf).waitFor();await active(leaf);
    if(leaf==="town")await q("#leaf:not([data-flying]) #terrain[data-ready=true]").waitFor();
    await shot(leaf);
    if(leaf==="town")await page.keyboard.press("Escape");
  }
  await page.keyboard.press("Escape");await q("#power").click();
  await q("#panel").waitFor();await shot("power");
  for (const key of ["gift","passage","oracle","weather"]) {
    await q("#tab-"+key).click();
    assert.ok(await q("#power-"+key).isVisible());
    assert.equal(await q("#panel .power-card:visible").count(),1);
  }
  await page.keyboard.press("Escape");
  await q("#watch-target").click();await shot("watch");await page.keyboard.press("Escape");
  await q("#scene-talk-toggle").click();
  await q("#words").fill("晚上好，澪。");await q("#fold-chat").click();
  await q("#scene-talk-toggle").click();assert.equal(await q("#words").inputValue(),"晚上好，澪。");
  await shot("float");await q("#words").press("Enter");await q("#reply-preview").waitFor();
  await q("#words").fill("今天过得怎么样？");
  await shot("talk");assert.equal(await q("#reply-preview strong").textContent(),"你");
  await q("#conversation-history").click();await shot("history");await page.keyboard.press("Escape");
  assert.equal(await q("#words").inputValue(),"今天过得怎么样？");
  assert.equal(await q("#time").getAttribute("datetime"),time);
  if(width===1280){
    await q("#fold-chat").click();await q("#speed").selectOption("60");
    await q("#clock-pause").click();
    await q("#scene-talk-toggle").click();
    // Read the visible reply before a slow software-GL screenshot can outlast the bubble.
    const reply=q('#reply-preview[data-speaker="mio"]:not([data-silent]) p');
    await reply.waitFor({timeout:85000});
    assert.ok((await reply.innerText()).trim());
    await shot("reply");
    assert.equal(await q("#words").inputValue(),"今天过得怎么样？");
    await q("#fold-chat").click();await q("#clock-pause").click();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);await context.close();
  console.log("窗风",width,"OK");
 }
}finally{await browser?.close();server.kill();}
