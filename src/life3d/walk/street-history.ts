import {HalfFloatType,Matrix4,ShaderMaterial,WebGLRenderTarget,
 type IUniform,type PerspectiveCamera,type Texture,type WebGLRenderer} from 'three';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';

// The opaque street finishes write a coverage tag to the unused part of
// alpha. No history for the cast, windows, water, vehicles in motion or UI.
// Keep the history in linear colour. W is the previous eye depth in metres.
const resolve=`
 #define STREET_HISTORY
 uniform highp sampler2D previousStreet;
 uniform mat4 previousClip;
 uniform bool continuous;
 // A five-tap cubic reconstruction keeps thin wood slats and the edge
 // of a curb sharp across repeated subpixel turns.
 vec3 recover(vec2 uv){
  vec2 base=floor(uv/delta-.5)+.5;
  vec2 f=uv/delta-base;
  vec2 h=-.5*f*(1.-f),l=h*(1.-f),r=h*f;
  vec2 w=1.-h;
  vec2 centre=(base+f*(.5+f*(2.-1.5*f))/w)*delta;
  vec3 sum=textureLod(previousStreet,centre,0.).rgb*w.x*w.y;
  sum+=textureLod(previousStreet,vec2((base.x-1.)*delta.x,centre.y),0.).rgb*l.x*w.y;
  sum+=textureLod(previousStreet,vec2((base.x+2.)*delta.x,centre.y),0.).rgb*r.x*w.y;
  sum+=textureLod(previousStreet,vec2(centre.x,(base.y-1.)*delta.y),0.).rgb*w.x*l.y;
  sum+=textureLod(previousStreet,vec2(centre.x,(base.y+2.)*delta.y),0.).rgb*w.x*r.y;
  return sum/(1.-h.x*h.y);
 }
 vec4 settle(vec3 rgb,float tag,float zNow,sampler2D source){
  bool plant=tag<.36||tag>.947;
  if(tag>=.999||tag<.06||zNow>72.)return vec4(rgb,0.);
  vec4 result=vec4(rgb,zNow);
  if(!continuous)return result;
  vec4 p=previousClip*vec4((v*2.-1.)*projection*zNow,-zNow,1.);
  if(p.w<=.05)return result;
  vec2 uv=p.xy*(.5/p.w)+.5;
  if(any(lessThan(uv,delta))||any(greaterThan(uv,1.-delta)))return result;
  vec4 old=textureLod(previousStreet,uv,0.);
  float depthError=abs(old.a-p.w);
  float support=plant?.124+.027*p.w:.021+.01*p.w;
  if(depthError>=support)return result;

  // Clip the reprojected colour to this frame's neighbourhood. This
  // rejects newly revealed surfaces and bounds changing shadows.
  vec3 a=textureLod(source,v+vec2(delta.x,0.),0.).rgb;
  vec3 b=textureLod(source,v-vec2(delta.x,0.),0.).rgb;
  vec3 c=textureLod(source,v+vec2(0.,delta.y),0.).rgb;
  vec3 d=textureLod(source,v-vec2(0.,delta.y),0.).rgb;
  vec3 lo=min(rgb,min(min(a,b),min(c,d)));
  vec3 hi=max(rgb,max(max(a,b),max(c,d)));
  float motion=length((uv-v)/delta);
  vec3 clean=plant?old.rgb:mix(old.rgb,recover(uv),.825);
  vec3 prior=clamp(clean,lo*.72-.006,hi*1.04+.006);
  float blend=plant?.823:mix(.27,.743,smoothstep(2.5,11.,zNow));
  blend*=1.-smoothstep(support*.46,support,depthError);
  blend*=1.-smoothstep(14.,62.,motion);
  return vec4(mix(rgb,prior,blend),zNow);
 }
`;
const output=`
 varying vec2 v;
 uniform sampler2D latest;
 void main(){
  gl_FragColor=vec4(texture2D(latest,v).rgb,1.);
  #include <colorspace_fragment>
 }
`;

function target(){
 return new WebGLRenderTarget(1,1,{type:HalfFloatType,depthBuffer:false});
}

export class StreetHistory {
 private previous=target();
 private next=target();
 private previousCamera:PerspectiveCamera|undefined;
 private viewProjection=new Matrix4();
 private projection={value:new Matrix4()};
 private valid={value:false};
 private read={value:null as Texture|null};
 private show={value:null as Texture|null};
 private filter:FullScreenQuad;
 private present:FullScreenQuad;
 constructor(vertexShader:string,depth:string,merge:string,uniforms:Record<string,IUniform>){
  const options={vertexShader,depthTest:false,depthWrite:false};
  this.filter=new FullScreenQuad(new ShaderMaterial({...options,
   fragmentShader:depth+resolve+merge,
   uniforms:{...uniforms,previousStreet:this.read,previousClip:this.projection,continuous:this.valid},
  }));
  this.present=new FullScreenQuad(new ShaderMaterial({...options,fragmentShader:output,uniforms:{latest:this.show}}));
 }
 reset(){this.previousCamera=undefined;}
 draw(r:WebGLRenderer,cam:PerspectiveCamera){
  const {width,height}=r.domElement;
  this.next.setSize(width,height);
  this.projection.value.multiplyMatrices(this.viewProjection,cam.matrixWorld);
  this.valid.value=this.previousCamera===cam&&this.previous.width===width&&this.previous.height===height;
  this.read.value=this.valid.value?this.previous.texture:null;
  this.show.value=this.next.texture;
  try{
   r.setRenderTarget(this.next);
   this.filter.render(r);
  }finally{r.setRenderTarget(null);}
  this.present.render(r);
  this.viewProjection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
  this.previousCamera=cam;
  [this.previous,this.next]=[this.next,this.previous];
 }
 dispose(){
  this.previous.dispose();this.next.dispose();
  for(const pass of [this.filter,this.present]){pass.material.dispose();pass.dispose();}
 }
}
