import * as T from 'three';
import type {Plan} from './path.ts';
import type {Daylight} from './daylight.ts';
import {laneMirror} from './commute-layout.ts';

// Layer 0 is the town, 1 the roof survey and 2 the lamp pass. A
// first-person camera must not see the back of the player's own eyes,
// but glass, water and rear-view mirrors can still see her.
export const walkerLayer=3;

// One small, shared traffic view. Only the near, front-facing mirror in the
// player's frustum needs to render the street. Its spherical cap is a glTF
// mesh with the origin at the centre of curvature, not a screen-space decal.
export function roadMirrors(scene:T.Scene,plan:Plan,lens:T.BufferGeometry,day:Daylight){
 const target=new T.WebGLRenderTarget(352,352,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
 const probe=new T.PerspectiveCamera(91,1,.144,740);
 probe.layers.enable(walkerLayer);
 const clip=new T.Matrix4(),eye=new T.Vector3(),projection=new T.Matrix4();
 const frustum=new T.Frustum();
 const lensIndex={value:-1};
 const records=plan.items.filter(([name])=>name==='junctionLens');
 const laneIndex=records.length;
 const mat=new T.ShaderMaterial({
  uniforms:{
   live:{value:target.texture},project:{value:projection},lensIndex,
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
   uniform mat4 project;
   uniform int lensIndex;
   uniform vec3 zenith,horizon;
   uniform float dusk;
   varying vec3 point,normalAt;
   flat varying int id;
   void main(){
    vec3 N=normalize(normalAt);
    vec3 V=normalize(cameraPosition-point);
    vec3 r=reflect(-V,N);
    float dist=distance(cameraPosition,point);
    vec3 sky=mix(horizon,zenith,smoothstep(-.06,.57,r.y));
    vec3 tint=mix(vec3(.12,.138,.15)*(1.-.839*dusk),sky,smoothstep(-.16,.19,r.y));
    if(id==lensIndex){
     vec4 q=project*vec4(r,0.);
     vec2 uv=.5+.5*q.xy/max(.01,q.w);
     float edge=1.-smoothstep(.461,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
     float amount=edge*(1.-smoothstep(12.,id==${laneIndex}?26.:17.,dist));
     tint=mix(tint,texture2D(live,uv).rgb,amount);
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
 function view(renderer:T.WebGLRenderer,cam:T.PerspectiveCamera,reflections:boolean,corner=false){
  glass.count=mirrors.length-(corner?0:1);
  lensIndex.value=-1;
  if(!reflections)return;
  cam.updateMatrixWorld();
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  for(let i=0;i<glass.count;i++){
   const {normal,bounds}=mirrors[i]!;
   const p=bounds.center;
   eye.subVectors(p,cam.position);
   if(eye.lengthSq()>(i===laneIndex?26.3:17.3)**2||eye.dot(normal)>=-.04||!frustum.intersectsSphere(bounds))continue;
   probe.position.copy(p).addScaledVector(normal,.034);
   probe.lookAt(eye.normalize().reflect(normal).add(probe.position));
   probe.updateMatrixWorld();
   projection.multiplyMatrices(probe.projectionMatrix,probe.matrixWorldInverse);
   const shadow=renderer.shadowMap.autoUpdate;
   renderer.shadowMap.autoUpdate=false;
   glass.visible=false;
   renderer.setRenderTarget(target);renderer.render(scene,probe);
   renderer.setRenderTarget(null);
   renderer.shadowMap.autoUpdate=shadow;
   glass.visible=true;
   lensIndex.value=i;
   break;
  }
 }
 return {view,dispose(){target.dispose()}};
}
