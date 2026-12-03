import assert from "node:assert/strict";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { go, manualSave, settings, startExistingTown } from "./frontend-browser.mjs";

const out="dist/frontend-evidence/glass-motion";
await mkdir(out,{recursive:true});
const record=process.argv.includes("--video");
const browser=await chromium.launch(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{});
const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,
  reducedMotion:"no-preference",hasTouch:true,...(record?{recordVideo:{dir:out,size:{width:1440,height:900}}}:{})});
const page=await context.newPage(),errors=[],requests=[],evidence={sizes:[],gesture:{},networkRequests:requests};
page.on("pageerror",error=>errors.push(error.message));
await context.route(/^https?:/,route=>{requests.push(route.request().url());return route.abort();});
const settled=()=>page.evaluate(()=>Promise.all(document.querySelector("#page-host").getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
const pause=ms=>page.waitForTimeout(ms);

async function aligned(selector,itemSelector) {
  await page.waitForFunction(({selector,itemSelector})=>{
    const nav=document.querySelector(selector),plate=nav.querySelector(".liquid-indicator"),item=nav.querySelector(itemSelector);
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
  await page.locator("#text-place").filter({hasText:"澪的公寓"}).waitFor();
  await page.locator("#clock-pause").click();
  const initial=await manualSave(page);
  await go(page,"observe");await settled();
  const draft="先留在这里的一句话。";
  await page.locator("#words").fill(draft);
  await aligned(".shell-navigation",'[aria-current="page"]');
  await page.screenshot({path:out+"/after-1440.png"});
  const bounds=await page.locator("#page-host").boundingBox();
  // Start on the page surface, not a real control (new observation cards can
  // place the diary button at the old fixed coordinate). Controls must keep
  // their normal touch behavior, and the swipe assertions below remain exact.
  const x=bounds.x+bounds.width*.76;
  const y=await page.evaluate(({x,bounds})=>{
    for(const offset of [36,64,92,120,156,192,228]){
      const y=bounds.y+offset, el=document.elementFromPoint(x,y);
      if(el?.closest("#page-observe") && !el.closest("a,button,input,textarea,select,label,summary,nav,[data-no-swipe]"))return y;
    }
    return null;
  },{x,bounds});
  assert.notEqual(y,null,"observation must leave a swipeable surface");
  const cdp=await context.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
  for(const amount of [.08,.16,.24,.34]) {
    await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x-bounds.width*amount,y}]});await pause(24);
  }
  const mid=await page.evaluate(()=>{
    const host=document.querySelector("#page-host").getBoundingClientRect();
    return {active:document.querySelector("#player").dataset.page,
      pages:[...document.querySelectorAll("#page-host > :not([hidden])")].map(el=>({id:el.id,x:el.getBoundingClientRect().left-host.left})),
      plateY:document.querySelector(".shell-navigation .liquid-indicator").getBoundingClientRect().top};
  });
  assert.equal(mid.active,"observe","a preview must not commit early");
  assert.ok(mid.pages.find(p=>p.id==="page-observe")?.x < -bounds.width*.15,"page follows the actual touch distance");
  assert.equal(mid.pages.length,2,"only neighboring pages are exposed during drag");
  await page.screenshot({path:out+"/gesture-midpoint.png"});
  await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await page.locator('#player[data-page="town"]').waitFor();await settled();
  await aligned(".shell-navigation",'[aria-current="page"]');
  assert.equal(await page.locator("#words").inputValue(),draft);
  evidence.gesture={mid,committed:"town",draftPreserved:true};

  await go(page,"town");await settled();
  const from=await page.locator('button[data-page="town"]').boundingBox(),to=await page.locator('button[data-page="settings"]').boundingBox();
  await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();
  await page.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:12});await page.mouse.up();
  await page.locator('#player[data-page="settings"]').waitFor();await settled();
  await aligned(".shell-navigation",'[aria-current="page"]');
  await settings(page,"appearance");
  await aligned(".settings-menu",'[aria-selected="true"]');
  await page.screenshot({path:out+"/settings-1440.png"});
  await page.locator('input[name="theme"][value="dark"]').check();
  await go(page,"observe");await settled();await page.screenshot({path:out+"/dark-1440.png"});
  await settings(page,"appearance");await page.locator('input[name="theme"][value="light"]').check();
  await page.emulateMedia({reducedMotion:"reduce"});
  for(const [width,height] of [[1920,1080],[1440,900],[1280,720],[768,1024],[390,844],[320,568]]) {
    await page.setViewportSize({width,height});await go(page,"observe");await pause(100);
    await aligned(".shell-navigation",'[aria-current="page"]');await layout(width+" observe");
    if(width===390)await page.screenshot({path:out+"/after-390.png"});
    await go(page,"town");await layout(width+" town");
    await settings(page,"models");await layout(width+" models");
    await aligned(".settings-menu",'[aria-selected="true"]');
  }
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await manualSave(page),initial,"UI motion and appearance preserve the paused world exactly");
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  await writeFile(out+"/verification.json",JSON.stringify({...evidence,errors,worldUnchanged:true},null,2)+"\n");
  console.log("Glass UI: real touch following, nav drag, two aligned lenses, six widths, light/dark, draft and exact paused-world preservation passed; HTTP(S)=0.");
} finally {
  const video=record?page.video():undefined;
  await context.close();
  if(video)await rename(await video.path(),out+"/ui-demo.webm");
  await browser.close();
}
