import { seatLead,type Footwork } from "./walk/seat-track.ts";
import { Quaternion,Vector3,type AnimationAction,type AnimationClip,type Object3D } from "three";

// Sample a deterministic end to the stride, including after a camera change
// or a seek. The walk stays active; only borrow the other take's first key.
export function closeStride(action:AnimationAction,stand:AnimationClip,weight:number){
  const mixer=action.getMixer(),rest=mixer.clipAction(stand);
  rest.reset().setEffectiveWeight(weight).play();
  action.setEffectiveWeight(1-weight);
  mixer.update(0);
  rest.stop();
  action.setEffectiveWeight(1);
}

export type PivotCue=Readonly<{from:number;to:number;progress:number}>;
export type Limb={thigh:Object3D;shin:Object3D;ankle:Object3D;side:"L"|"R"};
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
export function placeAnkle(l:Limb,want:Vector3,rotation:Quaternion,yaw:number,pole?:Vector3) {
  const hip=position(l.thigh), knee=position(l.shin), ankle=position(l.ankle);
  const upper=hip.distanceTo(knee),lower=knee.distanceTo(ankle);
  const along=want.clone().sub(hip),distance=Math.min(upper+lower-.001,along.length());
  if(distance<.10||upper<.10||lower<.10)return;
  along.normalize();
  const forward=pole?.clone()??knee.sub(hip);forward.addScaledVector(along,-forward.dot(along));
  if(forward.lengthSq()<1e-6){
    forward.set(Math.sin(yaw),0,Math.cos(yaw));forward.addScaledVector(along,-forward.dot(along));
  }
  forward.normalize();
  const at=(upper*upper+distance*distance-lower*lower)/(2*distance);
  const bend=hip.clone().addScaledVector(along,at).addScaledVector(forward,Math.sqrt(Math.max(0,upper*upper-at*at)));
  const reach=hip.clone().addScaledVector(along,distance);
  aim(l.thigh,l.shin,bend);aim(l.shin,l.ankle,reach);setWorldRotation(l.ankle,rotation);
}

/** Planted turns and the short steps at a seat. Restore the sampled keys
 * before the next mixer update, including when paused or changing actors. */
