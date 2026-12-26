// Shared by the Windows packer and local QA. No npm dependencies: the
// PowerShell bootstrap must be able to check space before installing anything.
import {execFileSync} from "node:child_process";
import {lstatSync,readdirSync,realpathSync} from "node:fs";
import {lstat,mkdir,mkdtemp,realpath,rm,rmdir} from "node:fs/promises";
import {dirname,join,relative,resolve,sep} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

export const root=fileURLToPath(new URL("..",import.meta.url)).replace(/[\\/]$/,"");
export const scratch=join(root,"desktop",".scratch");
const GB=1_000_000_000;
export const packageReserve=1.6*GB;
export const stageReserve=0.5*GB;
const stat=p=>lstatSync(p,{throwIfNoEntry:false});

export function bytes(path){
  let total=0;
  const dirs=[path];
  while(dirs.length){
    const dir=dirs.pop();
    for(const item of readdirSync(dir,{withFileTypes:true})){
      const p=join(dir,item.name);
      // Never follow symlinks or Windows junctions to shared dependencies.
      if(item.isDirectory())dirs.push(p);
      else if(item.isFile())total+=stat(p)?.size??0;
    }
  }
  return total;
}

export function workspaces(repo=root){
  if(!stat(join(repo,".git")))return [repo]; // exported sources
  const listing=execFileSync("git",["-C",repo,"worktree","list","--porcelain","-z"],{encoding:"utf8",windowsHide:true});
  const paths=listing.split("\0").filter(s=>s.startsWith("worktree ")).map(s=>resolve(s.slice(9)));
  if(!paths.length||!stat(paths[0]))throw Error("Cannot identify the main checkout");
  return paths.filter(p=>stat(p)).map(p=>realpathSync.native(p));
}

export function usage(paths){
  // A checkout can be nested inside another checkout.
  const rows=[];
  for(const path of [...new Set(paths)].sort()){
    if(rows.some(r=>path.startsWith(r.path+sep)))continue;
    rows.push({path,size:bytes(path)});
  }
  return rows;
}

export function level(size){
  return size>20*GB?"stop":size>15*GB?"review":size>10*GB?"watch":"normal";
}
export function checkBudget(rows,reserve=0){
  const size=rows.reduce((n,row)=>n+row.size,0);
  const status=level(size+reserve);
  const detail=(size/GB).toFixed(2)+" GB + "+(reserve/GB).toFixed(2)+" GB ["+status+"]";
  if(reserve&&status==="stop")throw Error("超过 20 GB，暂停生成大型副本。请先核对清理名单。"+detail);
  if(status==="review"||status==="stop")console.warn("超过 15 GB，请检查临时产物，勿自动删除旧文件。"+detail);
  return detail;
}
export function checkSpace(reserve=0,paths=workspaces()){
  const rows=usage(paths);
  for(const row of rows)console.log((row.size/GB).toFixed(2)+" GB  "+row.path);
  console.log("开发工作区（当前 + 预留）: "+checkBudget(rows,reserve));
}

// Paths can be reused. BigInt preserves the full NTFS file ID.
export async function directoryGuard(path){
  const identity=async()=>{
    const s=await lstat(path,{bigint:true});
    if(!s.isDirectory()||!s.ino||relative(path,await realpath(path)))
      throw Error("Unverified directory: "+path);
    return [s.dev,s.ino,s.birthtimeNs].join(":");
  };
  const created=await identity();
  return async()=>{
    if(created!==await identity())throw Error("Directory replaced; leaving it intact: "+path);
  };
}

// Serialize big allocations across all checkouts. A crash leaves a visible
// lock, never a reason to guess that someone else's files may be deleted.
export async function largeJob(reserve,paths=workspaces()){
  const lock=join(paths[0],"desktop",".space-lock");
  await mkdir(lock).catch(e=>{
    if(e.code==="EEXIST")throw Error("已有大型任务或遗留锁，请先核实："+lock);
    throw e;
  });
  const guard=await directoryGuard(lock);
  const release=async()=>{await guard();await rmdir(lock);};
  try{checkSpace(reserve,paths);}
  catch(e){await release();throw e;}
  return {[Symbol.asyncDispose]:release};
}

// Node 24 'await using' disposes this run even on launch/report errors.
// Never accept an existing directory as a cleanup target.
export async function temporary(prefix="shoujo-g0-",base=scratch){
  if(!/^[a-z0-9-]+-$/.test(prefix))throw Error("Invalid job prefix");
  await mkdir(base,{recursive:true});
  const parent=await realpath(base);
  if(relative(resolve(base),parent))throw Error("Refusing redirected scratch directory: "+base);
  const path=await mkdtemp(join(parent,prefix)),guard=await directoryGuard(path);
  return {path,async [Symbol.asyncDispose](){
    if(dirname(path)!==parent)throw Error("Scratch directory changed: "+path);
    await guard();
    await rm(path,{recursive:true,maxRetries:5,retryDelay:250});
  }};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{checkSpace(process.argv.includes("--before-install")?packageReserve+1.5*GB:0);}
  catch(e){console.error(e.message);process.exitCode=1;}
}
