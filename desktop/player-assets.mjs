// Source files are either independent editable bytes or standard Git LFS
// pointers. Never link a player's files into a writable tree.
import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {lstat,realpath,readFile} from "node:fs/promises";
import {join,relative} from "node:path";

export function shareable(name){
  // Keep character work, illustrated layers, workshop scenes and source
  // files available to tools that read them outside the desktop pipeline.
  return /^life3d\/[a-z][a-z-]*\.(glb|bin)$/.test(name)&&name!=="life3d/mio.glb";
}
export function playerRoot(root){
  return join(root,"desktop/release/win-unpacked/resources/game-assets");
}
export function pointer({oid,size}){
  return "version https://git-lfs.github.com/spec/v1\noid sha256:"+oid+"\nsize "+size+"\n";
}
export async function fingerprint(file){
  const hash=createHash("sha256");
  for await(const block of createReadStream(file))hash.update(block);
  return hash.digest("hex");
}
export async function regular(file){
  const stat=await lstat(file,{bigint:true});
  if(!stat.isFile()||stat.nlink!==1n||relative(file,await realpath(file)))
    throw Error("Refusing redirected or linked asset: "+file);
  return stat;
}
export async function readPointer(file){
  if((await lstat(file)).size>180)return;
  await regular(file);
  const raw=await readFile(file,"utf8");
  const match=/^version https:\/\/git-lfs.github.com\/spec\/v1\noid sha256:([0-9a-f]{64})\nsize ([1-9][0-9]*)\n$/.exec(raw);
  if(match&&Number.isSafeInteger(+match[2]))return {oid:match[1],size:+match[2]};
}
// Resolve only fixed keys from the game's inventory. Hash the actual bytes
// used by the stage (including the final copy for an independent package).
export async function assetInput(root,key,source){
  const expected=shareable(key)&&await readPointer(source);
  if(!expected)return {file:source};
  const file=join(playerRoot(root),key);
  const info=await regular(file).catch(e=>{if(e.code!=="ENOENT")throw e;});
  if(!info||Number(info.size)!==expected.size)
    throw Error("Missing matching asset "+key+"; run npm run desktop:assets");
  return {file,expected};
}

// Used by bootstrap before npm ci. Never trust the installation's manifest
// alone. A different checkout or an older player may have the same filenames.
export async function matchingPlayerFiles(root,files){
  const matches=new Map();
  for(const f of files){
    if(f.checkout||!f.name.startsWith("assets/"))continue;
    const key=f.name.slice(7);
    if(!shareable(key))continue;
    const file=join(playerRoot(root),key);
    try{
      const info=await regular(file);
      if(Number(info.size)!==f.size)continue;
      const work=await readPointer(join(root,f.name));
      if(work?.oid===f.oid&&work.size===f.size&&await fingerprint(file)===f.oid)
        matches.set(f.name,file);
    }catch(e){if(e.code!=="ENOENT")throw e;}
  }
  return matches;
}
