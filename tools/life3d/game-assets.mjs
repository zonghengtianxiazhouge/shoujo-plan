import {readFile,realpath,rm,writeFile,lstat} from "node:fs/promises";
import {dirname,join,relative} from "node:path";
import {artFiles} from "../../src/life3d/atelier-list.ts";
import {detailFiles,courtBase,commuteRays,millRays,schoolRays} from "../../src/life3d/walk/commute-layout.ts";

// The registered detail layer is loaded separately on the school route.
// The historical workshop scenes remain source material, never a quality tier.
export const townModels=["town.glb",courtBase,commuteRays,schoolRays,millRays,...detailFiles.map(item=>item.file),"training.glb","mio.glb","mio-home.glb",
  ...["chinatsu","new_friend","rina"].map(id=>"characters/"+id+"/rigged.glb")];
export const townData=["motions.json","places.json","plan.json"];

async function workshopCatalog(path){
  const data=JSON.parse(await readFile(path,"utf8"));
  for(const p of Object.values(data.places))
    if(!/^places\/[a-z0-9-]+\.glb$/.test(p.file))throw Error("Invalid source place: "+p.file);
  return data;
}
export async function publishLocations(source,destination){
  const data=await workshopCatalog(source);
  // The local anchors (particularly apartment/bed and bakery) are still used
  // by the shared geographic survey. Only their old mesh links are obsolete.
  for(const p of Object.values(data.places))p.file="town.glb";
  await writeFile(destination,JSON.stringify(data)+"\n");
}

// Cover incremental builds without touching saves, originals, or unrelated files.
export async function removeRetiredModels(output,source="assets/life3d/places.json"){
  const root=await lstat(output).catch(error=>{if(error.code!=="ENOENT")throw error});
  if(!root)return;
  if(!root.isDirectory()||!relative(await realpath(dirname(source)),await realpath(output)))
    throw Error("Not a separate place output: "+output);
  const data=await workshopCatalog(source);
  const dir=join(output,"places");
  const exists=await lstat(dir).catch(error=>{if(error.code!=="ENOENT")throw error});
  if(exists&&!exists.isDirectory())throw Error("Unexpected place output: "+dir);
  if(exists){
    const old=new Set([...Object.values(data.places).map(p=>p.file),...artFiles.values()]);
    for(const name of old)await rm(join(output,name),{force:true});
  }
  await rm(join(output,"deck-table.glb"),{force:true});
}
