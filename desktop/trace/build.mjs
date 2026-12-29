import {execFileSync} from "node:child_process";
import {readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {courtBase,validSurvey} from "../../src/life3d/walk/commute-layout.ts";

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

// Keep the native worker self-contained. It accepts only tile coordinates,
// never an executable path, a CUDA program, a model or a player file.
export async function buildTrace(stage){
  if(process.platform!=="win32")return;
  const dir=fileURLToPath(new URL(".",import.meta.url));
  const {walls,shelter}=JSON.parse(await readFile(join(stage,"game-assets/life3d/plan.json"),"utf8"));
  // Shelter denotes empty indoor space, not a solid building.
  const courts=courtSurvey(await readFile(join(stage,"game-assets/life3d",courtBase)));
  const boxes=[...walls,...courts,...shelter.map(([x,z,w,d,,top,yaw])=>[x,z,w,d,top-.12,top,yaw])];
  if(!boxes.length||boxes.some(b=>b.length!==7||!b.every(Number.isFinite)))throw Error("Invalid town survey");
  await writeFile(join(stage,"survey.bin"),new Float32Array(boxes.flat()));
  const csc=join(process.env.SystemRoot,"Microsoft.NET/Framework64/v4.0.30319/csc.exe");
  execFileSync(csc,["/nologo","/platform:x64","/optimize+","/target:exe","/out:TownLight.exe",
    "/resource:survey.bin,survey","/resource:"+join(dir,"sky.ptx")+",sky",
    join(dir,"TownLight.cs"),join(dir,"Cuda.cs")],{cwd:stage,windowsHide:true,stdio:"inherit"});
}
