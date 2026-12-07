import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { officialTown } from "../../src/app/town-session.ts";
import { writeManualSave } from "../../src/storage/schemas.ts";
import { startTown, loadFile, go, manualSave } from "../frontend-browser.mjs";
import { browserRun, out } from "./harness.mjs";

const world=officialTown();
function save(minutes,paused){
  const e=world.start();e.advanceVirtual(minutes*60000);
  const data=e.snapshot();data.clock.paused=paused;return writeManualSave(data);
}
await browserRun(async(page,base)=>{
  page.setDefaultTimeout(65000);
  const q=s=>page.locator(s), current=()=>page.evaluate(()=>window.current);
  await page.goto(base+"life.html?meter");await startTown(page);
  const panel=async(open=true)=>{const b=q("#scene-camera-toggle");if((await b.getAttribute("aria-expanded")==="true")!==open)await b.click();};
  await panel();await q('[aria-label="画质"]').selectOption("low");await panel(false);
  const mode=async m=>{await panel();await q('[data-camera-mode="'+m+'"]').click();await panel(false);};
  const seen=async fn=>{await page.waitForFunction(fn,undefined,{timeout:60000});return current();};
  const settled=async(source,fn)=>{
    await loadFile(page,source);await page.evaluate(()=>window.current=null);await go(page,"observe");return seen(fn);
  };
  const snap=async name=>{console.log("capture",name);await page.screenshot({path:out+"/camera-"+name+".png"});};
  const shots={};
  const initial=await seen(()=>window.current?.action==="prepare" && window.current.camera.mode==="auto");
  console.log("real main observer",initial.place,initial.action);
  await settled(save(0,true),()=>window.current?.action==="prepare"&&window.current.paused);
  await snap("01-auto");shots.auto=(await current()).camera;
  console.log("before save");const baseline=await manualSave(page);console.log("saved");await go(page,"observe");
  console.log("free input");await mode("free");await seen(()=>window.current?.camera.mode==="free");
  const canvas=q("#life-canvas");await canvas.focus();
  console.log("free mode active");await canvas.press("ArrowLeft");await canvas.press("Shift+ArrowRight");await canvas.press("-");
  await page.waitForFunction(start=>(window.current?.camera?.eye??[]).some((v,i)=>Math.abs(v-start[i])>.01),shots.auto.eye);
  shots.free=(await current()).camera;await snap("02-free");
  await mode("fixed");await seen(()=>window.current?.camera.mode==="fixed");shots.fixed=(await current()).camera;
  const story=(flag)=>page.evaluate(value=>document.querySelector("#life-scene").dispatchEvent(new CustomEvent("shoujo-scene-story-focus",{detail:value})),flag);
  await story(true);
  await page.waitForFunction(old=>window.current?.frame==="story"&&window.current.camera.fov<old-1,shots.fixed.fov);
  shots.story=(await current()).camera;await snap("03-interaction");
  await story(false);
  await page.waitForFunction(before=>window.current?.frame==="fixed"&&Math.abs(window.current.camera.fov-before.fov)<.015&&
    window.current.camera.eye.every((v,i)=>Math.abs(v-before.eye[i])<.002),shots.fixed,{timeout:60000});
  assert.equal(await manualSave(page),baseline);await go(page,"observe");
  console.log("verify private");const bath=await settled(save(73,true),()=>window.current?.action==="shower"&&window.current.camera.mode==="privacy");
  assert.equal(bath.visible,false);assert.deepEqual(bath.props,[]);assert.equal(bath.position,null);
  await panel();assert.ok(await q(".scene-lenses").isHidden());await panel(false);
  await story(true);await snap("04-privacy");assert.equal((await current()).frame,"life");
  shots.private=bath.camera;
  await q('[data-mode="text"]').click();assert.ok(await q("#text-view").isVisible());
  await q('[data-mode="3d"]').click();
  const walk=await settled(save(813,false),()=>window.current?.family==="walk"&&window.current?.camera.mode==="auto");
  await mode("fixed");const fixed=await seen(()=>window.current?.family==="walk"&&window.current.camera.mode==="fixed");
  await page.waitForFunction(p=>window.current?.family==="walk" && window.current.position.some((v,i)=>Math.abs(v-p[i])>.15),fixed.position,{timeout:70000});
  const later=await current();assert.deepEqual(later.camera.eye,fixed.camera.eye);assert.deepEqual(later.camera.rotation,fixed.camera.rotation);
  shots.walk={place:walk.place,start:fixed.position,end:later.position,eye:fixed.camera.eye};await snap("05-path");
  await page.setViewportSize({width:390,height:780});
  await seen(()=>window.current?.camera.aspect<1);await snap("06-portrait");
  await writeFile(out+"/camera-evidence.json",JSON.stringify(shots,null,2)+"\n");
  console.log("Passed camera controls, private scene, lens restore, identical formal save, fixed travelling actor, portrait resize");
},{width:960,height:640});
