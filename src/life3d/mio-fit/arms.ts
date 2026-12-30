import {Matrix4,Quaternion,Vector3,type Bone,type Object3D,type Skeleton} from "three";
import {axes,sampleLap,type Outfit} from "./lap.ts";

export type {Outfit};

const v=()=>new Vector3(),q=()=>new Quaternion();
const shoulder=[["upper_arm.cap.in",.25],["arc.upper_arm",.5],["upper_arm.cap.out",.75],["upper_arm",1]] as const;
const forearm=[["forearm.sleeve.in",.25],["arc.forearm",.5],["forearm.sleeve.out",.75],
  ["forearm",1],["forearm.press",.5]] as const;
const wrist=[["arc.carpus.in",.25],["arc.hand",.5],["arc.carpus.out",.75],["hand",1]] as const;
type Chain=readonly (readonly [string,number])[];

function smooth(x:number,a:number,b:number){
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}
function ramp(x:number,w:number){return x<=0?0:x<w?x*x/(2*w):x-w/2;}

// Correct after world matrices settle and restore before the next mixer
// sample. A seated reach can rotate the same joint in two different layers;
// unwind in reverse order, even when the actor is paused or being changed.
export function fitArms(rig:Skeleton){
  const byName=new Map(rig.bones.map(b=>[b.name.replaceAll(".",""),b]));
  const moved:{bone:Bone;saved:Quaternion}[]=[];
  function get(label:string){
    const bone=byName.get(label.replaceAll(".",""));
    if(!bone)throw Error("澪缺少手臂关节 "+label);
    return bone;
  }
  function inverse(bone:Bone){return rig.boneInverses[rig.bones.indexOf(bone)]!;}
  function control(label:string){
    const bone=get(label),entry={bone,saved:q()};
    if(!bone.parent)throw Error("澪的手臂关节没有父节点 "+label);
    return {bone,parent:bone.parent,save(){
      entry.saved.copy(bone.quaternion);moved.push(entry);
    }};
  }
  const joints={get,inverse,control};
  const turn=pageTurn(joints),reach=cardigan(joints),rest=onLap(joints);
  function restore(){
    while(moved.length){
      const {bone,saved}=moved.pop()!;
      bone.quaternion.copy(saved);
    }
  }
  function apply(mode:Outfit,clip:string,seconds:number){
    if(moved.length)throw Error("手臂校正需要先复位");
    if(clip==="read__turn"||clip==="flip")turn();
    if(mode==="uniform"&&Object.hasOwn(targets,clip))reach(clip);
    rest(mode,clip,seconds);
  }
  return {apply,restore};
}

type Joints={
  get:(name:string)=>Bone;
  inverse:(bone:Bone)=>Matrix4;
  control:(name:string)=>{bone:Bone;parent:Object3D;save:()=>void};
};

