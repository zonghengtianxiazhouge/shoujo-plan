import {SkyVolume} from './sky-volume.ts';
import {StreetRadiance} from './street-radiance.ts';
import {WorkLight} from './pool.ts';
import {type DataTexture,Matrix4,type Texture,Color,DepthTexture,DoubleSide,LinearMipmapLinearFilter,MeshBasicMaterial,OrthographicCamera,Vector2,Vector3,Vector4,WebGLRenderTarget,type WebGLRenderer,type Scene} from 'three';
import {lightTable,lighting,headlamps} from './lamps.ts';
import type {Plan} from './path.ts';

// Approximate the visible hemisphere by probing the actual roof line. Keep a
// local metric height buffer; it never contains images or painted scenery.
// Separate from the sun map: the shadow under eaves ought not follow the camera.
const span=56;
export class Daylight {
 readonly street=new StreetRadiance();
 private task:WorkLight;
 private trace=new SkyVolume();
 private roof=new WebGLRenderTarget(2048,2048,{depthTexture:new DepthTexture(2048,2048)});
 // One additional orthographic slice below the ceiling. Four graded height
 // bands and their mip levels estimate broad shadows under desks and eaves.
 private low=new WebGLRenderTarget(1024,1024,{generateMipmaps:true,minFilter:LinearMipmapLinearFilter});
 private lower=new OrthographicCamera(-16,16,16,-16,.05,5.05);
 private occupied=new MeshBasicMaterial({side:DoubleSide});
 private camera=new OrthographicCamera(-span,span,span,-span,.1,36.1);
 private solid=new MeshBasicMaterial({vertexColors:true,side:DoubleSide});

