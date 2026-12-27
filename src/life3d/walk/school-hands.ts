import {AnimationClip,AnimationMixer,Bone,Group,Mesh,Quaternion,SkinnedMesh,Vector3,
  type Object3D,type AnimationAction} from "three";
import {closeStride} from "../pivot-feet.ts";
import type {CastActor} from "../cast-actor.ts";
import type {Clips} from "../catalog.ts";
import type {Mio} from "../mio.ts";

// All four models have the same named arm and finger chains, but only the
// main GLB carries authored classroom and meal actions, mounts and props.
// Sample that armature without a second body. Keep each pupil's own skin,
// proportions, seat, expression, legs and wardrobe. Do not stretch a limb.
const work=/^(bench|gaze|scroll|music|call|(bread|cup|tray)_(walk|down)|eat|toast|read|flip|lesson|draw|write|drink_sit|buy|sip|talk_sit|listen_sit|choose|drink|pudding|drink_milk|cook|cook_prep|browse|sort|breathe)(?:__|$)/;
const upper=/^(spine|chest|neck|head|clavicle[LR]|upper_arm[LR]|forearm[LR]|hand[LR]|(thumb|index|middle|ring|little)\d+[LR])$/;
const clean=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,"");
// Each arm is solved synchronously. Only the final joint rotations escape;
// the sampled targets and intermediate rotations belong to this solve.
const position=new Vector3(),scale=new Vector3();
const current=new Quaternion(),parentRotation=new Quaternion(),swing=new Quaternion();
function world(b:Object3D,q=current){
 b.matrixWorld.decompose(position,q,scale);
 return q;
}
function orient(b:Object3D,q:Quaternion){
 b.quaternion.copy(world(b.parent!,parentRotation).invert().multiply(q));
}
const pivot=new Vector3(),before=new Vector3(),after=new Vector3();
function turn(a:Bone,b:Bone,goal:Vector3){
 pivot.setFromMatrixPosition(a.matrixWorld);
 before.setFromMatrixPosition(b.matrixWorld).sub(pivot).normalize();
 after.copy(goal).sub(pivot).normalize();
 orient(a,swing.setFromUnitVectors(before,after).multiply(world(a)));
}

const start=new Vector3(),wand=new Vector3(),end=new Vector3(),direction=new Vector3(),side=new Vector3();
function arm(a:Bone,b:Bone,c:Bone,elbow:Bone,wrist:Bone){
 wrist.updateWorldMatrix(true,false);
 c.updateWorldMatrix(true,false);
 start.setFromMatrixPosition(a.matrixWorld);
 wand.setFromMatrixPosition(b.matrixWorld);
 const u=start.distanceTo(wand),v=wand.distanceTo(end.setFromMatrixPosition(c.matrixWorld));
 end.setFromMatrixPosition(wrist.matrixWorld);
 direction.copy(end).sub(start);
 const length=Math.max(Math.abs(u-v)+.001,Math.min(u+v-.001,direction.length()));
 direction.normalize();
 const advance=(u*u+length*length-v*v)/(2*length);
 side.setFromMatrixPosition(elbow.matrixWorld).sub(start);
 side.addScaledVector(direction,-side.dot(direction)).normalize();
 const bend=start.addScaledVector(direction,advance).addScaledVector(side,Math.sqrt(Math.max(0,u*u-advance*advance)));
 turn(a,b,bend);
 // The first wrist sample already includes the moving seat and torso.
 // Rebuild just the changed suffix unless the rig has extra twist joints.
 const direct=b.parent===a&&c.parent===b;
 if(direct){
  a.updateWorldMatrix(false,false);
  b.updateWorldMatrix(false,false);
 }
 c.updateWorldMatrix(!direct,false);
 turn(b,c,end);
 c.parent!.updateWorldMatrix(!direct,false);
 orient(c,world(wrist));
}

// This private copy has no skin: only its props are ever drawn. The mixer
// still writes every sampled joint, and arm() updates both wrist chains
// explicitly. At projection time only propagate the active prop paths.
class GestureRig extends Group{
 readonly branches:Object3D[]=[];
 private path=new Set<Object3D>();
 select(props:Mesh[]){
  this.path.clear();
  const include=(node:Object3D)=>{
   if(node===this||this.path.has(node))return;
   include(node.parent!);
   this.path.add(node);
  };
  for(const prop of props)if(prop.visible)include(prop);
  for(const node of this.branches)node.visible=this.path.has(node);
 }
 override updateMatrixWorld(force?:boolean){
  if(!this.visible)return;
  this.updateWorldMatrix(false,false,force);
  for(const node of this.path)node.updateWorldMatrix(false,false,true);
 }
}

