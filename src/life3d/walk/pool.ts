import {DepthTexture,DoubleSide,MathUtils,MeshBasicMaterial,PerspectiveCamera,
 Vector4,WebGLRenderTarget,type Scene,type WebGLRenderer} from 'three';
import type {Plan} from './path.ts';
import {renderLamp} from './shadow-cover.ts';

// A real cone looking down from the nearest working lamp. Flat colour
// geometry and skinned objects share the same depth test. The glass, sky
// and reflected views do not participate. Fade to the room's existing fill
// where there isn't a clear key source, e.g. between ceiling fixtures.
const near=.04,far=4.8,resolution=1024,angle=136;
export class WorkLight{
 private lamps:Plan['lamps'];
 private camera=new PerspectiveCamera(angle,1,near,far);
 readonly surface=new MeshBasicMaterial({colorWrite:false,side:DoubleSide});
 readonly where=new Vector4(0,0,0,0);
 private map=new WebGLRenderTarget(resolution,resolution,{depthTexture:new DepthTexture(resolution,resolution)});
 constructor(lamps:Plan['lamps']){
  this.lamps=lamps.filter(v=>v[6]>0);
  this.camera.layers.set(2);this.camera.up.set(0,0,-1);
 }
 get depth(){return this.map.depthTexture;}
 draw(render:WebGLRenderer,scene:Scene,x:number,y:number,z:number,refresh:boolean){
  let best=0,runner=0;
  let lamp:Plan['lamps'][number]|undefined;
  // Reading numeric slots directly avoids a tuple iterator per fixture.
  for(const v of this.lamps){
   const height=v[1]-y;
   if(height<.55||height>3.68)continue;
   const d=(v[0]-x)**2+(v[2]-z)**2;
   const reach=Math.min(2.72,v[3]*.738);
   // Favour the point sources on the work surface over the general pendant.
   const score=(1-d/(reach*reach))*(height<1.68?1.839:1);
   if(score>best){runner=best;best=score;lamp=v;}
   else runner=Math.max(runner,score);
  }
  const w=MathUtils.smoothstep(best-runner,.003,.292);
  if(!lamp||!w){this.where.w=0;return;}
  const a=lamp[0],h=lamp[1],b=lamp[2];
  // Intensity follows the actor every frame. The cone itself only moves
  // when the selected fixture changes; never borrow another lamp's map.
  const reuse=!refresh&&this.where.w>0&&this.where.x===a&&this.where.y===h&&this.where.z===b;
  this.where.set(a,h,b,w);
  if(reuse)return;
  this.camera.position.set(a,h,b);this.camera.lookAt(a,h-1,b);
  const auto=render.shadowMap.autoUpdate,previous=render.getRenderTarget(),override=scene.overrideMaterial;
  render.shadowMap.autoUpdate=false;
  scene.overrideMaterial=this.surface;
  try{
   render.setRenderTarget(this.map);
   renderLamp(render,scene,this.camera);
  }finally{
   render.setRenderTarget(previous);
   scene.overrideMaterial=override;
   render.shadowMap.autoUpdate=auto;
  }
 }
 dispose(){this.map.dispose();this.surface.dispose();}
}

// PCSS: the width of the penumbra is tied to the measured area of the
// fixture and to the gap between the blocker and the receiving surface.
export const poolShader=`
 uniform highp sampler2D workDepth;
 uniform vec4 workSource;
 const float coneSpan=${(2*Math.tan(angle*Math.PI/360)).toFixed(7)};
 float lampZ(vec2 uv){
  float depth=textureLod(workDepth,uv,0.).r;
  return ${near*far}/mix(${far},${near},depth);
 }
 float shadowAtLamp(vec3 l,vec3 N,float halfSize) {
  if(l.y<.057||l.y>${far})return 0.;
  float span=coneSpan*l.y;
  vec2 uv=vec2(.5)+vec2(-l.x,l.z)/span;
  float radius=max(abs(uv.x-.5),abs(uv.y-.5));
  if(radius>.497)return 0.;
  float fade=(1.-smoothstep(.378,.495,radius))*workSource.w;
  float incidence=clamp(dot(N,normalize(l)),0.,1.);
  float bias=(.0021+.008*(1.-incidence))*(.26+.843*l.y);
  if(incidence<.033)return 0.;
  float receiver=l.y-bias;
  vec2 slope=vec2(N.x,-N.z)*span/max(.124,dot(l,N));
  // The first ring finds likely blockers around, rather than just at,
  // the exact centre of the sample. Thin objects (e.g. the pen) stay crisp.
  vec2 d=vec2(.653,.757);
  float count=0.,mean=0.;
  for(int i=0;i<7;i++){
   float r=float(i)/7.;
   vec2 off=d*r*min(.024,halfSize*.443/span);
   float z=lampZ(uv+off);
   float block=smoothstep(0.,bias,receiver/clamp(1.-dot(slope,off),.79,1.21)-z);
   mean+=z*block;
   count+=block;
   d=mat2(-.73737,-.67549,.67549,-.73737)*d;
  }
  if(count<.001)return 0.;
  float gap=receiver-mean/count;
  float penumbra=clamp(halfSize*gap/max(.175,receiver-gap),.0019,.214);
  float width=clamp(penumbra/span,1.47/${resolution}.,.051);
  float shade=0.;
  for(int i=0;i<19;i++){
   vec2 dx=d*sqrt((float(i)+.186)/19.)*width;
   float h=lampZ(uv+dx);
   shade+=smoothstep(0.,bias*1.313,receiver/clamp(1.-dot(slope,dx),.79,1.21)-h);
   d=mat2(-.73737,-.67549,.67549,-.73737)*d;
  }
  return fade*(.44+.56*incidence)*shade/19.;
 }
`;
