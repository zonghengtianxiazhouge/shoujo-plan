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
// arm() refreshes each chain at the wrist before reading it. Querying
// every individual joint via getWorld* would rebuild its entire ancestry.
const point=(b:Object3D)=>new Vector3().setFromMatrixPosition(b.matrixWorld);
const position=new Vector3(),scale=new Vector3();
function world(b:Object3D){
 const q=new Quaternion();
 b.matrixWorld.decompose(position,q,scale);
 return q;
}
function orient(b:Object3D,q:Quaternion){
 b.quaternion.copy(world(b.parent!).invert().multiply(q));
}
function turn(a:Bone,b:Bone,goal:Vector3){
 const start=point(a),before=point(b).sub(start).normalize(),after=goal.clone().sub(start).normalize();
 orient(a,new Quaternion().setFromUnitVectors(before,after).multiply(world(a)));
}

function arm(a:Bone,b:Bone,c:Bone,elbow:Bone,wrist:Bone){
 wrist.updateWorldMatrix(true,false);
 c.updateWorldMatrix(true,false);
 const start=point(a),wand=point(b);
 const u=start.distanceTo(wand),v=wand.distanceTo(point(c));
 const end=point(wrist),direction=end.clone().sub(start);
 const length=Math.max(Math.abs(u-v)+.001,Math.min(u+v-.001,direction.length()));
 direction.normalize();
 const advance=(u*u+length*length-v*v)/(2*length);
 const side=point(elbow).sub(start);
 side.addScaledVector(direction,-side.dot(direction)).normalize();
 const bend=start.addScaledVector(direction,advance).addScaledVector(side,Math.sqrt(Math.max(0,u*u-advance*advance)));
 turn(a,b,bend);
 c.updateWorldMatrix(true,false);
 turn(b,c,end);
 c.parent!.updateWorldMatrix(true,false);
 orient(c,world(wrist));
}

export class SchoolHands{
 readonly rig=new Group();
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
  if(this.playing?.getClip().name!==id){
   this.playing?.stop();
   this.playing=this.take(original).reset().play();
   this.playing.paused=true;
   for(const prop of this.props)prop.visible=def.props.includes(prop.name);
  }
  if(this.tray)this.tray.visible=def.props.includes("prop_tray")||hotMeal&&def.props.includes("prop_bento");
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
  // Only a successfully sampled gesture replaces the body clip's clock.
  return this.playing.time;
 }
}
