import { chooseQuality, clickLens, withCameraControls } from "./camera-controls.mjs";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {go,loadFile,startTown} from "../frontend-browser.mjs";
import {browserRun,out,report,wait} from "./harness.mjs";
import {samplesAt} from "./samples.mjs";

// Run the same self-contained file a player double-clicks, offline, with real saves.
export async function verifyHud(pack){
  const {samples}=samplesAt([73,127,815,865,1173]);
  await browserRun(async(page)=>{
    page.setDefaultTimeout(25000);
    const el=s=>page.locator(s), rows=[];
    const url=file=>pathToFileURL(resolve(pack,file)).href;
    await page.goto(url("打开3D.html")+"?meter");
    await startTown(page);
    await chooseQuality(page,"low");
    const caption=el(".life-scene figcaption");
    async function check(action,lines,expected={}){
      const f=await wait(page,{action,...expected});
      assert.ok(f.drawCalls>0 && f.triangles>0);
      const hud=el("#scene-facts");
      if(await el("#wind-frame").count()){
        assert.ok(await el("#wind-time").isVisible());
        assert.ok(await el("#wind-place").isVisible());
        assert.equal(await el("#wind-place").textContent(),lines[0]);
        assert.equal(await el("#hud-action").textContent(),lines[1]);
        // Only the place is printed over the picture; keep the caption accessible.
        assert.equal(await el("#hud-action").evaluate(n=>getComputedStyle(n).clipPath),"inset(50%)");
      } else if(await hud.count()){
        assert.ok(await hud.isVisible());
        assert.deepEqual(await el("#hud-place,#hud-action").allInnerTexts(),lines);
      } else {
        assert.ok(await caption.isVisible());
        assert.deepEqual((await caption.innerText()).trim().split(/\s*\n+\s*/),lines);
      }
      assert.equal(await el(".life-scene details,.life-scene progress,.life-scene time").count(),0);
      rows.push({action,lines,anchor:f.anchor,clip:f.clip,visible:f.visible,peers:f.peers});
      return f;
    }
    async function load(m){
      await loadFile(page,samples.get(m));
      await page.evaluate(()=>{window.current=null});
      await go(page,"observe");
    }
    await check("prepare",["澪的公寓","预习"],{family:"write"});
    assert.ok(await page.getByRole("button",{name:"场景",exact:true}).isVisible());
    await clickLens(page,"hands");
    await wait(page,{frame:"hands"});
    for(const [m,id] of [[73,"shower"],[127,"wash"]]){
      await load(m);
      const f=await check(id,["澪的公寓","浴室门关着"],{anchor:"privacy",visible:false});
      assert.deepEqual(f.props,[]);assert.deepEqual(f.ink,[]);
      assert.ok(await withCameraControls(page,()=>el(".scene-lenses").isHidden()));
    }
    await load(815);
    const crossing=await wait(page,{action:"walk"});
    assert.equal(crossing.family,"walk");
    await check("walk",["居民街道 → 学校正门","前往高二教室"]);
    await load(865);
    const lesson=await check("morning-class",["高二教室","上课"]);
    assert.ok(lesson.peers>0); // the actual scene still draws the real public peers
    await page.screenshot({path:out+"/hud-classroom.png"});
    await load(1173);
    await check("afternoon-class",["高二教室","上课"],{family:"drink_sit"});
    // Real fallback: double-clicking the unpacked server-only HTML cannot fetch its GLBs.
    await page.goto(url("dist/life.html"));
    await startTown(page);
    await el(".scene-notice button").waitFor();
    assert.match(await el(".scene-notice p").innerText(),/打开3D\.html/);
    await el(".scene-notice button").click();
    assert.ok(await el("#text-view").isVisible());
    assert.ok(await el(".life-scene").isHidden());
    await report("hud",{entry:"file://打开3D.html",network:"offline",rows,wrongEntryTextFallback:true});
    console.log("断网场景 HUD：开局/两种浴室隐私/步行/同学在场/并行喝水、错误入口转文字通过。");
  },{width:960,height:640},{fileOnly:true});
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  await verifyHud(process.env.TEST_PACK??"dist/少女计划");
