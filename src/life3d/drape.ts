import { MathUtils, Quaternion, Vector3, type Object3D } from "three";
import type { Posture } from "./catalog.ts";

// World-space mass attached to a moving rest point. x is displacement from
// that point; v is absolute velocity. Damping mostly follows the attachment,
// with a small air drag. Split long display frames, not simulation minutes.
export class Spring {
  readonly x=new Vector3();
  private v=new Vector3();
  private point=new Vector3();
  private u=new Vector3();
  private a=new Vector3();
  private valid=false;
  clear(){this.valid=false;this.x.setScalar(0);this.v.setScalar(0);}
  step(p:Vector3,rest:Vector3,dt:number,frequency:number,drag:number){
    if(!this.valid){this.point.copy(p);this.valid=true;this.x.copy(rest);}
    if(!dt)return this.x;
    const n=Math.ceil(dt*120),h=dt/n, damping=1.24*frequency;
    this.u.subVectors(p,this.point).divideScalar(dt);
    this.point.copy(p);
    for(let i=0;i<n;i++){
      this.a.subVectors(rest,this.x).multiplyScalar(frequency*frequency)
        .addScaledVector(this.u,damping*(1-drag)).addScaledVector(this.v,-damping);
      this.v.addScaledVector(this.a,h);
      this.x.addScaledVector(this.v,h).addScaledVector(this.u,-h);
    }
    return this.x;
  }
}

class Link {
  readonly bone:Object3D;
  readonly spring=new Spring();
  readonly rotation=new Quaternion();
  readonly position=new Vector3();
  constructor(bone:Object3D){this.bone=bone;}
  keep(){this.rotation.copy(this.bone.quaternion);this.position.copy(this.bone.position);}
  restore(){this.bone.quaternion.copy(this.rotation);this.bone.position.copy(this.position);}
}

const soft=(x:number,max:number)=>max*Math.tanh(x/max);
const sides=["L","R"] as const;

// The rig stays intact while its root can move between scenes. Sample just
// the requested chains, parent first, rather than walking to the scene once
// per getWorldPosition, localToWorld or getWorldQuaternion.
export function sampleJoints(root:Object3D,tips:Object3D[]){
  const order=new Set<Object3D>();
  function include(node:Object3D){
    if(node===root||order.has(node))return;
    if(node.parent)include(node.parent);
    order.add(node);
  }
  for(const tip of tips)include(tip);
  const chain=[...order];
  return ()=>{
    root.updateWorldMatrix(true,false);
    for(const joint of chain)joint.updateWorldMatrix(false,false);
  };
}

/** Baked IK, drape and pose corrections remain the contact surface. These
 * secondary offsets NEVER feed back into the mixer or the simulation. */
export class Drape {
  private root:Object3D;
  private head:Object3D;
  private chest:Object3D;
  private links:Link[]=[];
  private hair:{side:number;top:Link;end:Link}[]=[];
  private pleats:{side:number;dir:number;panel:Link;out:Vector3}[]=[];
  // Passive controls follow the existing springs; no per-vertex integrators.
  private followers:{bone:Object3D;rest:Vector3}[]=[];
  private skirt?:Object3D;
  private fingers=[new Vector3(),new Vector3()];
  private folds:{bone:Object3D;weights:number[]}[]=[];
  private rib?:Object3D;
  private knit:{bone:Object3D;outward:Vector3;free:number}[]=[];
  private sleeves:{joints:Object3D[];points:Vector3[]}[]=[];
  private trim:{tip:Link;fall:Link;ribbon:Link;cuff:Link}[]=[];
  private hem:Link;
  private applied=false;
  private wind=new Vector3();
  private origin=new Vector3();
  private flow=new Vector3();
  private following=false;
  private rest=new Vector3();
  private p=new Vector3();
  private up=new Vector3();
  private pull=new Vector3();
  private upTip=new Vector3();
  private local=new Vector3();
  private delta=new Vector3();
  private segment=new Vector3();
  private normal=new Vector3();
  private axis=new Vector3();
  private turn=new Quaternion();
  private body=new Quaternion();
  private scalp=new Quaternion();
  private inverse=new Quaternion();
  private rotate=new Quaternion();
  private parent=new Quaternion();
  private sample:()=>void;
  private translation=new Vector3();
  private scale=new Vector3();

