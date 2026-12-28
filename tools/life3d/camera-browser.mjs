import assert from "node:assert/strict";
import { officialTown } from "../../src/app/town-session.ts";
import { readManualSave,writeManualSave } from "../../src/storage/schemas.ts";
import { startTown, loadFile, go, manualSave, hitClick } from "../frontend-browser.mjs";
import { browserRun, out, report } from "./harness.mjs";
import { sceneSamples } from "./samples.mjs";
import { SCENE_STORY_FOCUS } from "../../src/life3d/story-focus.ts";

const world=officialTown();
const {prepare,shower,wash,walk:journey}=sceneSamples("prepare","shower","wash","walk");
const trip=world.restore(readManualSave(journey.file));
trip.setPaused(false);
await browserRun(async(page,base)=>{
  page.setDefaultTimeout(65000);
  const q=s=>page.locator(s), current=()=>page.evaluate(()=>window.current);
  await page.goto(base+"life.html?meter");await startTown(page);
  const panel=async(open=true)=>{
    const toggle=q("#scene-camera-toggle");
    if((await toggle.getAttribute("aria-expanded")==="true")!==open)await hitClick(toggle);
    assert.equal(await toggle.getAttribute("aria-expanded"),String(open));
  };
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
  await settled(prepare.file,()=>window.current?.action==="prepare"&&window.current.paused);
  await snap("01-auto");shots.auto=(await current()).camera;
  console.log("before save");const baseline=await manualSave(page);console.log("saved");await go(page,"observe");
  console.log("free input");await mode("free");await seen(()=>window.current?.camera.mode==="free");
  const canvas=q("#life-canvas");await canvas.focus();
  console.log("free mode active");await canvas.press("ArrowLeft");await canvas.press("Shift+ArrowRight");await canvas.press("-");
  await page.waitForFunction(start=>(window.current?.camera?.eye??[]).some((v,i)=>Math.abs(v-start[i])>.01),shots.auto.eye);
  shots.free=(await current()).camera;await snap("02-free");
  await mode("fixed");await seen(()=>window.current?.camera.mode==="fixed");shots.fixed=(await current()).camera;
  const story=(active)=>page.evaluate(({event,active})=>document.querySelector("#life-scene").dispatchEvent(new CustomEvent(event,{detail:active})),{event:SCENE_STORY_FOCUS,active});
  await story(true);
  await page.waitForFunction(old=>window.current?.frame==="story"&&window.current.camera.fov<old-1,shots.fixed.fov);
  shots.story=(await current()).camera;await snap("03-interaction");
  await story(false);
  await page.waitForFunction(before=>window.current?.frame==="fixed"&&Math.abs(window.current.camera.fov-before.fov)<.015&&
    window.current.camera.eye.every((v,i)=>Math.abs(v-before.eye[i])<.002),shots.fixed,{timeout:60000});
  assert.deepEqual(readManualSave(await manualSave(page)),readManualSave(baseline));await go(page,"observe");
  for(const sample of [shower,wash]){
    const bath=await settled(sample.file,()=>window.current?.camera.mode==="privacy"&&!window.current.visible);
    assert.equal(bath.action,sample.action);
    assert.deepEqual(bath.props,[]);assert.deepEqual(bath.ink,[]);assert.equal(bath.position,null);
    await panel();assert.ok(await q(".scene-lenses").isHidden());await panel(false);
    await story(true);await snap(sample===shower?"04-privacy":"04-wash");
    assert.equal((await current()).frame,"life");
    await story(false);
    shots[sample.action]=bath.camera;
    assert.equal(await q("#explore-town").isVisible(),false);
    assert.equal(await q("#hud-action").textContent(),"浴室门关着");
  }
  shots.private=shots.shower;
  const walk=await settled(writeManualSave(trip.snapshot()),()=>window.current?.family==="walk"&&window.current?.camera.mode==="auto");
  assert.ok(await q("#explore-town").isVisible());
  const place=await q("#hud-place").boundingBox(),camera=await q("#scene-camera-toggle").boundingBox();
  assert.ok(place.x+place.width<=camera.x||camera.y+camera.height<=place.y,"Route and compass overlap the camera button");
  await mode("fixed");const fixed=await seen(()=>window.current?.family==="walk"&&window.current.camera.mode==="fixed");
  await page.waitForFunction(p=>window.current?.family==="walk" && window.current.position.some((v,i)=>Math.abs(v-p[i])>.15),fixed.position,{timeout:70000});
  const later=await current();assert.deepEqual(later.camera.eye,fixed.camera.eye);assert.deepEqual(later.camera.rotation,fixed.camera.rotation);
  shots.walk={place:walk.place,start:fixed.position,end:later.position,eye:fixed.camera.eye};await snap("05-path");
  await page.setViewportSize({width:390,height:780});
  await seen(()=>window.current?.camera.aspect<1);await snap("06-portrait");
  await panel();
  const menu=await q("#scene-camera-panel").boundingBox();
  assert.ok(menu.x>=0&&menu.x+menu.width<=page.viewportSize().width,"Portrait camera menu is clipped");
  await snap("07-portrait-menu");await panel(false);
  await report("camera-evidence",shots);
  console.log("Passed camera controls, private scene, lens restore, identical formal save, fixed travelling actor, portrait resize");
},{width:960,height:640});
