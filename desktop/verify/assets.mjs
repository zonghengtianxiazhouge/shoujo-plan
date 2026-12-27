import {open,readdir,readFile} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {inventory,notices} from "../resource-build.mjs";
import {validateManifest,createAssetHandler} from "../host-assets.cjs";

// Check the files that actually shipped, through the same manifest, path,
// length and integrity checks the desktop client performs on first use.
export async function checkClientAssets(root,manifest,source=fileURLToPath(new URL("../../",import.meta.url))){
  const expected=await inventory(source);
  const files=validateManifest(manifest),missing=[],unexpected=[],mismatched=[];
  const serve=createAssetHandler(null,root);
  const {files:actual}=await contents(root);
  for(const [name,path] of Object.entries(notices)){
    if(!actual.delete(name))missing.push(name);
    else if(!(await readFile(join(root,name))).equals(await readFile(join(source,path))))mismatched.push(name);
  }
  for(const name of actual.keys())if(name!=="manifest.json"&&!files.has(name))unexpected.push(name);
  for(const name of files.keys())if(!expected.has(name))unexpected.push(name);
  for(const [name,{kind}] of expected){
    if(!files.has(name)){missing.push(name);continue;}
    const url="shoujo://game/"+name.split("/").map(encodeURIComponent).join("/");
    const response=await serve(new Request(url,{method:"HEAD"}));
    if(response.status===404)missing.push(name);
    else if(!response.ok||manifest.files[name].kind!==kind)mismatched.push(name);
  }
  return {scope:"installed-client",assetCount:files.size,matching:files.size>0&&!(missing.length||unexpected.length||mismatched.length),missing,unexpected,mismatched};
}

// Only names from the real candidate tree are ever used as filesystem paths.
async function contents(root){
  const files=new Map(),folders=new Set();
  async function visit(dir,prefix){
    for(const item of await readdir(dir,{withFileTypes:true})){
      const path=join(dir,item.name),name=prefix+item.name;
      if(item.isFile())files.set(name,path);
      else if(item.isDirectory()){
        folders.add(name+"/");
        await visit(path,name+"/");
      }else throw Error("Linked or special Windows component: "+name);
    }
  }
  await visit(root,"");
  return {files,folders};
}

// 7-Zip's CRC check alone also passes a valid ZIP from a different build.
// Compare every decompressed stream to the candidate, without extracting it.
export async function checkArchiveEntries(root,entries){
  const {files,folders}=await contents(root);
  const buffer=Buffer.allocUnsafe(128*1024);
  for(const entry of entries){
    const name=entry.path.replaceAll("\\","/");
    if(entry.type==="Directory"&&folders.delete(name))continue;
    const path=files.get(name);
    if(!path||entry.type!=="File")throw Error("Unexpected or duplicate ZIP entry: "+name);
    files.delete(name);
    await using file=await open(path,"r");
    const {size}=await file.stat();
    if(entry.uncompressedSize!==size)throw Error("ZIP size differs: "+name);
    let total=0;
    for await(const chunk of entry.stream()){
      for(let at=0;at<chunk.length;){
        const {bytesRead}=await file.read(buffer,0,Math.min(buffer.length,chunk.length-at));
        if(!bytesRead||!buffer.subarray(0,bytesRead).equals(chunk.subarray(at,at+bytesRead)))
          throw Error("ZIP content differs: "+name);
        at+=bytesRead;
        total+=bytesRead;
      }
    }
    if(total!==size)throw Error("Incomplete ZIP stream: "+name);
  }
  if(files.size)throw Error("Missing ZIP entry: "+files.keys().next().value);
}
