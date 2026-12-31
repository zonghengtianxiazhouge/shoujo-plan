import fs from "node:fs/promises";
import {createReadStream} from "node:fs";
import {createHash} from "node:crypto";
import {directoryGuard,temporary} from "./storage.mjs";
import {join} from "node:path";
import {isDeepStrictEqual as same} from "node:util";
import {setTimeout as wait} from "node:timers/promises";

const current="win-unpacked",zip=/^Shoujo-Unpacked-[\w.+-]+-x64\.zip$/i;
const release={
  receipt:".shoujo-slots.json",hold:".retiring",
  managed:n=>[current,"previous"].includes(n.toLowerCase())||zip.test(n),
  valid:names=>names.includes(current)&&(names.length===1||names.length===2&&names.some(n=>zip.test(n))),
  // Only explicit archive retirement creates a single-folder receipt.
  // Losing a ZIP from an existing v2 pair must still block rotation.
  record:slots=>({format:same(Object.keys(slots),[current])?3:2,slots}),
};
const stage={
  receipt:".stage-inventory.json",hold:".stage-retiring",
  managed:n=>n.toLowerCase()===".stage",
  valid:names=>same(names,[".stage"]),
  record:slots=>({format:2,tree:slots[".stage"]}),
};
const namesOf=(kind,slots)=>Object.keys(slots).length?[...Object.keys(slots),kind.receipt].sort():[];
function checkNames(dir,kind,files,expected){
  const names=files.filter(n=>kind.managed(n)||n.toLowerCase()===kind.receipt).sort();
  if(!same(names,namesOf(kind,expected)))throw Error("Slot list changed: "+dir);
}

// The persistent receipt proves content; this short-lived identity ties that
// proof to the file that was actually inspected, including during retirement.
const identity=s=>[s.dev,s.ino,s.birthtimeNs,s.ctimeNs,s.mtimeNs,s.size,s.nlink,s.mode].join(":");
async function readFileProof(path,read,retire,parent){
  const before=await fs.lstat(path,{bigint:true});
  if(!before.isFile()||before.nlink!==1n)throw Error("Invalid or linked file: "+path);
  const result=await read();
  const unchanged=async()=>{
    if(identity(before)!==identity(await fs.lstat(path,{bigint:true})))throw Error("File changed: "+path);
  };
  await unchanged();
  retire?.push(async()=>{await parent?.();await unchanged();await fs.unlink(path);});
  return result;
}
async function inventory(dir,name,retire,parent){
  const path=join(dir,name),s=await fs.lstat(path);
  if(s.isFile()){
    return readFileProof(path,async()=>{
      const hash=createHash("sha256");
      for await(const chunk of createReadStream(path))hash.update(chunk);
      return [s.size,s.mtimeMs,hash.digest("hex")];
    },retire,parent);
  }
  if(!s.isDirectory())throw Error("Refusing a linked or special slot: "+path);
  const guard=retire&&await directoryGuard(path);
  const entries=[];
  for(const file of (await fs.readdir(path)).sort())entries.push([file,await inventory(path,file,retire,guard)]);
  if(retire){
    await guard();
    // Never enumerate again for deletion. rmdir refuses any late arrival.
    retire.push(async()=>{await guard();await fs.rmdir(path);});
  }
  return entries;
}
async function readReceipt(dir,kind,retire){
  const path=join(dir,kind.receipt);
  const record=await readFileProof(path,async()=>JSON.parse(await fs.readFile(path,"utf8")),retire);
  if(record?.format!==2&&!(kind===release&&record?.format===3))throw Error("Unknown receipt: "+path);
  return record;
}
async function inspect(dir,names,retire){
  const slots={};
  for(const name of names){
    const path=join(dir,name),s=await fs.lstat(path);
    if(zip.test(name)?!s.isFile():!s.isDirectory())throw Error("Invalid slot: "+path);
    slots[name]=await inventory(dir,name,retire);
  }
  return slots;
}
async function registered(dir,kind,preflight=false){
  const files=await fs.readdir(dir);
  if(files.some(n=>n.toLowerCase()===kind.hold))throw Error("Interrupted publication; inspect "+join(dir,kind.hold));
  const names=files.filter(kind.managed);
  if(!files.includes(kind.receipt)){
    if(names.length||files.some(n=>n.toLowerCase()===kind.receipt))throw Error("原有构建未经接管，不覆盖："+dir);
    return {};
  }
  if(!kind.valid(names))throw Error("Slot list changed: "+dir);
  const record=await readReceipt(dir,kind);
  const slots=kind===stage?{".stage":record.tree}:record.slots;
  if(!slots||!same(record,kind.record(slots)))throw Error("Invalid receipt: "+dir);
  checkNames(dir,kind,files,slots);
  if(!preflight&&!same(await inspect(dir,names),slots))throw Error("Slot modified; review before replacing: "+dir);
  return slots;
}
export async function readSlots(dir,{preflight=false}={}){
  await fs.mkdir(dir,{recursive:true});
  await directoryGuard(dir);
  return registered(dir,release,preflight);
}

// Both callers hold the large-job lock. Candidates live on the same volume.
export async function publish(dir,candidate,move=fs.rename,{local=false}={}){
  const checkCandidate=await directoryGuard(candidate);
  const checkSource=await directoryGuard(join(candidate,current));
  const names=(await fs.readdir(candidate)).filter(release.managed);
  if(names.length!==2||!release.valid(names))throw Error("Expected one unpacked game and one Windows ZIP");
  // Both modes require the verified ZIP. A local-only installation keeps
  // it in the private job and commits just the self-contained player.
  const next=await inspect(candidate,local?[current]:[current,names.find(n=>zip.test(n))]);
  const old=await readSlots(dir);
  await replace(release,dir,old,next,{candidate,checkCandidate,checkSource,move});
}

