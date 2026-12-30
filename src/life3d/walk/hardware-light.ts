import {Matrix4,Vector3,Vector4,type Color,type PerspectiveCamera,type Texture,type WebGLRenderer} from 'three';
import {desktopBridge,type RayExposure} from '../../adapters/desktop-client.ts';
import type {houseSwitch} from './house-light.ts';
import {RayAtlas,atlasLayout,releaseExposure,validExposure,worldWidth,worldHeight} from './ray-atlas.ts';

export {hardwareLight} from './ray-projection.ts';

type Habitat='housing'|'campus'|'mill';
export type RaySky=ReturnType<typeof houseSwitch>&{
 dusk:{value:number};wet:{value:number};horizon:{value:Color};zenith:{value:Color};lead?:{value:Vector3};
};
type Lamps={beam:{value:Color};skyUpper:{value:Color};skyLower:{value:Color}};

export function cameraPacket(width:number,height:number,cam:PerspectiveCamera,sky:RaySky,axis:Vector3,t:Lamps,tick=0,margin=0){
 const m=cam.matrixWorld.elements,proj=cam.projectionMatrix.elements;
 // Widen the ray frustum by exactly the extra columns on each side.
 // The central pixel centres and their world-space footprint stay fixed.
 const filmWidth=width+2*margin;
 const rx=(filmWidth/width)/proj[0],ry=1/proj[5],length=axis.length()||1;
 const flat=sky.quietFlat.value,bounds=sky.quietBounds.value;
 return [
  filmWidth,height,.16*Math.sin(.0041*tick),.073*Math.sin(.0062*tick), m[12],m[13],m[14],flat.x,
  rx*m[0],rx*m[1],rx*m[2],flat.y, ry*m[4],ry*m[5],ry*m[6],flat.z,
  -m[8],-m[9],-m[10],flat.w,axis.x/length,axis.y/length,axis.z/length,sky.dusk.value,
  ...t.beam.value.toArray(),sky.wet.value,...t.skyUpper.value.toArray(),bounds.x,...t.skyLower.value.toArray(),bounds.y,
  ...sky.horizon.value.toArray(),bounds.z,...sky.zenith.value.toArray(),bounds.w,
 ];
}

type View={
 position:Vector3;aim:Vector3;clip:Matrix4;packet:number[];
 width:number;height:number;margin:number;world:boolean;
};
type Chart=View&{row:number;samples:number};
const switches=[7,11,15,19,31,35,39,43];

function sameSky(view:View,packet:number[]){
 const a=view.packet;
 return switches.every(i=>a[i]===packet[i])&&Math.abs(a[23]!-packet[23]!)<.12&&
  Math.abs(a[27]!-packet[27]!)<.1&&Math.hypot(a[20]!-packet[20]!,a[21]!-packet[21]!,a[22]!-packet[22]!)<.12;
}
export type Obstructed=(x:number,y:number,z:number,margin:number)=>boolean;
function worldPacket(view:number[],p:Vector3,blocked?:Obstructed,adjacent?:number[]){
 // The four horizontal faces sit on the same camera arm as the player.
 // Keep the basis frozen until the anchor moves. A wall can shorten any
 // arm independently. The upward and downward faces share the pivot.
 const data=view.slice();
 data[0]=worldWidth;data[1]=worldHeight;p.toArray(data,4);
 const length=Math.hypot(view[8]!,view[10]!)||1;
 const x=adjacent?(adjacent[8]!-adjacent[10]!)*Math.SQRT1_2:view[8]!/length;
 const z=adjacent?(adjacent[8]!+adjacent[10]!)*Math.SQRT1_2:view[10]!/length;
 const radius=Math.min(6,Math.hypot(p.x-view[4]!,p.z-view[6]!));
 function arm(dx:number,dz:number){
  if(blocked)for(let d=.172;d<radius+.068;d+=.072){
   if(blocked(p.x-d*dx,p.y,p.z-d*dz,.118))return d-.135;
  }
  return radius;
 }
 // Projection axes aren't used in a surround query. Send horizontal
 // right and back, and the four reach distances in the unused entries.
 data[8]=x;data[9]=arm(x,z);data[10]=z;
 data[12]=arm(-x,-z);data[13]=adjacent?-adjacent[13]!:1;data[14]=arm(-z,x);
 data[16]=-z;data[17]=arm(z,-x);data[18]=x;
 return data;
}

function refreshWorld(layout:number[],packet:number[]){
 // Reuse the same eyes, even after a turn. Only the environment changes.
 const next=packet.slice();
 next[0]=layout[0]!;next[1]=layout[1]!;
 for(let i=4;i<20;i++)if(i%4!==3)next[i]=layout[i]!;
 return next;
}

function status(canvas:HTMLCanvasElement,label:''|'loading'|'DXR'|'updating'|'unavailable'){
 if(!canvas.dataset||(canvas.dataset.radiance??'')===label)return;
 if(label)canvas.dataset.radiance=label;else delete canvas.dataset.radiance;
 canvas.dispatchEvent(new Event('town-light'));
}

