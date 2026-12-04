import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,mkdir,rm,access} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const script=fileURLToPath(new URL("../verify/explorer-extract.ps1",import.meta.url));
const fixed="16e4e1b22d1befa48325d1d8ba6c4398cff2d3bc284348ba466537b1ec7882c8";
const win=process.platform==="win32",hosted=win&&process.env.GITHUB_ACTIONS==="true"&&process.env.RUNNER_ENVIRONMENT==="github-hosted"&&process.env.RUNNER_OS==="Windows";

test("Explorer exercise targets the pinned release and invokes a real verb without an alternate extractor",async()=>{
 const data=await readFile(script),s=data.toString("utf8");assert.equal(data.subarray(0,3).toString("hex"),"efbbbf","Windows PowerShell 5.1 needs Chinese literals intact");
 assert.ok(s.toLowerCase().includes(fixed));assert.match(s,/Shell\.Application/i);
 assert.match(s,/\b(?:DoIt|InvokeVerb)\s*\(/i);
 const code=s.split(/\r?\n/).filter(l=>!l.trim().startsWith("#")&&!l.trim().startsWith("//")).join("\n");
 assert.doesNotMatch(code,/\bExpand-Archive\b|\.CopyHere\s*\(|\.ExtractToDirectory\s*\(|::ExtractToDirectory\s*\(|\bUnblock-File\b|\.SendKeys\s*\(/i);
});
test("non-hosted computers cannot start Explorer extraction",{skip:!win},async()=>{
 const out=await mkdtemp(join(tmpdir(),"g0-explorer-refusal-"));try{
 const a=["-NoProfile","-STA","-NonInteractive","-File",script,"-Zip",join(out,"missing.zip"),"-Destination",join(out,"never created"),"-OutDir",out];
 const r=spawnSync("powershell.exe",a,{env:{...process.env,GITHUB_ACTIONS:"false",RUNNER_ENVIRONMENT:"self-hosted"},timeout:20000,encoding:"utf8"});
 assert.ok(r.status!==null&&r.status!==0,"Non-hosted extraction must be unavailable");await assert.rejects(access(a[a.indexOf("-Destination")+1]));
 }finally{await rm(out,{recursive:true,force:true});}
});
test("wrong ZIP bytes in a correctly named pristine hosted sandbox cannot open extraction",{skip:!hosted},async()=>{
 const folder=join(process.env.RUNNER_TEMP,"g0-ordinary-explorer-"+randomUUID().replaceAll("-",""));await mkdir(folder);
 const zip=join(folder,"待测 少女计划.zip"),dest=join(folder,"资源管理器 正式解压"),out=join(folder,"evidence");await mkdir(out);await writeFile(zip,"not the immutable release");
 try{const r=spawnSync("powershell.exe",["-NoProfile","-STA","-NonInteractive","-File",script,"-Zip",zip,"-Destination",dest,"-OutDir",out],{timeout:30000,encoding:"utf8"});
 assert.ok(r.status!==null&&r.status!==0,"Different content must fail the fixed-hash gate");await assert.rejects(access(dest));
 }finally{await rm(folder,{recursive:true,force:true});}
});
