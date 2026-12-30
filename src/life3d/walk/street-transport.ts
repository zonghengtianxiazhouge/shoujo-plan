import {
 GLSL3,HalfFloatType,Matrix4,NearestFilter,NoBlending,ShaderMaterial,Vector2,WebGLRenderTarget,
 type IUniform,type PerspectiveCamera,type Texture,type WebGLRenderer,
} from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {streetRays} from './street-rays.ts';

const vertexShader='void main(){gl_Position=vec4(position,1.);}';
const fragmentShader=`
 uniform float dusk,wet;
 uniform vec3 aim;
 uniform vec2 nearFar;
 uniform mat4 eyeToWorld,lastClip,unproject;
 uniform sampler2D visibleDepth,visibleColour,history,historyGeometry;
 uniform bool continued;
 uniform int cycle;
 layout(location=0) out vec4 result;
 layout(location=1) out vec4 geometry;
 layout(location=2) out vec4 pigment;
 ${streetRays}
 vec3 basisSample(vec3 n,vec2 u){
  vec3 tangent=normalize(cross(n,abs(n.y)<.85?vec3(0.,1.,0.):vec3(1.,0.,0.)));
  float a=6.28318530718*u.y;
  return n*sqrt(1.-u.x)+sqrt(u.x)*(tangent*cos(a)+cross(n,tangent)*sin(a));
 }
 vec2 decorrelate(uvec2 xy){
  uvec2 q=xy*1664525u+1013904223u;
  q.x+=q.y*1664525u;q.y+=q.x*1013904223u;
  q^=q>>16;
  q.x+=q.y*1664525u;q.y+=q.x*1013904223u;
  return vec2(q&16777215u)*(.5/8388608.);
 }
 // Integrate incoming irradiance at the *visible surface*, not at a probe
 // in a wall or a metre behind a railing. One cosine path per covered pixel
 // per frame. At every scattering event also sample the finite solar disk.
 vec3 integrate(vec3 p,vec3 n,vec2 u){
  vec3 dir=basisSample(n,u);
  vec3 gain=vec3(1.),energy=vec3(0.),sun=normalize(aim);
  p+=n*.0024;
  int diffuse=0;
  for(int i=0;i<8;i++){
   StreetHit h;
   float d=98.;
   if(!streetHit(p,dir,false,d,1.+.32*float(diffuse),h)){
    energy+=gain*environment(dir);
    break;
   }
   p+=dir*d;
   u=fract(u.yx*vec2(1.618034,2.236068)+vec2(.41421356,.70710678));
   if((h.kind&4)!=0){
    // Transmission at the front and back window. Continue to the actual
    // room, rail, vehicle seat or courtyard behind the pane.
    float rim=pow(1.-clamp(-dot(h.n,dir),0.,1.),5.);
    gain*=vec3(.84,.91,.962)*(.953-.82*rim);
    p+=dir*.0012;
    continue;
   }
   vec3 disk=basisSample(sun,vec2(u.x*.0000217,u.y));
   energy+=gain*sunReturn(p,-dir,h,disk);
   p+=h.n*.0023;
   gain*=h.albedo;
   if(h.metal>.55){
    dir=normalize(mix(reflect(dir,h.n),basisSample(h.n,u),h.rough*h.rough));
   }else{
    gain*=1.-h.metal;
    dir=basisSample(h.n,u);
    diffuse++;
   }
   if(diffuse>=3||max(gain.x,max(gain.y,gain.z))<.0015)break;
  }
  return energy;
 }
 void main(){
  result=vec4(0.);geometry=vec4(0.);pigment=vec4(0.);
  ivec2 pixel=ivec2(gl_FragCoord.xy);
  float tag=texelFetch(visibleColour,pixel,0).a;
  if(tag>=.999||tag<.06)return;
  float z=texelFetch(visibleDepth,pixel,0).r;
  float dist=nearFar.x*nearFar.y/mix(nearFar.y,nearFar.x,z);
  vec2 uv=gl_FragCoord.xy/vec2(textureSize(visibleDepth,0));
  vec4 local=unproject*vec4(uv*2.-1.,z*2.-1.,1.);
  vec3 relative=mat3(eyeToWorld)*(local.xyz/local.w);
  vec3 site=eyeToWorld[3].xyz+relative;
  vec3 base=uintBitsToFloat(streetNode(rayTop).xyz),endBox=uintBitsToFloat(streetNode(rayTop+1).xyz);
  if(any(lessThan(site,base-.05))||any(greaterThan(site,endBox+.05)))return;
  vec3 ray=normalize(relative);
  float tolerance=.006+.0017*dist,end=tolerance*2.;
  StreetHit surface;
  if(!streetHit(site-ray*tolerance,ray,false,end,.18,surface))return;
  if((surface.kind&4)!=0)return;
  site+=ray*(end-tolerance);
  vec3 n=surface.n;
  vec4 prior=vec4(0.);
  if(continued){
   vec4 q=lastClip*vec4(site,1.);
   vec2 st=q.xy*(.5/q.w)+.5;
   if(q.w>.01&&all(greaterThan(st,vec2(0.)))&&all(lessThan(st,vec2(1.)))){
    vec4 g=textureLod(historyGeometry,st,0.);
    if(abs(g.w-q.w)<.016+.005*q.w&&dot(g.xyz,n)>.83)prior=textureLod(history,st,0.);
   }
  }
  vec2 shift=decorrelate(uvec2(pixel));
  vec2 sampleUV=fract(shift+vec2(.7548776662,.5698402910)*float(cycle));
  vec3 incident=integrate(site,n,sampleUV);
  float age=min(128.,prior.w+1.);
  vec3 value=mix(prior.xyz,min(incident,vec3(4.)),1./age);
  result=vec4(value,age);
  geometry=vec4(n,dist);
  pigment=vec4(surface.albedo*(1.-surface.metal),1.);
 }
`;

