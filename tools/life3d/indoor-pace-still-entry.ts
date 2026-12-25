// Private deterministic playback-capture entry. No change to the player entry
// or loop: this replays a natural export at 1× through the original LifeStage.
import { PerspectiveCamera,Vector3, type Object3D, type SkinnedMesh } from "three";
import { createStage } from "../../src/life3d/stage.ts";
import { shotFor } from "../../src/life3d/catalog.ts";
import { officialTown } from "../../src/app/town-session.ts";
import { observeWorld } from "../../src/observation/adapter.ts";
import { readManualRecord,type PlaybackMemory } from "../../src/storage/schemas.ts";

const runtime=officialTown(), canvas=document.querySelector("canvas")!;
const stage=await createStage(canvas), original=readManualRecord(await(await fetch("/fixture.json")).text());
const world=runtime.restore(original.snapshot), memory:PlaybackMemory={};
const observed=()=>{const v=observeWorld(world,runtime.config.life);return {...v,town:v.town!,shot:shotFor(v.town!),rate:1,memory};};
stage.quality("low");
let meter:Record<string,any>;
canvas.addEventListener("life-frame",e=>{meter=(e as CustomEvent).detail;});
await stage.update(observed());stage.frame(0);
const base=world.nowMs;
world.setPaused(false);
// Evidence-only fixed room view from the public aisle, avoiding the table
// that hid the very last steps in the first review capture.
const reviewCamera=new PerspectiveCamera(59,640/410,.03,18);
reviewCamera.position.set(-.76,1.13,.94);
const aim=new Vector3(-.47,.69,-1.2);
reviewCamera.lookAt(aim);
stage.observerCamera.reset();
stage.observerCamera.update(reviewCamera,reviewCamera.position.distanceTo(aim),"room",true,0,false,0,true,false);
stage.observerCamera.setMode("fixed");
const root=(stage as unknown as {mio:{root:Object3D}}).mio.root;
const sampled:{mesh:SkinnedMesh;i:number;side:string;end:string}[]=[];
const probe=new Vector3();
root.traverse(o=>{
  if(!("isSkinnedMesh" in o)||!o.isSkinnedMesh)return;
  const m=o as SkinnedMesh, a=m.geometry.attributes.position!;
  if(a.count<20000)return; // Main 35,771-vertex skinned body/shoes primitive.
  for(const side of ["L","R"]) {
    const sign=side==="L"?1:-1;
    const ids=Array.from({length:a.count},(_,i)=>i).filter(i=>a.getY(i)<.045&&sign*a.getX(i)>.015);
    for(const [name,direction] of [["lowZ",-1],["highZ",1]] as const){
      const extreme=ids.sort((i,j)=>direction*(a.getZ(j)-a.getZ(i))).slice(0,20);
      const i=extreme.sort((i,j)=>a.getY(i)-a.getY(j))[0];
      if(i!==undefined)sampled.push({mesh:m,i,side,end:name});
    }
  }
});
function sole(){
  return Object.fromEntries(sampled.map(({mesh,i,side,end})=>{
    mesh.getVertexPosition(i,probe);probe.applyMatrix4(mesh.matrixWorld);
    return [side+end,probe.toArray()];
  }));
}
(globalThis as any).captureStep=async(ms:number,wantPixels:boolean)=>{
  const old=world.nowMs;
  world.advanceVirtual(base+ms-old);
  const input=observed();
  stage.update(input);stage.frame((input.time-old)/1000);
  const jpeg=wantPixels?canvas.toDataURL("image/jpeg",.90).split(",")[1]:undefined;
  return {...meter,jpeg,sole:sole()};
};