  constructor(root:Object3D){
    this.root=root;
    const bone=(name:string)=>root.getObjectByName(name)!;
    const link=(id:string)=>{const l=new Link(bone(id));this.links.push(l);return l;};
    this.chest=bone("chest");this.head=bone("head");this.hem=link("coathem");
    for(const id of ["back","frontL","frontR"])
      this.hair.push({side:id==="back"?0:id==="frontL"?1:-1,
        top:link("hair"+id+"upper"),end:link("hair"+id+"lower")});
    const detailed=!!root.getObjectByName("fallL");
    for(const s of sides){
      for(const half of ["front","back"])
        this.pleats.push({side:s==="L"?1:-1,dir:half==="front"?1:-1,panel:link("skirt"+half+s),out:new Vector3()});
      const joints=["upper_arm","forearm","hand"].map(k=>bone(k+s));
      this.sleeves.push({joints,points:joints.map(()=>new Vector3())});
      // Only Mio has the extra four pairs of deformers. Companions keep
      // their original chains and their existing capsule pass.
      if(detailed)this.trim.push({tip:link("tip"+s),fall:link("fall"+s),
        ribbon:link("ribbon"+s),cuff:link("cuff"+s)});
    }
    // The 08 controls are in the skirt pivot's coordinates (+X actor left,
    // -Y front, Z up). Blend the four spring responses over the whole
    // circumference. Leave the fitted waistband and the loaded seat pinned.
    const skirt=root.getObjectByName("pivotskirt08");
    if(skirt){
      this.skirt=skirt;
      this.rib=bone("pivotrib08");
      for(const joint of this.rib.children){
        const {x,y,z}=joint.position;
        const free=1-MathUtils.smoothstep(z,.025,.146);
        this.knit.push({bone:joint,outward:new Vector3(x,1.45*y,0).normalize(),free});
        this.followers.push({bone:joint,rest:new Vector3()});
      }
      for(const bone of skirt.children){
        if(!bone.name.startsWith("skirtpleat"))continue;
        const {x,y,z}=bone.position;
        const free=MathUtils.smoothstep(-z,.058,.185);
        if(!free)continue;
        this.followers.push({bone,rest:new Vector3()});
        const weights=this.pleats.map(({side,dir})=>
          free*.25*(1+side*Math.tanh(x/.085))*(1-dir*Math.tanh(y/.072)));
        this.folds.push({bone,weights});
      }
    }
    this.sample=sampleJoints(root,[this.head,this.chest,...this.links.map(l=>l.bone),
      ...this.sleeves.flatMap(s=>s.joints),...skirt?[skirt]:[]]);
  }
  private orientation(node:Object3D,q:Quaternion){
    node.matrixWorld.decompose(this.translation,q,this.scale);
    return q;
  }
  // Three's mixer can skip writing a constant channel. Remove our offsets
  // explicitly before every pose, even during a pause.
  restore(){
    if(this.applied){
      for(const l of this.links)l.restore();
      for(const {bone,rest} of this.followers)bone.position.copy(rest);
    }
    this.applied=false;
  }
  clear(){this.restore();this.following=false;for(const l of this.links)l.spring.clear();}

  private swing(l:Link,x:number,z:number){
    const a=Math.hypot(x,z);
    if(a<1e-6)return;
    // Correct around axes in the character's frame, not the mirrored bone roll.
    this.orientation(l.bone.parent!,this.parent).invert();
    this.axis.set(-z/a,0,x/a).applyQuaternion(this.turn).applyQuaternion(this.parent);
    l.bone.quaternion.premultiply(this.rotate.setFromAxisAngle(this.axis,a));
    // A lower lock and its trailing tips follow the corrected upper lock.
    if(l.bone.children.length)l.bone.updateWorldMatrix(false,true);
  }

  private avoidSleeve(tip:Vector3,d:Vector3) {
    for(const {points} of this.sleeves)for(let j=1;j<3;j++){
      const u=points[j-1]!,v=points[j]!;
      this.segment.subVectors(v,u);
      const n=this.normal.subVectors(tip,u);
      const along=Math.max(0,Math.min(1,n.dot(this.segment)/this.segment.lengthSq()));
      n.addScaledVector(this.segment,-along);
      const len=n.length();
      if(!len)continue;
      n.divideScalar(len);
      const inward=d.dot(n);
      // Do not spend more than the free gap toward the forearm or sleeve.
      const gap=Math.max(0,len-.074);
      if(inward < -gap){
        // Friction removes part of the tangential travel, not all of it.
        // Never add energy by projecting a point inside the baked garment.
        d.addScaledVector(n,-gap-inward).multiplyScalar(.76);
      }
    }
  }