export class HardwareLight{
 get query(){return desktopBridge()?.townRays;}
 readonly uniforms={
  rayDiffuse:{value:null as Texture|null},rayReflection:{value:null as Texture|null},raySun:{value:null as Texture|null},
  rayProject:{value:new Matrix4()},rayEye:{value:new Vector3()},rayConfidence:{value:0},rayMargin:{value:0},
  rayBasis:{value:[new Vector4(),new Vector4()]},rayArms:{value:[new Vector4(),new Vector4()]},
  rayChart:{value:new Vector3()},rayWorld:{value:[new Vector4(0,0,0,-1),new Vector4(0,0,0,-1)]},
 };
 private atlas=new RayAtlas();
 private cameras:Chart[]=[];
 private worlds:Chart[]=[];
 private pending=false;
 private area:Habitat|undefined;
 private generation=0;
 private failed=false;
 private response:{view:View;exposure:RayExposure}|undefined;
 private look=new Vector3();
 private anchor=new Vector3();
 private focusCount=0;
 private lastSize='';
 private discard(){
  const reply=this.response;
  this.response=undefined;
  if(reply)releaseExposure(reply.exposure);
 }
 private resetCharts(){
  this.cameras=[];this.worlds=[];this.focusCount=0;
  this.uniforms.rayConfidence.value=0;
  for(const origin of this.uniforms.rayWorld.value)origin.w=-1;
 }
 private store(r:WebGLRenderer,layout:ReturnType<typeof atlasLayout>,view:View,exposure:RayExposure){
  const world=view.world,bank=world?this.worlds:this.cameras;
  const count=world?layout.cubes:layout.views;
  const w=world?worldWidth:view.width+view.margin*2,h=world?worldHeight:view.height;
  // Keep an earlier, genuinely different view for a turn back. Successive
  // refinements of the same chart should only replace their own rectangle.
  const similar=bank.find(a=>world?a.packet[13]===view.packet[13]&&a.position.distanceToSquared(view.position)<.04:
   a.position.distanceToSquared(view.position)<1.45&&a.aim.dot(view.aim)>.88);
  const prior=similar??(bank.length>=count?bank.at(-1):undefined);
  const row=prior?.row??((world?layout.views*view.height:0)+bank.length*h);
  const out=this.atlas.output;
  out.setSize(layout.width,layout.height);
  this.atlas.place(r,exposure,row,w,h);
  if(prior)bank.splice(bank.indexOf(prior),1);
  bank.unshift({...view,row,samples:exposure.samples});
  this.focusCount=world?0:this.focusCount+1;
  this.uniforms.rayDiffuse.value=out.texture;
  this.uniforms.rayReflection.value=out.textures[1]!;
  this.uniforms.raySun.value=out.textures[2]!;
 }
 private select(cam:PerspectiveCamera,packet:number[]){
  let best:Chart|undefined,score=-Infinity;
  for(const view of this.cameras){
   if(!sameSky(view,packet))continue;
   const distance=view.position.distanceToSquared(cam.position),cos=view.aim.dot(this.look);
   const fit=cos-.048*distance;
   if(distance<9&&cos>.10&&fit>score){best=view;score=fit;}
  }
  const u=this.uniforms;
  u.rayConfidence.value=best?1:0;
  if(best){
   u.rayProject.value.copy(best.clip);u.rayEye.value.copy(best.position);
   u.rayMargin.value=best.margin;
   u.rayChart.value.set(best.width+2*best.margin,best.height,best.row);
  }
  const worlds=this.worlds.filter(a=>sameSky(a,packet)&&a.position.distanceToSquared(this.anchor)<100);
  // Prefer the anchor closest to the player for relocation. Within a pair,
  // sample the side whose eye most closely matches the display camera.
  const distance=(chart:Chart)=>chart.position.distanceToSquared(this.anchor);
  const gap=(chart:Chart)=>{
   const p=chart.packet,x=p[8]!,z=p[10]!;
   const dx=chart.position.x-cam.position.x,dz=chart.position.z-cam.position.z;
   const ax=dx*x+dz*z,az=-dx*z+dz*x;
   return Math.min((ax-p[9]!)**2+az*az,(ax+p[12]!)**2+az*az,
    ax*ax+(az-p[14]!)**2,ax*ax+(az+p[17]!)**2);
  };
  worlds.sort((a,b)=>distance(a)-distance(b)||gap(a)-gap(b));
  u.rayWorld.value.forEach((o,i)=>{
   const chart=worlds[i];
   if(!chart){o.w=-1;return;}
   o.set(chart.position.x,chart.position.y,chart.position.z,chart.row);
   const p=chart.packet,x=p[8]!,z=p[10]!;
   const dx=chart.position.x-cam.position.x,dz=chart.position.z-cam.position.z;
   const across=x*dx+z*dz,back=-z*dx+x*dz;
   const first=across>0?0:1,second=back>0?4:5;
   const aligned=Math.abs(across)>Math.abs(back);
   u.rayBasis.value[i]!.set(x,z,aligned?first:second,aligned?second:first);
   u.rayArms.value[i]!.set(p[9]!,p[12]!,p[14]!,p[17]!);
  });
  return {best,world:worlds[0],other:worlds[1]};
 }
 private capture(area:Habitat,view:View,query:NonNullable<HardwareLight['query']>){
  const id=this.generation;
  this.pending=true;
  void query(area,view.packet,view.world).then(exposure=>{
   if(exposure==='busy')return;
   if(id!==this.generation){if(exposure)releaseExposure(exposure);return;}
   if(!exposure||!validExposure(exposure,view.packet[0]!*view.packet[1]!)){
    this.failed=true;
    if(exposure)releaseExposure(exposure);
    return;
   }
   this.response={view,exposure};
  }).catch(()=>{if(id===this.generation)this.failed=true;})
   .finally(()=>{if(id===this.generation)this.pending=false;});
 }
 update(r:WebGLRenderer,cam:PerspectiveCamera,area:Habitat|undefined,sky:RaySky,axis:Vector3,t:Lamps,tick=0,blocked?:Obstructed){
  const canvas=r.domElement,{width,height}=canvas,query=this.query;
  if(!query)return false;
  if(area!==this.area){this.clear();this.area=area;}
  if(!area){status(canvas,'');return false;}
  if(!width||!height){this.discard();this.uniforms.rayConfidence.value=0;return false;}
  const max=r.capabilities.maxTextureSize;
  const limit=Math.min(8192,max,Math.floor(9437184/height));
  if(this.failed||width>limit||height>8192||height*3>max){
   this.discard();
   this.uniforms.rayConfidence.value=0;
   status(canvas,'unavailable');
   return false;
  }
  const margin=Math.floor(Math.min(width/8,(limit-width)/2));
  const layout=atlasLayout(width+2*margin,height,max);
  const size=width+'x'+height;
  if(size!==this.lastSize){this.resetCharts();this.lastSize=size;}
  cam.getWorldDirection(this.look);
  this.anchor.copy(cam.position);
  if(sky.lead&&sky.lead.value.distanceToSquared(cam.position)<100){
   this.anchor.copy(sky.lead.value);this.anchor.y=cam.position.y;
  }
  const packet=cameraPacket(width,height,cam,sky,axis,t,tick,margin);
  const reply=this.response;
  if(reply){
   this.response=undefined;
   const {view,exposure}=reply;
   try{
    if(view.width===width&&view.height===height&&sameSky(view,packet)&&(!view.world||layout.cubes))
     this.store(r,layout,view,exposure);
   }catch{
    // An interrupted import may leave only part of a chart written.
    this.failed=true;this.resetCharts();status(canvas,'unavailable');
    return false;
   }finally{releaseExposure(exposure);}
  }
  const {best,world,other}=this.select(cam,packet);
  const ready=!!(this.cameras.length||this.worlds.length);
  const covered=!!(world||best);
  status(canvas,covered?'DXR':ready?'updating':'loading');
  // The full-density camera and the surrounding world have independent
  // history. Alternate on long runs so neither can starve the other.
  const settled=best?.samples===255&&packet.every((v,i)=>
   Math.abs(v-best.packet[i]!)<=(i===2||i===3?.001:i<20?.00002:.0005));
  const relocate=!world||world.position.distanceToSquared(this.anchor)>3.24;
  // At rest fill the other bank with the four diagonal views. On the move
  // both banks are instead devoted to successive positions along the route.
  const paired=world&&other&&world.position.distanceToSquared(other.position)<.04;
  const diagonal=world&&!paired&&layout.cubes>1&&world.position.distanceToSquared(this.anchor)<.09&&
   Math.hypot(cam.position.x-this.anchor.x,cam.position.z-this.anchor.z)>.4&&(this.focusCount>=2||settled);
  const update=paired&&other.samples<world.samples?other:world;
  const changed=update&&update.packet.some((v,i)=>i>=20&&Math.abs(v-packet[i]!)>.004);
  const refine=update&&(update.samples<16||changed)&&(this.focusCount>=5||settled);
  const surround=layout.cubes>0&&(!ready||this.focusCount>0||settled)&&!!(relocate||refine||diagonal);
  if(!this.pending&&(surround||!settled)){
   const position=(surround?(relocate?this.anchor:update!.position):cam.position).clone();
   const film=!surround?packet:relocate?worldPacket(packet,position,blocked):
    diagonal?worldPacket(packet,position,blocked,world!.packet):refreshWorld(update!.packet,packet);
   this.capture(area,{position,width,height,margin,world:surround,aim:this.look.clone(),
    clip:new Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse),packet:film},query);
  }
  return covered;
 }
 clear(){
  this.generation++;
  this.failed=this.pending=false;
  this.discard();this.area=undefined;this.lastSize='';
  this.resetCharts();
  this.uniforms.rayDiffuse.value=this.uniforms.rayReflection.value=this.uniforms.raySun.value=null;
  this.atlas.clear();
 }
 dispose(){this.clear();this.atlas.disposePass();}
}