// Clear the sleeve without moving the index fingertip off the page. Solve
// two fixed-length arm segments in bind-chest millimetres, then distribute
// each world rotation over the corresponding twist and pressure joints.
function pageTurn({get,inverse,control}:Joints){
  const chest=get("chest"),finger=get("index.03.R");
  const chestBind=inverse(chest),tip=new Vector3(-.4130304,.6474962,-.0197315).applyMatrix4(inverse(finger));
  const hand=get("hand.R"),upper=get("upper_arm.R"),elbow=get("forearm.R");
  const toWorld=new Matrix4(),back=new Matrix4(),rotation=new Matrix4(),ref=q(),backRef=q();
  const U=v(),E=v(),W=v(),F=v(),d=v(),target=v(),arm=v(),pole=v(),bend=v(),u=v(),w=v();
  const A=q(),B=q(),C=q(),parent=q(),delta=q(),from=q(),to=q();
  function chain(parts:Chain,a:Quaternion,b:Quaternion){
    return parts.map(([key,k])=>({joint:control(key+".R"),a,b,k}));
  }
  const changes=[...chain(shoulder,q(),A),...chain(forearm,A,B),...chain(wrist,B,C)];
  function point(out:Vector3,bone:Bone){
    return out.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(back).multiplyScalar(1000);
  }
  return ()=>{
    toWorld.multiplyMatrices(chest.matrixWorld,chestBind);
    back.copy(toWorld).invert();
    ref.setFromRotationMatrix(rotation.extractRotation(toWorld));backRef.copy(ref).invert();
    point(U,upper);point(E,elbow);point(W,hand);
    F.copy(tip).applyMatrix4(finger.matrixWorld).applyMatrix4(back).multiplyScalar(1000);
    const error=-W.z+190-62*smooth(Math.abs(W.x-3.35),63,231);
    if(error<=-14)return;
    const shift=error<=14?(error+14)**2/56:error;
    d.subVectors(F,W);
    const y=d.y+.308*shift,z=d.z-shift;
    u.set(Math.sqrt(Math.max(0,d.lengthSq()-y*y-z*z)),y,z);
    C.setFromUnitVectors(w.copy(d).normalize(),u.normalize());
    target.copy(F).sub(d.applyQuaternion(C));
    const l=U.distanceTo(E),k=W.distanceTo(E),r=U.distanceTo(target);
    if(r>=l+k-.1||r<Math.abs(l-k)+.1)return;
    const offset=(r*r+l*l-k*k)/(2*r);
    arm.subVectors(target,U).normalize();
    bend.copy(U).addScaledVector(arm,offset);
    pole.set(-171,-171,78.66).add(U).lerp(E,1-.61*smooth(shift,0,79)).sub(bend);
    pole.addScaledVector(arm,-arm.dot(pole)).normalize();
    bend.addScaledVector(pole,Math.sqrt(Math.max(0,l*l-offset*offset)));
    A.setFromUnitVectors(u.subVectors(E,U).normalize(),w.subVectors(bend,U).normalize());
    B.setFromUnitVectors(u.subVectors(W,E).normalize(),w.subVectors(target,bend).normalize());
    // Read the authored parent frames until every local delta is applied.
    for(const {joint,a,b,k} of changes){
      joint.save();
      parent.setFromRotationMatrix(rotation.extractRotation(joint.parent.matrixWorld));
      from.copy(a).invert();to.copy(a).slerp(b,k);
      delta.copy(parent).invert().multiply(ref).multiply(from).multiply(to).multiply(backRef).multiply(parent);
      joint.bone.quaternion.premultiply(delta).normalize();
    }
    upper.parent!.updateMatrixWorld(true);
  };
}

const targets:Record<string,number>={
  choose__compare:1,choose__shortlist:-1,buy__receipt:-1,walk__gather:2,
  browse__trace:1,browse__high:-1,window__track:1,gaze__follow:-1,gaze_sit__follow:-1,sit__curl:-1,
};

