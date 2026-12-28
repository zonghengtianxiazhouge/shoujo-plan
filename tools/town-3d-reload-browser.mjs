import assert from "node:assert/strict";
import { browserRun } from "./life3d/harness.mjs";
import { checkpoint } from "./frontend-browser.mjs";
import { enterTestTown } from "./model-entry-fixture.mjs";
import { officialTown } from "../src/app/town-session.ts";
import { writeRuntimeCache } from "../src/storage/schemas.ts";

let target, entry, requests=0, retrying=false;
const reports=new Set(), statuses=[];
function injectedFailure(message){
  // Edge reports one HTTP failure twice: once for the resource, once
  // through the scene loader. Neither diagnostic is expected on retry.
  if(requests!==1||retrying)return false;
  const [line,...stack]=message.text().split(/\r?\n/);
  const url=message.location().url;
  let source;
  if(url===target&&!stack.length&&/^Failed to load resource: the server responded with a status of 503(?: \([^)]*\))?$/.test(line))
    source="network";
  else if(url===entry&&line==="Error: 缺少资源 life3d/town.glb（503）"&&stack.every(frame=>/^\s+at /.test(frame)))
    source="loader";
  else return false;
  if(reports.has(source))return false;
  reports.add(source);
  return true;
}
await browserRun(async(page,base)=>{
  entry=base+"life.html?meter";
  target=base+"life3d/town.glb";
  page.on("response",response=>{if(response.url()===target)statuses.push(response.status());});
  // Hold the real response in flight until the recovery controls are
  // inspected. A cached or duplicate load cannot pass as a player retry.
  let release;
  const permit=new Promise(resolve=>{release=resolve;});
  await page.route(target,async route=>{
    if(++requests===1)return route.fulfill({status:503,headers:{"cache-control":"no-store"},body:""});
    await permit;
    return route.fallback();
  });
  await page.goto(entry);
  await page.locator("#town-start:enabled").waitFor();
  const town=officialTown().start(undefined,"aoniwa");
  town.setPaused(true);
  await checkpoint(page,writeRuntimeCache({snapshot:town.snapshot(),checkpointWallMs:Date.now()}));
  await page.reload();
  await enterTestTown(page);
  const dialog=page.locator("#scene-recovery"),retry=dialog.locator("#scene-retry");
  const scene=page.locator("#life-canvas");
  await dialog.locator("#scene-retry:enabled").waitFor({timeout:60_000});
  const navigation=await page.evaluate(()=>performance.timeOrigin);
  const state=()=>page.evaluate(()=>({
    ready:document.querySelectorAll("#life-canvas[data-life-ready]").length,
    open:document.querySelector("#scene-recovery").open,
    canRetry:!document.querySelector("#scene-retry").disabled,
    canSave:!document.querySelector("#scene-saves").hidden,
    navigation:performance.timeOrigin,
  }));
  assert.deepEqual(await state(),{ready:0,open:true,canRetry:true,canSave:true,navigation});
  assert.match(await dialog.locator("#scene-help").textContent(),/检查游戏文件/);
  assert.deepEqual([requests,...statuses],[1,503]);
  await page.keyboard.press("Escape");
  assert.ok(await dialog.isVisible(),"error cannot be dismissed into a blank town");
  retrying=true;
  const requested=page.waitForRequest(target);
  try{
    await retry.click();
    await requested;
    assert.deepEqual(await state(),{ready:0,open:true,canRetry:false,canSave:false,navigation});
    assert.match(await dialog.locator("#scene-help").textContent(),/正在重新载入/);
    assert.deepEqual(statuses,[503]);
  }finally{release();}
  await dialog.waitFor({state:"hidden",timeout:60_000});
  await page.locator("#life-canvas[data-life-ready]").waitFor({timeout:60_000});
  await page.waitForFunction(()=>window.current?.paused&&window.current.drawCalls>0&&window.current.triangles>0);
  const {ready,open,navigation:after}=await state();
  assert.deepEqual({ready,open,navigation:after},{ready:1,open:false,navigation});
  const {time,visible}=await page.evaluate(()=>window.current);
  assert.deepEqual([time,visible],[town.nowMs,true]);
  assert.deepEqual([requests,...statuses],[2,503,200]);
  assert.equal(await scene.evaluate(canvas=>!canvas.getContext("webgl2").isContextLost()),true);
},{width:1024,height:768},injectedFailure);
console.log("Town: initial GLB returned 503, player retry restored WebGL in the same page.");
