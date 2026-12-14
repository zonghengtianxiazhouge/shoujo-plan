import { Quaternion,Vector3,type Object3D } from "three";

export type PivotCue=Readonly<{from:number;to:number;progress:number}>;
type Limb={thigh:Object3D;shin:Object3D;ankle:Object3D;side:"L"|"R"};
const up=new Vector3(0,1,0);
const sat=(x:number)=>Math.min(1,Math.max(0,x));
const ease=(x:number)=>{x=sat(x);return x*x*(3-2*x);};
const yawQuat=(yaw:number)=>new Quaternion().setFromAxisAngle(up,yaw);
const position=(o:Object3D)=>o.getWorldPosition(new Vector3());
const orientation=(o:Object3D)=>o.getWorldQuaternion(new Quaternion());

function setWorldRotation(b:Object3D,q:Quaternion) {
  const parent=b.parent?orientation(b.parent).invert():new Quaternion();
  b.quaternion.copy(parent.multiply(q));b.updateWorldMatrix(false,true);
}
function aim(b:Object3D,child:Object3D,want:Vector3) {
  const at=position(b), a=position(child).sub(at).normalize(), d=want.clone().sub(at).normalize();
  const q=new Quaternion().setFromUnitVectors(a,d).multiply(orientation(b));
  setWorldRotation(b,q);
}
function placeAnkle(l:Limb,want:Vector3,rotation:Quaternion,yaw:number) {
  const hip=position(l.thigh), knee=position(l.shin), ankle=position(l.ankle);
  const upper=hip.distanceTo(knee),lower=knee.distanceTo(ankle);
  const along=want.clone().sub(hip),distance=Math.min(upper+lower-.001,along.length());
  if(distance<.10||upper<.10||lower<.10)return;
  along.normalize();
  const forward=knee.sub(hip);forward.addScaledVector(along,-forward.dot(along));
  if(forward.lengthSq()<1e-6){
    forward.set(Math.sin(yaw),0,Math.cos(yaw));forward.addScaledVector(along,-forward.dot(along));
  }
  forward.normalize();
  const at=(upper*upper+distance*distance-lower*lower)/(2*distance);
  const bend=hip.clone().addScaledVector(along,at).addScaledVector(forward,Math.sqrt(Math.max(0,upper*upper-at*at)));
  const reach=hip.clone().addScaledVector(along,distance);
  aim(l.thigh,l.shin,bend);aim(l.shin,l.ankle,reach);setWorldRotation(l.ankle,rotation);
}

/** One apartment transition only. Anchor one shoe while the other takes
 * a tiny step, then swap support. This layers on the existing standing pose
 * without new assets, root translation, or altering the original walk clip. */
export class PivotFeet {
  private limbs:Limb[]=[];
  private authored=new Map<Object3D,Quaternion>();
  private actor:Object3D;
  constructor(actor:Object3D){
    this.actor=actor;
    for(const side of ["L","R"] as const) {
      const get=(name:string)=>actor.getObjectByName(name+side)??actor.getObjectByName(name+"."+side);
      const thigh=get("thigh"),shin=get("shin"),ankle=get("foot");
      if(thigh&&shin&&ankle)this.limbs.push({thigh,shin,ankle,side});
    }
  }
  restore(){
    // The mixer may skip reapplying identical breathe keys. Never use the
    // previous frame's corrective layer as today's new neutral pose.
    for(const [bone,q] of this.authored)bone.quaternion.copy(q);
    this.authored.clear();
  }
  step(cue:PivotCue,bodyYaw:number){
    const angle=cue.to-cue.from;
    if(Math.abs(angle)<.78||cue.progress<=0||cue.progress>=1||this.limbs.length!==2)return;
    const count=Math.abs(angle)>1.80?4:2;
    const progress=cue.progress*count, current=Math.min(count-1,Math.floor(progress)), fraction=progress-current;
    const lead=angle>0?"L":"R";
    const marks=count===4?[.38,.66,1,1]:[1,1];
    const root=position(this.actor);
    for(const limb of this.limbs)for(const bone of [limb.thigh,limb.shin,limb.ankle])
      this.authored.set(bone,bone.quaternion.clone());
    for(const limb of this.limbs){
      let turn=0, lift=0;
      for(let i=0;i<=current;i++){
        if((i%2===0)!==(limb.side===lead))continue;
        if(i<current){turn=marks[i]!;continue;}
        turn+=(marks[i]!-turn)*ease(fraction);
        lift=Math.min(.032,.011+.022*Math.abs(angle)*(marks[i]!-((i>=2)?marks[i-2]!:0)))*Math.sin(Math.PI*fraction)**1.3;
      }
      const delta=cue.from+angle*turn-bodyYaw, adjust=yawQuat(delta);
      const want=position(limb.ankle).sub(root).applyQuaternion(adjust).add(root);
      want.y+=lift;
      const pose=adjust.multiply(orientation(limb.ankle));
      placeAnkle(limb,want,pose,bodyYaw);
    }
  }
}
