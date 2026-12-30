import {
 DataTexture,GLSL3,HalfFloatType,Matrix4,NearestFilter,NoBlending,RedFormat,ShaderMaterial,Vector3,
 WebGLRenderTarget,type Color,type PerspectiveCamera,type Texture,type WebGLRenderer,
} from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {desktopBridge} from '../../adapters/desktop-client.ts';
import type {houseSwitch} from './house-light.ts';

type Habitat='housing'|'campus'|'mill';
export type RaySky=ReturnType<typeof houseSwitch>&{dusk:{value:number};wet:{value:number};horizon:{value:Color};zenith:{value:Color}};
type Lamps={beam:{value:Color};skyUpper:{value:Color};skyLower:{value:Color}};

const denoise=`
 uniform sampler2D image,light,reflection,sunlight;
 uniform int scale;
 uniform float samples;
 layout(location=0)out vec4 indirect;
 layout(location=1)out vec4 reflectedScene;
 layout(location=2)out float transmission;
 vec3 octNormal(vec2 xy){
  xy=xy*2.-1.;
  vec3 n=vec3(xy,1.-abs(xy.x)-abs(xy.y));
  n.xy+=mix(vec2(-1.),vec2(1.),lessThan(n.xy,vec2(0.)))*max(0.,-n.z);
  return normalize(n);
 }
 vec3 surface(ivec2 p,int h){
  return octNormal(vec2(texelFetch(image,p,0).a,texelFetch(image,p+ivec2(0,h),0).a));
 }
 void main(){
  ivec2 xy=ivec2(gl_FragCoord.xy),size=textureSize(image,0);
  size.y/=3;
  if(scale==0){
   vec3 irradiance=texelFetch(image,xy,0).rgb,mirror=texelFetch(image,xy+ivec2(0,size.y),0).rgb;
   uvec4 bits=uvec4(round(texelFetch(image,xy+ivec2(0,2*size.y),0)*255.));
   vec2 z=unpackHalf2x16(bits.x|(bits.y<<8)|(bits.z<<16)|(bits.w<<24));
   indirect=vec4(irradiance*irradiance*4.,z.x);
   // Positive values are independent glass depths. The two negative
   // intervals encode glossy and matte sunlight on an opaque surface.
   transmission=z.y>=0.?-1.:clamp(-z.y-(z.y< -2.5?3.:1.),0.,1.);
   reflectedScene=vec4(mirror*mirror*4.,z.y>=0.?z.y:z.y< -2.5?0.:z.x);
   return;
  }
  indirect=texelFetch(light,xy,0);
  reflectedScene=texelFetch(reflection,xy,0);
  transmission=texelFetch(sunlight,xy,0).r;
  vec2 z=vec2(indirect.a,reflectedScene.a);
  if(max(z.x,z.y)<.01)return;
  vec3 normal=surface(xy,size.y);
  vec3 illumination=vec3(0.),lobe=vec3(0.);
  vec2 count=vec2(0.);
  vec2 penumbra=vec2(0.);
  for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
   ivec2 q=clamp(xy+ivec2(i,j)*scale,ivec2(0),size-1);
   vec4 a=texelFetch(light,q,0),b=texelFetch(reflection,q,0);
   vec2 depth=vec2(a.a,b.a);
   vec2 edge=abs(depth-z)/(.0031+z*.0023*float(scale));
   float likeness=max(0.,dot(normal,surface(q,size.y)));
   vec2 support=vec2(pow(likeness,9.),pow(likeness,24.));
   // Behind a glass sash the diffuse normal belongs to the room.
   if(abs(z.x-z.y)>.08)support.y=1.;
   vec2 w=exp(-.54*float(i*i+j*j)-edge)*support*step(vec2(.01),depth);
   illumination+=a.rgb*w.x;
   lobe+=b.rgb*w.y;
   if(scale<=2){
    float lit=texelFetch(sunlight,q,0).r;
    if(lit>=0.)penumbra+=vec2(lit,1.)*w.x;
   }
   count+=w;
  }
  float smoothness=1.-smoothstep(4.,134.,samples);
  if(transmission>=0.&&penumbra.y>.01)
   transmission=mix(transmission,penumbra.x/penumbra.y,(.78*smoothness+.06)/float(scale));
  if(count.x>.01)indirect.rgb=mix(indirect.rgb,illumination/count.x,.43+.54*smoothness);
  if(count.y>.01){
   float amount=(.28+.65*smoothness)/(1.+.146*float(scale*scale));
   reflectedScene.rgb=mix(reflectedScene.rgb,lobe/count.y,amount);
  }
 }
`;

