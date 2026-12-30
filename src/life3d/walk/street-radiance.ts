import {
 Color,DataTexture,RGBAIntegerFormat,UnsignedIntType,Vector3,
 type DirectionalLight,type Group,type HemisphereLight,type PerspectiveCamera,type Texture,type WebGLRenderer,type WebGLRenderTarget,
} from 'three';
import {fetchGameAsset} from '../../adapters/game-assets.ts';
import {selectedTracing} from '../quality.ts';
import {commuteRays,millRays,schoolRays} from './commute-layout.ts';
import {HardwareLight,type Obstructed,type RaySky} from './hardware-light.ts';
import {readStreetRays,streetPigments,unpackStreetRays} from './street-index.ts';
import {StreetTransport} from './street-transport.ts';

export {readStreetRays} from './street-index.ts';

type Sky={dusk:{value:number};wet:{value:number}};
type Lighting={models:ReadonlyMap<string,Group>;light:DirectionalLight;hemi:HemisphereLight;
 cam:PerspectiveCamera;sky:RaySky;tick:number;blocked?:Obstructed};

// A null texture is filled in by Three with a floating-point sampler. The
// reflection shader needs a valid integer binding even with tracing off.
function emptyIndex(){
 const t=new DataTexture(new Uint32Array(4),1,1,RGBAIntegerFormat,UnsignedIntType);
 t.internalFormat='RGBA32UI';
 t.needsUpdate=true;
 return t;
}

// Traversal and lighting resources belong to this camera rig. Never retain
// the WebGL renderer in an async loader or publish into a disposed scene.
export class StreetRadiance{
 private readonly dxr=new HardwareLight();
 get hardware(){return !!this.dxr.query;}
 private readonly empty=emptyIndex();
 readonly uniforms={
  ...this.dxr.uniforms,
  rayTree:{value:this.empty},rayPaint:{value:null as Texture|null},
  raySize:{value:0},rayTop:{value:0},streetGI:{value:0},
  beam:{value:new Color()},skyUpper:{value:new Color()},skyLower:{value:new Color()},
 };
 private controller:AbortController|undefined;
 private data:ReturnType<typeof readStreetRays>|undefined;
 private atlas:WebGLRenderTarget|undefined;
 private integrator:StreetTransport|undefined;
 private last=new Vector3();
 private sky=-1;
 private field='';
 private async load(file:string,signal:AbortSignal){
  try{
   const response=await fetchGameAsset('life3d/'+file,signal);
   const buffer=await unpackStreetRays(await response.arrayBuffer(),signal);
   if(!signal.aborted)this.data=readStreetRays(buffer);
  }catch(error){
   if(!signal.aborted)console.warn('场景光追数据未载入，保留实时窗面和地面反射',error);
  }
 }
 prepare(r:WebGLRenderer,u:Sky,axis:Vector3){
  if(this.integrator||!selectedTracing()||this.hardware||!r.extensions.has('EXT_color_buffer_float'))return;
  this.integrator=new StreetTransport({...this.uniforms,aim:{value:axis},dusk:u.dusk,wet:u.wet});
 }
 get transport(){return this.uniforms.streetGI.value?this.integrator:undefined;}
 private unlink(){
  this.controller?.abort();
  this.controller=undefined;
  this.data?.tree.dispose();
  this.data=undefined;
  this.atlas?.dispose();
  this.atlas=undefined;
  this.uniforms.rayTree.value=this.empty;
  this.uniforms.rayPaint.value=null;
  this.uniforms.rayTop.value=this.uniforms.raySize.value=this.uniforms.streetGI.value=0;
  this.integrator?.reset();
  this.field='';
 }
 update(r:WebGLRenderer,u:Sky,axis:Vector3,active:boolean,lighting?:Lighting,file=commuteRays){
  const t=this.uniforms;
  t.raySize.value=t.streetGI.value=0;
  if(lighting){
   const {light,hemi}=lighting;
   t.beam.value.copy(light.color).multiplyScalar(light.intensity/Math.PI);
   t.skyUpper.value.copy(hemi.color).multiplyScalar(hemi.intensity/Math.PI);
   t.skyLower.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity/Math.PI);
   if(this.hardware){
    const area=active&&selectedTracing()?(file===schoolRays?'campus':file===millRays?'mill':'housing'):undefined;
    if(this.dxr.update(r,lighting.cam,area,lighting.sky,axis,t,lighting.tick,lighting.blocked))t.raySize.value=t.streetGI.value=1;
    return;
   }
  }
  if(!active||!selectedTracing()||!lighting){
   if(this.controller)this.unlink();
   return;
  }
  if(this.field!==file){
   this.unlink();
   this.field=file;
   this.prepare(r,u,axis);
   this.controller=new AbortController();
   void this.load(file,this.controller.signal);
  }
  const field=this.data;
  if(!field)return;
  if(!this.atlas){
   try{
    this.atlas=streetPigments(r,field,lighting.models);
    r.initTexture(field.tree);
    t.rayTree.value=field.tree;
    t.rayPaint.value=this.atlas.texture;
    t.rayTop.value=field.top;
   }catch(error){
    this.atlas?.dispose();this.atlas=undefined;
    field.tree.dispose();this.data=undefined;
    console.warn('光追材质未能就绪，保留实景反射',error);
    return;
   }
  }
  const sky=u.dusk.value+u.wet.value*4;
  if(this.last.distanceToSquared(axis)>.0625||Math.abs(this.sky-sky)>.02){
   this.integrator?.reset();
   this.last.copy(axis);this.sky=sky;
  }
  t.raySize.value=field.size;
  t.streetGI.value=this.integrator?1:0;
 }
 dispose(){
  this.unlink();
  this.dxr.dispose();
  this.integrator?.dispose();
  this.integrator=undefined;
  this.empty.dispose();
 }
}
