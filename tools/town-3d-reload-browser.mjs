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
  entry=base+"life.html";
  target=base+"life3d/town.glb";
  page.on("response",response=>{if(response.url()===target)statuses.push(response.status());});
  await page.route(target,route=>++requests===1
    ?route.fulfill({status:503,headers:{"cache-control":"no-store"},body:""})
    :route.fallback());
  await page.goto(entry);
  await page.locator("#town-start:enabled").waitFor();
  const town=officialTown().start(undefined,"aoniwa");
  town.setPaused(true);
  await checkpoint(page,writeRuntimeCache({snapshot:town.snapshot(),checkpointWallMs:Date.now()}));
  await page.reload();
  await enterTestTown(page);
  await page.locator("#scene-recovery[open] #scene-retry:enabled").waitFor({timeout:60_000});
  assert.equal(requests,1);
  assert.deepEqual(statuses,[503]);
  retrying=true;
  await page.locator("#scene-retry").click();
  await page.locator("#scene-recovery").waitFor({state:"hidden",timeout:60_000});
  await page.locator("#life-canvas[data-life-ready]").waitFor({timeout:60_000});
  assert.equal(requests,2);
  assert.deepEqual(statuses,[503,200]);
  assert.equal(await page.locator("#life-canvas").evaluate(canvas=>!!canvas.getContext("webgl2")),true);
},{width:1024,height:768},injectedFailure);
console.log("Town: initial GLB returned 503, player retry restored WebGL in the same page.");
