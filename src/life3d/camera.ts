import { PerspectiveCamera, Vector3 } from "three";
import type { Anchor, Posture } from "./catalog.ts";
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

  set(anchor:Anchor,mio:Mio,clip:string,posture:Posture,dt:number,cut:boolean){
    const root=mio.root,point=root.position,yaw=root.rotation.y;
    const camera=this.camera, m=Math.max(0,1-camera.aspect);
    const local=(x:number,h:number,z:number)=>this.offset.set(x,h,z).applyAxisAngle(y,yaw).add(point);
    const kind=clip==="" || posture==="transition" ? "life" :
      this.framing==="hands" && !hands.has(clip) ? "life" : this.framing;
    let fov=anchor.fov;
    this.offset.copy(point).sub(this.centre.fromArray(anchor.position));
    this.eye.fromArray(anchor.camera).add(this.offset);
    this.target.fromArray(anchor.target).add(this.offset);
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
    }else if(kind==="hands"){
      // Right shoulder, with sight of the point of contact on the page.
      if(["write","draw","lesson"].includes(clip)){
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
    }
    if(this.orbit || this.zoom!==1)
      this.eye.sub(this.target).applyAxisAngle(y,this.orbit).multiplyScalar(this.zoom).add(this.target);
    const alpha=cut?1:1-Math.exp(-dt*10);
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
