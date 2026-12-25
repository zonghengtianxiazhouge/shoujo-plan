import {MathUtils,Quaternion,Vector3,type Bone,type Object3D} from 'three';

// A reversal, a tap on Shift or reaching a stair can interrupt an unfinished
// transition. Start again from the visible local pose, not a clip's first key.
// Always put the original keys back before the mixer runs on the next frame.
class Key {
 p=new Vector3();q=new Quaternion();s=new Vector3();
 take(b:Bone){this.p.copy(b.position);this.q.copy(b.quaternion);this.s.copy(b.scale);}
 put(b:Bone){b.position.copy(this.p);b.quaternion.copy(this.q);b.scale.copy(this.s);}
}
export class Gait {
 private joints:{bone:Bone,start:Key,raw:Key}[]=[];
 private t=1;
 private blended=false;
 constructor(root:Object3D){
  root.traverse(o=>{
   const bone=o as Bone;
   if(bone.isBone)this.joints.push({bone,start:new Key(),raw:new Key()});
  });
 }
 prepare(changed:boolean,reset:boolean){
  if(reset)this.t=1;
  else if(changed){
   this.t=0;
   for(const j of this.joints)j.start.take(j.bone);
  }
  if(this.blended)for(const j of this.joints)j.raw.put(j.bone);
 }
 apply(dt:number,walking:boolean){
  this.t=Math.min(this.t+dt/(walking?.151:.207),1);
  this.blended=this.t<1;
  if(!this.blended)return;
  const previous=1-MathUtils.smoothstep(this.t,0,1);
  for(const {bone,raw,start} of this.joints){
   raw.take(bone);
   bone.position.lerp(start.p,previous);bone.quaternion.slerp(start.q,previous);bone.scale.lerp(start.s,previous);
  }
 }
}
