import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir,readFile,writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { go,loadFile,startTown } from "../frontend-browser.mjs";
import { chooseQuality } from "./camera-controls.mjs";
import { canStandInRoom,clearRoomEdge,doorOutside } from "../../src/life3d/indoor-route.ts";

const fixtures="dist/life-evidence/indoor-arrival";
const hudOnly=process.env.HUD_ONLY==="1";
const path=hudOnly?fixtures+(process.env.HUD_EVIDENCE??"-hud"):fixtures;
const capture=process.env.CAPTURE!=="0";
const screenshot=process.env.SCREENSHOT!=="0";
const port=process.env.TEST_PORT||"45261",site="http://127.0.0.1:"+port+"/";
const server=spawn(process.execPath,["tools/serve-town-model.mjs"],{
  env:{...process.env,SHOUJO_TOWN_PORT:port},stdio:["ignore","pipe","inherit"],
});
const errors=[],unexpected=[];
let browser;
try{
  await new Promise((ok,bad)=>{server.stdout.once("data",ok);server.once("exit",bad);});
  console.log("loopback player ready");
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXECUTABLE,args:[
    "--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage",
  ]});
  const context=await browser.newContext({viewport:capture?{width:820,height:540}:{width:640,height:440}, acceptDownloads:true,timezoneId:"Asia/Shanghai"});
  await context.route(/^https?:/,r=>{
    if(r.request().url().startsWith(site)&&!new URL(r.request().url()).pathname.startsWith("/model/"))return r.continue();
    unexpected.push(r.request().url());return r.abort();
  });
  await context.addInitScript(()=>{
    window.actualFrames=[];
    window.actualHudChanges=[];
    document.addEventListener("life-frame",e=>{
      // Reads the actual primary overlay, after the same rendered frame has
      // been presented to the view and the callback has updated the shell.
      queueMicrotask(()=>{
        const frame={...e.detail,hud:document.querySelector("#hud-action")?.textContent,wall:performance.now()};
        window.current=frame;
        if(window.recording)window.actualFrames.push(frame);
        if (window.freezeWalking && frame.arrival?.target===window.freezeWalking &&
            frame.arrival.metres>.60 && !frame.paused) {
          window.freezeWalking=null;
          document.querySelector("#clock-pause").click();
        }
      });
    },true);
    // Verify also between frames: a 500ms world refresh must not flash the
    // "door closed" HUD while the prior public frame is still on-screen.
    new MutationObserver(records=>{
      if(!window.recording)return;
      if(records.some(r=>r.target.nodeType===3?r.target.parentElement?.id==="hud-action":r.target.id==="hud-action")){
        window.actualHudChanges.push({text:document.querySelector("#hud-action")?.textContent,
          renderedAnchor:window.current?.anchor, mode:document.querySelector("#life-scene")?.parentElement?.hasAttribute("data-3d")?"3d":"text"});
      }
    }).observe(document,{subtree:true,characterData:true,childList:true});
  });
  const page=await context.newPage();
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error"&&!m.text().includes("'http://[::1]:*'")) errors.push(m.text());});
  page.setDefaultTimeout(26000);
  await mkdir(path,{recursive:true});
  await page.goto(site+"life.html?meter");console.log("3D entry loaded");
  await startTown(page);console.log("started original town");
  await chooseQuality(page,"low");console.log("selected low graphics on real UI");
  const last=()=>page.evaluate(()=>window.current);
  const wait=(f,args)=>page.waitForFunction(f,args,{timeout:35000});
  const near=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
  const data={origin:site+"life.html?meter",browser:browser.version(),externalRequests:"blocked",capture,timelines:{}};
  for(const [name,source,target,serial,end] of [
    ["tidy","tidy","bedding",5,[.66,0,-1.4]],
    ["wash","bedding","privacy",6,doorOutside],
  ]){
    const still=capture&&(process.env.CAPTURE!=="wash"||name==="wash");
    await loadFile(page,await readFile(fixtures+"/fixture-"+name+".json","utf8"));console.log("Loaded original natural save:",name);
    await go(page,"observe");
    await wait(s=>window.current?.anchor===s && window.current.paused && window.current.rate===1,source);
    if(screenshot&&still&&!hudOnly)await page.screenshot({path:path+"/"+name+"-01-source.png",scale:"css"});
    const first=await last();
    const hudMoving=name==="wash"?"走向浴室门口":"在房间里走过去";
    await page.evaluate(t=>{window.actualFrames=[];window.actualHudChanges=[];window.recording=true;window.freezeWalking=t;},still?target:null);
    await page.locator("#clock-pause").click();
    let moving;
    if(still){
      await wait(t=>window.current?.arrival?.target===t && window.current?.arrival?.metres>.60 && window.current?.paused,target);
      moving=await last();console.log("paused strictly for moving still:",name,moving.arrival.metres);
      if(screenshot)await page.screenshot({path:path+"/"+name+"-02-moving.png",scale:"css"});
      if(hudOnly){
        // Modes are real game buttons. During the paused 3D approach the
        // existing text projection keeps its separate current-state wording.
        await page.locator("[data-mode=text]").click();
        await wait(label=>document.querySelector("#hud-action")?.textContent===label,
          name==="wash"?"浴室门关着":first.hud);
        await page.locator('[data-mode="3d"]').click();
        await wait(label=>document.querySelector("#hud-action")?.textContent===label,hudMoving);
      }
      await wait(t=>window.actualFrames.filter(f=>f.paused&&f.arrival?.target===t).length>=2,target);
      await page.locator("#clock-pause").click();
    }
    await wait(([t,s])=>window.current?.anchor===t&&window.current?.serial===s&&!window.current?.arrival,[target,serial]);
    const arrived=await last();
    if(screenshot&&still&&!hudOnly)await page.screenshot({path:path+"/"+name+"-03-arrived.png",scale:"css"});
    const {all,hudChanges}=await page.evaluate(()=>{
      window.recording=false;return {all:window.actualFrames,hudChanges:window.actualHudChanges};
    });
    const walking=all.filter(f=>f.arrival?.target===target&&!f.paused);
    await writeFile(path+"/"+name+"-rendered-"+(still?"raw":"continuous")+".json",JSON.stringify({first,moving,arrived,all,hudChanges,errors,unexpected},null,2)+"\n");
    assert.ok(walking.length>=(hudOnly?3:4),JSON.stringify({name,frames:walking.length}));
    const inBetween=walking.filter(f=>f.arrival.metres>.12&&f.arrival.metres<f.arrival.length-.12);
    assert.ok(new Set(inBetween.map(f=>f.position.join())).size>=(hudOnly?1:2),"must render interior feet");
    if (still) {
      const held=all.filter(f=>f.paused&&f.arrival);
      assert.ok(held.length>1&&held.every(f=>near(f.position,moving.position)<.001&&f.time===moving.time));
    }
    assert.ok(walking.every((f,i)=>f.rate===1 && !f.paused && f.visible && f.position && canStandInRoom(f.position) &&
      (!i || f.arrival.metres>=walking[i-1].arrival.metres-1e-6)));
    assert.ok(walking.every(f=>f.hud===hudMoving),"visible #hud-action must match every 3D approach frame");
    assert.ok(near(first.position,walking[0].position)<.01);
    assert.ok(near(walking.at(-1).position,end)<.025);
    const firstFinal=all.find(f=>f.anchor===target&&f.serial===serial&&!f.arrival);
    assert.ok(firstFinal);
    if(name==="wash") {
      assert.equal(firstFinal.visible,false);assert.equal(firstFinal.clip,"");assert.equal(firstFinal.position,null);
      assert.equal(firstFinal.camera.mode,"privacy");
      assert.equal(firstFinal.hud,"浴室门关着");
      assert.ok(!hudChanges.some(h=>h.mode==="3d"&&h.text==="浴室门关着"&&h.renderedAnchor!=="privacy"),
        JSON.stringify(hudChanges));
      assert.deepEqual(firstFinal.doorOutside,doorOutside);
      assert.ok(walking.every(f=>f.position[2]<=doorOutside[2]+.001&&f.clip!=="wash"&&f.clip!=="shower"));
    } else {
      assert.equal(firstFinal.visible,true);assert.match(firstFinal.clip,/^make_bed/);
      assert.ok(near(firstFinal.position,end)<1e-6);
      assert.equal(firstFinal.hud,first.hud);
    }
    const gaps=walking.slice(1).map((f,i)=>near(f.position,walking[i].position));
    data.timelines[name]={first,moving:moving??inBetween[0],arrived,walkFrames:walking.length,distinctPositions:new Set(walking.map(f=>f.position.join())).size,
      biggestWalkDelta:Math.max(...gaps),firstFinal,frames:all,hudChanges};
    console.log(name,walking.length,"真实 1× 过路帧",first.position,"→",walking.at(-1).position,
      "行动首帧",firstFinal.anchor,firstFinal.clip,firstFinal.visible, "HUD",hudMoving,"→",firstFinal.hud,"最大相邻位移",Math.max(...gaps));
  }
  assert.deepEqual(errors,[]); assert.deepEqual(unexpected,[]);
  await writeFile(path+"/chromium-real-1x.json",JSON.stringify({...data,errors,unexpected},null,2)+"\n");
  console.log("真实 WebGL；正式自然档；两个 1× 片段；0 外网请求、0 页面异常。");
}finally{await browser?.close();server.kill();}
