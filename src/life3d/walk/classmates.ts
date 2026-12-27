import * as T from "three";
import {weekdayClasses,fieldPeriod} from "../../content/town/cast.ts";
import {places} from "../../content/town/map.ts";
import {inInterval} from "../../life/places.ts";
import {omitJointDraws} from "../cast-views.ts";
import {schoolRoutes,type Pupil} from "./school-route.ts";
import {shadowCover} from "./shadow-cover.ts";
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
const neckAt=new T.Vector3(0,.642,.082),lidsAt=new T.Vector3(0,.035,.099);
const armAt=new T.Vector3(-.197,.326,.229);
const envelopes=new WeakMap<T.BufferGeometry,T.Box3>();
function schoolUniform(shape:T.BufferGeometry,look:number){
 if(shape.hasAttribute('skinWeight'))return;
 const tags=shape.getAttribute('_surface'),p=shape.getAttribute('position');
 // Each look keeps four consecutive joints, even when changing to a tray.
 const first=look*4;
 const indices=new Uint8Array(p.count*4).fill(first),weights=new Float32Array(p.count*4);
 const box=new T.Box3(),point=new T.Vector3();
 let head=0,arm=0,regular=true;
 for(let i=0;i<p.count;i++){
  const tag=tags.getX(i),k=i*4,z=p.getZ(i);
  // Fixed desk, chair and tray. Rotate only the face, lids, and the writing
  // forearm. Fade the deformation into the sleeve over the bent elbow.
  indices[k]=first+(tag===41?1:tag===42?2:tag===43?3:0);
  weights[k]=tag===43?smooth(z,.183,.318):1;
  weights[k+1]=1-weights[k]!;
  // All rotations stay inside a sphere about their joint. A partly
  // weighted sleeve is between two points in that same sphere.
  point.fromBufferAttribute(p,i);
  if(tag===41||tag===42){
   head=Math.max(head,point.distanceToSquared(neckAt));
   // The lid slides along Y between its rest position and its pivot.
   if(tag===42)head=Math.max(head,point.setY(neckAt.y+lidsAt.y).distanceToSquared(neckAt));
  }else if(tag===43)arm=Math.max(arm,point.distanceToSquared(armAt));
  else if(tag>=40&&tag<=50)box.expandByPoint(point);
  else regular=false;
 }
 if(regular){
  box.union(new T.Sphere(neckAt,Math.sqrt(head)).getBoundingBox(new T.Box3()));
  box.union(new T.Sphere(armAt,Math.sqrt(arm)).getBoundingBox(new T.Box3()));
  envelopes.set(shape,box.expandByScalar(.005));
 }
 shape.setAttribute('skinIndex',new T.BufferAttribute(indices,4));
 shape.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
}

// Several independent pupils share a bone texture. Lamp shadows and the
// main view can both sample it without uploading the same pose twice.
type Seat=ReturnType<typeof poseStudent>;
class SeatRig extends T.Skeleton{
 private seats:Seat[];
 private offset=new T.Matrix4();
 constructor(row:Seat[]){
  const unused=new T.Bone();
  super(Array.from({length:row.length*4},(_,i)=>row[Math.floor(i/4)]?.bones[i%4]??unused));
  this.seats=row.filter(Boolean);
 }
 override update(){
  let changed=false;
  for(const seat of this.seats){
   const world=seat.bones[0]!.matrixWorld;
   if(!seat.dirty&&seat.origin.equals(world))continue;
   // Same offsets as Skeleton.update, only for the changed slots.
   for(let i=seat.first;i<seat.first+4;i++)
    this.offset.multiplyMatrices(this.bones[i]!.matrixWorld,this.boneInverses[i]!).toArray(this.boneMatrices!,16*i);
   seat.origin.copy(world);
   seat.dirty=false;
   changed=true;
  }
  if(changed&&this.boneTexture)this.boneTexture.needsUpdate=true;
 }
}