export class SchoolHands{
 readonly rig=new GestureRig();
 private props:Mesh[]=[];
 private tray:Mesh|undefined;
 private parts=new Set<string>();
 private joints:{bone:Bone;sample:Bone;home:Quaternion}[]=[];
 private arms:Parameters<typeof arm>[]=[];
 private source:Pick<Mio,"motionClip">;
 private mixer:AnimationMixer;
 private actions=new Map<string,AnimationAction>();
 private playing:AnimationAction|undefined;
 private active=false;
 constructor(subject:Pick<CastActor,"bones">,mio:Pick<Mio,"root"|"motionClip">){
  this.source=mio;
  // Only the copied gestures, prop mounts and their complete parent chains
  // can affect the image. Do not animate a duplicate hair or skirt rig.
  const source=mio.root.getObjectByName("hips")!.parent!.parent!;
  const needed=new Set<Object3D>();
  source.traverse(node=>{
   if(!(node instanceof Bone&&upper.test(node.name))&&
      !(node instanceof Mesh&&node.name.startsWith("prop_")))return;
   for(let p:Object3D|null=node;p&&!needed.has(p);p=p.parent){
    needed.add(p);
    if(p===source)break;
   }
  });
  const copy=(src:Object3D,parent:Object3D)=>{
   if(!needed.has(src)||src instanceof SkinnedMesh)return;
   if(src instanceof Mesh&&!src.name.startsWith("prop_"))return;
   const node=src.clone(false);
   parent.add(node);this.parts.add(node.name);
   if(node instanceof Mesh){node.visible=false;this.props.push(node);if(node.name==="prop_tray")this.tray=node;}
   else if(node.visible)this.rig.branches.push(node);
   if(node instanceof Bone&&upper.test(node.name)){
    const bone=subject.bones.get(clean(node.name));
    if(bone)this.joints.push({bone,sample:node,home:new Quaternion()});
   }
   for(const child of src.children)copy(child,node);
  };
  copy(source,this.rig);
  for(const side of ["L","R"]){
   const part=(name:string)=>subject.bones.get(clean(name+side))!;
   this.arms.push([part("upper_arm"),part("forearm"),part("hand"),
    this.rig.getObjectByName("forearm"+side) as Bone,this.rig.getObjectByName("hand"+side) as Bone]);
  }
  this.mixer=new AnimationMixer(this.rig);
 }
 restore(){
  if(this.active)for(const {bone,home} of this.joints)bone.quaternion.copy(home);
  this.active=false;this.rig.visible=false;
 }
 reset(){
  this.restore();
  this.rig.removeFromParent();
 }
 private take(original:AnimationClip){
  let action=this.actions.get(original.name);
  if(!action){
   const tracks=original.tracks.filter(k=>this.parts.has(k.name.split(".")[0]!));
   action=this.mixer.clipAction(new AnimationClip(original.name,original.duration,tracks));
   this.actions.set(original.name,action);
  }
  return action;
 }
 apply(parent:Object3D,clips:Clips,id:string,seconds:number,hotMeal=false,gather=0){
  if(!work.test(id))return;
  const def=clips[id],original=this.source.motionClip(id);
  if(!def||!original)return;
  if(!this.rig.parent)parent.add(this.rig);
  let changed=false;
  if(this.playing?.getClip().name!==id){
   this.playing?.stop();
   this.playing=this.take(original).reset().play();
   this.playing.paused=true;
   for(const prop of this.props)prop.visible=def.props.includes(prop.name);
   changed=true;
  }
  if(this.tray){
   const show=def.props.includes("prop_tray")||hotMeal&&def.props.includes("prop_bento");
   if(this.tray.visible!==show){this.tray.visible=show;changed=true;}
  }
  if(changed)this.rig.select(this.props);
  this.active=this.rig.visible=true;
  this.playing.time=seconds%original.duration;
  if(gather){
   const down=this.take(this.source.motionClip(id.replace(/_walk$/,"_down"))!);
   closeStride(this.playing,down.getClip(),gather);
  }else this.mixer.update(0);
  for(const {bone,sample,home} of this.joints){
   home.copy(bone.quaternion);
   bone.quaternion.copy(sample.quaternion);
  }
  if(!id.startsWith("breathe"))for(const bones of this.arms)arm(...bones);
 }
}