  private trail(l:Link,dt:number,length:number,hz:number,back:boolean,seated:boolean,gain:number) {
    // Integrate the *moving end* of the parent, after its secondary swing.
    // The two rear corners do not receive the same world-space impulse.
    this.p.set(0,length,0).applyMatrix4(l.bone.matrixWorld);
    this.rest.copy(this.wind).multiplyScalar(gain).addScaledVector(this.flow,back?.004:.001);
    const d=l.spring.step(this.p,this.rest,dt,hz,.24);
    const v=this.local.copy(d).applyQuaternion(this.inverse);
    const depth=back?(seated?.0025:.014):.012;
    const dir=back?-1:1;
    const x=soft(v.x,length*.15),z=dir*soft(Math.max(0,v.z*dir),depth);
    this.delta.set(x,0,z).applyQuaternion(this.turn);
    this.avoidSleeve(this.p,this.delta);
    this.delta.applyQuaternion(this.inverse);
    // A collision normal cannot push the free tip through the torso.
    this.swing(l,this.delta.x/length,dir*Math.max(0,this.delta.z*dir)/length);
  }

  apply(dt:number,time:number,posture:Posture,air:number,clip:string,cut:boolean){
    if(cut)this.clear();
    // Hands, pillow and desktop constrain the entire lock in these poses.
    if(posture==="lie"||posture==="transition"||clip==="lesson__doze"){
      this.clear();return;
    }
    for(const l of this.links)l.keep();
    for(const {bone,rest} of this.followers)rest.copy(bone.position);
    this.applied=true;
    const seated=posture==="sit";
    this.sample();
    this.orientation(this.root,this.turn);
    this.inverse.copy(this.turn).invert();
    this.orientation(this.chest,this.body);
    this.orientation(this.head,this.scalp);
    this.up.set(0,1,0).applyQuaternion(this.body);
    const sin=Math.sin,pos=this.root.position;
    // Quadratic air resistance: the free back curtain streams behind a
    // running character. Measure real stage displacement, not virtual time.
    if(!this.following){this.origin.copy(pos);this.flow.setScalar(0);this.following=true;}
    if(dt>0){
      this.flow.subVectors(pos,this.origin).divideScalar(dt).setY(0).clampLength(0,2.5);
      this.flow.multiplyScalar(-this.flow.length());
      this.origin.copy(pos);
    }
    const gust=.57+.46*sin(time*1.19+pos.x*.37)+.24*sin(time*2.43)+.09*sin(time*5.18);
    this.wind.set(gust,0,.36*sin(time*.83+pos.z*.39)-.29).multiplyScalar(air);
    for(const {joints,points} of this.sleeves)
      joints.forEach((j,i)=>points[i]!.setFromMatrixPosition(j.matrixWorld));

    for(const {top,end,side} of this.hair){
      const back=!side,dir=back?-1:1;
      // A scalp sample drives inertia even when just the head turns. The
      // gravity term lets a lock hang away from a forward-leaning chest.
      this.local.set(.093*side,.055,dir*.096);
      this.p.copy(this.local).applyMatrix4(this.head.matrixWorld);
      this.pull.copy(this.local).applyQuaternion(this.scalp).sub(this.local.applyQuaternion(this.body));
      this.rest.copy(this.wind).multiplyScalar(back?1:.59)
        .addScaledVector(this.flow,back?.031:.005)
        .addScaledVector(this.up,back?.14:.17)
        .addScaledVector(this.pull,back?.86:.51);
      this.rest.y=0;
      // Reserve part of the travel for the two independently trailing ends.
      // Without this the extra links add their full throw to both parents.
      const reach=this.trim.length?.086:.11;
      const boundX=back?.067:.023, boundZ=back?(seated?.006:reach):.041;
      for(const l of [top,end]){
        const upper=l===top, hz=back?(upper?11:8.3):(upper?14.2:10.6);
        const displacement=l.spring.step(this.p,this.rest,dt,hz,.22);
        const v=this.local.copy(displacement).applyQuaternion(this.inverse);
        // No inward travel through the blouse; very little outward travel
        // through a chair back. The two links settle at different rates.
        const part=upper?.63:.37;
        this.delta.set(soft(v.x,boundX)*part,0,
          dir*soft(Math.max(0,v.z*dir),boundZ)*part);
        if(!back){
          this.upTip.set(0,.115,0).applyMatrix4(end.bone.matrixWorld);
          this.delta.applyQuaternion(this.turn);
          this.avoidSleeve(this.upTip,this.delta);
          this.delta.applyQuaternion(this.inverse);
        }
        const length=upper?(back?.42:.33):(back?.20:.136);
        this.swing(l,this.delta.x/length,this.delta.z/length);
      }
    }

    for(const {tip,fall,ribbon,cuff} of this.trim){
      this.trail(tip,dt,.061,13.5,false,seated,.26);
      this.trail(fall,dt,.114,9.4,true,seated,.37);
      this.trail(ribbon,dt,.060,19,false,seated,.13);
      // Slide on the forearm only. Gravity/gather are already part of the
      // Blender pose, so inertia must give the original cuff back at rest.
      this.p.setFromMatrixPosition(cuff.bone.matrixWorld);
      const v=cuff.spring.step(this.p,this.rest.setScalar(0),dt,23,.21);
      this.orientation(cuff.bone.parent!,this.parent);
      const slide=this.local.copy(v).applyQuaternion(this.parent.invert()).y;
      cuff.bone.position.y+=soft(slide,.0045);
    }

    for(const {panel,side,dir,out} of this.pleats){
      this.p.set(0,.12,0).applyMatrix4(panel.bone.matrixWorld);
      this.rest.copy(this.wind).multiplyScalar(.46).addScaledVector(this.flow,.004);
      const d=panel.spring.step(this.p,this.rest,dt,17.2+dir,.11);
      const v=this.local.copy(d).applyQuaternion(this.inverse);
      // The baked panels already clear the thigh. Let free hems open outward,
      // never through the thigh or upward from a seated lap.
      if(!seated){
        const flare=Math.max(0,v.z*dir-.26*v.y);
        const x=side*soft(Math.max(0,side*v.x),.016),z=dir*soft(flare,.028);
        this.swing(panel,x/.18,z/.18);
        out.set(x,-z,.12*Math.abs(z));
      }
    }
    if(!seated&&this.skirt){
      // Keep the clearance already authored next to a hanging hand. The
      // far side of the skirt still catches the wind as the arm swings past.
      for(let i=0;i<this.sleeves.length;i++){
        const hand=this.sleeves[i]!.joints[2]!;
        this.skirt.worldToLocal(this.fingers[i]!.set(0,.086,0).applyMatrix4(hand.matrixWorld));
      }
      for(const {bone,weights} of this.folds){
        const p=bone.position;
        const gap=Math.min(p.distanceToSquared(this.fingers[0]!),p.distanceToSquared(this.fingers[1]!));
        const free=MathUtils.smoothstep(gap,.095**2,.17**2);
        for(let i=0;i<weights.length;i++)p.addScaledVector(this.pleats[i]!.out,free*weights[i]!);
      }
    }
    const coat=this.hem;
    this.p.setFromMatrixPosition(coat.bone.matrixWorld);
    // Leaning forward gathers the front of the cardigan over the waistband.
    // Its hem lags the chest as the fabric is pulled taut again.
    this.rest.copy(this.wind).multiplyScalar(.25);
    if(seated){
      const bend=this.local.copy(this.up).applyQuaternion(this.inverse);
      const fold=Math.max(0,bend.z);
      this.rest.add(this.pull.set(bend.x*.043,fold*.071,fold*.038).applyQuaternion(this.turn));
    }
    const d=coat.spring.step(this.p,this.rest,dt,14.8,.12);
    const v=this.local.copy(d).applyQuaternion(this.inverse);
    const hem=this.delta.set(soft(v.x,.008),soft(Math.max(0,v.y),seated?.016:.01),soft(Math.max(0,v.z),.009));
    this.orientation(coat.bone.parent!,this.parent).invert();
    coat.bone.position.add(hem.applyQuaternion(this.turn).applyQuaternion(this.parent));
    // Only allow the knit to open away from the skirt. A translation of
    // the whole waistband would drive the windward edge into the pleats.
    if(!seated&&this.rib){
      hem.applyQuaternion(this.parent.copy(this.rib.quaternion).invert());
      for(const {bone,outward,free} of this.knit){
        bone.position.addScaledVector(outward,Math.max(0,hem.dot(outward))*free);
        bone.position.z+=Math.max(0,hem.z)*free;
      }
    }
  }
}
