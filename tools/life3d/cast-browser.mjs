import { chooseQuality, withCameraControls } from "./camera-controls.mjs";
import assert from "node:assert/strict";
import {officialTown} from "../../src/app/town-session.ts";
import {observeWorld} from "../../src/observation/adapter.ts";
import {readManualSave,writeManualSave} from "../../src/storage/schemas.ts";
import {go,loadFile,manualSave,startTown} from "../frontend-browser.mjs";
import {browserRun} from "./harness.mjs";
import {sceneSamples} from "./samples.mjs";

const ids=["chinatsu","rina","shiori"];
const files=["chinatsu","new_friend","rina"];
const world=officialTown();
const pauseSave = e => {e.setPaused(true);return writeManualSave(e.snapshot());};
function classroomFile(){
  const e=world.start();
  for(let minute=0;minute<=3*1440;minute++){
    const shot=observeWorld(e,world.config.life).town;
    if(shot.location==="classroom"&&ids.every(id=>shot.present.some(p=>p.id===id)))return pauseSave(e);
    e.advanceVirtual(60_000);
  }
  assert.fail("三天正式模拟中没有见到四人同场");
}
const classroom=classroomFile(),room=pauseSave(world.start());
const privateRoom=sceneSamples("shower").shower.file;
await browserRun(async (page,base)=>{
  page.setDefaultTimeout(45000);
  console.log("Starting browser");
  await page.goto(base+"life.html?meter");
  await startTown(page);
  await chooseQuality(page,"low");
  const settle=async (file,place,expected)=>{
    console.log("Loading",place,expected);
    await loadFile(page,file);
    await page.evaluate(()=>{window.current=null;});
    await go(page,"observe");
    await page.waitForFunction(({place,expected})=>{
      const shot=window.current;
      return shot?.paused&&shot.place===place&&Array.isArray(shot.castAssets)
        &&JSON.stringify([...shot.castAssets].sort())===JSON.stringify(expected);
    },{place,expected});
    const frame=await page.evaluate(()=>window.current);
    assert.ok(frame.drawCalls>0&&frame.triangles>0);
    assert.equal(new Set(frame.castAssets).size,expected.length);
    return frame;
  };
  await settle(classroom,"classroom",files);
  assert.equal(await page.locator("#clock-pause").getAttribute("aria-pressed"),"true");
  await withCameraControls(page,()=>page.getByRole("button",{name:"同场镜头",exact:true}).click());
  await page.waitForFunction(()=>window.current?.frame==="cast");
  assert.equal(await withCameraControls(page,()=>page.getByRole("button",{name:"同场镜头",exact:true}).getAttribute("aria-pressed")),"true");
  assert.equal(await page.evaluate(()=>window.current.frame),"cast");
  assert.deepEqual(readManualSave(await manualSave(page)).world,readManualSave(classroom).world);
  const privateFrame=await settle(privateRoom,"room",[]);
  assert.equal(privateFrame.camera.mode,"privacy");
  assert.equal(privateFrame.position,null);
  assert.ok(await withCameraControls(page,()=>page.locator(".scene-lenses").isHidden()));
  const alone=await settle(room,"room",[]);
  assert.ok(alone.visible);
  const restored=await settle(classroom,"classroom",files);
  assert.ok(restored.peers>=ids.length);
  console.log("本机 3D 检片：四人同场、离场清空、隐私镜头及同场取景不改变存档世界。");
},{width:1280,height:800});