// Rotate around the line from shoulder to wrist and compensate at the
// hand. This leaves fingers and held objects in the authored world pose.
function cardigan({get,inverse,control}:Joints){
  const chest=get("chest"),bind=inverse(chest).clone().invert(),mid=v().setFromMatrixPosition(bind).x;
  const back=new Matrix4(),forward=new Matrix4(),arm=v(),elbow=v(),hand=v(),axis=v(),up=v();
  const palm=q(),parent=q(),inverseParent=q(),swivel=q(),lift=q();
  const sides=["L","R"].map((suffix,i)=>({
    sign:i?-1:1,upper:control("upper_arm."+suffix),hand:control("hand."+suffix),elbow:get("forearm."+suffix),
    trim:["arc.upper_arm","upper_arm.cap.in","upper_arm.cap.out"].map(n=>control(n+"."+suffix)),
  }));
  return (clip:string)=>{
    back.copy(chest.matrixWorld).invert().premultiply(bind);
    up.set(0,1,0).transformDirection(forward.copy(back).invert());
    const gathered=clip==="walk__gather";
    let closing=0;
    if(gathered){
      const left=arm.setFromMatrixPosition(sides[0]!.hand.bone.matrixWorld).applyMatrix4(back).x;
      const right=arm.setFromMatrixPosition(sides[1]!.hand.bone.matrixWorld).applyMatrix4(back).x;
      closing=smooth((left-right)*1000,334,191);
    }
    for(const side of sides){
      const {sign,upper,hand:h,trim}=side;
      if(!gathered&&targets[clip]!==sign)continue;
      arm.setFromMatrixPosition(upper.bone.matrixWorld);
      elbow.setFromMatrixPosition(side.elbow.matrixWorld).applyMatrix4(back);
      hand.setFromMatrixPosition(h.bone.matrixWorld);
      axis.subVectors(hand,arm).normalize();
      hand.applyMatrix4(back);
      const x=(elbow.x-mid)*sign*1000,y=elbow.y*1000;
      const hx=(hand.x-mid)*sign*1000,hy=hand.y*1000,hz=hand.z*1000;
      const reach=smooth(hy,838,923)*smooth(hz,135,188)*smooth(hx,150,101);
      const extended=.47*ramp(170-x,20)*(1-.21*smooth(y,965,1018));
      const folded=.57*ramp(99-hx,12),near=Number(clip==="buy__receipt");
      let angle=gathered
        ?closing*(sign===1?18.2:12.2)*(.63+.37*smooth(hx,133,76))
        :reach*Math.min(80,extended+near*(folded-extended));
      if(clip==="sit__curl")angle=smooth(hy,798,874)*(.33*ramp(126-hx,16)+24*smooth(-hx,14,68));
      if(angle<.00001)continue;
      const rad=angle*sign*Math.PI/180;
      upper.save();h.save();
      h.bone.getWorldQuaternion(palm);
      upper.parent.getWorldQuaternion(parent);
      inverseParent.copy(parent).invert();
      swivel.setFromAxisAngle(axis,rad).multiply(parent).premultiply(inverseParent);
      upper.bone.quaternion.premultiply(swivel);
      swivel.setFromAxisAngle(axis,.45*rad).multiply(parent).premultiply(inverseParent);
      lift.setFromAxisAngle(up,-sign*.37*smooth(angle,55,76)).multiply(parent).premultiply(inverseParent);
      for(const part of trim){
        part.save();
        part.bone.quaternion.premultiply(swivel);
        if(part===trim[0])part.bone.quaternion.premultiply(lift);
        part.bone.updateMatrixWorld(true);
      }
      upper.bone.updateMatrixWorld(true);
      h.parent.getWorldQuaternion(parent);
      h.bone.quaternion.copy(parent.invert()).multiply(palm);
      h.bone.updateMatrixWorld(true);
    }
  };
}

// Blender +Z up to three.js +Y up, then into each parent's local frame.
// Apply both elbows before the wrists; the latter travel with the forearm.
function onLap({get,inverse,control}:Joints){
  const angles=[0,0,0,0],turn=q();
  function hinges(name:string,axesBySide:typeof axes.elbow,parts:Chain){
    return (["L","R"] as const).map(side=>{
      const parent=get(name+"."+side);
      const [x,y,z]=axesBySide[side];
      const axis=new Vector3(x,z,-y!).normalize().transformDirection(inverse(parent));
      const joints=parts.map(([label,k])=>{
        const joint=control(label+"."+side);
        if(joint.parent!==parent)throw Error("搭膝关节层级不符 "+joint.bone.name);
        return {joint,k};
      });
      return {parent,axis,joints};
    });
  }
  const layers=[...hinges("upper_arm",axes.elbow,forearm),...hinges("forearm",axes.wrist,wrist)];
  return (mode:Outfit,clip:string,seconds:number)=>{
    if(!sampleLap(angles,mode,clip,seconds))return;
    for(let i=0;i<layers.length;i++){
      const angle=angles[i];
      if(!angle)continue;
      const {parent,axis,joints}=layers[i]!;
      for(const {joint,k} of joints){
        joint.save();
        joint.bone.quaternion.premultiply(turn.setFromAxisAngle(axis,k*angle)).normalize();
      }
      parent.updateMatrixWorld(true);
    }
  };
}