// Caller owns the workspace lock. Never move the live executable or unlink a
// file in its tree when retiring only the distribution archive.
export async function retireArchive(dir,verify,move=fs.rename){
  const old=await readSlots(dir);
  const name=Object.keys(old).find(n=>zip.test(n));
  if(!name)return 0;
  await verify(join(dir,current),join(dir,name));
  await using job=await temporary("receipt-");
  await replace(release,dir,old,{[current]:old[current]},{
    candidate:job.path,checkCandidate:await directoryGuard(job.path),move,keepCurrent:true,
  });
  return old[name][0];
}

export async function clearComparison(dir){
  const old=await readSlots(dir);
  if(old[current])await replace(release,dir,old,{},{move:fs.rename});
}

export async function prepareStage(dir,build,move=fs.rename){
  const parent=await directoryGuard(dir);
  const old=await registered(dir,stage);
  await using job=await temporary("stage-",join(dir,".scratch"));
  const checkCandidate=await directoryGuard(job.path);
  const result=await build(join(job.path,".stage"));
  await checkCandidate();await parent();
  const next=await inspect(job.path,[".stage"]);
  await replace(stage,dir,old,next,{candidate:job.path,checkCandidate,move});
  return result;
}

export async function clearStage(dir){
  await directoryGuard(dir);
  const old=await registered(dir,stage);
  if(old[".stage"])await replace(stage,dir,old,{},{move:fs.rename});
}

async function replace(kind,dir,old,next,{candidate,checkCandidate,checkSource,move,keepCurrent=false}){
  const moving=name=>!keepCurrent||name!==current;
  const retiring=Object.fromEntries(Object.entries(old).filter(([name])=>moving(name)));
  const hold=join(dir,kind.hold),before=namesOf(kind,old).filter(moving);
  const checkParent=await directoryGuard(dir);
  if(candidate){
    await checkCandidate();
    await fs.writeFile(join(candidate,kind.receipt),JSON.stringify(kind.record(next)),{flag:"wx"});
  }
  await fs.mkdir(hold);
  const guard=await directoryGuard(hold);
  const undo=[],retire=[];
  async function free(to){
    await checkParent();await guard();
    const occupied=await fs.lstat(to).catch(e=>{if(e.code!=="ENOENT")throw e;});
    if(occupied)throw Error("Publication destination is occupied: "+to);
  }
  async function shift(from,to,incoming){
    // Only the verified, just-launched game can need an EPERM grace period.
    const delays=[100,250,500,1000,2000];
    for(let attempt=0;;attempt++){
      await checkCandidate?.();await free(to);
      if(incoming===current)await checkSource();
      try{await move(from,to);break;}
      catch(e){
        if(incoming!==current||e.code!=="EPERM"||attempt>=delays.length)throw e;
        await wait(delays[attempt]);
      }
    }
    undo.push(async()=>{
      // Do not move a changed output into an auto-disposed candidate.
      if(incoming){
        await checkCandidate();
        const valid=incoming===kind.receipt?same(await readReceipt(dir,kind),kind.record(next)):
          same(await inventory(dir,incoming),next[incoming]);
        if(!valid)throw Error("Changed output retained in place: "+to);
      }
      await free(from);await fs.rename(to,from);
    });
  }
  try{
    for(const name of before)await shift(join(dir,name),join(hold,name));
    if(candidate)for(const name of [...Object.keys(next).filter(moving),kind.receipt])
      await shift(join(candidate,name),join(dir,name),name);

    if(candidate&&(!same(await readReceipt(dir,kind),kind.record(next))||
        !same(await inspect(dir,Object.keys(next)),next)))throw Error("Published output changed: "+dir);
    // Construct the deletion plan only from a complete, verified match.
    // Unregistered names must never enter a cleanup operation.
    if(before.length&&(!same(await inspect(hold,Object.keys(retiring),retire),retiring)||
        !same(await readReceipt(hold,kind,retire),kind.record(old))))throw Error("Retiring output changed: "+hold);
    await checkParent();await guard();
    if(!same((await fs.readdir(hold)).sort(),before))throw Error("Retirement contents changed: "+hold);
    checkNames(dir,kind,await fs.readdir(dir),next);
  }catch(error){
    const failures=[];
    for(const restore of undo.reverse()){
      try{await restore();}catch(e){failures.push(e);}
    }
    const rolledBack=failures.length===0;
    if(rolledBack){
      try{await checkParent();await guard();await fs.rmdir(hold);}catch(e){failures.push(e);}
    }
    if(failures.length){
      const status=rolledBack?"已恢复原构建，退休区仍有待核对内容":"回滚未完成，未覆盖冲突文件";
      throw Object.assign(new AggregateError([error,...failures],status+"："+hold,{cause:error}),{committed:false,rolledBack});
    }
    throw error;
  }

  // Commit boundary. A late conflict must not roll a partial old build back
  // over the verified new one. Report the remaining hold for manual review.
  try{
    for(const remove of retire){await checkParent();await guard();await remove();}
    await guard();await fs.rmdir(hold);
  }catch(cause){
    throw Object.assign(Error("更换已提交，退休区未清理完毕，请核对："+hold,{cause}),{committed:true});
  }
}
