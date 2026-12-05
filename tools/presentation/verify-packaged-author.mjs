// Native packaged EXE only. Automation travels on the child's private DevTools pipe, never a network port.
// The shipped client contains no diagnostics switch or privileged renderer test bridge.
import {verifyComposedCue} from "./verify-composed-cue.mjs";
import {observeNativeActors} from "./electron-author/probe-instrument.mjs";
import {spawn} from "node:child_process";
import {stat,mkdir,readFile,readdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {dirname,join,resolve} from "node:path";
import {parseArgs} from "node:util";
import assert from "node:assert/strict";
const{values}=parseArgs({options:{exe:{type:"string"},out:{type:"string"},player:{type:"string"},"game-default":{type:"boolean"},"cue-sheet":{type:"string"},"screen-cue":{type:"string"},"cue-only":{type:"boolean"},"linux-headless":{type:"boolean"}}});
if(!values.exe||!values.out)throw Error("Use --exe <real packaged client> --out <private evidence dir> [--linux-headless]");
const ordinary=!!values["game-default"];
if(ordinary&&(values.player||values["cue-sheet"]))throw Error("Normal game verification must not request story or author inputs");
const role=ordinary?"ordinary-game":values.player??"author";
if(!["author","primary","alternate","ordinary-game"].includes(role))throw Error("--player must be primary or alternate");
if(values["screen-cue"]&&(!values.player||ordinary||values["cue-sheet"]||values["cue-only"]))throw Error("--screen-cue requires an ordinary fixed player path only");
if(values["cue-only"]&&(!values["cue-sheet"]||role!=="author"))throw Error("--cue-only requires an author timeline and explicit local cue sheet");
const flag={author:"--g1-author-preview",primary:"--g1-story-demo",alternate:"--g1-story-fixture-2"}[role];
const exe=resolve(values.exe),out=resolve(values.out),res=join(dirname(exe),"resources");
if(values["linux-headless"]&&process.platform!=="linux")throw Error("Headless rehearsal is a Linux-only test.");
const ar=join(res,"app.asar"),manifest=join(res,"g1-author-assets","manifest.json");
assert.ok((await stat(ar)).isFile());assert.ok((await stat(manifest)).isFile());
await mkdir(out,{recursive:true});
const sha=b=>createHash("sha256").update(b).digest("hex");
const report={status:"failed",view:role,scope:values["cue-only"]?"focused-cue":"full-route",platform:process.platform,headless:!!values["linux-headless"],clientSha256:sha(await readFile(exe)),asarSha256:sha(await readFile(ar)),
 manifestSha256:sha(await readFile(manifest)),accepted:[],outsideStageRequests:[],browserMessages:[],errors:[]};
const pack=JSON.parse(await readFile(join(res,"g1-author-assets","content/story/author-pack.json")));
const shadow=join(out,"normal-player-profile");
await mkdir(shadow,{recursive:true});
await writeFile(join(shadow,"reserved-normal-progress.txt"),"Preserve this sibling profile: isolated stage may not write anything here.\n");
const shadowBefore=await readFile(join(shadow,"reserved-normal-progress.txt"));
const disposableRoot=join(out,"isolated-stage-temp");await mkdir(disposableRoot,{recursive:false});
const child=spawn(exe,["--user-data-dir="+shadow,"--remote-debugging-pipe","--disable-background-networking",...(flag?[flag]:[]),
 ...(values["linux-headless"]?["--ozone-platform=headless","--headless","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]:[])],{env:{...process.env,TMPDIR:disposableRoot,TMP:disposableRoot,TEMP:disposableRoot},stdio:["ignore","ignore","pipe","pipe","pipe"]});
let err="";
child.stderr.on("data",b=>{if(err.length<12000)err+=b;});
let id=0,session;
const pending=new Map();let tail=Buffer.alloc(0);
function failPending(e){for(const p of pending.values())p.reject(e);pending.clear();}
const exited=new Promise(resolve=>child.once("exit",(code,signal)=>resolve({code,signal})));
child.on("error",failPending);
child.on("exit",(c,s)=>failPending(Error("Client exited: "+c+"/"+s)));
for(const fd of [3,4])child.stdio[fd].on("error",e=>failPending(Error("Private test pipe closed: "+e.message)));
child.stdio[4].on("data",b=>{
  let buf=Buffer.concat([tail,b]),end;
  while((end=buf.indexOf(0))>=0){
    const data=JSON.parse(buf.subarray(0,end));buf=buf.subarray(end+1);
    if(data.id){const p=pending.get(data.id);if(p){pending.delete(data.id);data.error?p.reject(Error(JSON.stringify(data.error))):p.resolve(data.result);}}
    else if(data.method==="Runtime.exceptionThrown")report.errors.push(data.params.exceptionDetails.exception?.description??data.params.exceptionDetails.text);
    else if(data.method==="Runtime.consoleAPICalled"&&["warning","error"].includes(data.params.type)&&report.browserMessages.length<40)
      report.browserMessages.push({type:data.params.type,message:data.params.args.map(a=>String(a.value??a.description??"").slice(0,220)).join("; ")});
    else if(data.method==="Network.requestWillBeSent"){
      const url=data.params.request.url;
      const origin=ordinary?"shoujo://game/":"g1-preview://author/";
      if(!url.startsWith(origin)&&!url.startsWith("blob:"+origin)&&!url.startsWith("data:")&&report.outsideStageRequests.length<40)report.outsideStageRequests.push(new URL(url).protocol);
    }
  }tail=buf;
});
const call=(method,params={},sid)=>new Promise((resolve,reject)=>{
  const n=++id;const timer=setTimeout(()=>{pending.delete(n);reject(Error("Timed out "+method+": "+err.slice(-1150)));},10000);
  pending.set(n,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
  child.stdio[3].write(JSON.stringify({id:n,method,params,...(sid?{sessionId:sid}:{})})+"\0");
});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,label,timeout=40000)=>{const start=Date.now();while(Date.now()-start<timeout){const v=await fn();if(v)return v;await wait(120);}throw Error("Timeout: "+label);};
const ev=async expression=>{const result=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true},session);
 if(result.exceptionDetails)throw Error("DOM probe failed: "+result.exceptionDetails.exception?.description);return result.result.value;};
const click=s=>ev('document.querySelector('+JSON.stringify(s)+')?.click()');
const title=ordinary?'shoujo://game/index.html':'g1-preview://author/'+({author:'index.html',primary:'play.html',alternate:'play-alternate.html'}[role]);
try{
  report.browser=(await call("Browser.getVersion")).userAgent;
  assert.ok(report.browser.includes("Electron/"),"Not Electron");
  const t=await until(async()=>{const r=await call("Target.getTargets");return r.targetInfos.find(x=>x.type==="page"&&x.url===title);},"native window at "+title);
  session=(await call("Target.attachToTarget",{targetId:t.targetId,flatten:true})).sessionId;
  await call("Runtime.enable",{},session);await call("Page.enable",{},session);await call("Network.enable",{},session);
  if(ordinary){
    await until(()=>ev('document.readyState==="complete"&&!!document.querySelector("#town-start")'),"ordinary packaged game welcome");
    assert.deepEqual(await ev('[location.href,window.shoujoDesktop?.version,typeof window.require,typeof window.process,!!document.querySelector(".story-preview")]'),[title,1,"undefined","undefined",false]);
    await writeFile(join(out,"ordinary-welcome.png"),Buffer.from((await call("Page.captureScreenshot",{format:"png"},session)).data,"base64"));
    await click("#town-start");
    await until(()=>ev('!!document.querySelector("#page-heading")&&!!document.querySelector("#life-canvas")'),"normal game entered its observation UI");
    report.normalGame={url:await ev("location.href"),bridgeVersion:await ev("window.shoujoDesktop.version"),rootEntered:true,isolatedTestProfile:true,live2dStageAbsent:await ev('!document.querySelector(".story-preview")')};
    assert.ok(report.normalGame.live2dStageAbsent);
    await call("Page.close",{},session);const closed=await Promise.race([exited,wait(12000).then(()=>null)]);
    assert.equal(closed?.code,0,"normal game must exit cleanly after its own checkpoint");assert.equal(closed?.signal,null);
    assert.deepEqual(await readFile(join(shadow,"reserved-normal-progress.txt")),shadowBefore);
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.outsideStageRequests,[]);
    report.close=closed;report.accepted.push("Without a story flag, the same packaged executable entered its actual game with the normal trusted preload and native checkpoint close, using only the test-owned profile.");report.status="pass";
  }else if(values["screen-cue"]){
    report.scope="unmodified-player-composed-pixels";
    await verifyComposedCue({file:values["screen-cue"],ev,click,until,wait,pack,role,out,report,headless:values["linux-headless"],command:(method,params)=>call(method,params,session)});
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.outsideStageRequests,[]);
    await call("Page.close",{},session);const closed=await Promise.race([exited,wait(12000).then(()=>null)]);
    assert.equal(closed?.code,0);report.close=closed;report.status="pass";
  }else{
  await until(()=>ev('document.readyState==="complete"&&!!document.querySelector("button[data-act=next]")'),"initial native load settled before probe reload");
  await call("Page.addScriptToEvaluateOnNewDocument",{source:observeNativeActors},session);
  await call("Page.reload",{ignoreCache:true},session);
  await until(()=>ev('typeof globalThis.__g1StageProbe==="function"'),"probe attached");
  report.nativeViewport=await ev('({width:innerWidth,height:innerHeight,scale:devicePixelRatio})');
  await until(()=>ev('!!document.querySelector("button[data-act=next]")'),"stage mount");
  const selected=role==="author"?pack.scenes:pack.scenes.filter(s=>s.sceneInstanceId===pack.playerScenes?.[role==="primary"?0:1]);
  assert.ok(selected.length,"missing pinned story selection");
  report.actors=Array.from(new Map(selected.flatMap(s=>s.contentSnapshot.actors.map(a=>[a.actorId,{id:a.actorId,renderer:a.renderer}]))).values());
  const sceneTargets=s=>s.contentSnapshot.actors.filter(a=>a.renderer==="live2d").map(a=>a.actorId);
  const wanted=sceneTargets(selected[0]);
  const capture=async name=>writeFile(join(out,name+".png"),Buffer.from((await call("Page.captureScreenshot",{format:"png"},session)).data,"base64"));
  const ready=async(ids=wanted)=>ids.length&&until(()=>ev('('+JSON.stringify(ids)+').every(id=>{const slot=[...document.querySelectorAll(".story-cast-slot")].find(n=>n.dataset.actor===id);const surface=slot?.querySelector("canvas.story-cubism-surface");return surface&&!surface.hidden&&surface.width>8&&slot.dataset.renderState==="live2d"&&(globalThis.__g1StageProbe().draws[id]??0)>32;})'),"real MOC materialization; no fallback",60000);
  if(wanted.length){
    await ready();
    report.draws=(await ev("globalThis.__g1StageProbe()")).draws;
    report.accepted.push("Declared original Live2D actors rendered using native WebGL2, not a fallback.");
  }
  await capture("native-opening");
  if(values["linux-headless"]){
    await call("Emulation.setDeviceMetricsOverride",{width:1280,height:800,deviceScaleFactor:1,mobile:false},session);
    await until(()=>ev("innerWidth===1280&&innerHeight===800"),"explicit 1280x800 renderer viewport");
    await wait(250);
  }
  await capture("stage-1280-wide");
  const caps=await ev('[typeof window.require,typeof window.process,typeof window.shoujoDesktop,localStorage.length,sessionStorage.length]');
  assert.deepEqual(caps,["undefined","undefined","undefined",0,0]);
  report.accepted.push("No game IPC, Node or game saves accessible from the isolated preview.");
  if(wanted.length&&!values["cue-only"]){
    // The same player's accessibility switch must stop idle motion, preserve an open reading pose and resume cleanly.
    const setReduced=async value=>{
      await click("button[data-act=settings]");
      assert.equal(await ev('document.querySelector("[data-part=settingsDialog]").open'),true);
      await ev('(()=>{const x=document.querySelector("[data-part=reduced]");if(x.checked!=='+JSON.stringify(value)+')x.click();document.querySelector("[data-part=settingsDialog] [data-act=close]").click();})()');
    };
    await setReduced(true);await wait(400);
    const initial=await ev("globalThis.__g1StageProbe().draws");
    await wait(600);
    assert.deepEqual(await ev("globalThis.__g1StageProbe().draws"),initial,"reduced motion must not animate once settled");
    const poses=await ev("globalThis.__g1ReadPose()");
    for(const id of wanted){assert.ok(poses[id]?.eyeL>.65&&poses[id]?.eyeR>.65,"rest pose is not readable: "+id);assert.equal(poses[id]?.jaw,0);}
    report.reducedMotion={restFrames:initial,poses,stableWallMs:600};
    await setReduced(false);
    await until(()=>ev('('+JSON.stringify(wanted)+').every(id=>globalThis.__g1StageProbe().draws[id]>'+JSON.stringify(initial)+'[id])'),"idle motion resumed");
  }
  if(role!=="author"){
    assert.equal(await ev('!!document.querySelector("#author-file, [data-part=branches], [data-part=seek], .story-author-controls")'),false,"player may not choose a causal outcome");
    const lines=selected[0].contentSnapshot.commands.filter(c=>c.kind==="line");
    for(const [n,line] of lines.entries()){
      await until(()=>ev('document.querySelector("[data-part=count]").textContent.trim().startsWith('+JSON.stringify((n+1)+" / ")+')'),"player current line "+line.id);
      await ev('if(document.querySelector("[data-part=line]").textContent!=='+JSON.stringify(line.text)+')document.querySelector("button[data-act=next]").click();');
      await until(()=>ev('document.querySelector("[data-part=line]").textContent==='+JSON.stringify(line.text)),"player exact text "+line.id);
      if(wanted.length)await until(()=>ev('('+JSON.stringify(wanted)+').every(id=>globalThis.__g1ReadMouth()[id+"|"+document.querySelector("[data-part=count]").textContent.trim()]?.frames>0)'),"actual jaw samples on line "+line.id);
      if(n===3)await capture("player-two-shot");
      await click("button[data-act=next]");
    }
    await until(()=>ev('document.querySelector("[data-part=end]").hidden===false'),"fixed player branch completion");
    await capture("player-ending");
    await click("button[data-act=history]");
    assert.equal(await ev('document.querySelectorAll("[data-part=history] p").length'),lines.length);
    await click("button[data-act=close]");
    await click("button[data-act=restart]");await ready();
    report.accepted.push(selected[0].resolvedBranchId+": "+lines.length+" exact player lines, no branch selector, no imports, replay stayed on the same outcome.");
  } else {
  const choose=async value=>ev('(()=>{const b=document.querySelector("[data-part=branches]");b.value='+JSON.stringify(String(value))+';b.dispatchEvent(new Event("change"));})()');
  const jump=async id=>ev('(()=>{const s=document.querySelector("[data-part=seek]");s.value='+JSON.stringify(id)+';s.dispatchEvent(new Event("change"));})()');
  if(!values["cue-only"]){
  let closeShot=false,cgShot=false;
  const choices=await ev('document.querySelector("[data-part=branches]").options.length');
  assert.equal(choices,pack.scenes.length);
  for(const [i,scene] of pack.scenes.entries()){
    await choose(i);
    const lines=scene.contentSnapshot.commands.filter(x=>x.kind==="line");
    const expectedIds=sceneTargets(scene);
    await ready(expectedIds);
    if(expectedIds.length){
      const probe=await ev("globalThis.__g1StageProbe()");
      assert.equal(probe.liveContexts,expectedIds.length,"unexpected survivor from previous scene or missing real actor");
      report.sceneLoads??=[];report.sceneLoads.push({id:scene.sceneInstanceId,ids:expectedIds,contexts:probe.liveContexts});
      if(scene.timelineId==="preview:g1-technical-auditions")await capture("start-"+scene.resolvedBranchId);
    }
    for(const line of lines){
      await until(()=>ev('document.querySelector("[data-part=seek]").value==='+JSON.stringify(line.id)),"active line "+line.id);
      await ev('if(document.querySelector("[data-part=line]").textContent!=='+JSON.stringify(line.text)+')document.querySelector("button[data-act=next]").click();');
      await until(()=>ev('document.querySelector("[data-part=line]").textContent==='+JSON.stringify(line.text)),"full authored line");
      if(!closeShot&&await ev('document.querySelector(".story-preview")?.dataset.frame?.startsWith("close")&&!document.querySelector(".story-cg")?.getAttribute("src")')){
        await ready(expectedIds);await capture("close-reading");closeShot=true;
      }
      if(!cgShot&&await ev('!!document.querySelector(".story-cg")?.getAttribute("src")&&!document.querySelector(".story-cg-layer")?.hidden')){
        await until(()=>ev('document.querySelector(".story-cg").naturalWidth>0'),"CG decoded");
        await capture("authored-cg");cgShot=true;
      }
      if(scene.timelineId==="preview:g1-technical-auditions"&&["look3","pair1","pair2","pair3","pair4"].includes(line.id)){
        await wait(250);await capture((line.id==="look3"?"gesture":line.id)+"-"+scene.resolvedBranchId);
      }
      await click("button[data-act=next]");
    }
    await until(()=>ev('document.querySelector("[data-part=end]")?.hidden===false'),"branch completed");
    await capture("end-"+scene.resolvedBranchId);
    await click("button[data-act=history]");
    assert.equal(await ev('document.querySelectorAll("[data-part=history] p").length'),lines.length);
    await ev('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
    await click("button[data-act=close]");
    report.accepted.push(scene.resolvedBranchId+": "+lines.length+" exact author lines, independent ending and history.");
  }
  assert.ok(!pack.scenes.some(s=>s.contentSnapshot.commands.some(c=>c.kind==="cg"&&c.action==="show"))||cgShot,"CG evidence absent");
  assert.ok(!pack.scenes.some(s=>s.contentSnapshot.commands.some(c=>c.kind==="stage"&&c.framing.startsWith("close")))||closeShot,"close-up evidence absent");
  }
  const first=pack.scenes[0], lineIds=first.contentSnapshot.commands.filter(c=>c.kind==="line").map(c=>c.id);
  if(values["cue-sheet"]){
    const sheet=JSON.parse(await readFile(values["cue-sheet"],"utf8"));
    assert.ok(Array.isArray(sheet)&&sheet.length<=16,"bounded local cue sheet only");
    report.cues=[];
    for(const shot of sheet){
      assert.match(shot.name,/^[a-z0-9-]{1,50}$/);
      const rising=Number.isFinite(shot.restMax)&&Number.isFinite(shot.peakMin)&&shot.peakMin>shot.restMax&&shot.restMin===undefined&&shot.peakMax===undefined;
      const falling=Number.isFinite(shot.restMin)&&Number.isFinite(shot.peakMax)&&shot.restMin>shot.peakMax&&shot.restMax===undefined&&shot.peakMin===undefined;
      assert.ok(rising||falling,"need distinct, non-overlapping rest/peak thresholds in one direction");
      const idle=shot.trigger==="wait-for-authored-idle";assert.ok(idle||shot.trigger===undefined||shot.trigger==="next-line");
      const branch=pack.scenes.findIndex(s=>s.resolvedBranchId===shot.branch);assert.ok(branch>=0);
      const sc=pack.scenes[branch], seq=sc.contentSnapshot.commands.filter(c=>c.kind==="line");
      const prior=seq.findIndex(l=>l.id===shot.precedingLine);
      assert.ok(prior>=0&&(idle?seq[prior].id===shot.line:seq[prior+1]?.id===shot.line));
      await choose(branch);await ready(sceneTargets(sc));await jump(shot.precedingLine);await ready(sceneTargets(sc));
      await ev('if(document.querySelector("[data-part=line]").textContent!=='+JSON.stringify(seq[prior].text)+')document.querySelector("button[data-act=next]").click()');
      await until(()=>ev('document.querySelector("[data-part=line]").textContent==='+JSON.stringify(seq[prior].text)),"prior authored text");
      assert.ok(await ev('globalThis.__g1BeginNativeCue('+JSON.stringify({actor:shot.actor,parameter:shot.parameter,restMax:shot.restMax,peakMin:shot.peakMin,restMin:shot.restMin,peakMax:shot.peakMax})+')'),"real Cubism Core instrumentation unavailable");
      const marked=async k=>until(()=>ev('!!globalThis.__g1ReadNativeCue("image",'+JSON.stringify(k)+')'),shot.name+": real "+k+" drawable frame",idle?45000:20000);
      await marked("before");await capture(shot.name+"-before-stage");if(!idle)await click("button[data-act=next]");
      await until(()=>ev('document.querySelector("[data-part=seek]").value==='+JSON.stringify(shot.line)),"actual authored cue fired");
      await marked("peak");await capture(shot.name+"-peak-stage");await marked("returned");await capture(shot.name+"-return-stage");
      const evidence=await ev('globalThis.__g1ReadNativeCue("stats")');
      assert.ok(evidence.marks.before.ms<evidence.marks.peak.ms&&evidence.marks.peak.ms<evidence.marks.returned.ms);
      for(const key of ["before","peak","returned"]){
        const data=await ev('globalThis.__g1ReadNativeCue("image",'+JSON.stringify(key)+')');
        await writeFile(join(out,shot.name+"-"+key+"-actor.png"),Buffer.from(data.split(",",2)[1],"base64"));
      }
      report.cues.push({...shot,...evidence});
    }
  }
  await choose(0);await ready();
  await jump(lineIds[Math.floor(lineIds.length/2)]);
  await until(()=>ev('document.querySelector("[data-part=seek]").value==='+JSON.stringify(lineIds[Math.floor(lineIds.length/2)])),"seek rebuilt correct line");
  await ready();
  if(wanted.length){const state=await ev("globalThis.__g1StageProbe()");assert.equal(state.liveContexts,wanted.length);report.afterSeek={contexts:state.contexts,liveContexts:state.liveContexts};}
  }
  report.unvoiced=await ev('globalThis.__g1ReadMouth()');
  if(wanted.length){
    const rows=Object.values(report.unvoiced);
    assert.ok(rows.length&&rows.some(r=>r.frames>0),"missing real unvoiced samples");
    for(const r of rows){assert.equal(r.missing,0,"audition rig missing ParamMouthOpenY");assert.equal(r.min,0);assert.equal(r.max,0,"an authored silent line visibly opened the jaw");}
    report.accepted.push("Actual Core jaw aperture remained zero on drawn frames; expressions and gestures remained enabled.");
  }
  await click("button[data-act=skip]");
  assert.equal(await ev('document.querySelector("[data-part=skipDialog]").open'),true);
  await click("button[data-act=confirm]");
  await until(()=>ev('document.querySelector("[data-part=end]").textContent==="已跳过这一幕。"&&globalThis.__g1StageProbe().playingAudio===0&&globalThis.__g1StageProbe().liveContexts===0'),"skip released all stage GL contexts and audio");
  const released=await ev("globalThis.__g1StageProbe()");report.released={contexts:released.contexts,liveContexts:released.liveContexts,playingAudio:released.playingAudio};report.drawsAtEnd=released.draws;
  assert.ok(released.requests.every(r=>r.startsWith("g1-preview://author/")||r.startsWith("blob:g1-preview://author/")),"external request");
  await click("button[data-act=restart]");await ready();
  assert.deepEqual(await readFile(join(shadow,"reserved-normal-progress.txt")),shadowBefore);
  assert.deepEqual(await readdir(shadow),["reserved-normal-progress.txt"]);
  report.accepted.push((role==="author"?"Seek rebuilt the selected line; ":"")+"Confirmed skip released real GPU contexts and audio; restart loaded fresh actors; normal profile marker and directory unchanged.");
  const created=(await readdir(disposableRoot)).filter(n=>n.startsWith("shoujo-g1-author-"));
  assert.equal(created.length,1,"isolated author profile must exist during this exact session");
  await call("Page.close",{},session);
  const closed=await Promise.race([exited,wait(5000).then(()=>null)]);
  assert.equal(closed?.code,0,"close must exit the real client cleanly");assert.equal(closed?.signal,null);
  await until(async()=>!(await readdir(disposableRoot)).some(n=>n.startsWith("shoujo-g1-author-")),"exact disposable profile removed after Chromium final disk writes",6500);
  assert.deepEqual(await readdir(shadow),["reserved-normal-progress.txt"]);
  assert.deepEqual(report.errors,[]);
  assert.deepEqual(report.outsideStageRequests,[],"unexpected traffic from the packaged presentation");
  report.close={...closed,isolatedProfileRemoved:true};
  report.accepted.push("Closing the actual native window exited normally and removed its exact disposable author profile.");
  report.status="pass";
  }
}catch(e){report.reason=String(e);if(session)try{report.ui=await ev('document.body.innerText.slice(0,2000)');report.cueFailure=await ev('globalThis.__g1ReadNativeCue?.("stats")');report.resourceStatus=await ev('fetch("./content/story/author-pack.json").then(r=>({url:r.url,status:r.status,type:r.type}))');}catch{};throw e;}
finally{
  child.stdin?.destroy();
  if(!child.killed)child.kill();
  report.processDiagnostics=err.slice(0,4200);
  await writeFile(join(out,"report.json"),JSON.stringify(report,null,2)+"\n");
}
console.log(report.status+" native "+report.platform+(ordinary?"; ordinary game, no story flag":"; originals: "+report.actors.filter(a=>a.renderer==="live2d").map(a=>a.id).join(", ")));
