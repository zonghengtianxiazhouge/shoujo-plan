import * as T from "three";
import {shift} from "./geography.ts";
import type {Plan} from "./path.ts";
import type {Traffic} from "./traffic.ts";

// Three culls and sorts each panel again for the eye, mirrors and sun.
// A whole-batch sphere would be stale as soon as the first panel moved.
function batch(parent:T.Object3D,name:string,g:T.BufferGeometry,m:T.Material,count:number){
 const mesh=new T.BatchedMesh(count,g.getAttribute("position").count,g.index!.count,m);
 mesh.name=name;mesh.frustumCulled=false;
 mesh.receiveShadow=mesh.castShadow=true;mesh.layers.enable(2);
 const id=mesh.addGeometry(g);
 for(let i=0;i<count;i++)mesh.addInstance(id);
 parent.add(mesh);
 return mesh;
}

export function slidingDoors(coaches:readonly [T.Group,T.Group],parts:Plan["consist"],shape:T.BufferGeometry,walls:T.Material){
 // Keep glass in its original transparent list. The two coaches follow
 // different chords, so each door matrix stays local to its own coach.
 const rest=parts.filter(([name])=>name!=="saloonDoor");
 const panels=coaches.flatMap((coach,side)=>{
  const rows=parts.filter(([name,x])=>name==="saloonDoor"&&(x<0?0:1)===side);
  if(!rows.length)return [];
  const mesh=batch(coach,"saloonDoor",shape,walls,rows.length);
  return rows.map(([,x,y,z,yaw,travel],id)=>({mesh,id,x,y,z,yaw,travel}));
 });
 const pivot=new T.Object3D();
 let last=NaN;
 function move(amount:number){
  if(amount===last)return;
  for(const {mesh,id,x,y,z,yaw,travel} of panels){
   pivot.position.set(x+amount*travel,y,z);pivot.rotation.y=yaw;pivot.updateMatrix();
   mesh.setMatrixAt(id,pivot.matrix);
  }
  last=amount;
 }
 move(0);
 return {rest,move};
}

export function crossingArms(scene:T.Scene,stops:Plan["railStops"],bar:T.BufferGeometry,bulb:T.BufferGeometry,walls:T.Material){
 if(!stops.length)return ()=>{};
 const count=stops.length*2;
 const regular=batch(scene,"barrier",bar,walls,count);
 const mirrored=batch(scene,"barrier",bar,walls,count);
 // The opposite boom has negative determinant. Reflect the batch, never
 // the instance, so front faces and shadow winding remain correct.
 mirrored.scale.y=-1;
 const lights=batch(scene,"blinker",bulb,new T.MeshLambertMaterial({emissive:0xff310a}),count*2);
 lights.castShadow=false;
 const pivot=new T.Object3D();
 const parts=stops.flatMap(([,X,Z,A],j)=>[-1,1].flatMap((s,k)=>[-1,1].map(q=>{
  const [x,z]=shift([X,Z,A],5.31*q,3.756*s);
  const [bx,bz]=shift([X,Z,A],5.306*q,4.021*s);
  return {x,z,A,bx,bz,j,id:j*2+k,q,yaw:A+(s>0?0:Math.PI),last:NaN};
 })));
 let previous=NaN;
 return ({arms,signals}:Pick<Traffic,"arms"|"signals">,time:number)=>{
  const flash=Math.sin(time*9)>0?.196:-.196;
  let any=false;
  for(let i=0;i<parts.length;i++){
   const p=parts[i]!,f=arms[p.j]!;
   if(p.last!==f){
    const angle=(1-f)*1.51,flip=p.q>0;
    // Sy * T(x,-y,z) * Ry(a) * Rz(-b) = T(x,y,z) * Ry(a) * Rz(b) * Sy.
    pivot.position.set(p.x,flip?-.935:.935,p.z);
    pivot.rotation.set(0,p.A,flip?angle-Math.PI:angle);pivot.updateMatrix();
    (flip?mirrored:regular).setMatrixAt(p.id,pivot.matrix);
    p.last=f;
   }
   const lit=signals[p.j]??false;
   lights.setVisibleAt(i,lit);any||=lit;
   if(previous!==flash){
    pivot.position.set(p.bx+Math.cos(p.A)*flash,2.39,p.bz-Math.sin(p.A)*flash);
    pivot.rotation.set(0,p.yaw,0);pivot.updateMatrix();
    lights.setMatrixAt(i,pivot.matrix);
   }
  }
  lights.visible=any;previous=flash;
 };
}
