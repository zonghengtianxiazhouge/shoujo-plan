import storagePack from "../host-asset-pack.cjs";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {access,mkdir,mkdtemp,readdir,readFile,realpath,rm,stat,writeFile} from "node:fs/promises";
import {basename,dirname,isAbsolute,join,resolve,relative,sep} from "node:path";
import {parseArgs} from "node:util";
import {setTimeout as sleep} from "node:timers/promises";
import {launch,helper,processInfo,normalExit,requireCleanExit} from "./process.mjs";
import {openGame} from "./game.mjs";
const opts=parseArgs({options:Object.fromEntries(["release","out","installed-check","html","browser","graphics"].map(k=>[k,{type:"string"}]))}).values;
const release=resolve(opts.release??"desktop/release"),out=resolve(opts.out??"dist/g0-distributions");
await mkdir(out,{recursive:true});
const report={version:1,graphics:opts.graphics??"hardware",startedUtc:new Date().toISOString(),runId:process.env.GITHUB_RUN_ID??null,platform:process.platform,checks:[],artifacts:{},status:"incomplete",scope:"ephemeral GitHub-hosted Windows current user only; no change to SmartScreen or execution policies"};
const flush=()=>writeFile(join(out,"distribution-report.json"),JSON.stringify(report,null,2)+"\n");
let tmp,install,portablePath,installed=false,attempted=false;
const pathExists=p=>access(p).then(()=>true,()=>false);
async function sha(p){const h=createHash("sha256");for await(const chunk of createReadStream(p))h.update(chunk);return h.digest("hex");}
async function one(dir,regex){const list=(await readdir(dir)).filter(k=>regex.test(k));assert.equal(list.length,1,"Expected one file matching "+regex);return join(dir,list[0]);}
const safeLog=e=>String(e?.message??e).replaceAll(tmp??"\0","[isolated QA directory]").split("\n").slice(0,4).join("\n").slice(0,500);
async function step(name,action){const s={name,startedUtc:new Date().toISOString()};report.checks.push(s);const t=performance.now();
  try{s.result=await action();s.status="pass";return s.result;}
  catch(e){s.error=safeLog(e);s.status="unverified";throw e;}
  finally{s.elapsedMs=Math.round(performance.now()-t);s.endedUtc=new Date().toISOString();await flush();}
}
async function child(exe,args,{timeout=110000,verbatim=false}={}){
  const p=spawn(exe,args,{windowsVerbatimArguments:verbatim,windowsHide:true,stdio:["ignore","pipe","pipe"]});let stdout="",stderr="",timer,expired=false;
  p.stdout.setEncoding("utf8").on("data",x=>stdout=(stdout+x).slice(-1500));p.stderr.setEncoding("utf8").on("data",x=>stderr=(stderr+x).slice(-500));
  const code=await new Promise((ok,no)=>{timer=setTimeout(()=>{expired=true;if(p.pid){const kill=spawn("taskkill",["/PID",String(p.pid),"/T","/F"],{windowsHide:true,stdio:"ignore"});kill.on("error",()=>{});}},timeout);
    p.once("error",no);p.once("close",ok);
  }).finally(()=>clearTimeout(timer));
  if(expired)throw Error("Timed out waiting for our QA child process");
  if(code!==0)throw Error("QA child exit "+code+(stderr?" ("+stderr.trim()+")":""));return stdout.trim();
}
async function registrations(){
  const script="$ErrorActionPreference='Stop';$pred={ $_.DisplayName -match '少女计划|shoujo.plan' };$perUser=@(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue|Where-Object $pred).Count;$machine=@(Get-ItemProperty @('HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*') -ErrorAction SilentlyContinue|Where-Object $pred).Count;[pscustomobject]@{user=$perUser;machine=$machine}|ConvertTo-Json -Compress";
  const r=JSON.parse(await child("powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(script,"utf16le").toString("base64")],{timeout:20000}));assert.ok(Number.isInteger(r.user)&&Number.isInteger(r.machine));return r;
}
async function registryCount(){const r=await registrations();return r.user+r.machine;}
async function inventory(root,rel=""){
  const data=[];for(const f of await readdir(join(root,rel),{withFileTypes:true})){
    const name=join(rel,f.name);
    if(f.isDirectory())data.push(...await inventory(root,name));
    else if(f.isFile())data.push(name);else throw Error("Unexpected non-regular entry in game-assets");
  }return data.sort();
}
async function assetParity(unpacked){
  const source=join(unpacked,"resources","game-assets"),dest=join(install,"resources","game-assets");
  const all=await inventory(source);assert.deepEqual(await inventory(dest),all,"Installed asset tree differs");
  const manifest=JSON.parse(await readFile(join(source,"manifest.json"),"utf8"));
  for(const name of all){const orig=await sha(join(source,name)),copy=await sha(join(dest,name));
    assert.equal(copy,orig,"Installed resource differs: "+name);
  }
  for(const [key,f] of Object.entries(manifest.files)){
    const name=(key+(f.storage?storagePack.suffix:"")).split("/").join(sep);
    assert.ok(all.includes(name),"Manifest points to missing file");
    const filepath=join(dest,name),blob=await readFile(filepath);
    assert.equal(blob.length,f.storage?.size??f.size);
    assert.equal(createHash("sha256").update(blob).digest("hex"),f.storage?.sha256??f.sha256);
    if(f.storage)assert.equal(createHash("sha256").update(await storagePack.decode(blob,f.size)).digest("hex"),f.sha256);
  }
  const asar=await sha(join(unpacked,"resources","app.asar"));assert.equal(await sha(join(install,"resources","app.asar")),asar);
  return {sameAsarSha256:asar,sameManifestSha256:await sha(join(source,"manifest.json")),identicalResourceFiles:all.length,manifestAssets:Object.keys(manifest.files).length};
}
async function actuallyPlay(exe,tag){
  const profile=join(tmp,"profile-"+tag),app=await launch("electron",{exe,width:1280,height:720,graphics:opts.graphics??"hardware"},profile);
  try{
    await app.session.send("Network.enable");await app.session.send("Network.setBlockedURLs",{urls:["http://*","https://*"]});
    const timing=await openGame(app).catch(e=>{if(e.frameDiagnostic)report[tag+"FirstFrameDiagnostic"]=e.frameDiagnostic;throw e;});const f=await app.page.evaluate(()=>window.g0Bench.last);
    assert.ok(f.triangles>0&&f.drawCalls>0);
    const proof=tag+"-first-scene.jpg";await app.page.screenshot({path:join(out,proof),quality:75,timeout:25000});
    const result={gameOrigin:new URL(app.page.url()).hostname,document:app.page.url(),scene:f.place,action:f.action,drawCalls:f.drawCalls,triangles:f.triangles,proof,timing};
    report[tag+"Startup"]={status:"pass",...result};await flush(); // independent of later shutdown checks
    // Portable.exe is a self-extracting wrapper, not the process owning the game window.
    const tree=await processInfo(app.cdp);const owner=tree?.find(p=>String(p.type).toLowerCase()==="browser")?.id??(tag==="installed"?app.cp.pid:null);
    assert.ok(Number.isInteger(owner)&&owner>0,"Cannot identify the isolated game-window PID for normal close");
    const exit=await normalExit(app,owner);report[tag+"Exit"]=exit;await flush();
    requireCleanExit(exit);result.exit=exit;
    return result;
  }finally{await app.close();}
}
try{
  if(process.platform!=="win32" || process.env.GITHUB_ACTIONS!=="true" || process.env.RUNNER_ENVIRONMENT!=="github-hosted" || process.env.RUNNER_OS!=="Windows" || !isAbsolute(process.env.RUNNER_TEMP??"")){
    report.status="unavailable-not-ephemeral-hosted-windows";report.reason="Installation intentionally refused outside disposable GitHub-hosted Windows QA";process.exitCode=2;
  }else{
    assert.ok(!opts["installed-check"]||["smoke","functional"].includes(opts["installed-check"]));
    const setup=await one(release,/^Shoujo-Setup-[^/]+-x64\.exe$/i),portable=await one(release,/^Shoujo-Portable-[^/]+-x64\.exe$/i);
    const unpacked=join(release,"win-unpacked"),name="少女计划.exe";
    for(const [kind,p] of Object.entries({setup,portable,unpacked:join(unpacked,name)}))report.artifacts[kind]={name:basename(p),bytes:(await stat(p)).size,sha256:await sha(p)};
    assert.equal(await registryCount(),0,"Prior Shoujo install detected: never install over it");
    tmp=await mkdtemp(join(await realpath(process.env.RUNNER_TEMP),"g0-distributor-"));install=join(tmp,"test-install");
    assert.ok(!await pathExists(install));portablePath=portable;
    await step("install-NSIS-current-user",async()=>{
      attempted=true;await child(setup,["/S","/currentuser","/D="+install],{verbatim:true});
      assert.equal((await realpath(install)).toLowerCase(),resolve(install).toLowerCase());
      await access(join(install,name));installed=true;assert.deepEqual(await registrations(),{user:1,machine:0},"Installer did not register exclusively for current user");
      return {freshPrivatePath:true,silent:true,perUser:true,exeSha256:await sha(join(install,name))};
    });
    await step("exact-installed-payload",()=>assetParity(unpacked));
    await step("startup-installed-formal-game",()=>actuallyPlay(join(install,name),"installed"));
    if(opts["installed-check"])await step("installed-"+opts["installed-check"],async()=>{
      const args=[helper("windows.mjs"),"--exe",join(install,name),"--mode","smoke","--out",join(out,"installed-check"),"--graphics",opts.graphics??"hardware"];
      if(opts["installed-check"]==="functional")args.push("--only","functional");
      if(opts.html)args.push("--html",opts.html);if(opts.browser)args.push("--browser",opts.browser);
      await child(process.execPath,args,{timeout:12*60_000});return {evidence:"installed-check/report.json"};
    });
    report.status="pass";
  }
}catch(e){report.status="failed-or-unverified";report.error=safeLog(e);process.exitCode=1;}
finally{
  if(tmp&&attempted)try{
    await step("uninstall-only-our-isolated-product",async()=>{
      // Never run uninstall strings from the registry, even on the disposable runner.
      const u=join(install,"Uninstall 少女计划.exe");
      if(!await pathExists(u)){if(installed||await registryCount())throw Error("QA registration remains without our private uninstaller");return {noInstallFound:true};}
      const actual=await realpath(u);assert.equal(dirname(actual).toLowerCase(),resolve(install).toLowerCase());
      await child(actual,["/S","/currentuser"]);
      let n=-1;const until=Date.now()+45_000;
      while(Date.now()<until){n=await registryCount();if(!n&&!await pathExists(join(install,"少女计划.exe")))break;await sleep(500);}
      assert.equal(n,0);assert.ok(!await pathExists(join(install,"少女计划.exe")));
      return {registrationGone:true,installedGameRemoved:true};
    });
  }catch(e){report.status="failed-or-unverified";report.cleanupError=safeLog(e);process.exitCode=1;}
  if(tmp&&portablePath)try{await step("startup-portable-wrapper-formal-game",()=>actuallyPlay(portablePath,"portable"));}catch(e){report.status="failed-or-unverified";report.portableError=safeLog(e);process.exitCode=1;}
  if(tmp&&report.checks.find(s=>s.name==="uninstall-only-our-isolated-product")?.status==="pass")await rm(tmp,{force:true,recursive:true,maxRetries:4,retryDelay:200}).catch(()=>{});
  report.endedUtc=new Date().toISOString();await flush();console.log(report.status,join(out,"distribution-report.json"));
}
