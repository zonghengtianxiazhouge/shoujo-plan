import assert from "node:assert/strict";
import {chooseQuality,clickLens,withCameraControls} from "./camera-controls.mjs";
import {go,loadFile,startTown} from "../frontend-browser.mjs";
import {browserRun,out,report,wait} from "./harness.mjs";
import {sceneSamples} from "./samples.mjs";

const samples=sceneSamples("prepare","shower","wash","walk","morning-class","classDrink");
await browserRun(async(page,base)=>{
  page.setDefaultTimeout(60_000);
  const el=s=>page.locator(s),rows=[];
  await page.goto(base+"life.html?meter");
  await startTown(page);
  await chooseQuality(page,"low");
  async function check(key,expected={}){
    const {file,action,site,activity}=samples[key];
    await loadFile(page,file);
    await page.evaluate(()=>{window.current=null;});
    await go(page,"observe");
    const f=await wait(page,{action,paused:true,...expected});
    assert.ok(f.drawCalls>0 && f.triangles>0);
    assert.ok(await el("#wind-time").isVisible());
    assert.ok(await el("#wind-place").isVisible());
    assert.equal(await el("#wind-place").textContent(),site);
    assert.equal(await el("#hud-action").textContent(),activity);
    assert.equal(await el("#scene-action").textContent(),activity);
    // The action caption remains accessible, not painted over the scene.
    assert.equal(await el("#hud-action").evaluate(n=>getComputedStyle(n).clipPath),"inset(50%)");
    rows.push({action,site,activity,anchor:f.anchor,clip:f.clip,visible:f.visible,peers:f.peers});
    return f;
  }
  await check("prepare",{family:"write"});
  await clickLens(page,"hands");
  await wait(page,{frame:"hands"});
  for(const id of ["shower","wash"]){
    const f=await check(id,{anchor:"privacy",visible:false});
    assert.equal(samples[id].activity,"浴室门关着");
    assert.deepEqual(f.props,[]);assert.deepEqual(f.ink,[]);
    assert.ok(await withCameraControls(page,()=>el(".scene-lenses").isHidden()));
  }
  await check("walk",{family:"walk"});
  assert.match(samples.walk.activity,/^前往/);
  await check("morning-class",{place:"classroom"});
  await page.waitForFunction(()=>window.current?.peers>0);
  await page.screenshot({path:out+"/hud-classroom.png"});
  await check("classDrink",{family:"drink_sit",place:"classroom"});
  assert.equal(samples.classDrink.activity,"上课");
  await report("hud",{entry:"life.html",rows});
  console.log("本机 3D 检片：开局、浴室隐私、步行、同学在场和上课时喝水。");
},{width:1280,height:800});
