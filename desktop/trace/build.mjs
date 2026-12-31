import {execFileSync} from "node:child_process";
import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {campusFiles,courtBase,millFiles,millRays,schoolRays,validSurvey} from "../../src/life3d/walk/commute-layout.ts";
import {lightGrid,rayCatalog} from "./ray-assets.mjs";
import {temporary} from "../storage.mjs";
import {playerRoot} from "../player-assets.mjs";

// Navigation and both hemispherical occlusion backends use the same survey.
export function courtSurvey(block){
  if(block.length<20||block.readUInt32LE(0)!==0x46546c67||block.readUInt32LE(4)!==2||
     block.readUInt32LE(8)!==block.length||block.readUInt32LE(16)!==0x4e4f534a)throw Error("Invalid court model");
  const stop=20+block.readUInt32LE(12);
  if(stop>block.length)throw Error("Invalid court metadata");
  const model=JSON.parse(block.toString("utf8",20,stop));
  const rows=model.scenes?.[model.scene??0]?.extras?.courts;
  if(!validSurvey(rows))throw Error("Invalid court survey");
  return rows;
}

// Only camera and tile coordinates cross from the renderer. Bind the
// area data, image byte ranges and compiled shaders to this exact stage.
export async function buildTrace(stage,developmentAssets,manifest){
  if(process.platform!=="win32")return;
  const dir=fileURLToPath(new URL(".",import.meta.url));
  const assets=developmentAssets??join(stage,"game-assets/life3d");
  const shared=new Set();
  if(developmentAssets)for(const [name,entry] of Object.entries(manifest.files)){
    if(entry.fromPlayer)shared.add(name.slice("life3d/".length));
  }
  const model=name=>shared.has(name)
    ?join(playerRoot(join(assets,"../..")),"life3d",name):join(assets,name);
  const {walls,shelter,lamps=[]}=JSON.parse(await readFile(join(assets,"plan.json"),"utf8"));
  // Shelter denotes empty indoor space, not a solid building.
  const courts=courtSurvey(await readFile(model(courtBase)));
  const boxes=[...walls,...courts,...shelter.map(([x,z,w,d,,top,yaw])=>[x,z,w,d,top-.12,top,yaw])];
  if(!boxes.length||boxes.some(b=>b.length!==7||!b.every(Number.isFinite)))throw Error("Invalid town survey");
  await using inputs=await temporary("lighting-",stage);
  await writeFile(join(inputs.path,"survey.bin"),new Float32Array(boxes.flat()));
  await writeFile(join(inputs.path,"lamps.bin"),lightGrid(lamps));
  if(developmentAssets)await writeFile(join(inputs.path,"shared.txt"),[...shared].join("\n"));
  await writeFile(join(inputs.path,"housing.txt"),await rayCatalog(model));
  await writeFile(join(inputs.path,"campus.txt"),await rayCatalog(model,schoolRays,campusFiles));
  await writeFile(join(inputs.path,"mill.txt"),await rayCatalog(model,millRays,millFiles));
  const csc=join(process.env.SystemRoot,"Microsoft.NET/Framework64/v4.0.30319/csc.exe");
  execFileSync(csc,["/nologo","/platform:x64","/optimize+","/target:exe","/out:"+join(stage,"TownLight.exe"),
    ...(developmentAssets?["/define:DEVELOPMENT_ASSETS","/resource:shared.txt,playerModels"]:[]),
    "/resource:survey.bin,survey","/resource:lamps.bin,lamps","/resource:"+join(dir,"sky.ptx")+",sky",
    "/resource:housing.txt,housing","/resource:campus.txt,campus","/resource:mill.txt,mill",
    "/resource:"+join(dir,"RayView.dxil")+",view",
    "/resource:"+join(dir,"RayFilter.dxil")+",filter",join(dir,"RaySurface.cs"),
    "/reference:System.Drawing.dll",join(dir,"RayDevice.cs"),join(dir,"RayScene.cs"),join(dir,"RayFrame.cs"),
    join(dir,"RayTextures.cs"),join(dir,"RayMaps.cs"),join(dir,"TownLight.cs"),join(dir,"Cuda.cs")],{cwd:inputs.path,windowsHide:true,stdio:"inherit"});
}
