/** Opt-in real offline evidence. No licensed or character assets are present in this source or fetched by this tool. */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdir,readFile,realpath,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {isAbsolute,join,relative,resolve} from "node:path";
import {parseArgs} from "node:util";
import {build} from "esbuild";
import {chromium} from "playwright-core";
import {prepareCubismR5} from "./cubism-r5-provision.mjs";
import {parseSceneCatalog} from "../../src/presentation/catalog.ts";
import {compileScene} from "../../src/presentation/schema.ts";

const {values}=parseArgs({options:{
  mode:{type:"string"}, assets:{type:"string"}, chromium:{type:"string"}, out:{type:"string"},
  sdk:{type:"string"}, archive:{type:"string"},
}});
const root=fileURLToPath(new URL("../..",import.meta.url));
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const mode=values.mode;
if(!["gltf","live2d"].includes(mode)||!values.assets||!values.out||!values.chromium)
  throw Error("Use --mode gltf|live2d --assets <approved local fixture dir> --chromium <Chromium> --out <outside checkout> [--sdk <local SDK> --archive <official ZIP>]");
const out=resolve(values.out);
function outside(path){
  const rel=relative(root,path);
  if(!isAbsolute(rel)&&!/^\.\.(?:[\\/]|$)/.test(rel))throw Error("Place private verification output outside the checkout.");
}
outside(out);
await mkdir(out,{recursive:true});
outside(await realpath(out));
const csp="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; connect-src 'self' blob:; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none';";
const local=new Map(), appearances=Object.create(null), actors=[], assets=[];
const sdk=mode==="live2d"?await prepareCubismR5(values.sdk,values.archive):undefined;
const pin=async(file,digest)=>{
  const bytes=await readFile(join(values.assets,file));
  assert.equal(sha(bytes),digest,"Private fixture does not match "+file);
  return bytes;
};
const add=(key,bytes,purpose,actorId)=>{
  assets.push({key,sizeBytes:bytes.length,sha256:sha(bytes),purpose,...(actorId?{actorId}:{})});
  local.set("/"+key,{body:bytes,contentType:key.endsWith(".png")?"image/png":key.endsWith(".json")?"application/json":"application/octet-stream"});
};
const bg="content/backgrounds/fixture.png";
const neutralPng=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZmQAAAAASUVORK5CYII=","base64");
const words=["这是独立演员验证，不会读取存档。","这一句在另一种显示方式里也不变。","从这里重播，不修改模拟世界。"];
if(mode==="gltf"){
  add(bg,await pin("classroom.png","f34f491ceff0e8b3af29193583f75c9a756a80b825bb737bef79a8b30712ac90"),"background");
  const rows=[
    ["mio","朝仓澪","life3d/mio.glb","mio.glb","4982526c3605001dbf3777b1b138ae5338d1ddd78f8ae6c8168294ffae54cf0a",["neutral","relieved"],["explain_small"]],
    ["rina","水野莉奈","life3d/characters/rina/rigged.glb","rina.glb","598b54653f886bd0aaee9937207ae4025266b5460c3d5fefade20d491ecdddfc",["neutral"],["look_away"]],
  ];
  for(const [actorId,displayName,appearanceKey,file,digest,expressions,motions] of rows) {
    add(appearanceKey,await pin(file,digest),"actor",actorId);
    actors.push({actorId,displayName,appearanceKey,expressions,motions,relatedKeys:[],renderer:mode});
  }
} else {
  add(bg,neutralPng,"background");
  const locks={
    "Ren.model3.json":"6d003c1d34c17a60c17556e8b27c017d9cad09a381a9b35db74a4df52363e630",
    "Ren.moc3":"a9ccf7d6b2f4f16c8b13da29b9b4f34dc865ba9c8ad88a0388530e7f2d6cc533",
    "Ren.2048/texture_00.png":"daa6cc507efe49ccf185b164d458f0d68d546426d41528e7faf075f6902b9e9e",
    "Ren.physics3.json":"4890844caff47d7bfed200ad27b39688343a4d10e581f630b1e8cd3f3258586b",
    "Ren.cdi3.json":"aae40f11bff2d0debeacc3dd9c57f604a5e5bf8f526ef2408bc941779edac422",
    "expressions/exp_01.exp3.json":"0798ad8b8903b383f5d37f4bcbb1157d7fab3042a5b26e7b1af4e8a7903d4e56",
    "expressions/exp_03.exp3.json":"2308948dceb0982b7118d59e370356c93bdcce85f93200d5bc9b13c56cda80c3",
    "expressions/exp_04.exp3.json":"52621dafb2adf742672b5af943cdf7158ac8d437ad4ef8d5a20692e5c60b466f",
    "expressions/exp_05.exp3.json":"d649edfab5944711a2a313345691eef0442a98713a5d2a767b321bc3ff54e6e5",
    "motions/mtn_01.motion3.json":"cd1f4a566b237adbd1bc138a31002150a0b7ef9efd9951a396250faee63893dc",
    "motions/mtn_03.motion3.json":"4004e17ea8f2945e5a17c6eb385569a5a44d36bdac211ccdb5cf0c2e6afc4ae0",
    "expressions/exp_02.exp3.json":"34b818b9f74c071bab9a52c482200049a170e99df83bdca40cdc3db07c39fb57",
    "motions/mtn_02.motion3.json":"ceeb1ffdf9d9d50d3f3c9ae134d318bfd918fedf2e6f531128a92d0b6349ee69",
  };
  const verified=await Promise.all(Object.entries(locks).map(async([file,hash])=>[file,await pin(file,hash)]));
  for(const [actorId,displayName] of [["ren-a","官方样模 Ren（一）"],["ren-b","官方样模 Ren（二）"]]){
    const base="content/live2d/"+actorId+"/",appearanceKey=base+"Ren.model3.json", related=Object.create(null);
    for(const [file,bytes] of verified){
      add(base+file,bytes,"actor",actorId);
      if(base+file!==appearanceKey)related[file]=base+file;
    }
    appearances[appearanceKey]={modelKey:appearanceKey,related,expressionNames:{neutral:null,relieved:"exp_02"},
      motions:{sample_move:{group:"TapBody",index:0}},position:{x:0,y:0,height:1.82}};
    actors.push({actorId,displayName,appearanceKey,expressions:["neutral","relieved"],motions:["sample_move"],
      relatedKeys:Object.values(related),renderer:mode});
  }
  local.set("/g1-cubism-local/core.js",{body:sdk.core,contentType:"text/javascript"});
  for(const [name,bytes] of sdk.shaders)local.set("/g1-cubism-local/shaders/"+name,{body:bytes,contentType:"text/plain"});
}
const pose=(n,extra={})=>({actorId:actors[n].actorId,slot:n===0?"left":"right",visible:true,expression:"neutral",facing:n===0?"right":"left",emphasis:"none",...extra});
const stage=(id,framing,poses)=>({id,kind:"stage",backgroundKey:bg,framing,actors:poses});
const line=(id,n,text)=>({id,kind:"line",actorId:actors[n].actorId,style:"dialogue",text});
const cast=actors.map(({actorId,displayName,appearanceKey,renderer})=>({actorId,displayName,appearanceKey,renderer}));
const catalog=parseSceneCatalog({schemaVersion:1,assetsRevision:"g1-native-v1",actors,assets});
const draft={
  timelineId:"preview:g1-native",sceneId:"native-actor-fixture",sceneInstanceId:"native-actor-fixture",scriptVersion:"1",
  mode:"preview",sourceFactIds:[],assetsRevision:"g1-native-v1",resolvedBranchId:"actor-verification",
  contentSnapshot:{schemaVersion:1,title:"本地演员验证："+mode,actors:cast,commands:[
    stage("duo","medium",[pose(0),pose(1)]),line("first",1,words[0]),
    stage("close","close-left",[pose(0,{expression:"relieved",motion:mode==="gltf"?"explain_small":"sample_move"}),pose(1)]),line("second",0,words[1]),
    stage("single","wide",[pose(0,{slot:"center"})]),line("third",0,words[2]),
  ]},
};
const scene=await compileScene(draft,catalog,sha);
const solo=sdk?await compileScene({...draft,sceneInstanceId:"native-cancel-open",contentSnapshot:{
  ...draft.contentSnapshot,actors:[cast[0]],commands:[stage("solo","medium",[pose(0)]),line("first",0,words[0])],
}},catalog,sha):undefined;