// One pixel per native camera ray. Keep the metre depth for both surfaces:
// the pane and the desk seen through it usually have different depths.
export const hardwareLight=`
 uniform highp sampler2D rayDiffuse,rayReflection,raySun;
 uniform mat4 rayProject;
 uniform vec3 rayEye;
 uniform float rayConfidence,rayMargin;
 uniform int raySize;
 vec4 projectedLight(sampler2D imageMap,vec3 site,bool direct,out float sun){
  sun=-1.;
  if(rayConfidence<=0.)return vec4(0.);
  vec4 p=rayProject*vec4(site,1.);
  vec2 uv=(p.xy/max(.01,p.w))*.5+.5;
  ivec2 size=textureSize(imageMap,0);
  vec2 padding=vec2(rayMargin,0.);
  vec2 pixel=uv*(vec2(size)-2.*padding)+padding;
  vec2 centre=pixel-.5;
  // The projected depth of the floor can vary by many centimetres within
  // a pixel. Interpolate reciprocal depth in the ray camera's pixel space,
  // including while the display camera is turning away from the last trace.
  vec2 dx=dFdx(centre),dy=dFdy(centre);
  float det=dx.x*dy.y-dx.y*dy.x;
  float inv=1./max(.01,p.w);
  vec2 slope=vec2(dy.y,-dy.x)*dFdx(inv)+vec2(-dx.y,dx.x)*dFdy(inv);
  slope=abs(det)>.0001?slope/det:vec2(0.);
  if(p.w<.01||any(lessThanEqual(pixel,vec2(0.)))||any(greaterThanEqual(pixel,vec2(size))))return vec4(0.);
  vec4 sum=vec4(0.);
  vec2 visibility=vec2(0.);
  ivec2 base=ivec2(floor(centre));
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
   ivec2 q=base+ivec2(i,j);
   if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,size)))continue;
   vec2 delta=vec2(q)-centre;
   vec2 w=max(vec2(0.),1.-abs(delta));
   float depth=1./max(.0001,inv+dot(slope,delta));
   vec4 sample0=texelFetch(imageMap,q,0);
   // Half-depth error and the raster centroid of a partly covered pixel.
   float tol=.0031+.00123*depth+.31*min(.025*depth,abs(depth-p.w));
   float error=abs(sample0.a-depth);
   float support=w.x*w.y*(1.-smoothstep(tol,tol*2.73,error))*step(.001,sample0.a);
   sum+=vec4(sample0.rgb,1.)*support;
   if(direct){
    float lit=texelFetch(raySun,q,0).r;
    if(lit>=0.)visibility+=vec2(lit,1.)*support;
   }
  }
  // The raster pass also captures moving people, trains and cars.
  if(visibility.y>.073)sun=visibility.x/visibility.y;
  vec2 travel=abs(pixel-padding-gl_FragCoord.xy);
  // Recently revealed points may have been hidden behind a post or eave.
  // Gather only diffuse light on the projected plane. Never borrow a
  // reflection or direct shadow from another point.
  if(direct&&sum.a<.6&&abs(det)>.0001&&p.w>.1&&length(travel)>1.){
   sun=-1.;
   vec4 gathered=vec4(0.);
   vec2 dir=vec2(1.,0.);
   float radius=clamp(.88*float(size.y)*inv,10.,240.);
   // A spiral avoids repeating a sharp occluder outline at each search radius.
   for(int k=1;k<=20;k++){
    dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
    float stepSize=1.+radius*float(k*k)*.0025;
    ivec2 q=ivec2(floor(pixel+dir*stepSize));
    if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,size)))continue;
    float predicted=1./max(.0001,inv+dot(slope,vec2(q)-centre));
    vec4 nearLight=texelFetch(imageMap,q,0);
    float error=abs(nearLight.a-predicted);
    float tol=.001+.00065*predicted;
    if(nearLight.a<.01||error>tol*2.||abs(predicted-p.w)>.91)continue;
    float w=(1.-smoothstep(tol,tol*2.,error))/(1.+stepSize*.012);
    gathered+=vec4(nearLight.rgb,1.)*w;
    if(gathered.a>2.)break;
   }
   if(gathered.a>.01){
    float blend=(1.-sum.a)*.92*(1.-exp(-1.55*gathered.a));
    sum+=vec4(gathered.rgb/gathered.a,1.)*blend;
   }
  }
  // An edge of the old camera can bisect a wall in the new view. Fade
  // only the light contribution, over less than a pixel at rest.
  vec2 feather=clamp(.6*travel,vec2(.25),max(vec2(.25),.055*vec2(size)));
  vec2 border=smoothstep(vec2(0.),feather,min(pixel,vec2(size)-pixel));
  float support=smoothstep(.065,.818,sum.a)*min(border.x,border.y);
  // The orbit camera translates as it turns. An old reflection belongs
  // to a particular viewing direction; indirect light tolerates more shift.
  float alignment=dot(normalize(site-rayEye),normalize(site-cameraPosition));
  support*=direct?smoothstep(.69,.97,alignment):smoothstep(.95,.999,alignment);
  return vec4(sum.rgb/max(.001,sum.a),support*rayConfidence);
 }
 vec4 projectedLight(sampler2D imageMap,vec3 site){
  float unused;
  return projectedLight(imageMap,site,false,unused);
 }
`;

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
type View={clip:Matrix4;position:Vector3;aim:Vector3;sun:Vector3;wet:number;dusk:number;width:number;height:number;margin:number;packet:number[]};
const switches=[7,11,15,19,31,35,39,43];
function buffer(){
 const target=new WebGLRenderTarget(1,1,{count:3,type:HalfFloatType,minFilter:NearestFilter,magFilter:NearestFilter,depthBuffer:false});
 target.textures[2]!.format=RedFormat;
 return target;
}
function status(canvas:HTMLCanvasElement,label:''|'loading'|'DXR'|'updating'|'unavailable'){
 if(!canvas.dataset||(canvas.dataset.radiance??'')===label)return;
 if(label)canvas.dataset.radiance=label;else delete canvas.dataset.radiance;
 canvas.dispatchEvent(new Event('town-light'));
}

