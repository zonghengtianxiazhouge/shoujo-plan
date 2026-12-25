import { chooseQuality, clickLens, withCameraControls } from "./camera-controls.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {samplesAt} from "./samples.mjs";
import {writeRuntimeCache} from "../../src/storage/schemas.ts";
import {go,manualSave,loadFile,settings,checkpoint,startTown,openComposer,history} from "../frontend-browser.mjs";
import {browserRun,wait,out,report} from "./harness.mjs";
import {verifyFileTransfers} from "./file-browser.mjs";

import {verifyHud} from "./hud-browser.mjs";

if(process.env.TEST_PACK){
  await verifyFileTransfers(process.env.TEST_PACK);
  await verifyHud(process.env.TEST_PACK);
}

const {t,e,origin,samples}=samplesAt([73,263.8,728.75,809,865,1040,1094.3,1096.25,1097.625,1110,1173,1546,8422,14098]);
const {clips}=JSON.parse(await readFile("assets/life3d/motions.json"));
// Keep hardware-backed captures at full quality. On a CPU renderer exercise
// the game's low preset: a single HD screenshot can block longer than a scene.
async function renderingProfile(page){
  const renderer=await page.evaluate(()=>{
    const gl=document.createElement("canvas").getContext("webgl2");
    const ext=gl?.getExtension("WEBGL_debug_renderer_info");
    const name=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):"";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  });
  const software=/swiftshader|llvmpipe|software rasterizer|basic render driver/i.test(renderer);
  console.log("3D renderer:",renderer,software?"(流畅)":"(青庭町 · 高清)");
  return async (p,url,clockPaused=false)=>{
    if(software)await p.setViewportSize(url.includes("studio.html")?{width:640,height:480}:{width:960,height:640});
    await p.goto(url);
    if(url.includes("life.html"))await startTown(p);
    if(clockPaused){
      // The town polls GPU shader compilation on timers. Let it finish before
      // freezing the clock for the restored, frame-stepped checkpoints.
      await p.locator("canvas[data-inventory]").waitFor();
      await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now())+1000));
      await p.clock.fastForward(17);
    }
    if(software){
      if(url.includes("studio.html"))await p.locator("#clip option").first().waitFor({state:"attached"});
      await chooseQuality(p,"low");
    }
    return software?"low":"high";
  };
}
await browserRun(async(page,base)=>{
  const el=s=>page.locator(s);
  const open=await renderingProfile(page);
  // The real player polls every 500 ms. Drive its clock and rendered frames
  // together so GPU speed cannot turn the continuous case into a >2 s seek.
  await page.clock.install();
  await open(page,base+"life.html?meter",true);
  const frames=async n=>{
    for(let i=0;i<n;i++)await page.clock.fastForward(100);
    return page.evaluate(()=>window.current);
  };
  const load=async m=>{
    await loadFile(page,samples.get(m));
    await page.evaluate(()=>window.current=null);
    await go(page,"observe");
  };
  const start30=async (m,action)=>{
    await load(m);
    await el("#speed").selectOption("30");
    const f=await frames(1);
    assert.deepEqual([f.action,f.rate],[action,30]);
  };
  await start30(263.8,"eat-home");
  await page.clock.fastForward(3000);
  const skipped=await frames(1);
  assert.equal(skipped.family,"sleep");
  await start30(263.8,"eat-home");
  assert.equal((await frames(30)).clip,"rise");
  assert.equal((await frames(20)).clip,"lie_down");
  assert.equal((await frames(40)).family,"sleep");
  await page.screenshot({path:out+"/04-sleep.jpg",quality:94});
  await start30(728.75,"sleep");
  assert.equal((await frames(35)).clip,"get_up");
  assert.equal((await frames(40)).clip,"drink");

  // At 120× the gate is visible for just one wall-clock second. Waiting for
  // a GPU screenshot must not advance the town past the next observation.
  const until=async (check,step=500)=>{
    for(let i=0;i<40;i++){
      // While decoding a new GLB, let the browser draw without racing the town.
      const loading=await el(".scene-notice").isVisible();
      if(loading)await page.waitForTimeout(50);
      await page.clock.fastForward(loading?17:step);
      const f=await page.evaluate(()=>window.current);
      if(f && Object.entries(check).every(([k,v])=>f[k]===v))return f;
    }
    assert.fail(JSON.stringify({wanted:check,last:await page.evaluate(()=>window.current)}));
  };
  const capture=name=>page.screenshot({path:out+"/"+name+".jpg",quality:94});
  await load(809);await until({action:"idle"});
  await el("#speed").selectOption("custom");
  await el("#speed-value").fill("120");await el("#speed-value").press("Enter");
  await until({rate:120,place:"street",family:"walk"});await capture("05-depart");
  await until({rate:120,place:"school",family:"walk"});await capture("06-gate");
  await until({place:"classroom"});

  await load(1094.3);await until({action:"staples",family:"choose"});await capture("08-choose");
  await el("#speed").selectOption("30");
  await until({rate:30,action:"staples",clip:"buy"});await capture("09-counter");
  await load(1096.25);await until({rate:1,action:"staples",clip:"buy",anchor:"counter"},17);
  await load(1097.625);
  const midway=await until({rate:1,action:"staples",family:"buy",anchor:"counter"},17);
  assert.match(midway.clip,/^buy__/);
  await report("transitions",await page.evaluate(()=>window.events));
},{width:960,height:640});