function poseStudent(shape:T.BufferGeometry,material:T.Material,mark:Plan['schoolSeats'][number],seed:number){
 const [name,x,y,z,yaw]=mark;

 const mesh=new T.SkinnedMesh(shape,material);
 mesh.name=name;
 mesh.castShadow=mesh.receiveShadow=true;
 mesh.layers.enable(2);
 const bones:T.Bone[]=[];
 function joint(parent:T.Object3D,at:T.Vector3){
  const bone=new T.Bone();bone.position.copy(at);
  parent.add(bone);bones.push(bone);return bone;
 }
 const seat=joint(mesh,new T.Vector3());
 const neck=joint(seat,neckAt);
 const blink=joint(neck,lidsAt);
 const arm=joint(seat,armAt);
 // Capture rest matrices in mesh space before moving to the actual seat.
 // The shared palette reads them before the first scene update.
 mesh.updateMatrixWorld(true);
 // The seat is fixed. Compose only the local transforms changed by a move
 // or a pose; Three still propagates each joint and any parent movement.
 mesh.matrixAutoUpdate=false;
 for(const joint of bones)joint.matrixAutoUpdate=false;
 mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.185,.186),.957);
 const world=new T.Box3(),placement=new T.Matrix4();
 let current:T.BufferGeometry|undefined;
 mesh.intersectsFrustum=view=>{
  // Retain the original sphere as the broad test for every camera.
  if(!view.intersectsObject(mesh))return false;
  if(current!==mesh.geometry||!placement.equals(mesh.matrixWorld)){
   const local=envelopes.get(mesh.geometry);
   if(!local)return true;
   current=mesh.geometry;
   placement.copy(mesh.matrixWorld);
   world.copy(local).applyMatrix4(placement);
  }
  return view.intersectsBox(world)&&!shadowCover(view)?.hides(world);
 };
 mesh.position.set(x,y,z);mesh.rotation.y=yaw;mesh.updateMatrix();
 const phase=seed*13.651;
 const speed=.811+.339*Math.abs(Math.sin(seed*4.318));
 let posedAt=NaN,eating=false;
 const student={mesh,pose,bones,first:Number(name.slice(5))*4,origin:new T.Matrix4(),dirty:true,
  depth:undefined as T.SkinnedMesh|undefined};
 function pose(time:number,lunch:boolean){
  if(time===posedAt&&lunch===eating)return;
  posedAt=time;eating=lunch;
  student.dirty=true;
  const t=(time+phase)*speed;
  const opening=1-.95*(1-smooth(Math.abs(t%3.723-1.904),.017,.091));
  if(blink.scale.y!==opening){blink.scale.y=opening;blink.updateMatrix();}
  const turn=Math.sin(.611*t);
  if(lunch){
   neck.rotation.set(.152+.162*turn+.045*Math.sin(2.49*t),.213*Math.sin(.746*t),.078*Math.sin(.832*t));
   arm.rotation.set(-.162*(1+Math.sin(1.286*t+.194)),.079*Math.sin(1.72*t),0);
  }else{
   const writing=smooth(Math.sin(.637*t),-.79,-.24);
   neck.rotation.set(.053+.434*writing+.027*Math.sin(2.07*t),.12*turn+.082*Math.cos(.953*t),.053*Math.sin(.873*t));
   // Pencil tip stays on the page during the stroke. Lift it briefly
   // while looking up, then return to the same notebook.
   arm.rotation.set(-.12*(1-writing),(.019*Math.sin(t*12.681)+.107*Math.sin(2.57*t))*writing,0);
  }
  neck.updateMatrix();arm.updateMatrix();
 }
 return student;
}

// Each of the eight looks has a fixed address. A second occurrence goes
// in the next palette. Geometry, culling and draw order remain per pupil.
function bindSeats(seats:Seat[]){
 const palettes:Seat[][]=[];
 for(const seat of seats){
  const look=seat.first/4;
  let row=palettes.find(r=>!r[look]);
  if(!row)palettes.push(row=[]);
  row[look]=seat;
 }
 const bind=new T.Matrix4();
 for(const row of palettes){
  const rig=new SeatRig(row);
  for(const seat of row)seat?.mesh.bind(rig,bind);
 }
}