export class HardwareLight{
 // Preloading the title's map doesn't need the desktop light service.
 get query(){return desktopBridge()?.townRays;}
 readonly uniforms={
  rayDiffuse:{value:null as Texture|null},rayReflection:{value:null as Texture|null},raySun:{value:null as Texture|null},
  rayProject:{value:new Matrix4()},rayEye:{value:new Vector3()},rayConfidence:{value:0},rayMargin:{value:0},
 };
 private pending=false;
 private area:Habitat|undefined;
 private generation=0;
 private failed=false;
 private response:{view:View;bytes:Uint8Array}|undefined;
 private view:View|undefined;
 private frame=new DataTexture();
 private u={image:{value:this.frame},scale:{value:0},light:{value:null as Texture|null},
  reflection:{value:null as Texture|null},sunlight:{value:null as Texture|null},samples:{value:0}};
 private pass=new FullScreenQuad(new ShaderMaterial({
  uniforms:this.u,glslVersion:GLSL3,blending:NoBlending,depthTest:false,depthWrite:false,
  vertexShader:'void main(){gl_Position=vec4(position,1.);}',fragmentShader:denoise,
 }));
 private a=buffer();
 private b=buffer();
 private filter(r:WebGLRenderer,view:View,bytes:Uint8Array){
  const width=view.width+2*view.margin,height=view.height;
  this.a.setSize(width,height);this.b.setSize(width,height);
  if(this.frame.image.width!==width||this.frame.image.height!==3*height)this.frame.dispose();
  this.frame.image={width,height:height*3,data:bytes.subarray(1)};
  this.frame.needsUpdate=true;
  this.u.samples.value=bytes[0]!;
  const last=r.getRenderTarget();
  try{
   let input=this.a;
   for(const scale of [0,1,2,4,8]){
    const target=input===this.a?this.b:this.a;
    this.u.scale.value=scale;
    this.u.light.value=scale?input.texture:null;
    this.u.reflection.value=scale?input.textures[1]!:null;
    this.u.sunlight.value=scale?input.textures[2]!:null;
    r.setRenderTarget(target);this.pass.render(r);
    input=target;
   }
   this.uniforms.rayDiffuse.value=input.texture;
   this.uniforms.rayReflection.value=input.textures[1]!;
   this.uniforms.raySun.value=input.textures[2]!;
   this.uniforms.rayProject.value.copy(view.clip);
   this.uniforms.rayEye.value.copy(view.position);
   this.uniforms.rayMargin.value=view.margin;
   this.view=view;
  }finally{r.setRenderTarget(last);}
 }
 private look=new Vector3();
 update(r:WebGLRenderer,cam:PerspectiveCamera,area:Habitat|undefined,sky:RaySky,axis:Vector3,t:Lamps,tick=0){
  const canvas=r.domElement,{width,height}=canvas,query=this.query;
  if(!query)return false;
  if(area!==this.area){
   this.clear();this.area=area;
  }
  if(!area){status(canvas,'');return false;}
  if(!width||!height){this.uniforms.rayConfidence.value=0;return false;}
  const limit=Math.min(8192,r.capabilities.maxTextureSize,Math.floor(9437184/height));
  if(this.failed||width>limit||height>8192||height*3>r.capabilities.maxTextureSize){
   this.uniforms.rayConfidence.value=0;
   status(canvas,'unavailable');
   return false;
  }
  // Reserve peripheral hits for a pan within the native reply budget.
  // On large displays give the visible pixels priority over the margin.
  const margin=Math.floor(Math.min(width/8,(limit-width)/2));
  const reply=this.response;
  if(reply){
   this.response=undefined;
   if(reply.view.width===width&&reply.view.height===height)this.filter(r,reply.view,reply.bytes);
  }
  const view=this.view;
  // Synchronise the final eye pose before reading either matrix. lookAt()
  // may have moved the camera since the last displayed frame.
  cam.getWorldDirection(this.look);
  const packet=cameraPacket(width,height,cam,sky,axis,t,tick,margin);
  // An accepted frame establishes the backend for this area and size.
  // A new camera pose can invalidate its lighting without restarting DXR.
  const ready=!!view&&view.width===width&&view.height===height;
  // At street FOV even a 45° pan still shares walls and ground. Keep the
  // 3 m parallax limit and reject off-screen or occluded hits in projectedLight.
  const overlap=ready&&
   switches.every(i=>view.packet[i]===packet[i])&&
   Math.abs(view.dusk-sky.dusk.value)<.12&&Math.abs(view.wet-sky.wet.value)<.1&&
   view.sun.distanceToSquared(axis)<3.6&&view.position.distanceToSquared(cam.position)<9&&view.aim.dot(this.look)>.5;
  this.uniforms.rayConfidence.value=overlap?1:0;
  status(canvas,overlap?'DXR':ready?'updating':'loading');
  // Stop transferring identical full-size buffers once the native history
  // has converged. A camera, light or switch change resumes it immediately.
  const settled=overlap&&this.u.samples.value===255&&
   packet.every((v,i)=>Math.abs(v-view.packet[i]!)<=(i===2||i===3?.001:i<20?.00002:.0005));
  if(!settled&&!this.pending){
   const exposure={clip:new Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse),
    position:cam.position.clone(),aim:this.look.clone(),sun:axis.clone(),wet:sky.wet.value,dusk:sky.dusk.value,width,height,margin,packet};
   const id=this.generation;
   this.pending=true;
   void query(area,packet).then(bytes=>{
    if(id!==this.generation||bytes==='busy')return;
    if(!bytes||bytes.length!==12*(width+2*margin)*height+1||!bytes[0]){this.failed=true;return;}
    this.response={view:exposure,bytes};
   }).catch(()=>{
    if(id===this.generation)this.failed=true;
   }).finally(()=>{if(id===this.generation)this.pending=false;});
  }
  return overlap;
 }
 clear(){
  this.generation++;
  this.failed=this.pending=false;
  this.view=this.response=undefined;this.area=undefined;
  this.uniforms.rayConfidence.value=0;
  this.uniforms.rayDiffuse.value=this.uniforms.rayReflection.value=this.uniforms.raySun.value=null;
  this.frame.dispose();this.frame.image={width:1,height:1,data:null};
  this.a.dispose();this.b.dispose();
 }
 dispose(){
  this.clear();
  this.pass.material.dispose();this.pass.dispose();
 }
}
