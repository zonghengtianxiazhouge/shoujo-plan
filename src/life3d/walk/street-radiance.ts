import {
 BufferGeometry,DataTexture,Float32BufferAttribute,FloatType,HalfFloatType,LinearFilter,Mesh,OrthographicCamera,RGBFormat,RGBAFormat,ShaderMaterial,
 Vector3,WebGLRenderTarget,type Texture,type WebGLRenderer,
} from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {fetchGameAsset} from '../../adapters/game-assets.ts';
import {selectedTracing} from '../quality.ts';
import {commuteRays} from './commute-layout.ts';
import {gatherStreet} from './street-rays.ts';

const cols=1024,width=768,depth=512;

export function readStreetRays(buffer:ArrayBuffer){
 const header=new DataView(buffer);
 const size=header.getUint32(4,true),length=size*16;
 if(header.getUint32(0)!==0x51545231||!size||size>cols*2048||header.getUint32(8,true)!==width||
    header.getUint32(12,true)!==depth||buffer.byteLength!==16+length+width*depth*3)throw Error('无效的街区反射数据');
 const rows=Math.ceil(size/cols);
 const records=new Float32Array(cols*rows*4);
 records.set(new Float32Array(buffer,16,size*4));
 // A branch always contains exactly two subtrees, ordered in memory.
 // Validate their escape records before sending the tree to the shader.
 const check=(start:number,limit:number,level:number):number=>{
  const end=records[4*start+3]!,n=records[4*start+7]!;
  if(level>48||!(end>start+2&&end<=limit&&Number.isInteger(end))||
     !(Number.isInteger(n)&&n>=0&&n<=5))throw Error('无效的街区反射节点');
  const until=n?start+2+3*n:check(check(start+2,end,level+1),end,level+1);
  if(until!==end)throw Error('街区反射范围不符');
  return end;
 };
 if(check(0,size,0)!==size||!records.every(Number.isFinite))throw Error('无效的街区反射表');
 const tree=new DataTexture(records,cols,rows,RGBAFormat,FloatType);
 const land=new DataTexture(new Uint8Array(buffer,16+length),width,depth,RGBFormat);
 land.internalFormat='RGB8';
 land.minFilter=land.magFilter=LinearFilter;
 tree.needsUpdate=land.needsUpdate=true;
 return {tree,land,size};
}

type Sky={dusk:{value:number};wet:{value:number}};

// One atlas per light rig. The static traversal table is fetched lazily,
// independently of the visible meshes and of the native occlusion worker.
export class StreetRadiance {
 readonly uniforms={
  rayTree:{value:null as Texture|null},rayLand:{value:null as Texture|null},
  raySize:{value:0},rayLight:{value:null as Texture|null},streetGI:{value:0},
 };
 private controller:AbortController|undefined;
 private data:ReturnType<typeof readStreetRays>|undefined;
 private atlas:WebGLRenderTarget|undefined;
 private pass:FullScreenQuad|undefined;
 private linked=false;
 private last=new Vector3();
 private sun=new Vector3();
 private sky=-1;
 private async load(signal:AbortSignal){
  try{
   const file=await fetchGameAsset('life3d/'+commuteRays,signal);
   const buffer=await file.arrayBuffer();
   if(signal.aborted)return;
   const data=this.data=readStreetRays(buffer);
   this.uniforms.rayTree.value=data.tree;
   this.uniforms.rayLand.value=data.land;
  }catch(error){
   if(!signal.aborted)console.warn('通学路反射数据未载入，保留实时窗面和地面反射',error);
  }
 }
 // Start linking the gather pass alongside the street, or on the first
 // frame tracing is enabled. Never hold the renderer across an await.
 prepare(r:WebGLRenderer,u:Sky,axis:Vector3){
  if(this.atlas||!selectedTracing()||!r.extensions.has('EXT_color_buffer_float'))return;
  const atlas=this.atlas=new WebGLRenderTarget(384,280,{type:HalfFloatType,depthBuffer:false});
  const material=new ShaderMaterial({
   uniforms:{...this.uniforms,dusk:u.dusk,wet:u.wet,aim:{value:axis}},
   depthTest:false,depthWrite:false,
   vertexShader:'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
   fragmentShader:gatherStreet,
  });
  this.pass=new FullScreenQuad(material);
  const target=r.getRenderTarget(),layout=new BufferGeometry();
  // Three includes the presence of position in the program cache key.
  layout.setAttribute('position',new Float32BufferAttribute([],3));
  try{
   r.setRenderTarget(atlas);
   void r.compileAsync(new Mesh(layout,material),new OrthographicCamera()).then(()=>{
    this.linked=true;
   }).catch(error=>console.warn('街区间接光未就绪，保留实时反射',error));
  }finally{r.setRenderTarget(target);layout.dispose();}
 }
 update(r:WebGLRenderer,u:Sky,axis:Vector3,active:boolean){
  const t=this.uniforms;
  t.raySize.value=t.streetGI.value=0;
  if(!active||!selectedTracing()){
   if(!this.data){
    this.controller?.abort();
    this.controller=undefined;
   }
   return;
  }
  if(!this.controller){
   this.prepare(r,u,axis);
   this.controller=new AbortController();
   void this.load(this.controller.signal);
  }
  if(!this.data)return;
  t.raySize.value=this.data.size;
  if(!this.atlas||!this.linked)return;
  // The same world-space probes are valid for every viewpoint and reflection.
  const sky=u.wet.value*2+u.dusk.value;
  this.sun.copy(axis).normalize();
  if(Math.abs(this.sky-sky)>.02||this.last.distanceToSquared(this.sun)>.00045){
   const target=r.getRenderTarget();
   try{
    r.setRenderTarget(this.atlas);
    this.pass!.render(r);
    this.sky=sky;
    this.last.copy(this.sun);
   }finally{r.setRenderTarget(target);}
  }
  t.rayLight.value=this.atlas.texture;
  t.streetGI.value=1;
 }
 dispose(){
  this.controller?.abort();
  this.data?.land.dispose();
  this.data?.tree.dispose();
  this.atlas?.dispose();
  this.pass?.material.dispose();
  this.pass?.dispose();
 }
}
