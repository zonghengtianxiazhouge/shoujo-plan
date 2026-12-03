import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {samplesAt} from "./samples.mjs";
import {writeRuntimeCache} from "../../src/storage/schemas.ts";
import {go,manualSave,loadFile,settings,checkpoint} from "../frontend-browser.mjs";
import {browserRun,wait,out,report} from "./harness.mjs";

const {t,e,origin,samples}=samplesAt([73,263.8,728.75,809,865,1094.3,1096.25,1097.625,1110,1173,1546,8422,14098]);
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
  console.log("3D renderer:",renderer,software?"(流畅)":"(高清)");
  return async (p,url)=>{
    if(software)await p.setViewportSize({width:960,height:640});
    await p.goto(url);
    if(software){
      if(url.includes("studio.html"))await p.locator("#clip option").first().waitFor({state:"attached"});
      await p.locator('[aria-label="画质"]').selectOption("low");
    }
  };
}
await browserRun(async(page,base)=>{
  const el=s=>page.locator(s);
  const open=await renderingProfile(page);
  // The real player polls every 500 ms. Drive its clock and rendered frames
  // together so GPU speed cannot turn the continuous case into a >2 s seek.
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now()+1000));
  await open(page,base+"life.html?meter");
  await el("canvas[data-inventory]").waitFor();
  const frames=async n=>{
    for(let i=0;i<n;i++)await page.clock.fastForward(100);
    return page.evaluate(()=>window.current);
  };
  const start30=async (m,action)=>{
    await loadFile(page,samples.get(m));
    await go(page,"observe");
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
  const preset=async n=>{
    if(n===120){
      await el("#speed").selectOption("custom");
      await el("#speed-value").fill("120");await el("#speed-value").press("Enter");
    }else await el("#speed").selectOption(String(n));
    await wait(page,{rate:n});
  };
  await open(page,base+"life.html?meter");
  const first=await wait(page,{action:"prepare",clip:"write",rate:1});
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
  await el("[data-mode=text]").click();
  assert.ok(await el("#text-view").isVisible());assert.ok(!await el("canvas").isVisible());
  await el("[data-mode='3d']").click();await el("[data-lens=hands]").click();
  const still=await wait(page,{frame:"hands"});
  assert.equal(freeze.time,still.time);assert.equal(freeze.at,still.at);
  assert.equal(await manualSave(page),before);
  await go(page,"observe");await el("[data-lens=life]").click();
  await el("#words").fill("澪，今天过得怎么样？");await el("#words").press("Enter");
  await settings(page,"general");await el("#advance-hour").click();
  await el("#settings-note").filter({hasText:"已推进一小时"}).waitFor();
  await go(page,"observe");assert.ok((await el("#reply-preview p").innerText()).length);
  await screenshot("02-conversation");
  const privateShot=await at(73,{action:"shower"});
  assert.equal(privateShot.visible,false);assert.deepEqual(privateShot.props,[]);
  assert.ok(await el(".scene-lenses").isHidden());
  await screenshot("03-privacy");
  await at(809,{action:"idle"});await preset(120);
  await wait(page,{place:"street",family:"walk"});await screenshot("05-depart");
  await wait(page,{place:"school",family:"walk"});await screenshot("06-gate");
  await wait(page,{place:"classroom"});
  const lesson=await at(865,{action:"morning-class",family:"lesson"});
  assert.ok(lesson.peers>=1);await screenshot("07-lesson");
  await at(1094.3,{action:"staples",family:"choose"});await screenshot("08-choose");
  await preset(30);await wait(page,{action:"staples",clip:"buy"});await screenshot("09-counter");
  await at(1096.25,{action:"staples",clip:"buy",anchor:"counter"});
  const midway=await at(1097.625,{action:"staples",family:"buy",anchor:"counter"});
  assert.match(midway.clip,/^buy__/);
  await at(1110,{action:"listen-rain",rain:true});await screenshot("10-rain");
  await at(1173,{action:"afternoon-class",family:"drink_sit"});
  // No invented command to make Mio stop. Her own simulation interrupts this visit.
  const balcony=await at(1546,{action:"balcony-view"});await preset(30);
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
  await el('[aria-label="画质"]').selectOption("low");
  const low=await wait(page,{files:1});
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
  for(const [id,m] of Object.entries(clips).sort(([a],[b])=>a.localeCompare(b))){
    await restart.locator("#clip").selectOption(id);
    const f=await wait(restart,{clip:id});
    assert.deepEqual([...f.props].sort(),[...m.props].sort(),id);
    await restart.waitForFunction(t=>Math.abs(window.current.at-t)>.045,f.at);
    tested.push(id);
  }
  await report("play",{first,freeze,still,low,recovered,tested,events});
  console.log("正式游戏通过：读档、暂停、切换、交流、昼夜、上下床、通学、插入喝水、打断、雨天、购物、午餐、阅读、离线恢复；动作播放",tested.length);
});
