// Run against the packaged client on a DXR machine. The normal walk meter
// supplies the actual pose; the WebGL probes only observe completed calls.
import assert from "node:assert/strict";
import {join,resolve} from "node:path";
import {parseArgs} from "node:util";
import {temporary} from "../storage.mjs";
import {launch,normalExit,requireCleanExit} from "./process.mjs";

const {values:{exe}}=parseArgs({options:{exe:{type:"string"}}});
assert.ok(exe,"Usage: node desktop/verify/gpu-rays.mjs --exe <packaged-client.exe>");

function observe(canvas){
  const gl=canvas.getContext("webgl2");
  const menu=canvas.getRootNode().querySelector("#walk-tracing");
  const stats={frames:0,indirect:0,updating:0,reloads:0,invalid:0,pages:0,confirmed:0,fences:0,completed:0,failed:0,polls:0};
  const pending=new WeakMap();
  function watch(name,after){
    const original=gl[name];
    gl[name]=function(...args){
      const result=original.apply(this,args);
      after(result,args);
      return result;
    };
  }
  for(const name of ["texImage2D","texSubImage2D"])watch(name,(_,args)=>{
    const src=args.at(-1);
    if(src instanceof VideoFrame&&src.codedWidth===4096&&src.format==="RGBA")stats.pages++;
  });
  watch("fenceSync",sync=>{
    if(sync){pending.set(sync,stats.pages);stats.fences++;}
    else stats.failed++;
  });
  watch("clientWaitSync",(status,[sync])=>{
    if(!pending.has(sync))return;
    if(status===gl.TIMEOUT_EXPIRED){stats.polls++;return;}
    if(status===gl.ALREADY_SIGNALED||status===gl.CONDITION_SATISFIED){
      stats.completed++;
      stats.confirmed=Math.max(stats.confirmed,pending.get(sync));
    }else stats.failed++;
    pending.delete(sync);
  });
  function read(){
    const {x,z,yaw,quality,street}=JSON.parse(canvas.dataset.frame);
    const radiance=canvas.dataset.radiance;
    return {x,z,yaw,quality,street,radiance,...stats};
  }
  // Count transitions back to loading, not every poll of an unsignalled
  // fence. A new angle can briefly be "updating" without restarting DXR.
  let waiting=false;
  function light(){
    if(!stats.frames)return;
    const loading=canvas.dataset.radiance==="loading"||menu.selectedOptions[0]?.textContent==="光追准备中";
    if(loading&&!waiting)stats.reloads++;
    waiting=loading;
  }
  canvas.addEventListener("town-light",light);
  const observer=new MutationObserver(()=>{
    const {quality,street,radiance}=read();
    const ready=quality==="ultra"&&street==="indirect"&&radiance==="DXR";
    if(!stats.frames&&!ready)return;
    stats.frames++;
    if(ready)stats.indirect++;
    else if(quality==="ultra"&&radiance==="updating")stats.updating++;
    else stats.invalid++;
    light();
  });
  observer.observe(canvas,{attributes:true,attributeFilter:["data-frame"]});
  return {read,stop(){observer.disconnect();canvas.removeEventListener("town-light",light);}};
}

await using job=await temporary("gpu-rays-");
const app=await launch("electron",{exe:resolve(exe),nativeViewport:true,graphics:"hardware",scaleOverride:"native"},join(job.path,"profile"));
let probe;
try{
  const {page}=app,walk=page.locator("#town-walk");
  const frame=walk.locator("canvas[data-frame]"),trace=walk.locator("#walk-tracing");
  await page.locator("#town-start:enabled").waitFor({timeout:35_000});
  await page.evaluate(()=>history.replaceState(null,"",location.pathname+"?meter"));
  await page.locator(".town-walk-link").click();
  await frame.waitFor({state:"attached",timeout:60_000});
  probe=await frame.evaluateHandle(observe);
  await walk.locator("#walk-quality").selectOption("ultra");
  await trace.selectOption("on");

  async function checkpoint(label){
    // Require a fresh upload after input, even if the old camera was
    // still accumulating samples while the mouse button was down.
    const before=label==="ready"?null:await probe.evaluate(p=>p.read());
    const result=await page.waitForFunction(({probe,before})=>{
      const s=probe.read();
      return s.quality==="ultra"&&s.street==="indirect"&&s.radiance==="DXR"&&
        s.frames>(before?.frames??0)&&s.confirmed>(before?.pages??0)&&s;
    },{probe,before},{timeout:before?25_000:80_000});
    const state=await result.jsonValue();
    console.log(label,JSON.stringify(state));
    return state;
  }

  const start=await checkpoint("ready");
  await frame.focus();
  await page.keyboard.down("w");
  try{
    await page.waitForFunction(({probe,start})=>{
      const {x,z}=probe.read();
      return Math.hypot(x-start.x,z-start.z)>=1.2;
    },{probe,start},{timeout:12_000});
  }finally{await page.keyboard.up("w");}
  const moved=await checkpoint("walk");
  const metres=Math.hypot(moved.x-start.x,moved.z-start.z);
  assert.ok(metres>1,"Walk did not move the player");

  const box=await frame.boundingBox();
  assert.ok(box&&box.width>500,"Walk canvas too narrow for camera drag");
  const x=box.x+box.width/2,y=box.y+box.height/2;
  async function turn(dx){
    await page.mouse.move(x-dx/2,y);
    await page.mouse.down();
    try{await page.mouse.move(x+dx/2,y,{steps:5});}
    finally{await page.mouse.up();}
  }
  const degrees=state=>Math.acos(Math.cos(state.yaw-moved.yaw))*180/Math.PI;
  await turn(480);
  const turned=await checkpoint("turn");
  assert.ok(degrees(turned)>100,"Camera did not turn over 100 degrees");
  await turn(-480);
  const back=await checkpoint("return");
  assert.ok(degrees(back)<5,"Camera did not return");
  const total=await probe.evaluate(p=>{p.stop();return p.read();});
  assert.equal(total.failed,0,"GPU fence failed");
  assert.equal(total.reloads,0,"DXR re-entered loading");
  assert.equal(total.invalid,0,"Unexpected lighting after first DXR frame");

  await trace.selectOption("off");
  await page.waitForFunction(p=>{
    const {radiance,street}=p.read();
    return !radiance&&street!=="indirect";
  },probe,{timeout:12_000});
  assert.equal(await trace.inputValue(),"off");
  const exit=requireCleanExit(await normalExit(app));
  console.log("pass",JSON.stringify({metres,turn:degrees(turned),returned:degrees(back),...total,
    tracing:"off",win32Exit:exit.native.exitCode,nodeExit:exit.nodeExitCode}));
}catch(error){
  if(probe)console.error("last frame",JSON.stringify(await probe.evaluate(p=>p.read()).catch(()=>null)));
  throw error;
}finally{await app.close();}
