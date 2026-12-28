import assert from "node:assert/strict";
import {join} from "node:path";
import {mkdir,writeFile} from "node:fs/promises";
import {fixture,initializeBenchmarkFixture} from "./game.mjs";
import {chooseFrameRate,chooseQuality,withCameraControls} from "../../tools/life3d/camera-controls.mjs";
import {checkpoint,resumeTestTown} from "../../tools/frontend-browser.mjs";
import {readRuntimeCache} from "../../src/storage/schemas.ts";

async function frame(p,level,rate="standard"){
  await p.waitForFunction(([q,rate])=>{
    const f=window.g0Bench?.last;
    return f?.renderQuality===q&&f.frameRate===rate&&f.triangles>0&&f.visible&&f.paused&&f.sceneModel==="town";
  },[level,rate],{timeout:55_000});
  return p.evaluate(()=>{
    const c=document.querySelector("#life-canvas"),f=window.g0Bench.last;
    return {level:f.renderQuality,rate:f.frameRate,model:f.sceneModel,size:[c.width,c.height],loaded:c.dataset.loadMs,
      place:f.place,action:f.action,anchor:f.anchor,mode:f.camera.mode,position:f.position,
      eye:f.camera.eye,rotation:f.camera.rotation,clip:f.clip,yaw:f.yaw,time:f.time,cast:f.castAssets,files:f.files};
  });
}

function sameScene(f,start){
  for(const key of ["model","loaded","time","place","action","anchor","position","yaw","eye","rotation","clip","mode","cast","files"])
    assert.deepEqual(f[key],start[key],"Changing quality changed "+key);
}

