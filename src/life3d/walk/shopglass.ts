import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {walkerLayer} from './mirrors.ts';
import {focusWindow,windowRegion} from './window-region.ts';
import {openWindow} from './window-cover.ts';
import type {Daylight} from './daylight.ts';
import type {Plan} from './path.ts';

export type WindowPane={center:T.Vector3;normal:T.Vector3;box:T.Box3;large:boolean;outer:T.Box3;rigid?:boolean|undefined};

// A shopfront (or corridor) can have many separate panes on a single
// plane. Render only one outward view, only when close to a large pane.
// Both the player outside and a visitor inside see their own surroundings.
export function frontWindows(plan:Plan,shapes:Map<string,T.BufferGeometry>,day:Daylight){
 const g=new T.PlaneGeometry(1,1);
 const plane=new Reflector(g,{textureWidth:1024,textureHeight:576,multisample:0,clipBias:.00021});
 // Keep per-sample depth testing without resolving unused reflection depth.
 plane.getRenderTarget().resolveDepthBuffer=false;
 const mat=plane.material as T.ShaderMaterial;
 const bucket=new T.Group(),u=day.uniforms;
 const clip=new T.Matrix4(),frustum=new T.Frustum(),offset=new T.Vector3(),axis=new T.Vector3();
 const size=new T.Vector3();
 const fixed=new Map<T.BufferGeometry,boolean>();
 const panes=plan.items.flatMap(([name,x,y,z,a])=>{
  if(!name.startsWith('Glass'))return [];
  const geometry=shapes.get(name)!;
  if(!geometry.boundingBox)geometry.computeBoundingBox();
  geometry.boundingBox!.getSize(size);
  const large=size.x>=.84&&size.y>=1.12;
  const center=new T.Vector3(x,y,z),normal=new T.Vector3(Math.sin(a),0,Math.cos(a));
  const box=geometry.boundingBox!.clone().applyMatrix4(clip.makeRotationY(a).setPosition(center));
  if(!fixed.has(geometry)){
   const tag=geometry.getAttribute('_surface');
   let rigid=!!tag&&!Object.keys(geometry.morphAttributes).length;
   for(let i=0;rigid&&i<tag.count;i++)if(tag.getX(i)!==0)rigid=false;
   fixed.set(geometry,rigid);
  }
  return [{center,normal,box,large,rigid:fixed.get(geometry),outer:box.clone().expandByScalar(.05)}];
 });
 const sliders=plan.doors.flatMap(([name,x,y,z,a,travel])=>{
  if(!name.startsWith('Glass'))return [];
  const shape=shapes.get(name)!;
  if(!shape.boundingBox)shape.computeBoundingBox();
  const box=shape.boundingBox!.clone().applyMatrix4(clip.makeRotationY(a).setPosition(x,y,z));
  // Include the complete sweep even if a door opens while the eye is still.
  return [box.union(box.clone().translate(new T.Vector3(travel*Math.cos(a),0,-travel*Math.sin(a)))).expandByScalar(.05)];
 });
 const samples:T.Box3[]=[],stationary:T.Box3[]=[],surface=new T.Plane(),trainBox=new T.Box3();
 const sampled=(box:T.Box3)=>box.intersectsPlane(surface)&&frustum.intersectsBox(box);
 let cropped=false;
 let last:WindowPane|undefined;
 const viewAt=new T.Matrix4(),framing=new T.Matrix4();
 function view(renderer:T.WebGLRenderer,scene:T.Scene,cam:T.PerspectiveCamera,refresh:boolean,hidden?:Uint8Array,train?:T.Group,fronts:readonly WindowPane[]=[]){
  cam.updateMatrixWorld();
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  cam.getWorldDirection(axis);
  let score=0,gain=0;
  let pane:typeof last;
  for(const group of [panes,fronts])for(const item of group){
   if(!item.large)continue;
   const {center,normal,box}=item;
   // The west wing repeats coplanar panes for almost 100 m. Its centre
   // may be a block away even while the observer is right at the glass.
   if(group===fronts){
    box.clampPoint(cam.position,offset);
    offset.subVectors(cam.position,offset);
   }else offset.subVectors(cam.position,center);
   if(offset.lengthSq()>17**2||!frustum.intersectsBox(box))continue;
   const distance=box.distanceToPoint(cam.position);
   const side=offset.dot(normal);
   if(group===fronts&&side<=0)continue;
   const fade=T.MathUtils.smoothstep(Math.abs(side),.115,.491)*(1-T.MathUtils.smoothstep(distance,7.4,12));
   const vote=fade*(1.2-offset.normalize().dot(axis))/(1+distance);
   if(vote<=score)continue;
   score=vote;gain=fade;pane=item;
  }
  if(!pane){last=undefined;return;}
  const high=u.streetQuality?.value===1;
  const target=plane.getRenderTarget();
  const width=high?Math.max(1920,renderer.domElement.width):1024,height=high?Math.max(1080,renderer.domElement.height):576;
  if(target.width!==width||target.height!==height){
   last=undefined;
   target.samples=high?4:0;
   target.setSize(width,height);
  }
  const {center,normal}=pane;
  u.frontPlane.value.set(normal.x,normal.z,-center.dot(normal),0);
  surface.setFromNormalAndCoplanarPoint(normal,center);
  const narrow=hidden?.length===panes.length&&
   !(train?.visible&&sampled(trainBox.setFromObject(train).expandByScalar(.05)));
  // A stationary shot need not render the whole reflected town on every
  // refresh. Never reuse an image from another pane, framing or viewpoint.
  if(!refresh&&(!cropped||narrow)&&last===pane&&viewAt.equals(cam.matrixWorld)&&framing.equals(cam.projectionMatrix)){
   u.frontView.value=plane.getRenderTarget().texture;
   u.frontPlane.value.w=gain;
   return;
  }
  last=pane;viewAt.copy(cam.matrixWorld);framing.copy(cam.projectionMatrix);
  plane.position.copy(center);
  plane.rotation.y=Math.atan2(normal.x,normal.z)+(offset.subVectors(cam.position,center).dot(normal)<0?Math.PI:0);
  plane.updateMatrixWorld();
  const mirror=plane.getReflectionCamera(cam);
  mirror.layers.enable(walkerLayer);
  cropped=false;
  if(narrow){
   samples.length=stationary.length=0;
   for(let i=0;i<panes.length;i++){
    const {outer,rigid,box}=panes[i]!;
    if(hidden[i]||!sampled(outer))continue;
    samples.push(outer);
    if(rigid)stationary.push(box);
   }
   for(const box of sliders)if(sampled(box))samples.push(box);
   // The worker indexes the base plan only. Include the full swept depth
   // of the sliding panes in each new sash, outside the worker mask.
   for(const {outer} of fronts)if(sampled(outer))samples.push(outer);
   // No pane can look up this plane. In particular, an opaque wall
   // can cover the winning pane. Do not cache a skipped view as drawn.
   if(!samples.length){last=undefined;return;}
   // Reflector sets up its projected texture and oblique clip plane just
   // before this hook. Narrow only this pass, not a nested shadow or mirror.
   const before=scene.onBeforeRender,saved=new T.Matrix4();
   let close:(()=>void)|undefined;
   scene.onBeforeRender=function(...args){
    before.apply(this,args);
    const [gl,,eye]=args,target=plane.getRenderTarget();
    if(eye!==mirror||gl.getRenderTarget()!==target)return;
    const {width,height}=target;
    const rect=windowRegion(samples,clip.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse),width,height);
    if(!rect)return;
    saved.copy(eye.projectionMatrix);
    cropped=true;
    focusWindow(eye,width,height,rect);
    if(stationary.length===samples.length&&!gl.clippingPlanes?.length)
     close=openWindow(scene,cam,frustum,eye,saved,stationary,width,height);
    gl.state.viewport(rect);
   };
   try{plane.onBeforeRender(renderer,scene,cam,g,mat,bucket);}
   finally{
    close?.();
    scene.onBeforeRender=before;
    if(cropped)mirror.projectionMatrix.copy(saved);
   }
  }else plane.onBeforeRender(renderer,scene,cam,g,mat,bucket);
  // Reflector maps its own local plane. The pane shader receives world
  // coordinates from both simple meshes and instanced floor-length windows.
  u.frontProject.value.copy(mat.uniforms.textureMatrix!.value).multiply(clip.copy(plane.matrixWorld).invert());
  u.frontView.value=plane.getRenderTarget().texture;
  u.frontPlane.value.w=gain;
 }
 return {view,dispose(){plane.dispose();g.dispose()}};
}
