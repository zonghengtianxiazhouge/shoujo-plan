// No Playwright, Chromium/CDP, game flags, appData redirects or GPU switches.
// All setup is limited to a clean ephemeral Windows worker, never the player's PC.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {createReadStream,constants} from "node:fs";
import {access,copyFile,lstat,mkdir,open,readFile,readdir,realpath,writeFile} from "node:fs/promises";
import {basename,isAbsolute,join,resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {temporary} from "../storage.mjs";
import {parseArgs} from "node:util";

export function hostedWindows(platform,env){
 return platform==="win32"&&env.GITHUB_ACTIONS==="true"&&env.RUNNER_OS==="Windows"&&env.RUNNER_ENVIRONMENT==="github-hosted"&&isAbsolute(env.RUNNER_TEMP??"");
}
export function requirePlainEnvironment(env){
 // Don't override system/renderer security or secretly turn a developer machine into a clean one.
 for(const k of ["ELECTRON_RUN_AS_NODE","ELECTRON_NO_ASAR","ELECTRON_DISABLE_SANDBOX","ELECTRON_OVERRIDE_DIST_PATH","NODE_OPTIONS"]){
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
async function child(exe,args,{limit}){
 const cp=spawn(exe,args,{stdio:["ignore","pipe","pipe"],windowsHide:true});
 let out="",err="",timed=false,t;cp.stdout.setEncoding("utf8").on("data",s=>out=(out+s).slice(-1500));cp.stderr.setEncoding("utf8").on("data",s=>err=(err+s).slice(-450));
 const result=await new Promise((ok,no)=>{t=setTimeout(()=>{timed=true;cp.kill();},limit);cp.once("error",no);cp.once("close",(code,signal)=>ok({code,signal}));}).finally(()=>clearTimeout(t));
 if(timed)throw Error("QA command exceeded its bounded timeout; no security prompt was answered");
 if(result.code!==0)throw Error("QA command exit "+String(result.code)+(err?" ("+safeError(err)+")":""));
 return out;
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

// Consume the actual observation, not a child process's exit status alone.
// Warm-up blanks are acceptable; the final uninterrupted responsive interval
// and the HWND image must both belong to the completed launch.
export function verifiedLaunch(observed,seconds){
  assert.equal(observed?.status,"pass");
  assert.equal(observed.phase,"complete");
  assert.equal(observed.launchMethod,"Windows ShellExecuteEx open verb, no arguments");
  for(const key of ["ordinaryGraphics","cwdDifferent","unicodeSpacePath","openedWindow","closeDelivered"])
    assert.equal(observed[key],true,key);
  assert.equal(observed.startupError,null);
  assert.equal(observed.screenshot,"game.png");
  assert.ok(observed.contentEvidence?.captured&&observed.contentEvidence.content);
  assert.ok(observed.holdObservedMs>=seconds*1000,"Window hold did not meet requested duration");
  const frames=observed.captures;
  let count=0;
  for(const frame of frames){
    if(!frame.content||!frame.responsiveAfter||frame.timedOut)count=0;
    else count++;
  }
  assert.ok(count>=2,"No responsive capture pair");
  for(const role of ["launcher","owner"]){
    const exit=observed.exits[role];
    assert.equal(exit.exited,true);assert.equal(exit.exitCode,0);
  }
  assert.ok(observed.processes.length>0&&observed.processes.every(p=>p.exited));
  assert.equal(observed.forcedCleanupCount,0);
  return {holdObservedMs:observed.holdObservedMs,verifiedSamples:count,exits:observed.exits};
}

export async function main(arg=process.argv.slice(2)){
 const opts=parseArgs({args:arg,options:Object.fromEntries(["out","folder","folder-exe-sha256","hold-seconds","label"].map(k=>[k,{type:"string"}]))}).values;
 const out=resolve(opts.out??"dist/ordinary-launch"),hold=Number(opts["hold-seconds"]??10);
 await mkdir(out,{recursive:true});const report={version:1,label:opts.label??null,utc:new Date().toISOString(),status:"incomplete",runId:process.env.GITHUB_RUN_ID??null,
   checks:[],policy:{gameArguments:[],shellVerb:"open",cdp:false,overrideProfile:false,overrideGpu:false,overrideSandbox:false,
   workingDirectoryDifferent:true,markOfWeb:"zone stream presence only, never cleared; if absent, no evidence for SmartScreen or security software on a user download",source:"hosted Windows QA account; visibility and shell launch, not the user's driver, hardware, download reputation, or a 3D benchmark"}};
 const emit=()=>writeFile(join(out,"ordinary-launch-report.json"),JSON.stringify(report,null,2)+"\n");
 if(!hostedWindows(process.platform,process.env)){report.status="unavailable-not-ephemeral-hosted-windows";await emit();return 2;}

 async function step(name,fn){const s={name,status:"incomplete",startedUtc:new Date().toISOString()};report.checks.push(s);await emit();
  try{s.detail=await fn();s.status="pass";}catch(e){s.error=safeError(e);s.status="failed-or-unverified";}
  finally{s.endedUtc=new Date().toISOString();await emit();}return s;}
 async function launch(exe,tag,cwd){
  const d=join(out,tag);await mkdir(d,{recursive:true});const json=join(d,"launch-observation.json");
  assert.ok(!await exists(json),"Use a fresh --out: refusing to reuse old observations");
  let failed;try{await child("powershell.exe",["-NoProfile","-STA","-NonInteractive","-File",childFile,exe,cwd,d,String(hold)],{limit:150000});}catch(e){failed=safeError(e);}
  const observation=await readFile(json,"utf8").then(s=>JSON.parse(s.replace(/^\uFEFF/,""))).catch(()=>null);
  report.observations??={};report.observations[tag]={report:observation?tag+"/launch-observation.json":null,status:observation?.status??"missing",helperFailure:failed??null};
  await emit();assert.ok(!failed,failed);
  const proof=verifiedLaunch(observation,hold);
  const frame=await lstat(join(d,"game.png"));
  assert.ok(frame.isFile()&&frame.size>0,"Missing ordinary-window capture");
  return {report:tag+"/launch-observation.json",...proof};
 }
 try{
   assert.ok(opts.folder,"Pass --folder with the extracted ZIP");
   assert.ok(Number.isInteger(hold)&&hold>=10&&hold<=30,"Hold range is 10–30 seconds");
   requirePlainEnvironment(process.env);
   // Same regular Windows user/profile as a double click, but only in a clean disposable runner.
   for(const name of ["少女计划","shoujo-plan"])assert.ok(!await exists(join(process.env.APPDATA,name)),"Existing game profile; use a fresh hosted worker");
   await using job=await temporary("g0-ordinary-",await realpath(process.env.RUNNER_TEMP));
   const cwd=join(job.path,"独立 工作目录");await mkdir(cwd);
   report.freshHostedProfile=true;report.binaries={};await emit();
   await step("expanded-folder-ordinary-shell-open",async()=>{
      const base=await findFolderEntry(resolve(opts.folder)),exe=join(base,"少女计划.exe"),original=await fileProof(exe,opts["folder-exe-sha256"]);
      const copy=join(job.path,"正式 解压目录");const tree=await copyExactTree(base,copy),copied=await fileProof(join(copy,"少女计划.exe"),original.sha256);
      assert.deepEqual(copied.markOfWeb,original.markOfWeb,"Security-zone marker not preserved");report.binaries.folder={source:original,executed:copied,...tree};await emit();
      return launch(join(copy,"少女计划.exe"),"folder",cwd);
   });
   report.status=report.checks.length&&report.checks.every(s=>s.status==="pass")?"pass":"failed-or-unverified";
 }catch(e){report.status="failed-or-unverified";report.error=safeError(e);}
 finally{report.endedUtc=new Date().toISOString();await emit();}
 return report.status==="pass"?0:1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)process.exitCode=await main();
