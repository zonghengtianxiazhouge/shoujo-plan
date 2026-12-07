import { chooseQuality, withCameraControls } from "./camera-controls.mjs";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {officialTown} from "../../src/app/town-session.ts";
import {observeWorld} from "../../src/observation/adapter.ts";
import {townLife} from "../../src/content/town/life.ts";
import {readManualSave,writeManualSave} from "../../src/storage/schemas.ts";
import {go,loadFile,manualSave,startTown} from "../frontend-browser.mjs";
import {browserRun} from "./harness.mjs";

const ids=["chinatsu","rina","shiori"];
const files=["chinatsu","new_friend","rina"];
const world=officialTown(), life=townLife();
const pauseSave = snapshot => writeManualSave({...snapshot,clock:{...snapshot.clock,paused:true}});
const initial=world.start(), room=pauseSave(initial.snapshot());
initial.advanceVirtual(1180*60000);
const moment=observeWorld(initial,life).town;
assert.equal(moment.location,"classroom");
assert.ok(ids.every(id=>moment.present.some(p=>p.id===id)));
const classroom=pauseSave(initial.snapshot());
const bath=world.start();bath.advanceVirtual(73*60000);
const privateRoom=pauseSave(bath.snapshot());
const packed=pathToFileURL(resolve(process.env.TEST_PACK??"dist/少女计划","打开3D.html")).href;
await browserRun(async page=>{
  page.setDefaultTimeout(45000);
  console.log("Starting browser");
  await page.goto(packed+"?meter");
  await startTown(page);
  await chooseQuality(page,"low");
  const settle=async (file,place,expected)=>{
    console.log("Loading",place,expected);
    await loadFile(page,file);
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
  await page.locator("[data-mode=text]").click();
  assert.ok(await page.locator("#life-scene").isHidden());
  await page.locator("[data-mode='3d']").click();
  await settle(classroom,"classroom",files);
  console.log("正式直开版离线验证：四人真实同场、离场清空、3D/文字切换及旧档世界状态不变。");
},{width:1280,height:800},{fileOnly:true});
