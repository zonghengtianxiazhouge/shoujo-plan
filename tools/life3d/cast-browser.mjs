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
const initial=world.start(), room=pauseSave(world.start());
initial.advanceVirtual(865*60000);
const moment=observeWorld(initial,world.config.life).town;
assert.equal(moment.location,"classroom");
assert.ok(ids.every(id=>moment.present.some(p=>p.id===id)));
const classroom=pauseSave(initial);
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
    for(let i=0;i<120;i++){
      const f=await page.evaluate(()=>window.current);
      if(f?.place===place&&Array.isArray(f.castAssets)&&JSON.stringify([...f.castAssets].sort())===JSON.stringify(expected))return;
      await page.waitForTimeout(60);
    }
    throw Error("没有看到预期同场模型："+JSON.stringify(await page.evaluate(()=>window.current)));
  };
  await settle(classroom,"classroom",files);
  assert.equal(await page.locator("#clock-pause").getAttribute("aria-pressed"),"true");
  await withCameraControls(page,()=>page.getByRole("button",{name:"同场镜头",exact:true}).click());
  await page.waitForFunction(()=>window.current?.frame==="cast");
  assert.equal(await withCameraControls(page,()=>page.getByRole("button",{name:"同场镜头",exact:true}).getAttribute("aria-pressed")),"true");
  assert.equal(await page.evaluate(()=>window.current.frame),"cast");
  assert.deepEqual(readManualSave(await manualSave(page)).world,readManualSave(classroom).world);
  await settle(privateRoom,"room",[]);
  assert.ok(await withCameraControls(page,()=>page.locator(".scene-lenses").isHidden()));
  await settle(room,"room",[]); // Characters cannot retain their previous models onscreen.
  await settle(classroom,"classroom",files);
  console.log("本机 3D 检片：四人同场、离场清空、隐私镜头及同场取景不改变存档世界。");
},{width:1280,height:800});
