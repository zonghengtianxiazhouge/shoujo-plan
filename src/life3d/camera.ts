import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { familyOf, type Anchor, type Clip } from "./catalog.ts";
import type { Mio } from "./mio.ts";

export type Framing = "life"|"close"|"hands";
const y=new Vector3(0,1,0);
const desk=["write","lesson","read","flip","draw","eat"];
const hands=new Set([...desk,"drink","drink_sit","drink_milk","sip","pudding","wash","tidy","dishes","cook","cook_prep","make_bed","put","take","buy","sort","choose","laundry"]);
export function canInspect(sequence:readonly string[]){return sequence.some(clip=>hands.has(clip));}

export class Lens {
  readonly camera=new PerspectiveCamera(40,1,.018,210);
  framing:Framing="life";
  orbit=0;
  zoom=1;
  private focus=new Vector3();
  private target=new Vector3();
  private eye=new Vector3();
  private offset=new Vector3();
  private centre=new Vector3();
  private wrist=new Vector3();
  private lastPoint=new Vector3();
  get distance(){return this.camera.position.distanceTo(this.focus);}

  set(anchor:Anchor,mio:Mio,id:string,meta:Clip|undefined,dt:number,cut:boolean,framing:Framing=this.framing,t=0){
    const clip=familyOf(id),posture=meta?.posture;
    // Character space faces +Z; her own right is -X.
    const propSide=id==="lesson__prop"?-1:id==="lesson__prop_left"?1:0;
    const root=mio.root,point=root.position,yaw=root.rotation.y;
    const camera=this.camera, m=Math.max(0,1-camera.aspect);
    const local=(x:number,h:number,z:number)=>this.offset.set(x,h,z).applyAxisAngle(y,yaw).add(point);
    const kind=clip==="" || posture==="transition" ? "life" :
      framing==="hands" && !hands.has(clip) ? "life" : framing;
    let fov=anchor.fov;
    this.offset.copy(point).sub(this.centre.fromArray(anchor.position));
    this.eye.fromArray(anchor.camera).add(this.offset);
    this.target.fromArray(anchor.target).add(this.offset);
    if(meta?.sofaOnly&&kind==="life"){
      this.target.y=point.y+(id==="sit__stretch"?.766:.677);
      const half=id==="sit__stretch"?.986:.889;
      fov=Math.max(fov,360/Math.PI*Math.atan(half/this.eye.distanceTo(this.target)));
    }
    if(id==="lesson__doze"&&kind==="life"){
      this.eye.copy(local(-1.41,1.005,.665));
      this.target.copy(local(-.014,.905,.237));
      fov=36;
    }
    if(id==="lesson__drift"&&kind==="life"){
      this.eye.copy(local(.067,1.09,1.46));
      this.target.copy(local(.144,.935,.13));
      fov=37;
    }
    if(propSide&&kind==="life"){
      // The thermos at the far left corner of the desk must not hide her left elbow.
      this.eye.copy(local(propSide===1?-.12:-.30,1.10,1.51));
      this.target.copy(local(propSide*.05,.916,.175));
      fov=37;
    }
    if(clip==="jog" && anchor.path?.length && anchor.path[0]!.join()===anchor.path.at(-1)!.join()){
      this.eye.sub(point).applyAxisAngle(y,yaw-anchor.yaw).add(point);
      this.target.sub(point).applyAxisAngle(y,yaw-anchor.yaw).add(point);
    }
    if(m>0 && clip){
      this.target.x+=(point.x-this.target.x)*m;
      this.target.z+=(point.z-this.target.z)*m;
      fov+=17*m;
    }
    if(kind==="close"){
      // Stay on the open side of the furniture, just off the character's eye line.
      const height=posture==="sit"?1.04:1.34;
      const sign=Math.sign(this.centre.copy(this.eye).sub(point).applyAxisAngle(y,-yaw).x)||1;
      this.target.copy(local(.003,height-.015,.085));
      if(clip==="make_bed")mio.head.getWorldPosition(this.target);
      const fixture=posture==="stand" && !anchor.path;
      if(fixture){
        this.centre.copy(this.eye).sub(point).setY(0).normalize();
        this.eye.copy(this.target).addScaledVector(this.centre,.87);
      }else this.eye.copy(local(.25*sign,height-.085,.86));
      if(clip==="sleep"){
        this.target.copy(local(-.57,.58,-.34));
        this.eye.copy(local(-.33,1.29,.07));
      }
      fov=37+m*15;
      if(meta?.sofaOnly||meta?.classroomOnly||id==="write__support"){
        mio.head.getWorldPosition(this.target);
        if(id==="lesson__doze"){
          this.target.add(this.offset.set(0,-.012,.08).applyAxisAngle(y,yaw));
          this.eye.copy(this.target).add(this.offset.set(-.83,.015,.30).applyAxisAngle(y,yaw));
        }else{
          this.target.y-=.008;
          const offset=propSide?propSide*.045:(id==="lesson__drift"?1:sign)*.23;
          this.eye.copy(this.target).add(this.offset.set(offset,id==="sit__arch"?.24:-.03,.87).applyAxisAngle(y,yaw));
        }
        fov=43+m*17;
      }
    }else if(kind==="hands"){
      // Right shoulder, with sight of the point of contact on the page.
      if(propSide){
        this.target.copy(local(.09*propSide,.957,.323));
        this.eye.copy(local(.737*propSide,1.01,.93));
      }else if(meta?.classroomOnly){
        this.target.copy(local(-.05,.897,.326));
        this.eye.copy(local(-.695,1.022,.579));
      }else if(["write","draw","lesson"].includes(clip)){
        this.target.copy(local(-.022,.774,.43));
        this.eye.copy(local(.30,1.13,.55));
      }else if(clip==="read" || clip==="flip"){
        this.target.copy(local(0,.873,.301));
        this.eye.copy(local(-.32,1.07,.68));
      }else{
        mio.hands[0]!.getWorldPosition(this.target);
        mio.hands[1]!.getWorldPosition(this.wrist);
        const right=/^(drink|buy|sort|choose|take|put|sip|pudding)/.test(clip);
        this.target.lerp(this.wrist,right?.88:.58);
        this.target.add(this.offset.set(0,right?.04:0,.093).applyAxisAngle(y,yaw));
        this.eye.copy(this.target).add(this.offset.set(right?-.62:-.505,right?.22:.394,.111).applyAxisAngle(y,yaw));
      }
      fov=38+30*m;
      // A page close-up loses the hand when it leaves the paper. Widen
      // towards the jaw before the pencil or the knuckles exit the frame.
      if((clip==="write"||clip==="draw")&&!meta?.strokes&&id!=="write__stretch"){
        const page=id.endsWith("__page");
        const reach=MathUtils.smoothstep(t,.01,.195)-MathUtils.smoothstep(t,.797,.987);
        const raised=id.endsWith("__review")?0:reach;
        this.target.lerp(local(.022,page?.834:.927,page?.36:.286),raised);
        this.eye.lerp(local(page?.504:.514,page?1.223:1.012,page?.68:.95),raised);
        fov+=(page?12:7)*raised;
      }
    }
    // Lead the wrist slightly so the hand stays inside the frame even on
    // the way up. Keep the writing shot at both ends and on a paused seek.
    if(id==="write__stretch"){
      if(kind==="hands"){
        const open=MathUtils.smoothstep(t,.007,.184)-MathUtils.smoothstep(t,.78,.977);
        const lift=MathUtils.smoothstep(t,.143,.334)-MathUtils.smoothstep(t,.62,.827);
        this.target.lerp(local(.099,.917+.217*lift,.218),open);
        this.eye.lerp(local(.344,1.142,1.089),open);
        fov+=(19+8*lift)*open;
      }else{
        const reach=MathUtils.smoothstep(t,.12,.288)-MathUtils.smoothstep(t,.68,.864);
        this.target.y+=.155*reach;
        this.eye.y+=.12*reach;
        fov+=(kind==="life"?13:22)*reach;
      }
    }else if(id==="rise"||id==="sit_down"||/^(arrive|leave)_/.test(id)){
      const up=MathUtils.smoothstep(mio.head.getWorldPosition(this.wrist).y-point.y,.993,1.20);
      this.target.y+=.128*up;
      this.eye.y+=.095*up;
      fov+=5*up;
    }
    if(clip && (this.orbit || this.zoom!==1))
      this.eye.sub(this.target).applyAxisAngle(y,this.orbit).multiplyScalar(this.zoom).add(this.target);
    const alpha=cut?1:1-Math.exp(-dt*(kind==="life"&&posture==="sit"?3.4:10));
    // Tracking at fixed relative offset avoids velocity-dependent framing lag.
    this.offset.copy(point).sub(this.lastPoint);this.lastPoint.copy(point);
    camera.position.add(this.offset).lerp(this.eye,alpha);
    this.focus.add(this.offset).lerp(this.target,alpha);
    camera.lookAt(this.focus);
    camera.fov+=(fov-camera.fov)*alpha;
    camera.updateProjectionMatrix();
    return kind;
  }
}
