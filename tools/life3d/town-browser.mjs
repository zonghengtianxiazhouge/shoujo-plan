// File-only integration: the embedded GLB, the walk dialog and the life clock
// have to agree even after a real renderer switch. Only a stubbed connection probe.
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {enterTestTown} from "../model-entry-fixture.mjs";
import {go,loadFile,startTown} from "../frontend-browser.mjs";
import {browserRun,out,report} from "./harness.mjs";
import {samplesAt} from "./samples.mjs";

const pack=process.env.TEST_PACK??"dist/少女计划";
const minutes=[811,816,826.69]; // Leaving home, on the street, upstairs at school.
const {samples}=samplesAt(minutes);
const results=[];
await browserRun(async page=>{
 page.setDefaultTimeout(60000);
 const el=s=>page.locator(s);
 const shot=name=>page.screenshot({path:out+"/walk-"+name+".png"});
 const open=file=>page.goto(pathToFileURL(resolve(file)).href+"?meter",{timeout:90000});
 const ready=()=>el("#town-walk canvas[data-frame]").waitFor();
 const back=async()=>{
  await el("#back").click();
  await el("#town-walk").waitFor({state:"detached"});
 };
 const life=()=>page.evaluate(()=>{
  const {time,paused,place,anchor,clip,elapsed,position,rain,visible,renderQuality}=window.current;
  return {time,paused,place,anchor,clip,elapsed,position,rain,visible,renderQuality};
 });
 await page.addInitScript(()=>{
  const root=()=>document.querySelector("#town-walk > div")?.shadowRoot;
  window.walkFrame=()=>JSON.parse(root().querySelector("canvas").dataset.frame);
  // Sample the first frame, not a later, already recovered gait.
  const first=new MutationObserver(()=>{
   const canvas=root()?.querySelector("canvas");
   if(!canvas)return;
   first.disconnect();
   const onFrame=new MutationObserver(()=>{
    window.firstWalk=window.walkFrame();
    onFrame.disconnect();
   });
   onFrame.observe(canvas,{attributes:true,attributeFilter:["data-frame"]});
  });
  first.observe(document,{subtree:true,childList:true});
 });
 async function entrance(name){
  await ready();
  const {hour,travelled}=await page.evaluate(()=>window.firstWalk);
  assert.equal(hour,15.21);assert.equal(travelled,0);
  await page.keyboard.press("m");
  const chart=()=>el('#leaf #terrain[data-ready=true]').waitFor();
  await chart();
  assert.equal(await el("#leaf [data-district]:visible").count(),6);
  assert.equal(await el('#leaf .pins [data-spot]:visible').count(),0);
  await shot(name);
  await el('#leaf [data-district="campus"]').click();
  await el('#leaf [data-spot="schoolhouse"]').click();
  await chart();
  const rooms=await el('#leaf [data-room]').count();
  assert.equal(await el('#leaf .pins [data-spot]').count()-1+rooms,40);
  await el('#leaf [data-room="classroom"]').click();
  await el('#leaf .directions [data-do="run"]').click();
  await page.waitForFunction(()=>walkFrame().dest==="classroom"&&walkFrame().travelled>.7);
  await page.keyboard.press("w");
  await page.waitForFunction(()=>walkFrame().dest==="");
  await page.keyboard.press("v");await page.waitForFunction(()=>walkFrame().first);
  await shot(name+"-view");
 }
 if(process.argv[2]){
  await open(process.argv[2]);
  await entrance("solo");
  assert.equal(await el("#back").isVisible(),false);
 }
 await open(resolve(pack,"打开3D.html"));
 const saved=()=>page.evaluate(()=>Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)]));
 await enterTestTown(page,{walk:true});
 const untouched=await saved(); // After the metered verification, before walking.
 await entrance("title");
 await back();
 assert.deepEqual(await saved(),untouched);
 await startTown(page);
 await page.waitForFunction(()=>window.current?.sceneModel==="town"&&window.current.renderQuality==="high");
 for(const m of minutes){
  const file=samples.get(m),at=JSON.parse(file).data.world.data.nowMs;
  await loadFile(page,file);await go(page,"observe");
  await page.waitForFunction(t=>current.family==="walk"&&current.time>=t&&current.time<t+30000,at);
  await el("#clock-pause").click();
  await page.waitForFunction(()=>current.paused&&current.family==="walk");
  if(!await el("#scene-walk").isVisible())await el("#scene-camera-toggle").click();
  await el("#scene-walk:enabled").waitFor();
  const before=await life();
  await el("#scene-walk").click();await ready();
  const entry=await page.evaluate(()=>walkFrame());
  const [x,y,z]=before.position;
  assert.equal(entry.x,x);assert.equal(entry.z,z);
  // The renderer offsets soles below street level; the JSON meter serializes -0 as 0.
  assert.equal(entry.y,Math.round(y/3.6)*3.6+0);
  assert.equal(entry.rain,before.rain);
  await shot("commute-"+m);
  await page.keyboard.down("w");await page.waitForFunction(()=>walkFrame().travelled>.4);
  await page.keyboard.up("w");
  await back();
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  assert.deepEqual(await life(),before,"return to the same paused shot");
  results.push({minute:m,place:before.place,x:entry.x,y:entry.y,z:entry.z});
 }
 await report("town-visit",{destinations:40,results});
 console.log("Town visit:",results);
},{width:1456,height:819},{fileOnly:true});
