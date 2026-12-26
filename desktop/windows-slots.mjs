import {lstat,mkdir,readFile,readdir,rename,rm,rmdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {isDeepStrictEqual} from "node:util";

const current="win-unpacked", previous="previous", receipt=".shoujo-slots.json", retiring=".retiring";
const zip=/^Shoujo-Unpacked-[\w.+-]+-x64\.zip$/i;
export async function inventory(dir,name){
  const path=join(dir,name),s=await lstat(path);
  if(s.isFile())return [s.size,s.mtimeMs];
  if(!s.isDirectory())throw Error("Refusing a linked or special slot: "+path);
  const entries=[];
  for(const file of (await readdir(path)).sort())entries.push([file,await inventory(path,file)]);
  return entries;
}
export async function readSlots(dir){
  await mkdir(dir,{recursive:true});
  if(!(await lstat(dir)).isDirectory())throw Error("Refusing redirected release directory");
  const files=await readdir(dir);
  if(files.includes(retiring))throw Error("Interrupted publication; inspect "+join(dir,retiring));
  const slots=files.filter(n=>[current,previous].includes(n.toLowerCase())||zip.test(n));
  if(!files.includes(receipt)){
    if(slots.length)throw Error("原有构建未经接管，不覆盖："+dir);
    return {};
  }
  if(!(await lstat(join(dir,receipt))).isFile())throw Error("Invalid slot receipt");
  const saved=JSON.parse(await readFile(join(dir,receipt),"utf8"));
  if(!Object.hasOwn(saved,current)||!isDeepStrictEqual(Object.keys(saved).sort(),slots.sort()))
    throw Error("Slot list changed: "+dir);
  for(const name of slots){
    if(!isDeepStrictEqual(await inventory(dir,name),saved[name]))throw Error("Slot modified; review before replacing: "+name);
  }
  return saved;
}

// Nothing from a previous run enters the auto-disposed build directory.
// Retire only unchanged, receipted output, and only after the new pair lands.
export async function publish(dir,candidate,keepPrevious,move=rename){
  const old=await readSlots(dir),hold=join(dir,retiring);
  const archives=(await readdir(candidate)).filter(n=>zip.test(n));
  if(archives.length!==1)throw Error("Expected one Windows ZIP");
  const archive=archives[0];
  const next={[current]:await inventory(candidate,current),[archive]:await inventory(candidate,archive)};
  if(keepPrevious&&old[current])next[previous]=old[current];
  await writeFile(join(candidate,receipt),JSON.stringify(next),{flag:"wx"});
  await mkdir(hold);
  const undo=[];
  async function shift(from,to){
    await move(from,to);
    undo.push(()=>rename(to,from));
  }
  try{
    for(const name of Object.keys(old))if(name!==current)await shift(join(dir,name),join(hold,name));
    if(old[current]){
      await shift(join(dir,receipt),join(hold,receipt));
      await shift(join(dir,current),join(keepPrevious?dir:hold,keepPrevious?previous:current));
    }
    for(const name of [current,archive,receipt])await shift(join(candidate,name),join(dir,name));
  }catch(error){
    for(const restore of undo.reverse())await restore();
    await rmdir(hold);
    throw error;
  }
  await rm(hold,{recursive:true,maxRetries:3});
}
