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
  for(const [key,expected] of [
    ["prepare",{family:"write"}],
    ["shower",{anchor:"privacy",visible:false}],
    ["wash",{anchor:"privacy",visible:false}],
    ["walk",{family:"walk"}],
    ["morning-class",{place:"classroom"}],
    ["classDrink",{family:"drink_sit",place:"classroom"}],
    ["prepare",{family:"write"}],
  ]){
    const shot=await check(key,expected);
    const screen=el("#life-canvas");
    if(expected.anchor==="privacy"){
      assert.equal(samples[key].activity,"浴室门关着");
      assert.deepEqual(shot.props,[]);assert.deepEqual(shot.ink,[]);
      assert.equal(shot.position,null);
      assert.ok(await withCameraControls(page,()=>el(".scene-lenses").isHidden()));
      assert.equal(await screen.getAttribute("data-life-ready"),null);
    }else{
      assert.notEqual(await screen.getAttribute("data-life-ready"),null);
      if(key==="prepare"){
        await clickLens(page,"hands");await wait(page,{frame:"hands"});
      }else if(key==="walk")assert.match(samples.walk.activity,/^前往/);
      else if(key==="morning-class"){
        await page.waitForFunction(()=>window.current?.peers>0);
        await page.screenshot({path:out+"/hud-classroom.png"});
      }else assert.equal(samples.classDrink.activity,"上课");
    }
  }
  await report("hud",{entry:"life.html",rows});
  console.log("本机 3D 检片：开局、浴室隐私、步行、同学在场和上课时喝水。");
},{width:1280,height:800});
