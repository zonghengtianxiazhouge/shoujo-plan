import {execFileSync} from "node:child_process";
import {join} from "node:path";
import {largeJob,root,runtimeFiles,runtimePlan,temporary} from "./storage.mjs";

// Bootstrap runs before npm ci. Use the normal cache first; put only this
// request's missing downloads in a disposable, command-local LFS store.
const plan=runtimePlan(runtimeFiles());
await using lock=await largeJob(plan.reserve);
function git(...args){
  execFileSync("git",args,{cwd:root,windowsHide:true,stdio:"inherit"});
}
if(plan.cached.length)git("lfs","checkout",...plan.cached);
if(plan.missing.length){
  await using cache=await temporary("lfs-");
  // Scope the override to this checkout. A local file:// LFS remote
  // launches a separate Git process and must keep its own object store.
  const gitDir=execFileSync("git",["rev-parse","--absolute-git-dir"],
    {cwd:root,encoding:"utf8",windowsHide:true}).trim().replaceAll("\\","/");
  const config=join(cache.path,"store.config");
  git("config","--file",config,"lfs.storage",join(cache.path,"objects-cache"));
  git("-c","includeIf.gitdir/i:"+gitDir+".path="+config,"lfs","pull","--include="+plan.missing.join(","));
}
if(plan.cached.length||plan.missing.length){
  const left=runtimePlan(runtimeFiles());
  if(left.cached.length||left.missing.length)throw Error("Incomplete runtime assets. Check Git LFS access.");
}
console.log("Runtime assets restored from cache:",plan.cached.length,"downloaded:",plan.missing.length);
