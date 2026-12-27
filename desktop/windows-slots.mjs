import {lstat,mkdir,readFile,readdir,rename,rm,rmdir,unlink,writeFile} from "node:fs/promises";
import {createReadStream} from "node:fs";
import {createHash} from "node:crypto";
import {directoryGuard} from "./storage.mjs";
import {join} from "node:path";
import {isDeepStrictEqual} from "node:util";
import {setTimeout as wait} from "node:timers/promises";

const current="win-unpacked", previous="previous", receipt=".shoujo-slots.json", retiring=".retiring";
const zip=/^Shoujo-Unpacked-[\w.+-]+-x64\.zip$/i;
async function inventory(dir,name){
  const path=join(dir,name),s=await lstat(path);
  if(s.isFile()){
    // The receipt permits permanent retirement: metadata alone cannot attest
    // to an unchanged build when a tool preserves both size and timestamps.
    const hash=createHash("sha256");
    for await(const chunk of createReadStream(path))hash.update(chunk);
    return [s.size,s.mtimeMs,hash.digest("hex")];
  }
  if(!s.isDirectory())throw Error("Refusing a linked or special slot: "+path);
  const entries=[];
  for(const file of (await readdir(path)).sort())entries.push([file,await inventory(path,file)]);
  return entries;
}
const stageReceipt=".stage-inventory.json";
async function readReceipt(path){
  const file=await lstat(path);
  if(!file.isFile()||file.nlink!==1)throw Error("Invalid or linked receipt: "+path);
  const record=JSON.parse(await readFile(path,"utf8"));
  if(record?.format!==2)throw Error("Unknown or legacy receipt: "+path);
  return record;
}
export async function clearStage(dir){
  const path=join(dir,".stage"),receiptPath=join(dir,stageReceipt);
  const names=await readdir(dir);
  if(!names.includes(".stage")&&!names.includes(stageReceipt))return;
  if(!names.includes(".stage")||!names.includes(stageReceipt))throw Error("Unpaired stage or receipt: "+dir);
  const guard=await directoryGuard(path);
  const saved=await readReceipt(receiptPath);
  if(!isDeepStrictEqual(saved.tree,await inventory(dir,".stage")))throw Error("Stage modified; refusing replacement");
  await guard();
  await rm(path,{recursive:true,maxRetries:3});
  await unlink(receiptPath);
}
export async function recordStage(dir){
  const tree=await inventory(dir,".stage");
  await writeFile(join(dir,stageReceipt),JSON.stringify({format:2,tree}),{flag:"wx"});
}

export async function readSlots(dir,{preflight=false}={}){
  await mkdir(dir,{recursive:true});
  if(!(await lstat(dir)).isDirectory())throw Error("Refusing redirected release directory");
  const files=await readdir(dir);
  if(files.includes(retiring))throw Error("Interrupted publication; inspect "+join(dir,retiring));
  const slots=files.filter(n=>[current,previous].includes(n.toLowerCase())||zip.test(n));
  if(!files.includes(receipt)){
    if(slots.length)throw Error("原有构建未经接管，不覆盖："+dir);
    return {};
  }
  const {slots:saved}=await readReceipt(join(dir,receipt));
  if(!Object.hasOwn(saved,current)||!isDeepStrictEqual(Object.keys(saved).sort(),slots.sort()))
    throw Error("Slot list changed: "+dir);
  if(preflight)return;
  for(const name of slots){
    if(!isDeepStrictEqual(await inventory(dir,name),saved[name]))throw Error("Slot modified; review before replacing: "+name);
  }
  return saved;
}

async function readSlotsDuringPublish(dir,next){
  if(!isDeepStrictEqual((await readReceipt(join(dir,receipt))).slots,next))throw Error("Published receipt changed");
  for(const [name,tree] of Object.entries(next)){
    if(!isDeepStrictEqual(await inventory(dir,name),tree))throw Error("Published slot changed: "+name);
  }
}