export async function verifyTownQuality(app,tmp){
  const p=app.page,fx=fixture(1);
  const out=join(app.options.out,"quality");
  await mkdir(out,{recursive:true});
  // Capture on the session that owns the fixed viewport. A different CDP
  // session (page.screenshot) restores the native client size after clipping
  // and silently changes the next quality's drawing buffer.
  async function capture(name){
    const {width,height}=app.options;
    const viewport=()=>p.evaluate(()=>[innerWidth,innerHeight,devicePixelRatio]);
    assert.deepEqual(await viewport(),[width,height,1]);
    const {data}=await app.session.send("Page.captureScreenshot",{
      format:"png",captureBeyondViewport:false,clip:{x:0,y:0,width,height,scale:1}
    });
    assert.deepEqual(await viewport(),[width,height,1],"Capture changed the test viewport");
    const bytes=Buffer.from(data,"base64");
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[width,height]);
    await writeFile(join(out,name+".png"),bytes);
  }
  const dimensions={high:[1280,720],low:[921,518],ultra:[1600,900]};
  const expected=[["low","流畅"],["high","高清"],["ultra","极致"]];
  const labels=menu=>menu.locator("option").evaluateAll(options=>options.map(o=>[o.value,o.textContent]));
  const snapshot=async()=>readRuntimeCache(await checkpoint(p),true).snapshot;
  async function cycle(start,sequence,rate,record=false){
    const initial=await snapshot(),frames=[];
    const seen=new Set();
    for(const level of sequence){
      if(!record||frames.length)await chooseQuality(p,level);
      const current=await frame(p,level,rate);
      sameScene(current,start);
      assert.deepEqual(current.size,dimensions[level],level+" draw buffer");
      assert.deepEqual(await snapshot(),initial,"Quality changed the paused world: "+level);
      if(record&&!seen.has(level))await capture(level);
      seen.add(level);frames.push(current);
    }
    assert.equal(seen.size,3);
    return frames;
  }
  const models=[];
  const observe=r=>{
    const {pathname}=new URL(r.url());
    if(pathname.endsWith(".glb"))models.push(pathname);
  };
  p.on("request",observe);
  try{
    await initializeBenchmarkFixture(app,app.options,fx,tmp);
    assert.deepEqual(await labels(p.locator('select[aria-label="画质"]')),expected);
    const start=await frame(p,"high");
    assert.deepEqual([start.place,start.action,start.time,start.files],["classroom","morning-class",fx.nowMs,1]);
    assert.ok(models.includes("/life3d/town.glb"));
    const frames=await cycle(start,["high","low","ultra","high"],"standard",true);
    assert.equal(models.filter(x=>x==="/life3d/town.glb").length,1,"Changing quality reloaded the district");

    // A route must keep its actual point on the ground, not jump back to
    // a location's default entrance when a graphics control changes.
    await initializeBenchmarkFixture(app,app.options,fixture(1,816),tmp);
    const street=await frame(p,"high"),paused=await snapshot();
    assert.equal(street.place,"street");assert.equal(street.action,"walk");
    await chooseFrameRate(p,"display");
    const roadFrames=await cycle(street,["ultra","low","high"],"display");
    const toggle=p.getByLabel("光追环境遮蔽",{exact:true});
    await withCameraControls(p,async()=>{
      assert.equal(await toggle.inputValue(),"off");
      await toggle.selectOption("on");
      await p.waitForFunction(()=>["CUDA","CPU"].includes(document.querySelector("#life-canvas")?.dataset.tracing));
      await capture("road-menu");
    });
    const backend=await p.locator("#life-canvas").getAttribute("data-tracing");
    sameScene(await frame(p,"high","display"),street);
    assert.deepEqual(await snapshot(),paused);
    const assetsAtDoor=models.length;
    await p.locator("#explore-town").click();
    const walk=p.locator("#town-walk");
    const menu=walk.locator("#walk-quality"),canvas=walk.locator("canvas[data-frame]");
    await canvas.waitFor({timeout:55_000});
    assert.deepEqual(await labels(menu),expected);
    assert.equal(await walk.locator("#walk-rate").inputValue(),"display");
    const locations=[];
    for(const level of ["high","ultra","low"]){
      if(level!=="high")await menu.selectOption(level);
      await p.waitForFunction(q=>{
        const node=document.querySelector("#town-walk > div")?.shadowRoot?.querySelector("canvas[data-frame]");
        return node&&JSON.parse(node.dataset.frame).quality===q;
      },level);
      const f=await canvas.evaluate(c=>{const {x,y,z,yaw,quality}=JSON.parse(c.dataset.frame);return {x,y,z,yaw,quality,size:[c.width,c.height]}});
      assert.deepEqual(f.size,dimensions[level],"Walk and scene drawing budgets disagree");
      assert.equal(f.quality,level);
      const [x,y,z]=street.position;
      assert.deepEqual([f.x,f.y,f.z],[x,Math.round(y/3.6)*3.6+0,z]);
      if(locations.length)assert.equal(f.yaw,locations[0].yaw);
      locations.push(f);
    }
    assert.equal(await walk.locator("#walk-tracing").inputValue(),"on");
    await walk.locator("canvas[data-tracing=CPU],canvas[data-tracing=CUDA]").waitFor();
    await capture("walk");
    await walk.locator("#walk-tracing").selectOption("off");
    await walk.locator("canvas:not([data-tracing])").waitFor();
    await walk.locator("#back").click();await walk.waitFor({state:"detached"});
    const returned=await frame(p,"low","display");
    sameScene(returned,street);
    assert.equal(await toggle.inputValue(),"off");
    assert.deepEqual(models.slice(assetsAtDoor).filter(path=>/\/(mio|town)\.glb$/.test(path)),[],
      "Exploration requested a second copy of the active models");
    assert.deepEqual(await snapshot(),paused,"Walking or setting quality changed the paused world");
    await p.reload({waitUntil:"domcontentloaded"});await resumeTestTown(p);
    const restored=await frame(p,"low","display");
    assert.equal(restored.time,street.time);assert.deepEqual(restored.position,street.position);
    assert.equal(restored.model,"town");
    await chooseFrameRate(p,"standard");await chooseQuality(p,"high");await frame(p,"high");
    assert.deepEqual(models.filter(x=>x.includes("/places/")||x.endsWith("/deck-table.glb")),[]);
    return {frames,street,roadFrames,locations,restored,models,backend};
  }finally{p.off("request",observe)}
}
