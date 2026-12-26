import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {noise} from './surface.ts';
import type {Daylight} from './daylight.ts';

// The master mesh has a slightly broken waterline. Project the reflection
// from its still level, then ripple the ray, not the landscape behind it.
const river={
 name:'AoniwaCanal',
 uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null},
  tick:{value:0},roofLine:{value:null},roofCenter:{value:null}},
 vertexShader:`
  uniform mat4 textureMatrix;
  varying vec4 projected;
  varying vec3 site;
  attribute float depthToLand;
  varying float bank;
  uniform float tick;
  void main(){
   bank=depthToLand;
   vec3 p=position;
   projected=textureMatrix*vec4(p.xy,0.,1.);
   p.z+=.024*sin(p.x*.715-p.y*1.2+tick)+.017*sin(.9*p.x+p.y*1.51-tick*.732);
   site=(modelMatrix*vec4(p,1.)).xyz;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }
 `,
 fragmentShader:noise+`
  uniform sampler2D tDiffuse,roofLine;
  uniform vec2 roofCenter;
  uniform float tick,dusk,wet;
  varying vec4 projected;
  varying vec3 site;
  varying float bank;
  void main(){
   vec2 p=site.xz;
   vec3 view=normalize(cameraPosition-site);
   float dist=length(cameraPosition-site);
   vec2 uv=projected.xy/projected.w;
   vec2 off=p-roofCenter;
   float reach=1.-smoothstep(39.,52.,max(abs(off.x),abs(off.y)));
   float shade=0.;
   for(int j=0;j<4;j++){
    float k=(float(j)+.8)/4.;
    vec2 at=off-vec2(.798,.63)*k*3.061;
    float y=26.-textureLod(roofLine,vec2(.5)+at*vec2(1.,-1.)/112.,0.).r*36.;
    shade+=smoothstep(-.4,.283,y)*.234;
   }
   shade*=reach;
   vec2 t=vec2(tick*.226,tick*.073);
   float low=grain(p*vec2(.41,.79)-t);
   float crossing=grain(p*.92+t*.67);
   float wave=grain(p*vec2(.79,4.54)-t*1.49+low*1.51);
   float tip=grain(p*vec2(2.16,9.99)+vec2(.574*tick,crossing*1.153));
   float whisker=grain(p*vec2(6.14,28.51)+vec2(-.48*tick,wave*.86));
   float warp=.94*wave+.69*tip+.33*whisker-1.;
   vec2 offset=vec2((low-.47)*.008+(tip-.5)*.006,.023*warp+.015*(crossing-.5));
   offset*=mix(1.23,.37,smoothstep(5.,30.,dist))*smoothstep(0.,.57,bank);
   vec3 reflection=texture2D(tDiffuse,clamp(uv+offset,.003,.997)).rgb;
   float glitter=smoothstep(.782,.98,.421*wave+.32*tip+.259*whisker);
   float line=smoothstep(.771,.962,.631*tip+.369*whisker);
   float fresnel=pow(1.-abs(view.y),3.);
   vec3 lake=mix(vec3(.033,.178,.179),vec3(.094,.348,.353),.627*low+.373*crossing);
   lake*=.947+.243*warp+.21*(whisker-.5);
   vec3 c=mix(lake,reflection*vec3(.81,.927,1.021),.272+.531*fresnel+.127*(wave-.43));
   c*=.662+.338*smoothstep(.093,2.412,bank);
   c+=vec3(.221,.372,.394)*line+.68*vec3(.943,1.,1.)*glitter;
   float foam=smoothstep(.53,.763,.61*tip+.39*wave)*(1.-smoothstep(.325,1.137,bank));
   c=mix(c,vec3(.612,.783,.729),foam*.548);
   c*=1.-.416*shade;
   c*=vec3(1.-.757*dusk,1.-.69*dusk,1.-.544*dusk)*(1.-.17*wet);
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
  }
 `
};
type Banks=[number,number][][];
type Edge={x:number;z:number;dx:number;dz:number;span:number};

// A vertex only cares about shorelines within the authored transition
// width. Bin segments, not vertices: preserve the original closest point
// calculation even for elbows, crossings and duplicate survey points.
export function bankDepth(lines:Banks){
 const radius=2.84,cell=(v:number)=>Math.floor(v/8);
 const columns=new Map<number,Map<number,Edge[]>>();
 for(const ring of lines)for(let i=1;i<ring.length;i++){
  const [x,z]=ring[i-1]!,[u,v]=ring[i]!,dx=u-x,dz=v-z;
  const seg={x,z,dx,dz,span:dx*dx+dz*dz||1};
  const right=cell(Math.max(x,u)+3),end=cell(Math.max(z,v)+3);
  for(let col=cell(Math.min(x,u)-3);col<=right;col++){
   let rows=columns.get(col);
   if(!rows)columns.set(col,rows=new Map());
   for(let row=cell(Math.min(z,v)-3);row<=end;row++){
    const edges=rows.get(row);
    if(edges)edges.push(seg);else rows.set(row,[seg]);
   }
  }
 }
 return (x:number,z:number)=>{
  let reach=radius*radius;
  const edges=columns.get(cell(x))?.get(cell(z));
  if(edges)for(const edge of edges){
   const u=x-edge.x,v=z-edge.z;
   const t=Math.max(0,Math.min(1,(u*edge.dx+v*edge.dz)/edge.span));
   reach=Math.min(reach,(u-edge.dx*t)**2+(v-edge.dz*t)**2);
  }
  return Math.sqrt(reach);
 };
}

function shoreline(geometry:T.BufferGeometry,banks:Banks){
 const bed=geometry.clone().translate(0,2.48,0).rotateX(Math.PI*.5);
 const vertex=bed.getAttribute('position'),depth=new Float32Array(vertex.count);
 const at=bankDepth(banks);
 for(let k=0;k<vertex.count;k++)depth[k]=at(vertex.getX(k),-vertex.getY(k));
 bed.setAttribute('depthToLand',new T.BufferAttribute(depth,1));
 return bed;
}

export function liveWater(geometry:T.BufferGeometry,clock:{value:number},day:Daylight,banks:Banks){
 const bed=shoreline(geometry,banks);
 const surface=new Reflector(bed,{color:0xffffff,textureWidth:896,textureHeight:512,clipBias:.00019,multisample:0,shader:river});
 surface.name='riverWater';
 surface.rotation.x=-Math.PI*.5;surface.position.y=-2.48;
 const uniforms=(surface.material as T.ShaderMaterial).uniforms;
 Object.assign(uniforms,{dusk:day.uniforms.dusk,wet:day.uniforms.wet,tick:clock,roofLine:day.uniforms.roofLine,roofCenter:day.uniforms.roofCenter});
 // Once the river is no longer visible from pedestrian eye height, don't
 // render a second town. In particular the sky is never a flat panorama.
 const reaches:T.Box3[]=[];
 for(const line of banks)for(let i=1;i<line.length;i++){
  const [x,z]=line[i-1]!,[u,v]=line[i]!;
  reaches.push(new T.Box3(new T.Vector3(Math.min(x,u)-3,-2.65,Math.min(z,v)-3),new T.Vector3(Math.max(x,u)+3,-2.18,Math.max(z,v)+3)));
 }
 const test=new T.Frustum(),vp=new T.Matrix4();
 function view(cam:T.PerspectiveCamera){
  cam.updateMatrixWorld();
  test.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  const radius=Math.min(65,Math.max(15,cam.position.y*24));
  return reaches.some(b=>b.distanceToPoint(cam.position)<radius&&test.intersectsBox(b.clone().expandByScalar(19)));
 }
 return {surface,view};
}