const bundle=await build({bundle:true,write:false,format:"iife",platform:"browser",plugins:sdk?[sdk.plugin]:[],
  stdin:{resolveDir:root,loader:"ts",contents:`
    import {mountStoryPreview} from "./src/presentation/preview.ts";
    import {createNativePreviewCast} from "./src/presentation/actors/preview-cast.ts";
    ${sdk?'import {cubismR5Driver, inspectR5PreviewResources} from "./tools/presentation/cubism-r5-runtime.mjs"; import {createPinnedActorReader} from "./src/presentation/actors/live2d.ts";':""}
    const gl=WebGL2RenderingContext.prototype;let draws=0, webglOpens=0;
    const getContext=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      if(type==="webgl2")++webglOpens;
      return getContext.call(this,type,...args);
    };
    for(const name of ["drawArrays","drawElements","drawArraysInstanced","drawElementsInstanced"]){
      const prior=gl[name];gl[name]=function(...args){draws++;return prior.apply(this,args);};
    }
    const root=document.querySelector("main")!;
    const scene=${JSON.stringify(scene)}, solo=${JSON.stringify(solo??null)};
    const catalog=${JSON.stringify(catalog)}, appearances=${JSON.stringify(appearances)};
    let held;
    const originalBitmap=globalThis.createImageBitmap.bind(globalThis);
    globalThis.createImageBitmap=async (...args)=>{
      const bitmap=await originalBitmap(...args);
      const current=held;
      if(current&&!current.bitmap){
        current.bitmap=bitmap;
        await current.gate;
      }
      return bitmap;
    };
    const diagnostic=[];let mounted:ReturnType<typeof mountStoryPreview>|undefined;
    function start(fallback=false,one=false){
      mounted?.dispose();
      mounted=mountStoryPreview(root,[one?solo:scene],key=>key===${JSON.stringify(bg)}?"/"+key:undefined,host=>
        createNativePreviewCast(host,{portrait:()=>undefined,diagnostic:n=>diagnostic.push(n),
          ${sdk?`...(fallback?{}:{live2d:{driver:cubismR5Driver,appearances,catalog}})`:"gltf:!fallback"}}));
    }
    ${sdk?`
    async function rejectDependency(mode){
      const sample=scene.contentSnapshot.actors[0];
      const wrongCatalog=structuredClone(catalog);
      const spec=structuredClone(appearances[sample.appearanceKey]);
      const file="Ren.cdi3.json", localKey=spec.related[file];
      if(mode==="missing"){
        delete spec.related[file];
        const shape=wrongCatalog.actors.find(a=>a.actorId===sample.actorId);
        shape.relatedKeys=shape.relatedKeys.filter(key=>key!==localKey);
      } else if(mode==="foreign") {
        spec.related[file]=appearances[scene.contentSnapshot.actors[1].appearanceKey].related[file];
      }
      const read=createPinnedActorReader(scene.resources);
      const fetchActor=(key,signal)=>mode==="unavailable"&&key===localKey?Promise.reject(Error("本地人物资源缺失："+key)):read(key,signal);
      const before=webglOpens, signal=new AbortController().signal;
      try {
        const actor=await cubismR5Driver.open(document.createElement("canvas"),spec,fetchActor,signal,
          {actor:sample,resources:scene.resources,catalog:wrongCatalog});
        actor.close();return {unexpected:true,webglOpens:webglOpens-before};
      } catch(error) {return {message:String(error),webglOpens:webglOpens-before,counters:inspectR5PreviewResources()};}
    }
    `:"const rejectDependency=undefined;"}
    Object.assign(window,{nativeCheck:{start, rejectDependency, close:()=>mounted?.dispose(),
      startOpenWithHeldTexture(){
        held={gate:null,release:null,bitmap:null};
        held.gate=new Promise(resolve=>{held.release=resolve;});
        start(false,true);
      },
      releaseHeldTexture(){held?.release();},
      read:()=>({draws,webglOpens,held:held?.bitmap?{width:held.bitmap.width,height:held.bitmap.height}:null,
        diagnostic:diagnostic.slice(),counters:${sdk?"inspectR5PreviewResources()":"null"}})}});

    start();
  `}});
