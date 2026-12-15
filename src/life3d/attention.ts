import { Quaternion,Vector3,type Object3D } from "three";

const up=new Vector3(0,1,0);

/** Turn over the authored pose, in world yaw despite the local bone axes.
 * Always undo our addition before the mixer runs, including paused frames. */
export class Attention {
  private joints:{bone:Object3D;pose:Quaternion;weight:number}[];
  private turn=new Quaternion();
  private rotation=new Quaternion();
  private axis=new Vector3();
  constructor(root:Object3D){
    this.joints=["neck","head"].map((name,i)=>{
      const bone=root.getObjectByName(name)!;
      return {bone,pose:bone.quaternion.clone(),weight:i?.52:.48};
    });
  }
  restore(){
    for(const {bone,pose} of this.joints)bone.quaternion.copy(pose);
  }
  look(yaw:number,pitch=0){
    for(const {bone,pose,weight} of this.joints){
      pose.copy(bone.quaternion);
      if(Math.abs(yaw)>.001){
        bone.parent!.getWorldQuaternion(this.rotation);
        this.axis.copy(up).applyQuaternion(this.rotation.invert());
        bone.quaternion.premultiply(this.turn.setFromAxisAngle(this.axis,weight*yaw));
      }
      if(pitch)bone.rotateX(weight*pitch);
    }
  }
}