// One animated pair of meshes per ordinary pupil. Only the seated OR the
// walking mesh may be visible. Mapping a schedule to the meshes never calls
// the simulation, and pausing freezes even a partial stride.
export function classmates(scene:T.Scene,nav:TownPath,shapes:Map<string,T.BufferGeometry>,material:T.Material,
 surface:(x:number,z:number,y:number)=>number){
 const {plan}=nav,marks=plan.schoolSeats;
 const {sample}=schoolRoutes(plan);
 for(let i=0;i<8;i++){
  for(const kind of ['packed','pupil','diner'])schoolUniform(shapes.get(kind+i)!,i);
  tailoring(shapes.get('tray'+i)!);
 }
 const pupils=marks.slice(0,60).map((mark,i)=>{
  const look=mark[0].slice(5);
  const names={pupil:mark[0],packed:'packed'+look,diner:'diner'+look,hall:'hall'+look,tray:'tray'+look};
  const seat=poseStudent(shapes.get(mark[0])!,material,mark,i+1);
  const walk=dressWalker(shapes.get(names.hall)!,material,.925+(i*7%9)*.0091,i*.137);
  walk.mesh.layers.enable(2);
  walk.mesh.visible=seat.mesh.visible=false;
  scene.add(seat.mesh,walk.mesh);
  return {seat,walk,names};
 });
 bindSeats(pupils.map(p=>p.seat));
 // Write only the posed silhouettes, before lighting the desks and pupils
 // behind them. The child inherits visibility and the seat transform;
 // no second animation, skeleton, lamp or solar caster is created.
 function addDepth(depth:T.MeshBasicMaterial){
  for(const {seat} of pupils){
   const mesh=seat.mesh,mask=mesh.clone(false);
   mask.name="seatDepth";
   mask.material=depth;
   mask.layers.set(0);
   mask.castShadow=mask.receiveShadow=false;
   mask.matrix.identity();
   mask.renderOrder=-1;
   mask.visible=true;
   mask.intersectsFrustum=mesh.intersectsFrustum;
   mesh.add(mask);
   seat.depth=mask;
  }
 }
 const branches=pupils.flatMap(({seat,walk})=>[omitJointDraws(seat.mesh),omitJointDraws(walk.mesh)]);
 function releaseBranches(){
  for(const restore of branches)restore();
  material.removeEventListener("dispose",releaseBranches);
 }
 material.addEventListener("dispose",releaseBranches);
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
  const pe=period==='class'&&minute>=fieldPeriod.start&&minute<fieldPeriod.start+fieldPeriod.window;
  people.length=passers.length=0;people.push(point);
  for(const o of others)if(o.visible)people.push(o.position.toArray());
  for(let i=0;i<pupils.length;i++){
   const {seat,walk,names}=pupils[i]!;
   const last=walk.mesh.visible;
   walk.mesh.visible=seat.mesh.visible=false;
   if(!around)continue;
   const state=sample(i,day,minute,rain,pe);
   if(!state)continue;
   const u=state.point[0],v=state.point[1],w=state.point[2];
   if(Math.abs(y-v)>3.35)continue;
   const distance=(x-u)**2+(z-w)**2;
   const name=names[state.kind];
   if(state.seat>=0){
    if(distance>23**2||distance<.28&&Math.abs(y-v)<1.4)continue;
    const mesh=seat.mesh;
    mesh.geometry=shapes.get(name)!;mesh.name=name;mesh.visible=true;
    if(seat.depth)seat.depth.geometry=mesh.geometry;
    if(mesh.position.x!==u||mesh.position.y!==v||mesh.position.z!==w||mesh.rotation.y!==state.yaw){
     mesh.position.set(u,v,w);
     if(mesh.rotation.y!==state.yaw)mesh.rotation.y=state.yaw;
     mesh.updateMatrix();
    }
    seat.pose(time,state.kind!=='pupil');
    continue;
   }
   if(distance>38**2)continue;
   const p=place(state);
   if(!p)continue;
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
 return {update,visibleFrom,addDepth};
}