await browserRun(async(page,base,context)=>{
  const el=s=>page.locator(s);
  const open=await renderingProfile(page);
  const screenshot=async name=>{
    await page.waitForTimeout(470);
    await page.screenshot({path:out+"/"+name+".jpg",quality:94});
  };
  const at=async(m,check)=>{
    await loadFile(page,samples.get(m));
    await page.evaluate(()=>window.current=null);
    await go(page,"observe");
    return wait(page,check);
  };
  const renderQuality=await open(page,base+"life.html?meter");
  const first=await wait(page,{action:"prepare",clip:"write",rate:1,sceneModel:"town",renderQuality});
  assert.equal(first.peers,0);assert.ok(first.props.includes("prop_pen"));
  await screenshot("01-prepare");
  const desktop=page.viewportSize();
  await page.setViewportSize({width:390,height:844});
  await screenshot("mobile");
  assert.ok(await el("[data-mode=text]").isVisible());
  await page.setViewportSize(desktop);
  await el("#clock-pause").click();const freeze=await wait(page,{paused:true});
  const before=await manualSave(page);
  await go(page,"observe");
  assert.ok(await el("#life-canvas").isVisible());
  await el("[data-mode=text]").click();
  assert.ok(await el("#text-view").isVisible());assert.ok(!await el("#life-canvas").isVisible());
  assert.equal(await el("canvas:visible").count(),0);
  await el("[data-mode='3d']").click();await clickLens(page,"hands");
  const still=await wait(page,{frame:"hands"});
  assert.equal(freeze.time,still.time);assert.equal(freeze.at,still.at);
  assert.equal(await manualSave(page),before);
  await go(page,"observe");await clickLens(page,"life");
  const question="澪，今天过得怎么样？";
  await openComposer(page);
  await el("#words").fill(question);await el("#words").press("Enter");
  assert.equal(await el("#reply-preview p").innerText(),question);
  await settings(page,"general");await el("#advance-hour").click();
  await el("#settings-note").filter({hasText:"已推进一小时"}).waitFor();
  // A reply received in settings goes to history, not a replayed preview.
  await history(page);
  const replies=await el("#thread .message-text").allTextContents();
  assert.equal(replies.length,2);assert.equal(replies[0],question);assert.ok(replies[1].trim().length);
  await screenshot("02-conversation");
  await el("#conversation-close").click();
  const privateShot=await at(73,{action:"shower"});
  assert.equal(privateShot.visible,false);assert.deepEqual(privateShot.props,[]);
  assert.ok(await withCameraControls(page,()=>el(".scene-lenses").isHidden()));
  await screenshot("03-privacy");
  await at(865,{action:"morning-class",family:"lesson"});
  // The town draws generic pupils as scenery. Test the live peers counter
  // when a named classmate (Shiori) is actually present in this save.
  const lesson=await at(1040,{action:"morning-class",family:"lesson"});
  assert.ok(lesson.peers>=1);await screenshot("07-lesson");
  await at(1110,{action:"listen-rain",rain:true});await screenshot("10-rain");
  await at(1173,{action:"afternoon-class",family:"drink_sit"});
  // No invented command to make Mio stop. Her own simulation interrupts this visit.
  const balcony=await at(1546,{action:"balcony-view"});await el("#speed").selectOption("30");
  await wait(page,{rate:30});
  const after=await wait(page,{action:"read",family:"read"});
  assert.notEqual(balcony.serial,after.serial);
  assert.ok(e.historyBetween(origin+1546*60000,origin+1548*60000,new Set(["life.action"]))
    .some(a=>a.payload.serial===balcony.serial&&a.payload.phase==="interrupt"));
  await at(8422,{place:"library",action:"library-read",family:"read"});await screenshot("11-library");
  await at(14098,{place:"canteen",action:"eat-lunch",family:"eat"});await screenshot("12-lunch");
  const friend=await at(10080,{action:"talk-old-friend"});
  assert.deepEqual(friend.partners,["chinatsu"]);await screenshot("13-park");
  const shared=await at(9839,{action:"shared-reading"});
  assert.deepEqual(shared.partners,["shiori"]);await screenshot("14-shared");
  await chooseQuality(page,"low");
  const low=await wait(page,{files:1,renderQuality:"low"});
  const events=await page.evaluate(()=>window.events);
  await page.close();

  // Simulate a clean browser restart with a real unpaused checkpoint and elapsed wall time.
  const restart=await context.newPage();
  // Establish the local storage origin without starting a GLB download which
  // navigation to the game would abort halfway through texture decoding.
  await restart.goto(base+"life3d/places.json");
  const fresh=t.start();fresh.setRate("offline",1);
  await checkpoint(restart,writeRuntimeCache({checkpointWallMs:Date.now()-865*60000,
    snapshot:fresh.snapshot(),offline:{mode:"program"}}));
  await open(restart,base+"life.html?meter");
  const recovered=await wait(restart,{place:"classroom",action:"morning-class"});
  assert.ok(Math.abs(recovered.time-(origin+865*60000))<60000);
  await open(restart,base+"studio.html?meter");
  await wait(restart,{clip:"write"});
  await restart.locator("#mode").selectOption("single");
  const tested=[];
  console.log("正式游戏和离线恢复通过，开始逐个播放检片室动作");
  for(const [id,m] of Object.entries(clips).sort(([a],[b])=>a.localeCompare(b))){
    // Listen before selecting. Both samples must be rendered frames of this
    // clip, not stale samples collected between separate driver round trips.
    const {props,place,anchor}=await restart.evaluate(id=>new Promise((resolve,reject)=>{
      const select=document.querySelector("#clip");
      let first;
      const done=()=>{clearTimeout(timer);document.removeEventListener("life-frame",frame,true)};
      const frame=({detail:f})=>{
        if(f.clip!==id)return;
        if(!first)first=f;
        else if(Math.abs(f.at-first.at)>.045){done();resolve(first)}
      };
      const timer=setTimeout(()=>{done();reject(Error("未看到动作连续播放："+id))},20000);
      document.addEventListener("life-frame",frame,true);
      select.value=id;select.dispatchEvent(new Event("change",{bubbles:true}));
    }),id);
    assert.deepEqual([...props].sort(),[...m.props].sort(),id);
    if(/^(arrive|leave)_(notes|sketch)$/.test(id))assert.deepEqual([place,anchor],["room","desk"],id);
    tested.push(id);
    if(tested.length%50===0)console.log("已播放",tested.length,"个动作");
  }
  await report("play",{first,freeze,still,low,recovered,tested,events});
  console.log("正式游戏通过：读档、暂停、切换、交流、昼夜、上下床、通学、插入喝水、打断、雨天、购物、午餐、阅读、离线恢复；动作播放",tested.length);
});