local.set("/preview.js",{contentType:"text/javascript",body:Buffer.from(bundle.outputFiles[0].contents)});
local.set("/preview.css",{contentType:"text/css",body:await readFile(join(root,"src/presentation/preview.css"))});
local.set("/",{contentType:"text/html",body:'<!doctype html><html lang="zh-CN"><meta charset=utf-8><title>G1 native actor proof</title><link rel=stylesheet href=/preview.css><main style="position:absolute;inset:0"></main>'+
  (sdk?'<script src="/g1-cubism-local/core.js"></script>':"")+'<script src="/preview.js"></script></html>'});
const browser=await chromium.launch({headless:true,executablePath:values.chromium,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking"]});
const ctx=await browser.newContext({viewport:{width:960,height:540},offline:true,serviceWorkers:"block"});
const url="http://127.0.0.1:43773", result={mode,browser:browser.version(),platform:process.platform,tests:[],external:[],pageErrors:[],
  nativeWindows:false,notes:mode==="live2d"?"official Ren sample, two instances, never Mio/Rina Live2D":"Mio and Rina real existing GLB, not Live2D"};
await ctx.route("**/*",async route=>{
  const u=new URL(route.request().url()),r=local.get(u.pathname);
  if(u.origin!==url||!r||u.search){result.external.push(u.href);await route.abort();return;}
  await route.fulfill({...r,headers:{"Content-Security-Policy":csp,"X-Content-Type-Options":"nosniff"}});
});
const page=await ctx.newPage();page.on("pageerror",e=>result.pageErrors.push(String(e)));
page.on("console",e=>{if(e.type()==="error")result.pageErrors.push(e.text());});
const read=()=>page.evaluate(()=>window.nativeCheck.read());
const waitDraw=n=>page.waitForFunction(n=>window.nativeCheck.read().draws>n,n);
const lineText=()=>page.locator("[data-part=line]");
const next=page.locator("button[data-act=next]");
const canvases=page.locator("canvas:visible");
const expectCanvases=count=>page.waitForFunction(n=>[...document.querySelectorAll("canvas")].filter(c=>!c.hidden).length===n,count);
async function sceneAt(index,framing,count){
  await lineText().filter({hasText:words[index]}).waitFor();
  assert.equal(await lineText().textContent(),words[index]);
  assert.equal(await page.locator("main").getAttribute("data-frame"),framing);
  await expectCanvases(count);
  assert.equal(await canvases.count(),count);
}
async function unchanged(reason){
  // A close can request one zero-delta redraw. Compare a window of actual
  // animation frames, not a sleep during which the tab may have stalled.
  const frames=await page.evaluate(async()=>{
    const sample=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(window.nativeCheck.read().draws)));
    await sample();await sample();
    const counts=[await sample()];
    const until=performance.now()+230;
    do counts.push(await sample());while(performance.now()<until||counts.length<4);
    return counts;
  });
  assert.equal(new Set(frames).size,1,reason+": "+frames);
}
const pass=note=>{result.tests.push(note);console.log(mode+": "+note);};
try{
  await page.goto(url);
  await expectCanvases(sdk?2:1);await waitDraw(60);
  await sceneAt(0,"medium",sdk?2:1);
  await page.screenshot({path:join(out,"duo-private.png")});pass("native actors loaded; original dialogue visible");
  const settings=page.locator("button[data-act=settings]"), dialog=page.locator("[data-part=settingsDialog]");
  await settings.click();await dialog.waitFor();
  await unchanged("settings owns playback");
  const checkbox=page.locator("[data-part=reduced]");await checkbox.check();
  await dialog.locator("button[data-act=close]").click();
  await unchanged("reduced motion");
  await settings.click();await checkbox.uncheck();await dialog.locator("button[data-act=close]").click();
  await waitDraw((await read()).draws);pass("dialog pauses native actors; reduced motion stops actor frame loop; resume draws again");
  await next.click();await sceneAt(1,"close-left",sdk?2:1);
  await page.screenshot({path:join(out,"close-private.png")});
  const before=(await read()).draws;await waitDraw(before+30);
  await next.click();await sceneAt(2,"wide",1);
  if(sdk) {
    await expectCanvases(1);
    await page.waitForFunction(()=>window.nativeCheck.read().counters.shaderContexts===1);
    result.oneActorResources=(await read()).counters;
    assert.deepEqual(result.oneActorResources,{pendingOrOpen:1,shaderContexts:1,offscreenContexts:1});
  }
  await page.locator("button[data-act=restart]").click();await expectCanvases(sdk?2:1);await waitDraw((await read()).draws);
  await sceneAt(0,"medium",sdk?2:1);pass("close-up and one actor exit, followed by clean viewer restart");
  await page.evaluate(()=>window.nativeCheck.close());assert.equal(await canvases.count(),0);
  if(sdk){
    result.afterClose=(await read()).counters;
    assert.deepEqual(result.afterClose,{pendingOrOpen:0,shaderContexts:0,offscreenContexts:0});
    result.rejectedDependencies={};
    for(const [kind,pattern] of [["missing",/DisplayInfo.*未登记 Cubism 关联文件/],["foreign",/关联资源不属于该演员/],["unavailable",/本地人物资源缺失/]]){
      const proof=await page.evaluate(kind=>window.nativeCheck.rejectDependency(kind),kind);
      assert.match(proof.message,pattern);assert.equal(proof.webglOpens,0);assert.deepEqual(proof.counters,result.afterClose);
      result.rejectedDependencies[kind]=proof;
    }
    pass("missing, foreign, and unavailable Model3 dependencies are rejected before WebGL opens");
    await page.evaluate(()=>window.nativeCheck.startOpenWithHeldTexture());
    await page.waitForFunction(()=>window.nativeCheck.read().held?.width>0);
    const pending=await read(), frames=pending.draws;
    assert.equal(pending.counters.pendingOrOpen,1);assert.equal(pending.counters.shaderContexts,1);
    assert(pending.held.height>0);assert.equal(await canvases.count(),0);
    await page.evaluate(()=>window.nativeCheck.close());
    assert.equal(await page.locator("canvas").count(),0);
    assert.equal((await read()).counters.pendingOrOpen,1); // Still explicitly holding the real decoded texture.
    await page.evaluate(()=>window.nativeCheck.releaseHeldTexture());
    await page.waitForFunction(()=>{const v=window.nativeCheck.read();return v.held?.width===0&&
      v.counters.pendingOrOpen===0&&v.counters.shaderContexts===0&&v.counters.offscreenContexts===0;});
    const cancelled=await read();
    assert.equal(cancelled.draws,frames);assert.deepEqual(cancelled.counters,result.afterClose);
    result.cancelledDuringRealTextureTransition={heldSize:pending.held,before:pending.counters,after:cancelled.counters,
      releasedBitmap:cancelled.held.width===0,lateDraws:cancelled.draws-frames};
    pass("in-flight decoded texture deliberately held after SDK open; cancellation disposes every resource with no late draw");
  }
  const opened=(await read()).webglOpens;
  await page.evaluate(()=>window.nativeCheck.start(true));
  await sceneAt(0,"medium",0);
  assert.equal((await read()).webglOpens,opened,"fallback must not allocate another renderer");
  assert.equal(await canvases.count(),0);assert.equal(await page.locator(".story-portrait-placeholder:visible").count(),2);
  assert.deepEqual((await read()).diagnostic,[]);assert.deepEqual(result.pageErrors,[]);assert.deepEqual(result.external,[]);
  pass("unconfigured native runtime shows names and preserves dialogue; no outbound request");
  result.status="passed";
}catch(error){result.status="failed";result.failure=String(error.stack??error);result.draws=await read().catch(()=>null);throw error;}
finally{await writeFile(join(out,"result.json"),JSON.stringify(result,null,2)+"\n");await browser.close();}
