import * as T from "three";
import {weekdayClasses,fieldPeriod} from "../../content/town/cast.ts";
import {places} from "../../content/town/map.ts";
import {inInterval} from "../../life/places.ts";
import {schoolRoutes,type Pupil} from "./school-route.ts";
import {dressWalker,tailoring} from "./stroll-pose.ts";
import type {Plan,Point,TownPath} from "./path.ts";

export type SchoolTime='class'|'lunch'|'empty';
// Decorative students do not enter the roster. In an observed classroom
// the current action, not a guess about an optional PE notice, has priority.
// An independent visit uses a normal school day unless opened from a save.
export function bell(weekday:number,hour:number,rain:boolean,observedStudy?:boolean):SchoolTime{
 const minutes=hour*60;
 const period=weekdayClasses.find(p=>p.days.includes(weekday)&&minutes>=p.start&&minutes<p.start+p.window);
 if(period){
  const pe=fieldPeriod;
  const field=!rain&&pe.days.includes(weekday)&&minutes>=pe.start&&minutes<pe.start+pe.window;
  return (observedStudy??!field)?'class':'empty';
 }
 if(weekday!==0&&weekday!==6&&inInterval(hour*36e5,places.canteen!.opens))return 'lunch';
 return 'empty';
}

const smooth=T.MathUtils.smoothstep;
function schoolUniform(shape:T.BufferGeometry){
 if(shape.hasAttribute('skinWeight'))return;
 const tags=shape.getAttribute('_surface'),p=shape.getAttribute('position');
 // Only four joints. Keep the fractional weights at full precision.
 const indices=new Uint8Array(p.count*4),weights=new Float32Array(p.count*4);
 for(let i=0;i<p.count;i++){
  const tag=tags.getX(i),k=i*4,z=p.getZ(i);
  // Fixed desk, chair and tray. Rotate only the face, lids, and the writing
  // forearm. Fade the deformation into the sleeve over the bent elbow.
  indices[k]=tag===41?1:tag===42?2:tag===43?3:0;
  weights[k]=tag===43?smooth(z,.183,.318):1;
  weights[k+1]=1-weights[k]!;
 }
 shape.setAttribute('skinIndex',new T.BufferAttribute(indices,4));
 shape.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
}

// The lamp, main view and reflections can all ask for the same four-bone
// texture. Three dirties it on every update(), even with no matrix change.
// Only pose() animates these joints. Also track world placement separately.
class SeatRig extends T.Skeleton{
 private origin=new T.Matrix4();
 dirty=true;
 override update(){
  const seat=this.bones[0]!.matrixWorld;
  if(!this.dirty&&this.origin.equals(seat))return;
  super.update();
  this.origin.copy(seat);
  this.dirty=false;
 }
}

function poseStudent(shape:T.BufferGeometry,material:T.Material,mark:Plan['schoolSeats'][number],seed:number){
 const [name,x,y,z,yaw]=mark;

 schoolUniform(shape);
 const mesh=new T.SkinnedMesh(shape,material);
 mesh.name=name;
 mesh.castShadow=mesh.receiveShadow=true;
 mesh.layers.enable(2);
 const bones:T.Bone[]=[];
 function joint(parent:T.Object3D,x:number,y:number,z:number){
  const bone=new T.Bone();bone.position.set(x,y,z);
  parent.add(bone);bones.push(bone);return bone;
 }
 const seat=joint(mesh,0,0,0);
 const neck=joint(seat,0,.642,.082);
 const blink=joint(neck,0,.035,.099);
 const arm=joint(seat,-.197,.326,.229);
 const rig=new SeatRig(bones);
 mesh.bind(rig);
 mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.185,.186),.957);
 mesh.position.set(x,y,z);mesh.rotation.y=yaw;
 const phase=seed*13.651;
 const speed=.811+.339*Math.abs(Math.sin(seed*4.318));
 let posedAt=NaN,eating=false;
 function pose(time:number,lunch:boolean){
  if(time===posedAt&&lunch===eating)return;
  posedAt=time;eating=lunch;
  rig.dirty=true;
  const t=(time+phase)*speed;
  blink.scale.y=1-.95*(1-smooth(Math.abs(t%3.723-1.904),.017,.091));
  const turn=Math.sin(.611*t);
  if(lunch){
   neck.rotation.set(.152+.162*turn+.045*Math.sin(2.49*t),.213*Math.sin(.746*t),.078*Math.sin(.832*t));
   arm.rotation.y=.079*Math.sin(1.72*t);
   arm.rotation.x=-.162*(1+Math.sin(1.286*t+.194));
  }else{
   const writing=smooth(Math.sin(.637*t),-.79,-.24);
   neck.rotation.set(.053+.434*writing+.027*Math.sin(2.07*t),.12*turn+.082*Math.cos(.953*t),.053*Math.sin(.873*t));
   // Pencil tip stays on the page during the stroke. Lift it briefly
   // while looking up, then return to the same notebook.
   arm.rotation.y=(.019*Math.sin(t*12.681)+.107*Math.sin(2.57*t))*writing;
   arm.rotation.x=-.12*(1-writing);
  }
 }
 return {mesh,pose};
}