export class PivotFeet {
  private limbs:Limb[]=[];
  private authored=new Map<Object3D,Quaternion>();
  private skirt:Object3D|undefined;
  private garment:{bone:Object3D;rest:Vector3;coat:boolean}[]=[];
  private fitted=false;
  private actor:Object3D;
  constructor(actor:Object3D){
    this.actor=actor;
    this.skirt=actor.getObjectByName('pivotskirt08');
    if(this.skirt){
      // Reuse the 08 control cage. No per-vertex simulation or per-frame
      // allocation for the pleats; they are inactive outside the short steps.
      const rib=actor.getObjectByName('pivotrib08')!;
      for(const bone of [...this.skirt.children,...rib.children]){
        this.garment.push({bone,rest:new Vector3(),coat:bone.parent===rib});
      }
    }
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
    if(this.fitted)for(const {bone,rest} of this.garment)bone.position.copy(rest);
    this.fitted=false;
  }
  // Recover the change in thigh slope in the 08 pleat cage (+Z up).
  // Only the side pushed out by the leg follows it; leave the waist pinned.
  private slope(l:Limb){
    const a=this.skirt!.worldToLocal(position(l.thigh));
    const b=this.skirt!.worldToLocal(position(l.shin)).sub(a);
    return b.divideScalar(Math.max(.14,-b.z));
  }
  private hem(left:Vector3,right:Vector3,step:number){
    this.fitted=true;
    // A normal stride only opens the hem. A high knee at the corner of
    // a chair also picks up the pleats just below the waistband.
    const high=ease((Math.max(-left.y,-right.y,left.x,-right.x)-.38)/.14);
    const edge=-.024+.031*high;
    for(const {bone,rest,coat} of this.garment){
      const p=bone.position;
      rest.copy(p);
      if(coat){
        const free=1-ease((p.z-.024)/.055),leg=p.x<0?right:left;
        const push=free*Math.min(.111+.151*step,Math.max(0,p.x*leg.x,p.y*leg.y)*3.55);
        p.x+=p.x*push;p.y+=p.y*push;
        continue;
      }
      if(p.z>edge)continue;
      const h=(.033+.023*high-p.z)*ease((edge-p.z)/(.023+.013*high)),side=Math.sign(p.x),dir=Math.sign(p.y);
      const along=side===1?left:right,other=side===1?right:left;
      const w=Math.min(1,Math.abs(p.x)/.075);
      p.x+=side*h*Math.max(0,along.x*side)*w;
      p.y+=dir*h*Math.max(0,dir*along.y,dir*other.y*(1-w))*Math.min(1,Math.abs(p.y)/.055);
    }
  }
  private swing(bone:Object3D,axis:Vector3,angle:number){
    if(!this.authored.has(bone))this.authored.set(bone,bone.quaternion.clone());
    setWorldRotation(bone,new Quaternion().setFromAxisAngle(axis,angle).multiply(orientation(bone)));
  }
  plant(feet:Footwork,yaw:number,clip='sit_down'){
    if(this.limbs.length!==2)return;
    const origin=position(this.actor),front=new Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const side=new Vector3(front.z,0,-front.x);
    let lower=feet.weight;
    const goals=this.limbs.map(limb=>{
      const mark=limb.side==="L"?feet.left:feet.right;
      const rotation=yawQuat(mark.turn);
      const target=position(limb.ankle).sub(origin).addScaledVector(front,-seatLead)
        .applyQuaternion(rotation).add(origin).addScaledVector(side,mark.x).addScaledVector(front,seatLead+mark.z);
      target.y+=mark.lift;
      const hip=position(limb.thigh),knee=position(limb.shin);
      const span=hip.distanceTo(knee)+knee.distanceTo(position(limb.ankle))-.002;
      const run=(target.x-hip.x)**2+(target.z-hip.z)**2;
      lower=Math.max(lower,hip.y-target.y-Math.sqrt(Math.max(0,span*span-run)));
      for(const bone of [limb.thigh,limb.shin,limb.ankle])this.authored.set(bone,bone.quaternion.clone());
      return {limb,target,slope:this.skirt&&this.slope(limb),rotation:rotation.multiply(orientation(limb.ankle))};
    });
    // Lower the hips rather than stretching a leg or lifting the support heel.
    this.actor.position.y-=lower;
    const pole=front.clone().applyAxisAngle(up,feet.turn);
    for(const {limb,target,rotation} of goals)placeAnkle(limb,target,rotation,yaw,pole);
    const open=[.155,.155];
    if(this.skirt){
      const delta=(i:number)=>this.slope(goals[i]!.limb).sub(goals[i]!.slope!);
      const left=delta(0),right=delta(1);
      this.hem(left,right,feet.move*(1-feet.settle));
      open[0]=.126+Math.max(0,left.x)*.20;
      open[1]=.126+Math.max(0,-right.x)*.20;
    }
    // Keep the table-side hand above the edge, then tuck the elbow back
    // before relaxing it. Don't swing a hand carrying a tray or a drink.
    if(!feet.move||clip==='tray_down'||clip==='bread_down')return;
    const bone=(k:string)=>this.actor.getObjectByName(k)!;
    if(clip!=='cup_down')this.swing(bone('spine'),up,feet.twist);
    for(const k of ['L','R']){
      if(clip==='cup_down'&&k==='R')continue;
      const arm=bone('upper_arm'+k),dir=k==='L'?1:-1;
      if(feet.tableSide===dir){
        this.swing(arm,front,.119*dir*feet.settle*feet.move);
        this.swing(arm,side,(-.19+1.123*feet.settle)*feet.move);
        this.swing(bone('forearm'+k),side,-1.52*feet.move);
      }else{
        this.swing(arm,front,dir*Math.min(.218,open[k==='L'?0:1]!)*feet.move);
        this.swing(arm,side,dir*.41*(feet.left.z-feet.right.z));
      }
    }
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
