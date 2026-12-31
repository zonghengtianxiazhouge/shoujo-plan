// Explicit, main checkout only. The installation is a read-only source.
// Never substitute a hard link, edit the player, or prune a Git object.
import {execFileSync} from "node:child_process";
import {join,relative} from "node:path";
import {readFile,copyFile,rename,unlink,constants} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {root,workspaces,largeJob,runtimeFiles,temporary} from "./storage.mjs";
import {readSlots} from "./windows-slots.mjs";
import {townModels} from "../tools/life3d/game-assets.mjs";
import {fingerprint,playerRoot,pointer,regular,shareable} from "./player-assets.mjs";

const tag=stat=>[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join("/");
const identity=async file=>tag(await regular(file));
async function replaceModel(item,exported){
  const {file,player,original,installed,ref}=item;
  if(await identity(file)!==original||await identity(player)!==installed)
    throw Error("Changed asset, refusing to replace: "+file);
  // Keep the original beside the source until both sides have been checked
  // again. A concurrent save is never overwritten, even during rollback.
  const saved=file+"."+randomUUID()+".original";
  await rename(file,saved);
  try{
    const moved=await identity(saved);
    if(await fingerprint(saved)!==ref.oid)throw Error("Source changed: "+file);
    await copyFile(exported,file,constants.COPYFILE_EXCL);
    if(await readFile(file,"utf8")!==pointer(ref)||await identity(player)!==installed||await identity(saved)!==moved)
      throw Error("Asset changed during shared checkout: "+file);
  }catch(e){
    // Do not discard either version on a conflicting write.
    try{await copyFile(saved,file,constants.COPYFILE_EXCL);}
    catch{throw Error("Review preserved original: "+saved,{cause:e});}
    throw Error("Checkout stopped, original retained: "+saved,{cause:e});
  }
  await unlink(saved);
}

export async function shareModels(){
  const paths=workspaces();
  if(relative(paths[0],root))throw Error("Only share models in the main checkout");
  await using lock=await largeJob(0,paths);
  await using job=await temporary("model-share-");
  const options={cwd:root,encoding:"utf8",windowsHide:true,
    env:{...process.env,GIT_LFS_SKIP_SMUDGE:"1"}};
  const git=(...args)=>execFileSync("git",["-c","lfs.storage="+join(job.path,"lfs"),...args],options).trim();
  const head=git("rev-parse","HEAD");
  const release=join(root,"desktop/release");
  const refs=runtimeFiles().filter(f=>f.checkout&&f.name.startsWith("assets/life3d/")&&
    shareable(f.name.slice("assets/".length))&&townModels.includes(f.name.slice("assets/life3d/".length)));
  if(!refs.length)return 0;
  await readSlots(release);
  const manifest=JSON.parse(await readFile(join(playerRoot(root),"manifest.json"),"utf8"));
  const candidates=[];
  for(const ref of refs){
    const key=ref.name.slice(7),entry=manifest.files[key];
    if(entry?.sha256!==ref.oid||entry.size!==ref.size)continue;
    const file=join(root,ref.name),player=join(playerRoot(root),key);
    const original=await identity(file),installed=await identity(player);
    if(await fingerprint(file)!==ref.oid)continue; // Never discard edits.
    if(await fingerprint(player)!==ref.oid)throw Error("Player mismatch: "+key);
    candidates.push({file,player,original,installed,ref});
  }
  if(!candidates.length)return 0;
  const names=candidates.map(x=>x.ref.name);
  const cleanIndex=()=>{
    if(git("rev-parse","HEAD")!==head||git("diff-index","--cached","--name-only",head,"--",...names))
      throw Error("Changed branch or staged model, leaving the index alone");
  };
  cleanIndex();
  const exported=join(job.path,"pointers");
  git("checkout-index","--prefix="+exported.replaceAll("\\","/")+"/","--",...names);
  for(const {ref} of candidates){
    const raw=await readFile(join(exported,ref.name),"utf8");
    if(raw!==pointer(ref))throw Error("Invalid index pointer: "+ref.name);
  }
  cleanIndex();
  for(const item of candidates)await replaceModel(item,join(exported,item.ref.name));
  cleanIndex();
  // Invalidate the stale file sizes using only the existing index records.
  // Never run git add or the LFS clean filter on writable model files.
  const entries=git("ls-files","--stage","-z","--",...names);
  execFileSync("git",["update-index","-z","--index-info"],{...options,input:entries});
  cleanIndex();
  return candidates.reduce((sum,{ref})=>sum+ref.size-pointer(ref).length,0);
}
