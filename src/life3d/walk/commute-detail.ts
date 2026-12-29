import {InstancedMesh,Mesh,type Group,type Material,type Scene,type Vector3} from 'three';
import {loadPlace,release,retained} from '../assets.ts';
import type {Quality} from '../quality.ts';
import type {Daylight} from './daylight.ts';
import {finishStreet,homeWindows} from './commute-light.ts';
import {commuteFiles,courtBase,homes,roadside,validSurvey} from './commute-layout.ts';
import type {TownPath} from './path.ts';

// The observer and walk share the renderer. Reuse their large immutable
// geometry and texture buffers but never a material wired to the other sky.
function copyLayer(original:Group){
 const copy=original.clone(),materials=new Map<Material,Material>();
 function paint(m:Material){
  let fresh=materials.get(m);
  if(!fresh)materials.set(m,fresh=m.clone());
  return fresh;
 }
 copy.traverse(o=>{
  if(o instanceof Mesh)o.material=Array.isArray(o.material)?o.material.map(paint):paint(o.material);
 });
 return copy;
}

function drop(root:Group,original?:Group){
 root.removeFromParent();
 root.traverse(o=>{if(o instanceof InstancedMesh)o.dispose();});
 release(root,original&&retained(original));
}

// Keep an old placement until the complete substitute is ready. Do not
// publish from a load callback: this scene may be lending its batches.
export function commuteDetail(scene:Scene,day:Daylight,clock:{value:number},axis:{value:Vector3},
 source?:ReadonlyMap<string,Group>,read=loadPlace,link?:(root:Group,maps:ReturnType<typeof finishStreet>,signal:AbortSignal)=>Promise<unknown>){
 const controller=new AbortController();
 const models=new Map<string,Group>();
 const windows:ReturnType<typeof homeWindows>=[];
 let block:Group|undefined;
 async function placeCourts(nav:Pick<TownPath,'placeCourts'>,signal?:AbortSignal){
  const original=source?.get(courtBase);
  if(source&&!original)return;
  try{
   const root=original?copyLayer(original):(await read(courtBase,signal)).scene;
   try{
    if(controller.signal.aborted||signal?.aborted)return;
    const rows:unknown=root.userData.courts;
    if(!validSurvey(rows)||!root.getObjectByName('BlockSolid'))throw Error('庭院模型与通行范围不符');
    finishStreet(root,roadside,day,clock,axis);
    nav.placeCourts(rows);
    scene.add(root);
    models.set(courtBase,root);
    block=root;
   }finally{if(root!==block)drop(root,original);}
  }catch(error){
   if(!controller.signal.aborted&&!signal?.aborted)console.warn('庭院未载入，保留原街和原路线',error);
  }
 }
 let active=0;
 const layers=commuteFiles.map(({file,slot,required})=>{
  let layer:Group|undefined,original:Group|undefined,pending:Group|undefined,loading=false,failed=false;
  async function load(){
   loading=true;
   try{
    original=source?.get(file);
    const root=original?copyLayer(original):(await read(file,controller.signal)).scene;
    pending=root;
    try{
     if(controller.signal.aborted)return;
     if(!required.every(name=>root.getObjectByName(name)))throw Error('模型缺少必要构件');
     const maps=finishStreet(root,slot,day,clock,axis);
     // Link each section as it arrives, outside the visible scene. A
     // cancelled visit must never resume a pending swap on the next visit.
     if(link)await link(root,maps,controller.signal);
     if(controller.signal.aborted)return;
     if(slot===homes)windows.push(...homeWindows(root));
     root.visible=false;
     scene.add(root);
     models.set(file,root);
     layer=root;
    }finally{
     if(!layer&&pending)drop(pending,original);
     pending=undefined;
    }
   }catch(error){
    failed=true;
    if(!controller.signal.aborted)console.warn('通学路资源未载入，保留原街景',file,error);
   }finally{loading=false;}
  }
  return {
   prepare(warm:boolean){
    if(!warm)failed=false;
    if(!layer&&warm&&!loading&&!failed)void load();
    return !!layer;
   },
   show(value:boolean){if(layer)layer.visible=value;return value?slot:0;},
   dispose(){
    // Stop waiting on the graphics context before the owner tears it down.
    // A borrowed section still belongs to the observer during compilation.
    if(pending)drop(pending,original);
    if(layer)drop(layer,original);
    pending=layer=original=undefined;
   }
  };
 });
 let visible=false;
 return {
  models,placeCourts,
  windows(){return active&homes?windows:undefined;},
  update(level:Quality,x:number,z:number){
   if(!block||controller.signal.aborted)return 0;
   const d=(x+220)**2+(z+153)**2;
   const warm=level==='ultra'&&d<132**2;
   visible=warm&&d<(visible?108:96)**2;
   // The plants sit inside the new planters and the new thresholds meet
   // the kerb. Swap once, so a slow or missing file never splits the street.
   let complete=true,slots=0;
   for(const layer of layers)if(!layer.prepare(warm))complete=false;
   for(const layer of layers)slots|=layer.show(visible&&complete);
   block.visible=!slots;
   return active=slots;
  },
  dispose(){
   controller.abort();
   active=0;windows.length=0;models.clear();
   if(block)drop(block,source?.get(courtBase));
   block=undefined;
   for(const layer of layers)layer.dispose();
  }
 };
}
