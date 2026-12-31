import { assetInput,fingerprint } from "./player-assets.mjs";
import { illustratedLayers } from "../src/player/atlas-files.ts";
import {townModels,townData,publishLocations,removeRetiredModels} from "../tools/life3d/game-assets.mjs";
import { copyFile, lstat, mkdir, open, readdir, readFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";

// Required notices ship beside the manifest, never through the game protocol.
export const notices={
  "JasonHandwriting1-OFL.txt":"src/player/JasonHandwriting1-OFL.txt",
  "Three-LICENSE.txt":"node_modules/three/LICENSE",
  "Commute-Sources.txt":"docs/assets/life3d/commute-sources.txt",
};

// New resources are opt-in and non-executable. No source blend, raw ZIP, debug,
// research, code or save directory is traversed. glTF secondary files must also be registered.
export const families={
  models:[".glb",".gltf",".bin"], animations:[".glb",".json",".bin"], textures:[".png",".jpg",".jpeg",".webp",".avif",".ktx2"],
  portraits:[".png",".webp",".avif"], cg:[".png",".jpg",".jpeg",".webp",".webm"], backgrounds:[".png",".jpg",".jpeg",".webp",".avif"],
  bgm:[".ogg",".wav",".mp3",".m4a"], sound:[".ogg",".wav",".mp3",".m4a"], voice:[".ogg",".wav",".mp3",".m4a"],
  live2d:[".moc3",".json",".png",".webp"], story:[".json"], config:[".json"]
};
export async function inventory(root) {
  const planned = new Map(), life=join(root,"assets/life3d");
  const add=(key,kind,source)=>{if(planned.has(key))throw Error("duplicate asset: "+key);planned.set(key,{kind,source});};
  for(const name of townData)add("life3d/"+name,"config",join(life,name));
  for(const file of illustratedLayers)add("life3d/"+file,"textures",join(life,file));
  for(const file of townModels)
    add("life3d/"+file,"models",join(life,file));
  async function visit(base,prefix,kind,extensions){
    for(const entry of (await readdir(base,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
      const name=entry.name;
      if(name.startsWith(".")||name.includes("%")||name.includes("\\")||name.includes(":"))throw Error("invalid content name: "+name);
      const next=join(base,name),key=prefix+"/"+name;
      if(entry.isDirectory())await visit(next,key,kind,extensions);
      else if(!entry.isFile()||!extensions.includes(extname(name).toLowerCase()))throw Error("unsupported content: "+key);
      else add(key,kind,next);
    }
  }
  for(const [kind,extensions] of Object.entries(families)){
    const dir=join(root,"assets/game-content",kind);
    try{if(!(await lstat(dir)).isDirectory())throw Error("content root is not a directory: "+kind);}
    catch(e){if(e.code==="ENOENT")continue;throw e;}
    await visit(dir,"content/"+kind,kind,extensions);
  }
  return planned;
}
export async function stageResources(root,destination,{development=false}={}){
  const manifest={version:1,files:{}};
  await removeRetiredModels(join(destination,"life3d"),join(root,"assets/life3d/places.json"));
  for(const [key,{source:workFile,kind}] of await inventory(root)){
    const {file:source,expected}=await assetInput(root,key,workFile);
    const stat=await lstat(source);
    if(!stat.isFile()||stat.size===0)throw Error("missing/invalid asset: "+key);
    const f=await open(source,"r"); const head=Buffer.alloc(128);
    try{await f.read(head);}finally{await f.close();}
    if(head.subarray(0,42).toString("ascii").startsWith("version https://git-lfs.github.com/spec/") ||
      (key.endsWith(".glb")&&(head.toString("ascii",0,4)!=="glTF"||head.readUInt32LE(4)!==2||head.readUInt32LE(8)!==stat.size)))
      throw Error("Missing/incomplete real asset "+key+"; run git lfs pull --include=\"assets/life3d/**,assets/game-content/**\"");
    if(key.endsWith(".json"))JSON.parse(await readFile(source,"utf8"));
    // A dev shell reads the checked-out files directly. Never hard-link a
    // working artist's file into a directory owned by build/retirement.
    const generated=key==="life3d/places.json";
    const target=development&&!generated?source:join(destination,key);
    if(target!==source){
      await mkdir(dirname(target),{recursive:true});
      if(generated)await publishLocations(source,target);
      else await copyFile(source,target);
    }
    const sha256=await fingerprint(target),size=(await lstat(target)).size;
    if(expected&&(sha256!==expected.oid||size!==expected.size))
      throw Error("Wrong asset version "+key+"; run npm run desktop:assets");
    manifest.files[key]={kind,size,sha256,...(development&&expected?{fromPlayer:true}:{})};
  }
  return manifest;
}
