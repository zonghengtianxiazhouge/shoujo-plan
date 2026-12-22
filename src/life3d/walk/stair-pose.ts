import {Quaternion,Vector3,MathUtils,type Object3D} from 'three';
import {placeAnkle,type Limb} from '../pivot-feet.ts';
import type {Crossing} from './stairs.ts';
import type {makeGround} from './ground.ts';

const pos=(bone:Object3D)=>bone.getWorldPosition(new Vector3());
const pose=(bone:Object3D)=>bone.getWorldQuaternion(new Quaternion());
const {smoothstep,lerp:mix}=MathUtils;

// The baked shoe is 223 mm long. Its ankle pivot sits 84 mm above the
// sole, 58 mm behind its centre. The forward toe bone slopes down 53 mm.
const schoolShoe={ankleHeight:.084,heel:.058,reach:.108,drop:.053};
type Step={
 mode:number;y:number;
 ankles:{target:Vector3,rotation:Quaternion}[];
};
export class StairPose{
 private current:Step|undefined;
 private from:Step|undefined;
 private mix=1;
 clear(){this.from=this.current=undefined;this.mix=1;}
 private limbs:(Limb&{toe:Object3D,front:Object3D})[];
 private authored=new Map<Object3D,Quaternion>();
 private root:Object3D;
 private floor:ReturnType<typeof makeGround>;
 private shoe:typeof schoolShoe;
 constructor(root:Object3D,floor:ReturnType<typeof makeGround>,shoe=schoolShoe){
  this.root=root;this.floor=floor;this.shoe=shoe;
  this.limbs=(['L','R'] as const).map(side=>{
   const bone=(k:string)=>root.getObjectByName(k+side)!;
   return {side,thigh:bone('thigh'),shin:bone('shin'),ankle:bone('foot'),toe:bone('toe'),front:bone('skirtfront')};
  });
 }
 restore(){
  for(const [bone,rotation] of this.authored)bone.quaternion.copy(rotation);
  this.authored.clear();
 }
 // One full gait cycle per two treads. Use the actual projection along
 // the stair, not free-running time, so a planted foot stays stationary.
 phase(c:Crossing,face:number){
  const [,,,dx,dz,,run,,count]=c.flight;
  const dot=dx*Math.sin(face)+dz*Math.cos(face);
  const q=dot>0?c.d/run:count-c.d/run;
  return (q*.5+4)%1;
 }
 fit(c:Crossing,walking:boolean,dt:number){
  const root=this.root,{ankleHeight,heel,reach,drop}=this.shoe;
  const [x0,base,z0,dx,dz,,run,rise,count]=c.flight;
  const yaw=root.rotation.y,actor=root.position.clone();
  const dot=dx*Math.sin(yaw)+dz*Math.cos(yaw);
  const dir=dot>0?1:-1;
  const q=dir>0?c.d/run:count-c.d/run;
  const k=Math.floor(q),f=q-k;
  const side=(actor.x-x0)*dz-(actor.z-z0)*dx;
  const weight=smoothstep(Math.min(q,count-q),-1.67,-.463);
  if(!weight){this.clear();return;}
  const axis=new Vector3(dx*dir,0,dz*dir);
  const front=new Vector3(Math.sin(yaw),0,Math.cos(yaw));
  const right=new Vector3(front.z,0,-front.x);
  const tread=(i:number)=>{
   const j=dir>0?i:count-1-i,d=(j+.5)*run;
   const guess=base+Math.min(count,Math.max(0,j+1))*rise;
   return this.floor(x0+d*dx+side*dz,z0+d*dz-side*dx,guess);
  };
  const h0=tread(k-1),h=tread(k),h1=tread(k+1);
  const moving=walking&&Math.abs(dot)>.475;
  const support=k%2===0?'L':'R';
  const lift=smoothstep(f,.021,.973);
  let level=moving?mix(Math.min(h0,h),Math.min(h,h1),f)+.048*Math.sin(Math.PI*f):h;
  // When the player stops halfway up, bring the other shoe alongside
  // the supporting one. Raise it before crossing the edge, land it after.
  const mode=moving?dir:0;
  if(this.current&&this.current.mode!==mode){this.from=this.current;this.mix=0;}
  this.mix=Math.min(1,this.mix+dt/.208);
  if(this.mix===1)this.from=undefined;
  const t=smoothstep(this.mix,0,1);
  if(this.from)level=mix(this.from.y,level,t);
  const anchors:Step['ankles']=[];
  const goals=this.limbs.map((limb,index)=>{
   const ankle=pos(limb.ankle),hip=pos(limb.thigh),knee=pos(limb.shin);
   const thigh=knee.clone().sub(hip);
   const swing=moving&&limb.side!==support;
   const offset=swing?2*lift-1:0;
   const lateral=ankle.clone().sub(actor).dot(right);
   const wanted=actor.clone().addScaledVector(axis,(.5-f+offset)*run-heel)
    .addScaledVector(new Vector3(axis.z,0,-axis.x),lateral);
   if(!moving){
    wanted.copy(ankle);
    const toe=ankle.clone().sub(actor).dot(axis)+heel*dot*dir;
    const shift=MathUtils.clamp(toe+f*run,.116,run-.116)-(toe+f*run);
    wanted.addScaledVector(axis,shift);
   }
   // Clear the riser with the toe on ascent, and keep the heel above
   // the previous nosing on descent. Both limits come from sole length.
   let height=h;
   if(swing){
    const end=.609;
    const a=dir>0?smoothstep(f,0,.193):smoothstep(f,1-end,.688);
    const b=dir>0?smoothstep(f,.312,end):smoothstep(f,.807,1);
    height=h0+(h-h0)*a+(h1-h)*b+.055*Math.sin(Math.PI*f);
   }
   wanted.y=height+ankleHeight;
   const prior=this.from?.ankles[index];
   if(prior){
    const a=prior.target,b=wanted.y;
    const travel=Math.min(1,a.distanceTo(wanted)*4.5);
    const lift=b>a.y?smoothstep(this.mix,0,.31):smoothstep(this.mix,.69,1);
    wanted.lerp(a,1-t);
    wanted.y=mix(a.y,b,lift)+.043*travel*Math.sin(Math.PI*this.mix);
   }
   const length=thigh.length()+knee.distanceTo(ankle)-.002;
   const lateral2=(wanted.x-hip.x)**2+(wanted.z-hip.z)**2;
   const maximum=wanted.y+Math.sqrt(Math.max(0,length*length-lateral2))-(hip.y-actor.y);
   level=Math.min(level,maximum);
   const shoe=pos(limb.toe).sub(ankle).normalize();
   const flat=(moving?axis:front).clone().multiplyScalar(reach);
   flat.y=-drop;
   const rotation=pose(limb.ankle);
   const adjust=new Quaternion().setFromUnitVectors(shoe,flat.normalize()).multiply(rotation);
   rotation.slerp(adjust,weight);
   if(prior)rotation.slerp(prior.rotation,1-t);
   anchors.push({target:wanted,rotation});
   return {limb,thigh,ankle,wanted,rotation};
  });
  this.current={mode,y:level,ankles:anchors};
  root.position.y=mix(actor.y,level,weight);
  for(const {limb,thigh,ankle,wanted,rotation} of goals){
   for(const bone of [limb.thigh,limb.shin,limb.ankle,limb.front])this.authored.set(bone,bone.quaternion.clone());
   placeAnkle(limb,ankle.lerp(wanted,weight),rotation,yaw,front);
   // Carry the pleat over the raised knee rather than cutting the new
   // leg pose through the original flat-ground cloth.
   const bend=pos(limb.shin).sub(pos(limb.thigh));
   const angle=(v:Vector3)=>Math.atan2(v.dot(front),-v.y);
   const advance=Math.max(0,angle(bend)-angle(thigh));
   if(advance>.003){
    const q=new Quaternion().setFromAxisAngle(right,-advance*.842).multiply(pose(limb.front));
    limb.front.quaternion.copy(pose(limb.front.parent!).invert().multiply(q));
   }
  }
 }
}
