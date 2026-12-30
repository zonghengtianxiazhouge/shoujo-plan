import {townQuality,type Quality} from "../quality.ts";
import {StreetHistory} from './street-history.ts';
import type {StreetTransport} from './street-transport.ts';
import {
 BufferGeometry,DepthTexture,Float32BufferAttribute,HalfFloatType,Mesh,OrthographicCamera,RGFormat,
 ShaderMaterial,Vector2,WebGLRenderTarget,type Scene,type PerspectiveCamera,type Texture,type WebGLRenderer,
} from "three";
import {FullScreenQuad} from "three/addons/postprocessing/Pass.js";

export const floatTarget="EXT_color_buffer_float";

// Context attributes are immutable. Check the same adapter preference on
// a one-pixel surface before requesting the display context. With Contact,
// geometry, depth and MSAA all belong to this.scene below; the display
// receives just one opaque triangle with no edges within the viewport.
// Direct-to-canvas rendering still needs the original depth and AA.
export function townBuffers(canvas:HTMLCanvasElement){
 const powerPreference="high-performance" as const;
 const probe=canvas.ownerDocument.createElement("canvas");
 probe.width=probe.height=1;
 const gl=probe.getContext("webgl2",{powerPreference});
 const direct=!gl?.getExtension(floatTarget);
 gl?.getExtension("WEBGL_lose_context")?.loseContext();
 return {canvas,powerPreference,depth:direct,antialias:direct};
}

