import * as T from 'three';
import type {Plan} from './path.ts';
import type {Daylight} from './daylight.ts';
import {laneMirror} from './commute-layout.ts';

// Layer 0 is the town, 1 the roof survey and 2 the lamp pass. A
// first-person camera must not see the back of the player's own eyes,
// but glass, water and rear-view mirrors can still see her.
export const walkerLayer=3;

// At most one forward-facing traffic mirror renders the town. The original
// mirrors share a small probe. Only the detailed street gets a depth buffer
// for parallax, allocated the first time the orange housing is in frame.
export function roadMirrors(scene:T.Scene,plan:Plan,lens:T.BufferGeometry,day:Daylight){
 const target=new T.WebGLRenderTarget(352,352,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
 const probe=new T.PerspectiveCamera(91,1,.144,740);
 const cornerProbe=new T.PerspectiveCamera(78,1,.89,740);
 probe.layers.enable(walkerLayer);
 cornerProbe.layers.enable(walkerLayer);
 cornerProbe.userData.trafficMirror=true;
 let detailed:T.WebGLRenderTarget|undefined;
 const live={value:target.texture},liveDepth:{value:T.DepthTexture|null}={value:null};
 const optics=new T.Vector3(),viewport=new T.Vector4(),viewer=new T.Vector3();
 const bounce=new T.Vector3();
 const clip=new T.Matrix4(),eye=new T.Vector3(),projection=new T.Matrix4();
 const frustum=new T.Frustum();
 const lensIndex={value:-1};
 const records=plan.items.filter(([name])=>name==='junctionLens');
 const laneIndex=records.length;
 const mat=new T.ShaderMaterial({
  uniforms:{
   live,liveDepth,optics:{value:optics},project:{value:projection},lensIndex,
   horizon:day.uniforms.horizon,zenith:day.uniforms.zenith,dusk:day.uniforms.dusk,
  },
  vertexShader:`
   varying vec3 point,normalAt;
   flat varying int id;
   void main(){
    mat4 place=modelMatrix*instanceMatrix;
    point=(place*vec4(position,1.)).xyz;
    normalAt=mat3(place)*position;
    id=gl_InstanceID;
    gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
   }`,
  fragmentShader:`
   uniform sampler2D live;
   uniform highp sampler2D liveDepth;
   uniform vec3 optics;
   uniform mat4 project;
   uniform int lensIndex;
   uniform vec3 zenith,horizon;
   uniform float dusk;
   varying vec3 point,normalAt;
   flat varying int id;
   float eyeDepth(vec2 uv){
    float d=textureLod(liveDepth,uv,0.).r;
    return optics.y*optics.z/mix(optics.z,optics.y,d);
   }
   void main(){
    vec3 V=normalize(cameraPosition-point);
    vec3 N=normalize(normalAt);
    vec3 surface=point;
    if(id==${laneIndex}&&id==lensIndex){
     // The glass vertices lie on the sphere. Resolve the sub-millimetre
     // chord error inside each triangle before evaluating the reflected ray.
     float v=max(0.,dot(V,normalAt));
     float lift=sqrt(v*v+max(0.,optics.x*optics.x-dot(normalAt,normalAt)))-v;
     surface+=lift*V;
     N=normalize(normalAt+lift*V);
    }
    vec3 r=reflect(-V,N);
    float dist=distance(cameraPosition,point);
    vec3 sky=mix(horizon,zenith,smoothstep(-.06,.57,r.y));
    vec3 tint=mix(vec3(.12,.138,.15)*(1.-.839*dusk),sky,smoothstep(-.16,.19,r.y));
    if(id==lensIndex){
     vec4 q=project*vec4(r,0.);
     vec2 uv=.5+.5*q.xy/max(.01,q.w);
     vec3 reflectedTown;
     if(id==${laneIndex}){
      // At a given axial depth Z the ray projects to uv + offset/Z.
      // Re-evaluate once, then reject mismatches across an occlusion edge.
      // Use the continuous spherical footprint for mip selection: a distant
      // wall behind a moving pedestrian must not blur the pedestrian.
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      vec4 origin=project*vec4(surface,1.);
      vec2 offset=.5*origin.xy-(uv-.5)*origin.w;
      vec2 a=uv+offset/eyeDepth(uv);
      vec2 b=uv+offset/eyeDepth(a);
      uv=mix(b,uv,smoothstep(.002,.011,length(a-b)));
      reflectedTown=textureGrad(live,uv,.84*dx,.84*dy).rgb;
     }else reflectedTown=texture2D(live,uv).rgb;
     float edge=1.-smoothstep(.461,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
     float amount=edge*(id==${laneIndex}?1.-smoothstep(20.,26.,dist):1.-smoothstep(12.,17.,dist));
     tint=mix(tint,reflectedTown,amount);
    }
    float rim=pow(1.-max(dot(V,N),0.),4.);
    vec3 silver=vec3(.876,.927,.95);
    gl_FragColor=vec4(tint*silver+(.036+.081*rim)*sky,1.);
    #include <colorspace_fragment>
   }`
 });
 records.push(laneMirror);
 const glass=new T.InstancedMesh(lens,mat,records.length);
 const attr=lens.getAttribute('position');
 const axis=new T.Vector3(),v=new T.Vector3();
 for(let j=0;j<attr.count;j++)axis.add(v.fromBufferAttribute(attr,j));
 axis.normalize();
 const radius=v.length();
 // The registered junctionLens has a 341 mm aperture radius on a 1.36 m
 // sphere. Measure both against the loaded mesh, preserving its authored axis.
 let aperture=0;
 for(let j=0;j<attr.count;j++)aperture=Math.max(aperture,v.fromBufferAttribute(attr,j).cross(axis).length());
 const halfAngle=Math.asin(Math.min(1,aperture/radius));
 const sag=radius*(1-Math.cos(halfAngle));
 const mirrors=records.map(([,x,y,z,a],j)=>{
  const where=new T.Matrix4().makeRotationY(a).setPosition(x,y,z);
  glass.setMatrixAt(j,where);
  const normal=axis.clone().transformDirection(where);
  const center=new T.Vector3(x,y,z).addScaledVector(normal,radius);
  return {normal,bounds:new T.Sphere(center,.35)};
 });
 glass.computeBoundingSphere();
 glass.count--;
 glass.name='junctionLens';scene.add(glass);
 function focus(p:T.Vector3,normal:T.Vector3){
  const distance=eye.length(),cosine=-eye.dot(normal)/distance;
  bounce.copy(eye).normalize().reflect(normal);
  // For an oblique visitor the reflected bundle has two different paraxial
  // foci. Fit one virtual eye to the tangential and sagittal ray slopes.
  const u=2/radius+cosine/distance,v=2*cosine/radius+1/distance;
  const behind=(cosine*u+v)/(u*u+v*v);
  cornerProbe.position.copy(p).addScaledVector(bounce,-behind);
  cornerProbe.lookAt(bounce.add(cornerProbe.position));
  // The opaque hood and backplate must be entirely before the near plane.
  cornerProbe.near=behind+.438;
  const field=2*halfAngle+Math.atan2(aperture,Math.max(.47,distance-sag))+.087;
  cornerProbe.fov=T.MathUtils.radToDeg(2*field);
  cornerProbe.updateProjectionMatrix();
  optics.set(radius,cornerProbe.near,cornerProbe.far);
  if(!detailed){
   const size=1024;
   detailed=new T.WebGLRenderTarget(size,size,{
    depthTexture:new T.DepthTexture(size,size),generateMipmaps:true,
    minFilter:T.LinearMipmapLinearFilter,anisotropy:4,
   });
   liveDepth.value=detailed.depthTexture;
  }
  return detailed;
 }
 function view(renderer:T.WebGLRenderer,cam:T.PerspectiveCamera,reflections:boolean,corner=false){
  glass.count=mirrors.length-(corner?0:1);
  lensIndex.value=-1;
  if(!reflections)return;
  cam.updateMatrixWorld();
  viewer.setFromMatrixPosition(cam.matrixWorld);
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  for(let i=0;i<glass.count;i++){
   const {normal,bounds}=mirrors[i]!;
   const p=bounds.center;
   const lane=i===laneIndex;
   eye.subVectors(p,lane?viewer:cam.position);
   if(eye.lengthSq()>(i===laneIndex?26.3:17.3)**2||eye.dot(normal)>=-.04||!frustum.intersectsSphere(bounds))continue;
   const camera=lane?cornerProbe:probe;
   const output=lane?focus(p,normal):target;
   if(!lane){
    probe.position.copy(p).addScaledVector(normal,.034);
    probe.lookAt(eye.normalize().reflect(normal).add(probe.position));
   }
   camera.updateMatrixWorld();
   projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   const previous=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel();
   renderer.getCurrentViewport(viewport);
   const shadow=renderer.shadowMap.autoUpdate,visible=glass.visible;
   try{
    // The district handles recursive street rays for secondary cameras.
    renderer.shadowMap.autoUpdate=false;
    glass.visible=false;
    renderer.setRenderTarget(output);
    renderer.render(scene,camera);
   }finally{
    renderer.shadowMap.autoUpdate=shadow;
    glass.visible=visible;
    renderer.setRenderTarget(previous,face,level);
    renderer.state.viewport(viewport);
   }
   live.value=output.texture;
   lensIndex.value=i;
   break;
  }
 }
 return {view,dispose(){target.dispose();detailed?.dispose()}};
}
