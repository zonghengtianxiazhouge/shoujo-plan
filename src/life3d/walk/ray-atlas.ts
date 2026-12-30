import {
 GLSL3,HalfFloatType,NearestFilter,NoBlending,RedFormat,ShaderMaterial,Texture,
 WebGLRenderTarget,type WebGLRenderer,
} from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import type {RayExposure} from '../../adapters/desktop-client.ts';

export const faceSize=1024,worldWidth=3*faceSize,worldHeight=2*faceSize;
const row=4096,page=row*row;

// The shared texture is a data buffer. Both devices use the same 4096
// texel rows. A camera plane may start mid-row or straddle two pages.
export function sharedSize(plane:number,part:number){
 const remaining=3*plane-page*part;
 return remaining<=0?0:2**Math.max(0,Math.ceil(Math.log2(Math.min(remaining,page)/row)));
}
export function validExposure(value:RayExposure,plane:number){
 return Number.isInteger(value.samples)&&value.samples>0&&value.samples<=255&&
  typeof value.release==='function'&&Array.isArray(value.frames)&&
  value.frames.length===(plane*3>page?2:1)&&value.frames.every((f,i)=>
   f.codedWidth===row&&f.codedHeight===sharedSize(plane,i)&&f.format==='RGBA');
}
export function releaseExposure(value:RayExposure){
 try{for(const frame of value.frames)frame.close();}finally{value.release();}
}

const unpack=`
 uniform highp sampler2D firstPage,secondPage;
 uniform int rowStart,logicalWidth,area;
 layout(location=0)out vec4 indirect;
 layout(location=1)out vec4 reflectedScene;
 layout(location=2)out float transmission;
 uint readWord(int address){
  ivec2 p=ivec2(address&4095,(address>>12)&4095);
  vec4 data=address<16777216?texelFetch(firstPage,p,0):texelFetch(secondPage,p,0);
  uvec4 bits=uvec4(round(data*255.));
  return bits.x|(bits.y<<8)|(bits.z<<16)|(bits.w<<24);
 }
 vec3 radiance(uint v){
  vec3 c=vec3(v&2047u,(v>>11)&2047u,v>>22)/vec3(2047.,2047.,1023.);
  return c*c*4.;
 }
 void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  int k=p.x+logicalWidth*(p.y-rowStart);
  vec2 z=unpackHalf2x16(readWord(k+2*area));
  indirect=vec4(radiance(readWord(k)),z.x);
  transmission=z.y>=0.?-1.:clamp(-z.y-(z.y< -2.5?3.:1.),0.,1.);
  reflectedScene=vec4(radiance(readWord(k+area)),z.y>=0.?z.y:z.y< -2.5?0.:z.x);
 }
`;

// These frames are already represented as premultiplied data by Chromium.
// Preserve the stored alpha byte, including zero, without an unpremultiply.
function input(){
 const tex=new Texture<VideoFrame|null>();
 tex.magFilter=tex.minFilter=NearestFilter;
 tex.flipY=tex.generateMipmaps=false;
 tex.premultiplyAlpha=true;
 return tex;
}

export function atlasLayout(width:number,height:number,limit:number){
 const side=limit>=8192&&width<=limit&&height+worldHeight<=limit;
 const views=2*height+(side?worldHeight:0)<=limit?2:1;
 const cubes=side?(views*height+2*worldHeight<=limit?2:1):0;
 return {views,cubes,width:Math.max(width,cubes?worldWidth:0),height:height*views+cubes*worldHeight};
}

// A single set of material samplers can see both the full-detail camera
// and all world faces. A write to one chart never clears another chart.
export class RayAtlas {
 private pages=[input(),input()] as const;
 private heights=[0,0];
 private u={firstPage:{value:this.pages[0]},secondPage:{value:this.pages[1]},
  rowStart:{value:0},logicalWidth:{value:0},area:{value:0}};
 private pass=new FullScreenQuad(new ShaderMaterial({
  uniforms:this.u,glslVersion:GLSL3,blending:NoBlending,depthTest:false,depthWrite:false,
  vertexShader:'void main(){gl_Position=vec4(position,1.);}',fragmentShader:unpack,
 }));
 readonly output=new WebGLRenderTarget(1,1,{count:3,type:HalfFloatType,minFilter:NearestFilter,
  magFilter:NearestFilter,depthBuffer:false});
 constructor(){
  this.output.textures[2]!.format=RedFormat;
  this.output.scissorTest=true;
 }
 place(r:WebGLRenderer,exposure:RayExposure,y:number,width:number,height:number){
  const target=this.output;
  const last=r.getRenderTarget(),clear=r.autoClear;
  try{
   for(let i=0;i<exposure.frames.length;i++){
    const frame=exposure.frames[i]!,tex=this.pages[i]!;
    if(this.heights[i]!==frame.codedHeight){tex.dispose();this.heights[i]=frame.codedHeight;}
    tex.image=frame;
    tex.needsUpdate=true;
   }
   this.u.secondPage.value=exposure.frames.length>1?this.pages[1]:this.pages[0];
   this.u.logicalWidth.value=width;
   this.u.rowStart.value=y;
   this.u.area.value=width*height;
   target.viewport.set(0,y,width,height);
   target.scissor.copy(target.viewport);
   r.autoClear=false;
   r.setRenderTarget(target);
   this.pass.render(r);
  }finally{
   r.autoClear=clear;
   for(const tex of this.pages)tex.image=null;
   r.setRenderTarget(last);
  }
 }
 clear(){
  this.output.dispose();
  for(const tex of this.pages)tex.dispose();
  this.heights.fill(0);
 }
 disposePass(){this.pass.material.dispose();this.pass.dispose();}
}
