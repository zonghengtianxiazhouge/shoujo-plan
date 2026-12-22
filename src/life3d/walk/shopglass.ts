import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {walkerLayer} from './mirrors.ts';
import type {Daylight} from './daylight.ts';
import type {Plan} from './path.ts';

// A shopfront (or corridor) can have many separate panes on a single
// plane. Render only one outward view, only when close to a large pane.
// Both the player outside and a visitor inside see their own surroundings.
export function frontWindows(plan:Plan,shapes:Map<string,T.BufferGeometry>,day:Daylight){
 const g=new T.PlaneGeometry(1,1);
 const plane=new Reflector(g,{textureWidth:1024,textureHeight:576,multisample:0,clipBias:.00021});
 const mat=plane.material as T.ShaderMaterial;
 const bucket=new T.Group(),u=day.uniforms;
 const clip=new T.Matrix4(),frustum=new T.Frustum(),offset=new T.Vector3(),axis=new T.Vector3();
 const size=new T.Vector3();
 const panes=plan.items.flatMap(([name,x,y,z,a])=>{
  if(!name.startsWith('Glass'))return [];
  const geometry=shapes.get(name)!;
  if(!geometry.boundingBox)geometry.computeBoundingBox();
  geometry.boundingBox!.getSize(size);
  if(size.x<.84||size.y<1.12)return [];
  const center=new T.Vector3(x,y,z),normal=new T.Vector3(Math.sin(a),0,Math.cos(a));
  const box=geometry.boundingBox!.clone().applyMatrix4(clip.makeRotationY(a).setPosition(center));
  return [{center,normal,box}];
 });
 function view(renderer:T.WebGLRenderer,scene:T.Scene,cam:T.PerspectiveCamera){
  cam.updateMatrixWorld();
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  cam.getWorldDirection(axis);
  let score=0,gain=0;
  for(const {center,normal,box} of panes){
   offset.subVectors(cam.position,center);
   if(offset.lengthSq()>17**2||!frustum.intersectsBox(box))continue;
   const distance=box.distanceToPoint(cam.position);
   const side=offset.dot(normal);
   const fade=T.MathUtils.smoothstep(Math.abs(side),.115,.491)*(1-T.MathUtils.smoothstep(distance,7.4,12));
   const vote=fade*(1.2-offset.normalize().dot(axis))/(1+distance);
   if(vote<=score)continue;
   score=vote;gain=fade;
   plane.position.copy(center);
   plane.rotation.y=Math.atan2(normal.x,normal.z)+(side<0?Math.PI:0);
   u.frontPlane.value.set(normal.x,normal.z,-center.dot(normal),0);
  }
  if(!score)return;
  plane.updateMatrixWorld();
  plane.getReflectionCamera(cam).layers.enable(walkerLayer);
  plane.onBeforeRender(renderer,scene,cam,g,mat,bucket);
  // Reflector maps its own local plane. The pane shader receives world
  // coordinates from both simple meshes and instanced floor-length windows.
  u.frontProject.value.copy(mat.uniforms.textureMatrix!.value).multiply(clip.copy(plane.matrixWorld).invert());
  u.frontView.value=plane.getRenderTarget().texture;
  u.frontPlane.value.w=gain;
 }
 return {view,dispose(){plane.dispose();g.dispose()}};
}