// Local contact only. Work at metric radii and retain the subtle edges of
// the original painted model. No added bloom, radial shafts or colour overlay.
const vertexShader=`
 varying vec2 v;
 void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }
`;
const depth=`
 varying vec2 v;
 uniform sampler2D z;
 uniform vec2 projection;
 uniform vec2 clip;
 uniform vec2 delta;
 float metric(vec2 uv){
  float d=textureLod(z,uv,0.).r;
  return clip.x*clip.y/mix(clip.y,clip.x,d);
 }
 vec3 point(vec2 uv){ return vec3((uv*2.-1.)*projection,-1.)*metric(uv); }
`;
const occlusion=`
 vec3 nearestSlope(vec2 uv,vec3 p,vec2 d) {
   vec3 a=point(uv+d)-p,b=p-point(uv-d);
   return abs(a.z)<abs(b.z)?a:b;
 }
 float sampleAO(vec3 pos){
  float meters=-pos.z;
  if(meters>62.)return 1.;
  vec3 n=normalize(cross(nearestSlope(v,pos,vec2(delta.x,0.)),nearestSlope(v,pos,vec2(0.,delta.y))));
  float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float angle=6.283185*seed;
  vec2 dir=vec2(cos(angle),sin(angle));
  float sum=0.;
  float size=clamp(.48/meters*(.5/projection.y)/delta.y,5.,164.);
  float bias=max(.0027,.00059*meters);
  for(int i=0;i<18;i++){
   dir=mat2(-.73737,-.67549,.67549,-.73737)*dir;
   float t=(float(i)+.578+seed*.44)/18.;
   vec2 uv=v+round(dir*(1.+t*t*size))*delta;
   vec3 r=point(uv)-pos;
   float d=length(r);
   float occ=max(0.,(dot(n,r)-bias)/max(.002,d)-.048);
   sum+=occ*(1.-smoothstep(.08,.61,d));
  }
  return clamp(1.-sum*(.209-.061*smoothstep(4.,30.,meters))*(1.-smoothstep(29.,61.,meters)),.226,1.);
 }
 void main(){
  vec3 p=point(v);float ao=sampleAO(p);
  gl_FragColor=vec4(ao,-p.z,0.,1.);
 }
`;
const merge=`
 uniform sampler2D color,mask,streetLight;
 uniform bool haveBounce;
 uniform float focus;
 uniform vec2 maskDelta;
 // A restrained camera aperture, used for observer close shots only.
 // Gather samples on the far side of an edge without smearing the actor.
 vec3 lens(vec3 sharp,float d){
  if(focus<=.01)return sharp;
  float coc=clamp((1./focus-1./max(.14,d))*10.9,-5.,6.);
  float radius=abs(coc)*(.00098/delta.y);
  if(radius<.67)return sharp;
  vec2 dir=vec2(.828,.463);vec3 sum=sharp;float norm=1.;
  for(int j=0;j<23;j++){
   dir=mat2(-.73737,-.67549,.67549,-.73737)*dir;
   vec2 p=v+dir*sqrt((float(j)+.42)/23.)*radius*delta;
   float depth=textureLod(mask,p,0.).g;
   float w=coc>0.?smoothstep(focus+.035,focus+.227,depth):1.-smoothstep(focus-.21,focus,depth);
   sum+=textureLod(color,p,0.).rgb*w;norm+=w;
  }
  return mix(sharp,sum/norm,smoothstep(.67,1.56,radius));
 }
 void main(){
  vec4 surface=texture2D(color,v);
  float distanceZ=metric(v);
  vec3 c=lens(surface.rgb,distanceZ);
  if(haveBounce)c=max(c*.18,c+texture2D(streetLight,v).rgb);
  float ao=0.,den=0.;
  if(distanceZ<62.){
   for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
    vec2 a=vec2(float(i),float(j));
    vec2 tap=textureLod(mask,v+maskDelta*a,0.).rg;
    float weight=(1.-.1*dot(a,a))*(1.-smoothstep(.001,.012,abs(tap.y-distanceZ)/max(.01,distanceZ)));
    ao+=tap.x*weight;den+=weight;
   }
   float shade=den>.001?pow(ao/den,1.41):1.;
   // MSAA resolves coverage into the same pixel. Leave opaque scenery at
   // full strength, but don't darken painted cheeks with hair or phone depth.
   shade=mix(shade,1.,clamp(surface.a-1.,0.,1.));
   #ifdef STREET_HISTORY
    // A blade is thinner than the depth samples used for contact. Its
    // neighbours are other blades, not a roof over the entire pixel.
    if(surface.a>.06&&surface.a<.36)shade=mix(.92,shade,.36);
   #endif
   c*=mix(vec3(.108,.124,.179),vec3(1.),shade);
  }
  float y=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(y),c,1.039);
  c=pow(max(c,vec3(0.)),vec3(1.034,1.042,1.034));
  vec3 knee=max(vec3(0.),c-.681);
  c=min(vec3(.681),c)+.319*(1.-exp(-knee/.319));
  #ifdef STREET_HISTORY
   gl_FragColor=settle(c,surface.a,distanceZ,color);
  #else
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
  #endif
 }
`;
export class Contact {
 splitSubmission=false;
 private scene=new WebGLRenderTarget(1,1,{type:HalfFloatType,samples:4,depthTexture:new DepthTexture(1,1)});
 private local=new WebGLRenderTarget(1,1,{format:RGFormat,type:HalfFloatType,depthBuffer:false});
 private density=1;
 private uniforms={
  z:{value:this.scene.depthTexture},delta:{value:new Vector2()},projection:{value:new Vector2()},clip:{value:new Vector2()},
  maskDelta:{value:new Vector2()},
  streetLight:{value:null as Texture|null},haveBounce:{value:false},
  focus:{value:0},color:{value:this.scene.texture},mask:{value:this.local.texture},
 };
 private pass(code:string){
  return new FullScreenQuad(new ShaderMaterial({depthTest:false,depthWrite:false,uniforms:this.uniforms,vertexShader,fragmentShader:depth+code}));
 }
 private ao=this.pass(occlusion);
 private blend=this.pass(merge);
 private history:StreetHistory|undefined;
 private latestTransport:StreetTransport|undefined;
 resetHistory(){this.history?.reset();this.latestTransport?.reset();}
 // Link the actual postprocess materials while town geometry is loading.
 // Three keys on the presence of a position attribute and on the target's
 // output transform. Match FullScreenQuad's layout without drawing a frame.
 link(render:WebGLRenderer){
  const previous=render.getRenderTarget();
  const camera=new OrthographicCamera(),layout=new BufferGeometry();
  layout.setAttribute("position",new Float32BufferAttribute([],3));
  layout.setAttribute("uv",new Float32BufferAttribute([],2));
  try{
   render.setRenderTarget(this.local);
   render.compile(new Mesh(layout,this.ao.material),camera);
   render.setRenderTarget(null);
   render.compile(new Mesh(layout,this.blend.material),camera);
  }finally{
   render.setRenderTarget(previous);
   layout.dispose();
  }
 }
 prepare<Result>(render:WebGLRenderer,compile:()=>Result){
  // Match the linear offscreen pass; compiling for the display would
  // produce a different program. Restore the state before yielding.
  const previous=render.getRenderTarget();
  try{
   render.setRenderTarget(this.scene);
   return compile();
  }finally{render.setRenderTarget(previous)}
 }
 quality(level:Quality){
  this.resetHistory();
  if(level!=='ultra'&&this.history){this.history.dispose();this.history=undefined;}
  const {samples,occlusion}=townQuality[level];
  if(this.scene.samples!==samples){
   // WebGL allocates the multisample buffers on first use, not on assignment.
   this.scene.dispose();
   this.scene.samples=samples;
  }
  this.density=occlusion;
 }
 draw(render:WebGLRenderer,root:Scene,cam:PerspectiveCamera,focus=0,street=false,transport?:StreetTransport){
  this.uniforms.focus.value=focus;
  const {width,height}=render.domElement,t=Math.tan(cam.fov*Math.PI/360);
  this.scene.setSize(width,height);
  this.uniforms.clip.value.set(cam.near,cam.far);
  this.uniforms.delta.value.set(1/width,1/height);
  this.uniforms.projection.value.set(cam.aspect*t,t);
  render.setRenderTarget(this.scene);render.render(root,cam);
  // Let the GPU start the scene and MSAA resolve while JS prepares
  // the full-screen passes. This does not wait or retire the frame:
  // its single completion fence still follows the final colour pass.
  if(this.splitSubmission)render.getContext().flush();
  this.local.setSize(Math.ceil(width*this.density),Math.ceil(height*this.density));
  this.uniforms.maskDelta.value.set(1/this.local.width,1/this.local.height);
  render.setRenderTarget(this.local);this.ao.render(render);
  this.latestTransport=transport;
  this.uniforms.streetLight.value=transport?.draw(render,cam,this.scene).light??null;
  this.uniforms.haveBounce.value=!!this.uniforms.streetLight.value;
  if(street&&focus<=.01){
   this.history??=new StreetHistory(vertexShader,depth,merge,this.uniforms);
   this.history.draw(render,cam);
  }else{
   this.history?.reset();
   render.setRenderTarget(null);this.blend.render(render);
  }
 }
 dispose(){
  this.history?.dispose();
  this.scene.dispose();this.local.dispose();
  for(const p of [this.ao,this.blend]){p.material.dispose();p.dispose();}
 }
}