// One animated pair of meshes per ordinary pupil. Only the seated OR the
// walking mesh may be visible. Mapping a schedule to the meshes never calls
// the simulation, and pausing freezes even a partial stride.
export function classmates(scene:T.Scene,nav:TownPath,shapes:Map<string,T.BufferGeometry>,material:T.Material,
 surface:(x:number,z:number,y:number)=>number){
 const {plan}=nav,marks=plan.schoolSeats;
 const {sample}=schoolRoutes(plan);
 for(let i=0;i<8;i++){
  for(const kind of ['packed','pupil','diner'])schoolUniform(shapes.get(kind+i)!);
  tailoring(shapes.get('tray'+i)!);
 }
 const pupils=marks.slice(0,60).map((mark,i)=>{
  const look=mark[0].slice(5);
  const seat=poseStudent(shapes.get(mark[0])!,material,mark,i+1);
  const walk=dressWalker(shapes.get('hall'+look)!,material,.925+(i*7%9)*.0091,i*.137);
  walk.mesh.layers.enable(2);
  walk.mesh.visible=seat.mesh.visible=false;
  scene.add(seat.mesh,walk.mesh);
  return {seat,walk};
 });
 const people:Point[]=[],passers:Point[]=[];
 function clear(x:number,y:number,z:number){
  return people.every(([u,v,w])=>Math.abs(v-y)>1.6||(x-u)**2+(z-w)**2>.607**2);
 }
 function place(s:Pupil){
  const [x,y,z]=s.point,c=Math.cos(s.yaw),a=Math.sin(s.yaw);
  // Keep left on the long corridor, single file at the doorway. If
  // someone is standing there, first try to yield on the same floor.
  const wide=z> -86.71&&z< -85.16&&x>21&&x<80;
  const lane=wide?.362:0;
  for(const delta of [lane,0,.694,-.694,.974,-.974]){
   const X=x+delta*c,Z=z-delta*a;
   if(!clear(X,y,Z))continue;
   const Y=nav.elevation(X,Z,y,.239);
   if(Number.isFinite(Y))return [X,surface(X,Z,Y),Z] as Point;
  }
 }
 function update(point:Point,time:number,dt:number,day:number,hour:number,rain:boolean,period:SchoolTime,
   others:readonly T.Object3D[],cut:boolean){
  const [x,y,z]=point,minute=hour*60;
  const around=x> -15&&x<166&&z> -155&&z< -1;
  people.length=passers.length=0;people.push(point);
  for(const o of others)if(o.visible)people.push(o.position.toArray());
  for(let i=0;i<pupils.length;i++){
   const {seat,walk}=pupils[i]!;
   const last=walk.mesh.visible;
   walk.mesh.visible=seat.mesh.visible=false;
   if(!around)continue;
   const pe=period==='class'&&minute>=fieldPeriod.start&&minute<fieldPeriod.start+fieldPeriod.window;
   const state=sample(i,day,minute,rain,pe);
   if(!state)continue;
   const [u,v,w]=state.point;
   if(Math.abs(y-v)>3.35)continue;
   const distance=(x-u)**2+(z-w)**2;
   if(state.seat>=0){
    if(distance>23**2||distance<.28&&Math.abs(y-v)<1.4)continue;
    const name=state.kind+state.look;
    const mesh=seat.mesh;
    mesh.geometry=shapes.get(name)!;mesh.name=name;mesh.visible=true;
    mesh.position.set(u,v,w);
    if(mesh.rotation.y!==state.yaw)mesh.rotation.y=state.yaw;
    seat.pose(time,state.kind!=='pupil');
    continue;
   }
   if(distance>38**2)continue;
   const p=place(state);
   if(!p)continue;
   const name=state.kind+state.look;
   const mesh=walk.mesh,hard=cut||!last||mesh.name!==name;
   const step=hard?0:Math.min(3.28*dt,Math.hypot(mesh.position.x-p[0],mesh.position.z-p[2]));
   mesh.geometry=shapes.get(name)!;mesh.name=name;mesh.visible=true;
   mesh.position.fromArray(p);mesh.rotation.y=state.yaw;
   const gaze=distance<5.16?Math.sin(Math.atan2(x-u,z-w)-state.yaw)*.232:.113*Math.sin(time*.881+i);
   walk.pose(time,dt,step,state.moving?1:0,gaze,hard);
   people.push(p);passers.push(p);
  }
  return passers;
 }
 function visibleFrom(eye:T.Vector3){
  for(const {walk} of pupils){
   const m=walk.mesh;
   if(m.visible&&Math.hypot(m.position.x-eye.x,m.position.z-eye.z)<.414&&Math.abs(m.position.y+1.17-eye.y)<1.17)m.visible=false;
  }
 }
 return {update,visibleFrom};
}
