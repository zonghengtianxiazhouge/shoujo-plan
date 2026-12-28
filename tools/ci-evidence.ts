import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, mkdtemp, rename, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

type Suite = "town" | "distance" | "p1" | "replay";
const git = (...args:string[]) => execFileSync("git",args,{encoding:"utf8"}).trim();

async function publish(file:string,value:unknown) {
  const staging=file+"."+randomUUID();
  await writeFile(staging,JSON.stringify(value,null,2)+"\n",{flag:"wx"});
  await rename(staging,file);
}

// The latest *attempt* points to a run, never to a previous report. A killed
// process leaves an unfinished run.json; only a completed run has a report.
export async function recordRun(suite:Suite,input:unknown,run:()=>Promise<unknown>,
  {root="dist/acceptance",output=process.env.GITHUB_OUTPUT}={}) {
  const commit=git("rev-parse","HEAD");
  const dirty=Boolean(git("status","--porcelain"));
  const parent=join(root,suite);
  await mkdir(parent,{recursive:true});
  const dir=await mkdtemp(join(parent,commit+"-"));
  const identity={suite,commit,dirty,run:basename(dir)};
  const details={...identity,input,started:new Date().toISOString(),
    environment:{node:process.version,platform:process.platform,arch:process.arch,
      workflow:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT}};
  const manifest=join(dir,"run.json");
  await publish(manifest,{...details,status:"running"});
  await publish(join(parent,"latest-run.json"),identity);
  console.log("运行记录:",manifest,dirty?"（包含未提交修改）":"");
  try {
    const result=await run();
    if(git("rev-parse","HEAD")!==commit)throw Error("验收期间检出提交发生变化");
    if(!dirty&&git("status","--porcelain"))throw Error("验收期间工作树发生变化");
    await publish(join(dir,"report.json"),{...identity,result});
    if(output)await appendFile(output,"evidence="+dir+"\n");
    await publish(manifest,{...details,status:"passed",finished:new Date().toISOString(),report:"report.json"});
    await publish(join(parent,"last-passed.json"),identity);
  } catch (error) {
    await publish(manifest,{...details,status:"failed",finished:new Date().toISOString(),
      reason:error instanceof Error ? error.message : String(error)});
    throw error;
  }
  console.log("验收通过:",join(dir,"report.json"));
}
