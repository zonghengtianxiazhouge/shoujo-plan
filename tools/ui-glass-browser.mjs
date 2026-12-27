import assert from "node:assert/strict";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { go, manualSave, openComposer, settings, startExistingTown } from "./frontend-browser.mjs";

const out="dist/frontend-evidence/glass-motion";
await mkdir(out,{recursive:true});
const record=process.argv.includes("--video");
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,
  reducedMotion:"no-preference",hasTouch:true,...(record?{recordVideo:{dir:out,size:{width:1440,height:900}}}:{})});
const page=await context.newPage(),errors=[],requests=[],evidence={sizes:[],gesture:{},networkRequests:requests};
page.on("pageerror",error=>errors.push(error.message));
await context.route(/^https?:/,route=>{requests.push(route.request().url());return route.abort();});
const settled=()=>page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))));
const pause=ms=>page.waitForTimeout(ms);
async function closeMap(){
  const chart=page.locator("#scene-sheet[open] #page-town #leaf");
  await chart.locator("#terrain").waitFor();
  await chart.locator(".map-return").tap();
  await page.locator("#scene-sheet").waitFor({state:"hidden"});
  assert.equal(await page.locator("#page-observe").evaluate(el=>el.inert),false);
}

async function aligned(selector,itemSelector) {
  await page.waitForFunction(({selector,itemSelector})=>{
    const nav=document.querySelector(selector),plate=nav?.querySelector(".liquid-indicator"),item=nav?.querySelector(itemSelector);
    if(!plate||!item)return false;
    const a=plate.getBoundingClientRect(),b=item.getBoundingClientRect();
    return a.width>0&&Math.abs(a.left-b.left)<1.1&&Math.abs(a.top-b.top)<1.1&&Math.abs(a.width-b.width)<1.1&&Math.abs(a.height-b.height)<1.1;
  },{selector,itemSelector});
}

async function layout(label) {
  const result=await page.evaluate(()=>{
    const targets=[document.documentElement,document.body,document.querySelector("#player"),document.querySelector("#page-host"),
      document.querySelector(".shell-page:not([inert])"),document.querySelector(".shell-compose")];
    const failures=[];
    for(const el of targets) {
      if(!el||!el.getClientRects().length)continue;
      const r=el.getBoundingClientRect();
      if(r.left<-.6||r.right>innerWidth+.6||el.scrollWidth>el.clientWidth+1)failures.push(el.id||el.className||el.tagName);
    }
    const compose=document.querySelector(".shell-compose");
    if(compose.getClientRects().length&&compose.getBoundingClientRect().bottom>innerHeight+.6)failures.push("composer bottom");
    return {width:innerWidth,height:innerHeight,failures};
  });
  assert.deepEqual(result.failures,[],label);evidence.sizes.push({label,...result});
}

try {
  await startExistingTown(page);
  await page.locator("#hud-place").filter({hasText:"澪的公寓"}).waitFor();
  await page.locator("#clock-pause").click();
  const initial=await manualSave(page);
  await openComposer(page);await settled();
  const draft="先留在这里的一句话。";
  await page.locator("#words").fill(draft);
  const scene=await page.locator("#page-observe").boundingBox();
  await page.screenshot({path:out+"/after-1440.png"});

  // The atlas owns its own return button and closes to the fixed scene.
  await page.locator('#folio-toggle').tap();
  await page.locator('#folio-menu[open] #shell-nav button[data-page="town"]').tap();
  await page.locator("#scene-sheet[open] #page-town").waitFor();await settled();
  assert.deepEqual(await page.locator("#page-observe").boundingBox(),scene);
  assert.ok(await page.locator("#scene-sheet").evaluate(el=>el.matches(":modal")));
  assert.ok(await page.locator("#page-observe").evaluate(el=>el.inert));
  await page.screenshot({path:out+"/map-overlay.png"});
  await closeMap();
  await page.locator('#folio-toggle').tap();
  await page.locator('#folio-menu[open] #shell-nav button[data-page="settings"]').tap();
  await page.locator("#scene-sheet[open] #page-settings").waitFor();await settled();
  await settings(page,"appearance");
  await aligned(".settings-menu",'[aria-selected="true"]');
  await page.screenshot({path:out+"/settings-1440.png"});
  await page.locator('#scene-sheet button[data-page="observe"]').tap();
  await page.locator("#scene-sheet").waitFor({state:"hidden"});
  await openComposer(page);
  assert.equal(await page.locator("#words").inputValue(),draft);
  assert.deepEqual(await page.locator("#page-observe").boundingBox(),scene);
  evidence.gesture={modalTouch:true,sceneUnchanged:true,draftPreserved:true};
  await settings(page,"appearance");
  await page.locator('input[name="theme"][value="dark"]').check();
  await go(page,"observe");await settled();await page.screenshot({path:out+"/dark-1440.png"});
  await settings(page,"appearance");await page.locator('input[name="theme"][value="light"]').check();
  await page.emulateMedia({reducedMotion:"reduce"});
  for(const [width,height] of [[1920,1080],[1440,900],[1280,720],[768,1024],[390,844],[320,568]]) {
    await page.setViewportSize({width,height});await go(page,"observe");await pause(100);
    await layout(width+" observe");
    if(width===390)await page.screenshot({path:out+"/after-390.png"});
    await go(page,"town");await layout(width+" town");await closeMap();
    await settings(page,"models");await layout(width+" models");
    await aligned(".settings-menu",'[aria-selected="true"]');
  }
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await manualSave(page),initial,"UI motion and appearance preserve the paused world exactly");
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  await writeFile(out+"/verification.json",JSON.stringify({...evidence,errors,worldUnchanged:true},null,2)+"\n");
  console.log("Component UI: touch navigation, modal overlay, settings lens, six widths, light/dark, draft and paused world preserved. No unstubbed requests.");
} finally {
  const video=record?page.video():undefined;
  await context.close();
  if(video)await rename(await video.path(),out+"/ui-demo.webm");
  await browser.close();
}