// Filter irradiance, never the albedo, engraving, paint or object contours.
// Reject geometry discontinuities at every scale. Luminance variance fades
// naturally as the temporal sample count grows.
const combine=`
 uniform sampler2D lighting,info,reflectance;
 uniform int stepSize;
 uniform vec3 skyUpper,skyLower;
 layout(location=0) out vec4 filtered;
 void main(){
  ivec2 xy=ivec2(gl_FragCoord.xy),size=textureSize(info,0);
  vec4 center=texelFetch(info,xy,0);
  filtered=vec4(0.);
  if(center.w<.01)return;
  vec4 inputLight=texelFetch(lighting,xy,0);
  vec3 sum=vec3(0.);
  float total=0.;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
   ivec2 q=clamp(xy+ivec2(x,y)*stepSize,ivec2(0),size-1);
   vec4 g=texelFetch(info,q,0);
   if(g.w<.01)continue;
   float edge=abs(center.w-g.w)/(.004+center.w*.0031*float(stepSize));
   float overlap=clamp(dot(center.xyz,g.xyz),0.,1.);
   float weight=exp(-.52*float(x*x+y*y)-edge*.5)*pow(overlap,8.);
   vec4 c=texelFetch(lighting,q,0);
   sum+=weight*c.rgb;total+=weight;
  }
  vec3 averaged=sum/max(total,.0001);
  float amount=mix(.96,.34,smoothstep(4.,114.,inputLight.a));
  filtered=vec4(mix(inputLight.rgb,averaged,amount),inputLight.a);
  if(stepSize==4){
   vec3 albedo=texelFetch(reflectance,xy,0).rgb;
   vec3 expected=mix(skyLower,skyUpper,.5+.5*center.y);
   filtered.rgb=albedo*(filtered.rgb-expected)*.70;
  }
 }
`;

function target(count:number){
 return new WebGLRenderTarget(1,1,{count,type:HalfFloatType,depthBuffer:false,minFilter:NearestFilter,magFilter:NearestFilter});
}

export class StreetTransport{
 private camera:PerspectiveCamera|undefined;
 private frame=0;
 private old=target(3);
 private next=target(3);
 private first=target(1);
 private second=target(1);
 private u={
  visibleDepth:{value:null as Texture|null},visibleColour:{value:null as Texture|null},
  history:{value:null as Texture|null},historyGeometry:{value:null as Texture|null},
  lighting:{value:null as Texture|null},info:{value:null as Texture|null},reflectance:{value:null as Texture|null},
  continued:{value:false},cycle:{value:0},stepSize:{value:1},
  eyeToWorld:{value:new Matrix4()},lastClip:{value:new Matrix4()},unproject:{value:new Matrix4()},
  nearFar:{value:new Vector2()},
 };
 private trace:FullScreenQuad;
 private filter:FullScreenQuad;
 constructor(uniforms:Record<string,IUniform>){
  const common={vertexShader,uniforms:{...uniforms,...this.u},depthTest:false,depthWrite:false,glslVersion:GLSL3,blending:NoBlending};
  this.trace=new FullScreenQuad(new ShaderMaterial({...common,fragmentShader}));
  this.filter=new FullScreenQuad(new ShaderMaterial({...common,fragmentShader:combine}));
 }
 reset(){this.camera=undefined;this.frame=0;}
 draw(r:WebGLRenderer,cam:PerspectiveCamera,source:WebGLRenderTarget){
  const t=this.u,{width,height}=source;
  for(const b of [this.next,this.first,this.second])b.setSize(width,height);
  t.continued.value=this.camera===cam&&this.old.width===width&&this.old.height===height;
  t.cycle.value=this.frame;
  t.nearFar.value.set(cam.near,cam.far);
  t.unproject.value.copy(cam.projectionMatrixInverse);
  t.eyeToWorld.value.copy(cam.matrixWorld);
  t.visibleColour.value=source.texture;
  t.visibleDepth.value=source.depthTexture;
  t.history.value=t.continued.value?this.old.texture:null;
  t.historyGeometry.value=t.continued.value?this.old.textures[1]!:null;
  r.setRenderTarget(this.next);this.trace.render(r);
  t.info.value=this.next.textures[1]!;
  t.reflectance.value=this.next.textures[2]!;
  let input=this.next;
  for(const scale of [1,2,4]){
   const output=input===this.first?this.second:this.first;
   t.stepSize.value=scale;t.lighting.value=input.texture;
   r.setRenderTarget(output);this.filter.render(r);
   input=output;
  }
  this.camera=cam;this.frame=(this.frame+1)%16384;
  t.lastClip.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
  [this.old,this.next]=[this.next,this.old];
  return {light:input.texture,geometry:t.info.value};
 }
 dispose(){
  for(const b of [this.old,this.next,this.first,this.second])b.dispose();
  for(const p of [this.trace,this.filter]){p.material.dispose();p.dispose();}
 }
}
