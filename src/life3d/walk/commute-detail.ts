import {InstancedMesh,Mesh,type Group,type Material,type Scene,type Vector3} from 'three';
import {loadPlace,release,retained} from '../assets.ts';
import type {Quality} from '../quality.ts';
import type {Daylight} from './daylight.ts';
import {finishStreet,homeWindows} from './commute-light.ts';
import {commuteFiles,homes,trees} from './commute-layout.ts';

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
 source?:ReadonlyMap<string,Group>,read=loadPlace){
 const controller=new AbortController();
 const models=new Map<string,Group>();
 let windows:ReturnType<typeof homeWindows>=[];
 let active=0;
 const layers=commuteFiles.map(({file,slot})=>{
  const required=slot===homes?['Home1','Home3','Home5','Home7','Home10','Home11']
   :slot===trees?['Soil','StreetTrunks','StreetLeaves0','StreetTrunksTransition','Hydrangea','HydrangeaHedge']
   :['LaneAsphalt','GardenGravel','GardenMasonry','LampOpal'];
  let layer:Group|undefined,original:Group|undefined,loading=false,failed=false;
  async function load(){
   loading=true;
   try{
    original=source?.get(file);
    const root=original?copyLayer(original):(await read(file,controller.signal)).scene;
    try{
     if(controller.signal.aborted)return;
     if(!required.every(name=>root.getObjectByName(name)))throw Error('模型缺少必要构件');
     finishStreet(root,slot,day,clock,axis);
     if(slot===homes)windows=homeWindows(root);
     root.visible=false;
     scene.add(root);
     models.set(file,root);
     layer=root;
    }finally{
     if(!layer)drop(root,original);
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
   dispose(){if(layer)drop(layer,original);layer=original=undefined;}
  };
 });
 let visible=false;
 return {
  models,
  windows(){return active&homes?windows:undefined;},
  update(level:Quality,x:number,z:number){
   if(controller.signal.aborted)return 0;
   const d=(x+220)**2+(z+153)**2;
   const warm=level==='ultra'&&d<132**2;
   visible=warm&&d<(visible?108:96)**2;
   // The plants sit inside the new planters and the new thresholds meet
   // the kerb. Swap once, so a slow or missing file never splits the street.
   let complete=true,slots=0;
   for(const layer of layers)if(!layer.prepare(warm))complete=false;
   for(const layer of layers)slots|=layer.show(visible&&complete);
   return active=slots;
  },
  dispose(){
   controller.abort();
   active=0;windows=[];models.clear();
   for(const layer of layers)layer.dispose();
  }
 };
}