// Nothing from a previous run enters the auto-disposed build directory.
// Retire only unchanged, receipted output, and only after the new pair lands.
export async function publish(dir,candidate,keepPrevious,move=rename){
  const hold=join(dir,retiring),unpacked=join(candidate,current);
  const checkCandidate=await directoryGuard(candidate);
  const checkSource=await directoryGuard(unpacked);
  const archives=(await readdir(candidate)).filter(n=>zip.test(n));
  if(archives.length!==1)throw Error("Expected one Windows ZIP");
  const archive=archives[0];
  const next={[current]:await inventory(candidate,current),[archive]:await inventory(candidate,archive)};
  const old=await readSlots(dir);
  const checkRelease=await directoryGuard(dir);
  if(keepPrevious&&old[current])next[previous]=old[current];
  await writeFile(join(candidate,receipt),JSON.stringify({format:2,slots:next}),{flag:"wx"});
  await mkdir(hold);
  const guard=await directoryGuard(hold);
  const undo=[];
  async function free(to){
    await checkRelease();await guard();
    const occupied=await lstat(to).catch(e=>{if(e.code!=="ENOENT")throw e;});
    if(occupied)throw Error("Publication destination is occupied: "+to);
  }
  async function shift(from,to){
    // Windows may report EPERM on the just-launched candidate even after
    // the title process exits. No retries for old slots, ZIP or receipts.
    const delays=[100,250,500,1000,2000];
    for(let attempt=0;;attempt++){
      await checkCandidate();await free(to);
      if(from===unpacked)await checkSource();
      try{await move(from,to);break;}
      catch(e){
        if(from!==unpacked||e.code!=="EPERM"||attempt>=delays.length)throw e;
        console.warn("Candidate rename EPERM; waiting "+delays[attempt]+" ms before retry "+(attempt+1));
        await wait(delays[attempt]);
      }
    }
    undo.push(async()=>{
      // A replaced output must never be moved into the disposable candidate.
      if(from===unpacked||from===join(candidate,archive)||from===join(candidate,receipt)){
        await checkCandidate();
        const name=from===unpacked?current:from===join(candidate,archive)?archive:receipt;
        const valid=name===receipt?isDeepStrictEqual((await readReceipt(to)).slots,next):
          isDeepStrictEqual(await inventory(dir,name),next[name]);
        if(!valid)throw Error("Changed output retained in place: "+to);
      }
      await free(from);await rename(to,from);
    });
  }
  try{
    for(const name of Object.keys(old))if(name!==current)await shift(join(dir,name),join(hold,name));
    if(old[current]){
      await shift(join(dir,receipt),join(hold,receipt));
      await shift(join(dir,current),join(keepPrevious?dir:hold,keepPrevious?previous:current));
    }
    for(const name of [current,archive,receipt])await shift(join(candidate,name),join(dir,name));
    // Never retire a file that was changed or inserted during publication.
    const retired=Object.keys(old).filter(n=>!keepPrevious||n!==current);
    const expected=old[current]?[...retired,receipt]:[];
    if(!isDeepStrictEqual((await readdir(hold)).sort(),expected.sort()))throw Error("Retirement contents changed");
    for(const name of retired)if(!isDeepStrictEqual(await inventory(hold,name),old[name]))
      throw Error("Retiring slot changed: "+name);
    if(old[current]&&!isDeepStrictEqual((await readReceipt(join(hold,receipt))).slots,old))
      throw Error("Retiring receipt changed");
    await readSlotsDuringPublish(dir,next);
  }catch(error){
    const failures=[];
    for(const restore of undo.reverse()){
      try{await restore();}catch(e){failures.push(e);}
    }
    if(!failures.length){
      try{await checkRelease();await guard();await rmdir(hold);}catch(e){failures.push(e);}
    }
    if(failures.length)throw new AggregateError([error,...failures],"回滚未完成，未覆盖冲突文件；请核对："+hold,{cause:error});
    throw error;
  }
  await checkRelease();await guard();
  await rm(hold,{recursive:true,maxRetries:3});
}
