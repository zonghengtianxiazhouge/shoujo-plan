// No Playwright, Chromium/CDP, game flags, appData redirects or GPU switches.
// All setup is limited to a clean ephemeral Windows worker, never the player's PC.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {createReadStream,constants} from "node:fs";
import {access,copyFile,lstat,mkdir,mkdtemp,open,readFile,readdir,realpath,rm,writeFile} from "node:fs/promises";
import {basename,dirname,extname,isAbsolute,join,resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {parseArgs} from "node:util";
import {setTimeout as sleep} from "node:timers/promises";

export function hostedWindows(platform,env){
 return platform==="win32"&&env.GITHUB_ACTIONS==="true"&&env.RUNNER_OS==="Windows"&&env.RUNNER_ENVIRONMENT==="github-hosted"&&isAbsolute(env.RUNNER_TEMP??"");
}
export function requirePlainEnvironment(env){
 // Don't override system/renderer security or secretly turn a developer machine into a clean one.
 for(const k of ["ELECTRON_RUN_AS_NODE","ELECTRON_NO_ASAR","ELECTRON_DISABLE_SANDBOX","ELECTRON_OVERRIDE_DIST_PATH","PORTABLE_EXECUTABLE_DIR","PORTABLE_EXECUTABLE_FILE","NODE_OPTIONS"]){
  assert.ok(!env[k],"Non-stock launch environment: "+k);
 }
}
const digestRE=/^[0-9a-f]{64}$/i,childFile=fileURLToPath(new URL("./ordinary-window.ps1",import.meta.url));
async function exists(p){try{await access(p);return true;}catch(e){if(e.code==="ENOENT")return false;throw e;}}
async function digest(p){const h=createHash("sha256");for await(const chunk of createReadStream(p))h.update(chunk);return h.digest("hex");}
async function fileProof(p,expected){assert.ok((await lstat(p)).isFile(),"Expected a regular file");const sha256=await digest(p);
 if(expected){assert.ok(digestRE.test(expected),"Invalid expected SHA-256");assert.equal(sha256,expected.toLowerCase(),"Supplied executable hash does not match");}
 return {file:basename(p),bytes:(await lstat(p)).size,sha256,expectedSha256:expected?.toLowerCase()??null,markOfWeb:await zone(p)};}
async function zone(p){
 // Presence only on the two identified QA package copies, never read stream contents or remove it.
 try{const handle=await open(p+":Zone.Identifier","r");await handle.close();return {present:true};}
 catch(e){if(e.code==="ENOENT"||e.code==="ENOTDIR")return {present:false};throw e;}
}
function safeError(e){return String(e?.message??e).replace(/[A-Z]:\\[^\r\n]*/gi,"[private test path]").split("\n").slice(0,2).join(" ").slice(0,330);}
async function child(exe,args,{cwd,verbatim=false,limit=180000}={}){
 const cp=spawn(exe,args,{cwd,stdio:["ignore","pipe","pipe"],windowsHide:true,windowsVerbatimArguments:verbatim});
 let out="",err="",timed=false,t;cp.stdout.setEncoding("utf8").on("data",s=>out=(out+s).slice(-1500));cp.stderr.setEncoding("utf8").on("data",s=>err=(err+s).slice(-450));
 const result=await new Promise((ok,no)=>{t=setTimeout(()=>{timed=true;cp.kill();},limit);cp.once("error",no);cp.once("close",(code,signal)=>ok({code,signal}));}).finally(()=>clearTimeout(t));
 if(timed)throw Error("QA command exceeded its bounded timeout; no security prompt was answered");
 if(result.code!==0)throw Error("QA command exit "+String(result.code)+(err?" ("+safeError(err)+")":""));
 return out;
}
// electron-builder app ID org.shoujoplan.desktop, builder GUID; inspect only this app key, no inventory.
const uninstallKey="Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\dd46eb76-662d-5abb-babe-e8f5fe62f392";
async function registry(){
 const paths=["HKCU:\\"+uninstallKey,"HKLM:\\"+uninstallKey,"HKCU:\\"+uninstallKey.replace("Software\\","Software\\WOW6432Node\\"),"HKLM:\\"+uninstallKey.replace("Software\\","Software\\WOW6432Node\\")];
 const code="[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false);@("+paths.map(p=>"(Test-Path -LiteralPath '"+p+"')").join(",")+")|ConvertTo-Json -Compress";
 const a=JSON.parse(await child("powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(code,"utf16le").toString("base64")],{limit:15000}));
 assert.ok(Array.isArray(a)&&a.length===4&&a.every(b=>typeof b==="boolean"));return {user:a[0]||a[2],machine:a[1]||a[3]};
}
const samePath=(a,b)=>resolve(a).toLowerCase()===resolve(b).toLowerCase();
async function copyExe(src,dir,expected){
 const original=await fileProof(src,expected);assert.equal(extname(src).toLowerCase(),".exe");await mkdir(dir,{recursive:true});
 const dst=join(dir,basename(src));await copyFile(src,dst,constants.COPYFILE_EXCL);const copied=await fileProof(dst,original.sha256);
 assert.deepEqual(copied.markOfWeb,original.markOfWeb,"Security-zone marker not preserved; refusing to launch");
 return {exe:dst,original,copied};
}
export async function findFolderEntry(folder){
 const root=await realpath(folder);assert.ok((await lstat(folder)).isDirectory(),"Expanded package must be a directory");
 if(await exists(join(root,"少女计划.exe")))return root;
 const list=(await readdir(root,{withFileTypes:true})).filter(e=>e.isDirectory()&&!e.isSymbolicLink());
 const hits=[];for(const f of list){const r=join(root,f.name);if(await exists(join(r,"少女计划.exe")))hits.push(r);}
 assert.equal(hits.length,1,"Pass the expanded folder containing exactly one 少女计划.exe");return hits[0];
}
export async function copyExactTree(src,dst){
 await mkdir(dst,{recursive:false});const h=createHash("sha256");let count=0,bytes=0;
 async function copyAt(a,b,rel=""){for(const f of (await readdir(a,{withFileTypes:true})).sort((x,y)=>x.name<y.name?-1:x.name>y.name?1:0)){
   const from=join(a,f.name),to=join(b,f.name),name=rel+f.name;assert.ok(!f.isSymbolicLink(),"Symlink/reparse in expanded package");
   if(f.isDirectory()){await mkdir(to);await copyAt(from,to,name+"/");continue;}
   assert.ok(f.isFile(),"Unexpected special file in expanded package");await copyFile(from,to,constants.COPYFILE_EXCL);
   const sha=await digest(from);assert.equal(await digest(to),sha,"Expanded-package file changed while copying");const size=(await lstat(to)).size;
   h.update(name+"\0"+size+"\0"+sha+"\n");count++;bytes+=size;
 }}await copyAt(src,dst);return {files:count,bytes,inventorySha256:h.digest("hex")};
}

export async function main(arg=process.argv.slice(2)){
 const opts=parseArgs({args:arg,options:Object.fromEntries(["out","portable","setup","folder","portable-sha256","setup-sha256","folder-exe-sha256","hold-seconds","label"].map(k=>[k,{type:"string"}]))}).values;
 const out=resolve(opts.out??"dist/ordinary-launch"),hold=Number(opts["hold-seconds"]??10);
 await mkdir(out,{recursive:true});const report={version:1,label:opts.label??null,utc:new Date().toISOString(),status:"incomplete",runId:process.env.GITHUB_RUN_ID??null,
   checks:[],policy:{gameArguments:[],shellVerb:"open",cdp:false,overrideProfile:false,overrideGpu:false,overrideSandbox:false,
   workingDirectoryDifferent:true,markOfWeb:"zone stream presence only, never cleared; if absent, no evidence for SmartScreen or security software on a user download",source:"hosted Windows QA account; visibility and shell launch, not the user's driver, hardware, download reputation, or a 3D benchmark"}};
 const emit=()=>writeFile(join(out,"ordinary-launch-report.json"),JSON.stringify(report,null,2)+"\n");
 if(!hostedWindows(process.platform,process.env)){report.status="unavailable-not-ephemeral-hosted-windows";await emit();return 2;}
 let temp,cwd;
 async function step(name,fn){const s={name,status:"incomplete",startedUtc:new Date().toISOString()};report.checks.push(s);await emit();
  try{s.detail=await fn();s.status="pass";}catch(e){s.error=safeError(e);s.status="failed-or-unverified";}
  finally{s.endedUtc=new Date().toISOString();await emit();}return s;}
 async function launch(exe,tag){
  const d=join(out,tag);await mkdir(d,{recursive:true});const json=join(d,"launch-observation.json");
  assert.ok(!await exists(json),"Use a fresh --out: refusing to reuse old observations");
  let failed;try{await child("powershell.exe",["-NoProfile","-STA","-NonInteractive","-File",childFile,exe,cwd,d,String(hold)],{limit:150000});}catch(e){failed=safeError(e);}
  const observation=await readFile(json,"utf8").then(s=>JSON.parse(s.replace(/^\uFEFF/,""))).catch(()=>null);
  report.observations??={};report.observations[tag]={report:observation?tag+"/launch-observation.json":null,status:observation?.status??"missing",helperFailure:failed??null};
  await emit();assert.ok(!failed&&observation?.status==="pass",failed??"No verified ordinary game launch");
  return {report:tag+"/launch-observation.json",holdObservedMs:observation.holdObservedMs,exits:observation.exits};
 }
 try{
   assert.ok(opts.portable||opts.setup||opts.folder,"Pass --portable, --setup and/or --folder");
   assert.ok(Number.isInteger(hold)&&hold>=10&&hold<=30,"Hold range is 10–30 seconds");
   requirePlainEnvironment(process.env);
   assert.deepEqual(await registry(),{user:false,machine:false},"Refusing to overwrite an existing game registration");
   // Same regular Windows user/profile as a double click, but only in a clean disposable runner.
   for(const name of ["少女计划","shoujo-plan"])assert.ok(!await exists(join(process.env.APPDATA,name)),"Existing game profile; use a fresh hosted worker");
   temp=await mkdtemp(join(await realpath(process.env.RUNNER_TEMP),"g0-ordinary-"));cwd=join(temp,"独立 工作目录");await mkdir(cwd);
   report.freshHostedProfile=true;report.sameCleanRunnerAcrossEntries=true;report.binaries={};await emit();
   if(opts.portable)await step("portable-unmodified-ordinary-shell-open",async()=>{
      const x=await copyExe(resolve(opts.portable),join(temp,"正式 便携发布"),opts["portable-sha256"]);report.binaries.portable={source:x.original,executed:x.copied};await emit();return launch(x.exe,"portable");
   });
   if(opts.setup){
    const install=join(temp,"正式 安装目录");let attempted=false;
    const inst=await step("fresh-per-user-nsis-install",async()=>{
      const x=await copyExe(resolve(opts.setup),join(temp,"正式 安装程序"),opts["setup-sha256"]);report.binaries.setup={source:x.original,executed:x.copied};await emit();assert.ok(!await exists(install));
      attempted=true;await child(x.exe,["/S","/currentuser","/D="+install],{cwd,verbatim:true});assert.ok(samePath(await realpath(install),install));
      assert.deepEqual(await registry(),{user:true,machine:false});const exe=join(install,"少女计划.exe");report.binaries.installed=await fileProof(exe);return {source:"supplied installer",perUser:true,registered:true,installedExeSha256:report.binaries.installed.sha256};
    });
    await step("installed-ordinary-shell-open",async()=>{assert.equal(inst.status,"pass","Private installation not verified");return launch(join(install,"少女计划.exe"),"installed");});
    if(attempted)await step("uninstall-only-our-private-install",async()=>{
      const u=join(install,"Uninstall 少女计划.exe");if(!await exists(u)){assert.deepEqual(await registry(),{user:false,machine:false});return {registered:false,noUninstaller:true};}
      assert.ok(samePath(dirname(await realpath(u)),install));await child(u,["/S","/currentuser"],{cwd});let reg;
      const end=Date.now()+45000;do{reg=await registry();if(!reg.user&&!reg.machine&&!await exists(join(install,"少女计划.exe")))return {registered:false,installedExeGone:true};await sleep(400);}while(Date.now()<end);
      throw Error("Private game uninstallation incomplete");
    });
   }
   if(opts.folder)await step("expanded-folder-ordinary-shell-open",async()=>{
      const base=await findFolderEntry(resolve(opts.folder)),exe=join(base,"少女计划.exe"),original=await fileProof(exe,opts["folder-exe-sha256"]);
      const copy=join(temp,"正式 解压目录");const tree=await copyExactTree(base,copy),copied=await fileProof(join(copy,"少女计划.exe"),original.sha256);
      assert.deepEqual(copied.markOfWeb,original.markOfWeb,"Security-zone marker not preserved");report.binaries.folder={source:original,executed:copied,...tree};await emit();
      return launch(join(copy,"少女计划.exe"),"folder");
   });
   report.status=report.checks.length&&report.checks.every(s=>s.status==="pass")?"pass":"failed-or-unverified";
 }catch(e){report.status="failed-or-unverified";report.error=safeError(e);}
 finally{report.endedUtc=new Date().toISOString();await emit();
   if(temp)await rm(temp,{recursive:true,force:true,maxRetries:2,retryDelay:350}).catch(()=>{});}
 return report.status==="pass"?0:1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)process.exitCode=await main();
