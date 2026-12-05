/** Browser evidence for the staged shell and exact protocol reader, not a native Windows run. */
import assert from "node:assert/strict";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import {parseArgs} from "node:util";
import {chromium} from "playwright-core";

const {values}=parseArgs({options:{stage:{type:"string"},out:{type:"string"},chromium:{type:"string"},
  "require-assets":{type:"boolean"}}});
if(!values.stage||!values.out||!values.chromium)
  throw Error("Use --stage <isolated app> --chromium <binary> --out <private evidence directory> [--require-assets]");
const stage=resolve(values.stage), out=resolve(values.out);
const require=createRequire(import.meta.url);
const {ORIGIN,HOME,allLocal,authorHandler}=require(join(stage,"author-host.cjs"));
const serve=authorHandler(stage);
const req=(key,init)=>serve(new Request(ORIGIN+"/"+key, init));
const manifest=await readFile(join(stage,"assets/manifest.json"),"utf8").then(JSON.parse);
const staged=(await req("content/story/author-pack.json"));
assert.equal(staged.status,200);
const {fileKeys,scenes}=await staged.json();
const live=scenes[0].contentSnapshot.actors.filter(a=>a.renderer==="live2d");
const gltf=scenes[0].contentSnapshot.actors.some(a=>a.renderer==="gltf");
assert.equal(fileKeys.length+1,Object.keys(manifest.files).length);
assert.ok(scenes.length>=1&&scenes.length<=24);
if(values["require-assets"]) assert.ok(fileKeys.length>2);
const report={result:"incomplete",nativeElectron:false,windowsPackaged:false,glTF:gltf,realLive2D:live.map(a=>a.actorId),checks:[],external:[],pageErrors:[],consoleErrors:[]};
const pass=s=>report.checks.push(s);
const read=async(key,init)=>{
  const r=await req(key,init);
  return [r.status,Buffer.from(await r.arrayBuffer()),r.headers];
};
const bg=fileKeys.find(k=>k.startsWith("content/backgrounds/"));
const bgm=fileKeys.find(k=>k.startsWith("content/bgm/"));
for(const path of ["manifest.json","package.json","host-assets.cjs","main.cjs","g1-cubism-local/core.js",
  "content/config/secret.json","content/portraits/%2e%2e%2fsecret.png","index.html?meter","life3d/characters/secret.glb"]){
  assert.equal(allLocal(ORIGIN+"/"+path),false,path);
  assert.equal((await read(path))[0],404,path);
}
assert.equal((await read("content/live2d/unlisted/missing.moc3"))[0],404);
assert.equal(allLocal("file:///no"),false);
assert.equal(allLocal("https://example.invalid/x"),false);
assert.equal((await read("index.html",{method:"POST"}))[0],405);
const [head,body,headers]=await read("index.html",{method:"HEAD"});
assert.equal(head,200);assert.equal(body.length,0);
assert.match(headers.get("content-security-policy"),/script-src 'self'/u);
assert.doesNotMatch(headers.get("content-security-policy"),/script-src[^;]+unsafe-inline/u);
assert.ok(HOME.endsWith("/index.html"));
if(bgm){
  const [code,audio,mediaHeaders]=await read(bgm,{headers:{range:"bytes=0-31"}});
  assert.equal(code,206);assert.equal(audio.length,32);
  assert.match(mediaHeaders.get("content-range"),/^bytes 0-31\//u);
}
pass("staged protocol resolves only allowed paths/verbs, applies strict CSP and supports ranged local media");

await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:values.chromium,
  args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking","--mute-audio"]});
report.chromium=browser.version();
try {
  const ctx=await browser.newContext({viewport:{width:1280,height:800},offline:true,serviceWorkers:"block",reducedMotion:"reduce"});
  const harness="http://127.0.0.1:43872"; // No listening socket, all staged bytes supplied by the actual app protocol handler.
  const requests=new Map();
  await ctx.route("**/*",async route=>{
    const request=route.request(), url=request.url();
    if(!url.startsWith(harness+"/")){ report.external.push(url);await route.abort();return; }
    const name=url.slice(harness.length+1);
    requests.set(name,(requests.get(name)??0)+1);
    const response=await serve(new Request(ORIGIN+"/"+name,{method:request.method(),headers:request.headers()}));
    await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  await ctx.addInitScript(()=>{
    globalThis.g1ActorDraws=Object.create(null);
    const draw=WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements=function(...args){
      const actor=this.canvas?.closest?.(".story-cast-slot")?.dataset?.actor;
      if(actor)globalThis.g1ActorDraws[actor]=(globalThis.g1ActorDraws[actor]??0)+1;
      return draw.apply(this,args);
    };
    globalThis.audioQa=new Set();
    const play=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){
      globalThis.audioQa.add(this);
      return play.call(this);
    };
  });
  const page=await ctx.newPage();
  page.on("pageerror",error=>report.pageErrors.push(error.message));
  page.on("console",msg=>{if(msg.type()==="error")report.consoleErrors.push(msg.text());});
  await page.goto(harness+"/index.html");
  const part=name=>'[data-part="'+name+'"]';
  const act=name=>'button[data-act="'+name+'"]';
  const branches=page.locator(part("branches")),seek=page.locator(part("seek")),text=page.locator(part("line"));
  const cfg=page.locator(part("settingsDialog")), next=page.locator(act("next"));
  const title=page.locator("#author-status");
  const wait={timeout:12000};
  await next.waitFor(wait);
  assert.equal(await branches.locator("option").count(),scenes.length);
  if(live.length)await page.waitForFunction(()=>document.querySelector("#author-status").textContent.includes("Live2D："),undefined,{timeout:45000});
  assert.match(await title.innerText(),live.length?/Live2D：/u:gltf?/GLB.*不是 Live2D/u:/静态立绘.*不是 Live2D/u);
  if(bg){
    await page.waitForFunction(()=>getComputedStyle(document.querySelector(".story-back")).backgroundImage!=="none",undefined,wait);
    assert.ok(requests.has(bg));
  }
  if(live.length){
    for(const actor of live){
      await page.waitForFunction(id=>{
        const slot=[...document.querySelectorAll(".story-cast-slot")].find(x=>x.dataset.actor===id);
        return !!slot&&!slot.querySelector("canvas.story-cubism-surface")?.hidden&&slot.querySelector(".story-portrait-placeholder")?.hidden&&(globalThis.g1ActorDraws[id]??0)>10;
      },actor.actorId,{timeout:45000});
      assert.ok(requests.has(actor.appearanceKey));
    }
    report.drawsBeforePlayback=await page.evaluate(()=>({...globalThis.g1ActorDraws}));
    await page.screenshot({path:join(out,"live2d-opening.png"),animations:"disabled"});
    pass("original actors drawn by native WebGL2 Cubism layer, names/fallback hidden");
  }
  if(gltf) {
    await page.waitForFunction(()=>{
      const root=document.querySelector(".story-native-actor-layer[data-renderer=gltf]");
      const markers=[...root?.querySelectorAll(".story-actor-mark")??[]];
      return !!root?.querySelector("canvas.story-gltf-canvas")&&markers.length===2&&markers.every(a=>a.hidden);
    },undefined,wait);
    for(const key of fileKeys.filter(k=>k.endsWith(".glb"))) assert.ok(requests.has(key));
  } else if(values["require-assets"]&&!live.length){
    await page.waitForFunction(()=>[...document.querySelectorAll(".story-portrait")].filter(x=>x.naturalWidth>0&&!x.hidden).length===2,undefined,wait);
  }
  pass(values["require-assets"]?"staged classroom, native/fallback roles verified as individually declared": "synthetic fallback shell starts without art");
  if(bgm){
    await page.locator(act("settings")).click();
    await cfg.locator(part("volume")).fill("0.25");
    await cfg.locator(act("close")).click();
    await page.waitForFunction(()=>[...globalThis.audioQa].some(a=>a.readyState>=2&&a.currentTime>0),undefined,wait);
    assert.ok(requests.has(bgm));
    pass("real local staged audio decoded and played");
  }
  const lines=scene=>scene.contentSnapshot.commands.filter(x=>x.kind==="line");
  // The author defines both the number of fixed scenes and their actual endings.
  for(const [i,scene] of scenes.entries()){
    if(i)await branches.selectOption(String(i));
    else await page.locator(act("restart")).click();
    const expected=lines(scene);
    for(const quote of expected){
      await page.waitForFunction(id=>document.querySelector("[data-part=seek]")?.value===id,quote.id,wait);
      await page.evaluate(full=>{if(document.querySelector("[data-part=line]").textContent!==full)document.querySelector("button[data-act=next]").click();},quote.text);
      await page.waitForFunction(full=>document.querySelector("[data-part=line]")?.textContent===full,quote.text,wait);
      await next.click();
    }
    await page.locator(part("end")).waitFor(wait);
    await page.locator(act("history")).click();
    assert.equal(await page.locator(part("history")+" p").count(),expected.length);
    await page.keyboard.press("Escape");
    pass(scene.resolvedBranchId+": "+expected.length+" unchanged lines, end and history");
  }
  await branches.selectOption("0");
  const from=lines(scenes[0]).at(Math.floor(lines(scenes[0]).length/2));
  await seek.selectOption(from.id);await page.evaluate(full=>{if(document.querySelector("[data-part=line]").textContent!==full)document.querySelector("button[data-act=next]").click();},from.text);
  await page.waitForFunction(text=>document.querySelector("[data-part=line]")?.textContent===text,from.text,wait);
  await page.locator(act("history")).click();
  assert.equal(await page.locator(part("history")+" p").count(),1);
  await page.keyboard.press("Escape");
  await page.screenshot({path:join(out,"author-preview.png"),animations:"disabled"});
  pass("seek replays an individual line without old dialogue in history");
  const input=page.locator("#author-file");
  const send=(name,value)=>input.setInputFiles({name,mimeType:"application/json",buffer:Buffer.from(JSON.stringify(value))});
  await send("bad-hash.json",{...scenes[0],scriptHash:"b".repeat(64)});
  await page.waitForFunction(()=>document.querySelector("#author-status")?.textContent?.startsWith("未加载"),undefined,wait);
  assert.match(await title.innerText(),/scriptHash/u);
  assert.equal(await seek.inputValue(),from.id);
  const imported=scenes[1]??scenes[0];
  await send("fixed.json",imported);
  await page.waitForFunction(()=>document.querySelector("#author-status")?.textContent?.startsWith("已加载"),undefined,wait);
  assert.equal(await seek.inputValue(),lines(imported)[0].id);
  assert.equal(await branches.locator("option").count(),1);
  assert.deepEqual(await page.evaluate(()=>[typeof window.require,typeof window.process,typeof window.shoujo,localStorage.length,sessionStorage.length]),
    ["undefined","undefined","undefined",0,0]);
  pass("bad script hash keeps current scene; verified independent snapshot import does not access game or storage");
  assert.deepEqual(report.external,[]);assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.consoleErrors,[]);
  report.drawsAfterPlayback=await page.evaluate(()=>({...globalThis.g1ActorDraws}));
  report.result="pass";
} catch(e){report.error=e.message;throw e;}
finally{
  await writeFile(join(out,"report.json"),JSON.stringify(report,null,2)+"\n");
  await browser.close();
}
