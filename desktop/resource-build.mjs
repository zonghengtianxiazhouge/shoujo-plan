import { encodeGLB } from './asset-pack.mjs';
import pack from './host-asset-pack.cjs';
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, lstat, mkdir, open, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";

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
  for(const name of ["motions.json","places.json"])add("life3d/"+name,"config",join(life,name));
  const {places}=JSON.parse(await readFile(join(life,"places.json"),"utf8"));
  for(const file of new Set(Object.values(places).map(p=>p.file))){
    if(!/^places\/[a-z0-9-]+\.glb$/.test(file))throw Error("invalid place file: "+file);
    add("life3d/"+file,"models",join(life,file));
  }
  for(const file of ["mio.glb",...["chinatsu","rina","new_friend"].map(id=>"characters/"+id+"/rigged.glb")])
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
// All three modes preserve the same logical bytes. Balanced avoids decompressing
// the protagonist and opening room on the player's critical first-scene path.
export async function stageResources(root,destination,{mode="raw"}={}){
  if(!["raw","balanced","all"].includes(mode))throw Error("Unsupported SHOUJO_GLB_PACK");
  const opening=new Set(["life3d/mio.glb","life3d/places/room.glb"]);
  const manifest={version:1,files:{}};
  for(const [key,{source,kind}] of await inventory(root)){
    const stat=await lstat(source);
    if(!stat.isFile()||stat.size===0)throw Error("missing/invalid asset: "+key);
    const f=await open(source,"r"); const head=Buffer.alloc(128);
    try{await f.read(head);}finally{await f.close();}
    if(head.subarray(0,42).toString("ascii").startsWith("version https://git-lfs.github.com/spec/") ||
      (key.endsWith(".glb")&&(head.toString("ascii",0,4)!=="glTF"||head.readUInt32LE(4)!==2||head.readUInt32LE(8)!==stat.size)))
      throw Error("Missing/incomplete real asset "+key+"; run git lfs pull --include=\"assets/life3d/**,assets/game-content/**\"");
    if(key.endsWith(".json"))JSON.parse(await readFile(source,"utf8"));
    const target=join(destination,key);await mkdir(dirname(target),{recursive:true});
    if(mode!=="raw"&&(mode==="all"||!opening.has(key))&&key.endsWith(".glb")&&stat.size>=256*1024&&stat.size<=pack.maxRaw){
      const raw=await readFile(source),stored=await encodeGLB(raw);
      if(stored){
        manifest.version=2;
        manifest.files[key]={kind,size:raw.length,sha256:createHash("sha256").update(raw).digest("hex"),
          storage:{codec:pack.codec,size:stored.length,sha256:createHash("sha256").update(stored).digest("hex")}};
        await writeFile(target+pack.suffix,stored);continue;
      }
    }
    const hash=createHash("sha256");for await(const block of createReadStream(source))hash.update(block);
    manifest.files[key]={kind,size:stat.size,sha256:hash.digest("hex")};
    await copyFile(source,target);
  }
  return manifest;
}