 readonly uniforms={
  ...this.trace.uniforms,
  lead:{value:new Vector3()},millAxis:{value:new Vector4()},
  ...headlamps(),shade:{value:new Vector4(0,-1,0,0)},
  frontView:{value:null as Texture|null},frontPlane:{value:new Vector4(0,0,0,0)},frontProject:{value:new Matrix4()},
  pavement:{value:null as Texture|null},probe:{value:new Matrix4()},sheen:{value:0},
  wet:{value:0},dusk:{value:0},
  streetQuality:{value:0},
  horizon:{value:new Color()},zenith:{value:new Color()},
  sill:{value:this.low.texture},
  below:{value:new Vector3(Infinity,Infinity,Infinity)},
  heel:{value:[new Vector3(),new Vector3()]},
  roofLine:{value:this.roof.depthTexture},
  roofPaint:{value:this.roof.texture},
  roofCenter:{value:new Vector2(Infinity,Infinity)},
  lightRecords:{value:null as DataTexture|null},
 };
 // Only the static lookup is borrowed. Indoor overrides, work and roof
 // targets, tracing, weather and car headlights belong to each scene.
 readonly lamps:DataTexture;
 private ownsLamps:boolean;
 private readonly plan:Plan;
 constructor(plan:Plan,shared?:DataTexture){
  this.plan=plan;
  this.ownsLamps=!shared;
  this.lamps=shared??lightTable(plan.lamps,plan);
  this.uniforms.lightRecords.value=this.lamps;
  const hub=plan.items.find(item=>item[0]==='millWheel');
  if(hub)this.uniforms.millAxis.value.set(hub[1],hub[3],Math.cos(hub[4]),-Math.sin(hub[4]));
  this.task=new WorkLight(plan.lamps);
  this.uniforms.workDepth.value=this.task.depth;
  this.uniforms.workSource.value=this.task.where;
  this.lower.layers.set(1);this.lower.up.set(0,0,-1);
  this.occupied.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    float height=2.45-5.*gl_FragCoord.z;
    gl_FragColor=smoothstep(vec4(.171,.48,.842,1.36),vec4(.395,.87,1.19,1.96),vec4(height));
   `);
  };
  this.camera.layers.set(1);
  this.camera.up.set(0,0,-1);
 }
 get overrides(){return {roof:this.solid,low:this.occupied,work:this.task.surface};}
 sample(render:WebGLRenderer,scene:Scene,x:number,y:number,z:number,refresh:boolean){
  this.uniforms.lead.value.set(x,y+1.108,z);
  this.trace.sample(render.domElement,x,y,z);
  // The low bedside light has no task cone. Relinquish the old desk map
  // and let the first enabled lamp draw a fresh shadow on waking.
  if(this.uniforms.quietBounds.value.x>0)this.task.where.w=0;
  else this.task.draw(render,scene,x,y,z,refresh);
  const center=this.uniforms.roofCenter.value;
  if(Math.abs(center.x-x)>12||Math.abs(center.y-z)>12){
   center.set(Math.round(x*2)/2,Math.round(z*2)/2);
   this.camera.position.set(center.x,26.1,center.y);
   this.camera.lookAt(center.x,0,center.y);
   const shadow=render.shadowMap.autoUpdate,override=scene.overrideMaterial;
   render.shadowMap.autoUpdate=false;
   scene.overrideMaterial=this.solid;
   render.setRenderTarget(this.roof);render.render(scene,this.camera);
   render.setRenderTarget(null);
   scene.overrideMaterial=override;render.shadowMap.autoUpdate=shadow;
  }
  const local=this.uniforms.below.value;
  if(Math.abs(local.x-x)>4||Math.abs(local.z-z)>4||Math.abs(y-local.y)>2.01){
   local.set(Math.round(x),Math.round(y/3.6)*3.6,Math.round(z));
   this.lower.position.set(local.x,local.y+2.5,local.z);
   this.lower.lookAt(local.x,local.y,local.z);
   const shadow=render.shadowMap.autoUpdate,override=scene.overrideMaterial,alpha=render.getClearAlpha();
   render.shadowMap.autoUpdate=false;
   scene.overrideMaterial=this.occupied;
   render.setClearAlpha(0);
   render.setRenderTarget(this.low);render.render(scene,this.lower);
   render.setRenderTarget(null);
   render.setClearAlpha(alpha);scene.overrideMaterial=override;render.shadowMap.autoUpdate=shadow;
  }

 }
 useLights(records?:Plan["lamps"]){
  const table=this.uniforms.lightRecords;
  if(table.value!==this.lamps)table.value?.dispose();
  table.value=records?lightTable(records,this.plan):this.lamps;
 }
 dispose(){
  this.useLights();
  this.street.dispose();
  if(this.ownsLamps)this.lamps.dispose();
  this.trace.dispose();this.task.dispose();this.solid.dispose();this.roof.dispose();this.low.dispose();this.occupied.dispose();
 }
}
export const ambient=`
 uniform float dusk,wet,sheen;
 uniform vec4 millAxis;
 uniform mat4 probe;
 uniform sampler2D pavement;
 uniform vec3 horizon,zenith;
 uniform sampler2D roofLine,roofPaint,sill;
 uniform vec3 below,heel[2];
 uniform highp sampler3D skyField;
 uniform vec4 skyTile;
 float atSill(vec4 shadow,float h){
  float v=mix(shadow.r,shadow.g,smoothstep(.138,.438,h));
  v=mix(v,shadow.b,smoothstep(.41,.78,h));
  v=mix(v,shadow.a,smoothstep(.721,1.243,h));
  return v*(1.-smoothstep(1.31,2.01,h));
 }
 float footVisibility(vec3 p,vec3 N,float d){
  float shade=1.;
  if(N.y>.85&&d<8.8){
   for(int j=0;j<2;j++){
    vec3 delta=(p-heel[j])*vec3(1.,1.282,1.);
    float r=dot(delta,delta);
    shade*=1.-.463*exp(-r*68.)-.096*exp(-r*6.836);
   }
  }
  return shade;
 }
 float softShadows(vec3 p,vec3 N,float d,float fill){
  vec3 q=p-below;
  float reach=max(abs(q.x),abs(q.z));
  float shade=1.;
  if(q.y<2.01&&q.y>-.186&&reach<11.3){
   vec2 uv=vec2(.5)+(q.xz+.133*N.xz)*vec2(1.,-1.)/32.;
   float pool=atSill(textureLod(sill,uv,2.319),q.y);
   float wide=atSill(textureLod(sill,uv,4.429),q.y);
   float broad=atSill(textureLod(sill,uv,5.497),q.y);
   // The overhead slice sees the top of a shelf, not the light reaching
   // its front from the aisle. Retain contact, feet and traced occlusion.
   float overhead=1.-fill*(.78-.36*abs(N.y));
   shade-=min(.764,.299*pool+.322*wide+.324*broad)*(1.-smoothstep(7.,11.3,reach))*overhead;
  }
  if(skyTile.w>.5){
   // Offset out of solid cells and fade to the existing dynamic contact
   // pass at the edge. Keep the original heel, rain and lamp response.
   vec3 f=p+N*.17-skyTile.xyz;
   vec3 uv=(f.xzy+vec3(8.,8.,.5))/vec3(16.,16.,4.);
   float edge=max(abs(f.x),abs(f.z));
   float weight=(1.-smoothstep(4.5,7.75,edge))*smoothstep(.02,.14,uv.z)*(1.-smoothstep(.78,.98,uv.z));
   if(weight>0.)shade*=1.-.34*textureLod(skyField,uv,0.).r*weight;
  }
  return shade*footVisibility(p,N,d);
 }
 uniform vec2 roofCenter;
 // March reflected rays against the same live town survey. Roof paint is a
 // colour sample of the geometry, never a photograph or skybox.
 vec3 reflected(vec3 p,vec3 ray,vec3 sky,float start) {
  if(max(abs(p.x-roofCenter.x),abs(p.z-roofCenter.y))>34.)return sky;
  float zMin=start>.9?-.03:-2.1;
  float step=start;
  for(int j=0;j<12;j++){
   vec3 u=p+ray*step;
   vec2 st=vec2(.5)+(u.xz-roofCenter)*vec2(1.,-1.)/112.;
   float height=26.-textureLod(roofLine,st,0.).r*36.;
   if(height>max(u.y,zMin)){
    vec3 col=textureLod(roofPaint,st,0.).rgb;
    float soft=smoothstep(0.,.576,height-u.y);
    return mix(sky,(col*vec3(.562,.63,.718)+vec3(.027,.061,.079))*(1.-.863*dusk),soft*.819);
   }
   step=step*1.216+.413;
  }
  return sky;
 }
 float skyReach(vec3 p,vec3 N,float dist){
  vec2 off=p.xz-roofCenter;
  float near=1.-smoothstep(29.,42.,max(abs(off.x),abs(off.y)));
  if(near<.01)return 1.;
  // Average blockers over a sequence of golden-angle spiral samples.
  vec2 dir=vec2(.182,.983);
  float covered=0.;
  for(int j=0;j<16;j++){
   dir=mat2(-.73737,-.67549,.67549,-.73737)*dir;
   float t=(float(j)+.37)/16.;
   float r=.129+4.83*t*t;
   vec2 st=off+dir*r+N.xz*(.231+.367*r);
   float y=26.-textureLod(roofLine,vec2(.5)+st*vec2(1.,-1.)/112.,0.).r*36.;
   float visible= smoothstep(.071+r*.175,.296+r*1.63,y-p.y);
   covered+=visible;
  }
  return 1.-near*(.0395*covered);
 }
 ${lighting}
`;
