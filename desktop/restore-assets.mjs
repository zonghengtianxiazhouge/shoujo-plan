import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {copyFile,lstat,mkdir,constants} from "node:fs/promises";
import {dirname,isAbsolute,join,relative} from "node:path";
import {largeJob,root,runtimeFiles,runtimePlan,temporary} from "./storage.mjs";
import {matchingPlayerFiles,shareable} from "./player-assets.mjs";

// Bootstrap runs before npm ci. Seed only requested objects from the normal
// cache. Keep all LFS writes in a disposable, command-local store.
const [mode,model,...extra]=process.argv.slice(2);
const edit=mode==="--edit";
if(mode&&(!edit||extra.length||(model&&!shareable("life3d/"+model))))
  throw Error("Use desktop:assets or desktop:assets -- --edit [town.glb]");
const files=runtimeFiles().filter(f=>!model||f.name==="assets/life3d/"+model);
if(model&&!files.length)throw Error("Unknown tracked model: "+model);
const matches=await matchingPlayerFiles(root,files);
// Keep matches virtual during normal development. Explicit editing seeds
// a private LFS checkout, so in-place writes can never touch the player.
const plan=runtimePlan(files.filter(f=>edit||!matches.has(f.name))
  .map(f=>matches.has(f.name)?{...f,downloaded:true}:f));
await using lock=await largeJob(plan.reserve);
function git(...args){
  execFileSync("git",args,{cwd:root,windowsHide:true,stdio:"inherit"});
}
function media(options){
  const env=execFileSync("git",[...options,"lfs","env"],{cwd:root,encoding:"utf8",windowsHide:true});
  const path=env.match(/^LocalMediaDir=(.+)$/m)?.[1];
  if(!path||!isAbsolute(path))throw Error("Cannot determine Git LFS cache");
  return path;
}
async function verify(path,{name,size,oid}){
  const info=await lstat(path);
  if(!info.isFile()||info.size!==size)throw Error("Incomplete runtime asset: "+name);
  const hash=createHash("sha256");
  for await(const data of createReadStream(path))hash.update(data);
  if(hash.digest("hex")!==oid)throw Error("Runtime asset does not match the requested version: "+name);
}
if(plan.cached.length||plan.missing.length){
  await using cache=await temporary("lfs-");
  // Scope the override to this checkout. A local file:// LFS remote
  // launches a separate Git process and must keep its own object store.
  const gitDir=execFileSync("git",["rev-parse","--absolute-git-dir"],
    {cwd:root,encoding:"utf8",windowsHide:true}).trim().replaceAll("\\","/");
  const config=join(cache.path,"store.config");
  const store=join(cache.path,"objects-cache");
  git("config","--file",config,"lfs.storage",store);
  const options=["-c","includeIf.gitdir/i:"+gitDir+".path="+config];
  const objects=media(options);
  if(relative(join(store,"objects"),objects))throw Error("LFS cache override did not apply");
  // Even checkout of a *cached* file can run clean on an unrelated
  // materialized file. Both checkout and pull must use the private store.
  if(plan.cached.length){
    const normal=media([]),seeded=new Set();
    for(const file of files){
      const {name,oid}=file;
      if(!plan.cached.includes(name)||seeded.has(oid))continue;
      if(!/^[a-f0-9]{64}$/.test(oid))throw Error("Invalid LFS object id");
      const key=join(oid.slice(0,2),oid.slice(2,4),oid),target=join(objects,key);
      await mkdir(dirname(target),{recursive:true});
      await copyFile(matches.get(name)??join(normal,key),target,constants.COPYFILE_EXCL);
      await verify(target,file);
      seeded.add(oid);
    }
    git(...options,"lfs","checkout",...plan.cached);
  }
  if(plan.missing.length)git(...options,"lfs","pull","--include="+plan.missing.join(","));
}
// Verify only the files we requested, directly against the original OIDs.
// A second LFS worktree query can run clean and recreate the downloads.
const requested=new Set([...plan.cached,...plan.missing]);
for(const file of files)if(requested.has(file.name))await verify(join(root,file.name),file);
console.log("Runtime assets restored from cache:",plan.cached.length,"downloaded:",plan.missing.length,"shared:",edit?0:matches.size);
