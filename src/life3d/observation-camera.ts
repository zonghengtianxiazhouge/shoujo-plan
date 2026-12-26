import { MathUtils, PerspectiveCamera, Spherical, Vector3 } from "three";

export type CameraMode = "auto" | "free" | "fixed";
interface Limits {pan:number; orbit:number; zoom:number}
const indoor = {pan:.95, orbit:1.18, zoom:1.60}, outdoor = {pan:4.2, orbit:Math.PI, zoom:2.25};
// The authored camera, target and FOV live at *each fixture* in places.json.
// Only free-camera travel is shared by places of a similar physical scale.
const limits:Readonly<Record<string,Limits>> = {
  room:{pan:.78,orbit:.95,zoom:1.35}, classroom:{pan:1.35,orbit:1.25,zoom:1.68},
  rooftop:{pan:2.3,orbit:2.4,zoom:1.85}, field:{pan:8,orbit:Math.PI,zoom:3},
};
const clamp=MathUtils.clamp;
class Pose {
  eye=new Vector3();
  at=new Vector3();
  fov=40;
  copy(p:Pose){this.eye.copy(p.eye);this.at.copy(p.at);this.fov=p.fov;return this;}
  read(c:PerspectiveCamera,distance:number){
    this.eye.copy(c.position);
    // Three's lookAt has already set the camera rotation; no scene traversal.
    this.at.set(0,0,-distance).applyQuaternion(c.quaternion).add(c.position);
    this.fov=c.fov;
  }
}

/** Local observer state only. Modes never receive a simulation port or save object.
 * The authored tracker continues in the background without the viewer moving it.
 * Manual views are pinned to world space until the physical place changes. */
export class ObservationCamera {
  readonly camera=new PerspectiveCamera();
  private selected:CameraMode="auto";
  private authored=new Pose();
  private displayed=new Pose();
  private manual=new Pose();
  private desired=new Pose();
  private origin=new Vector3();
  private forward=new Vector3();
  private side=new Vector3();
  private upward=new Vector3();
  private offset=new Vector3();
  private starting=new Spherical();
  private spherical=new Spherical();
  private policy:Limits=indoor;
  private place="";
  private privateShot=false;
  private story=false;
  private dirty=false;
  private settle=false;
  private floor=0;
  private distance_=1;

  get mode(){return this.selected;}
  get distance(){return this.distance_;}
  get storyFocus(){return this.story&&!this.privateShot;}
  get private(){return this.privateShot;}
  get moving(){
    return !(this.displayed.eye.distanceToSquared(this.desired.eye)<.000001&&
      this.displayed.at.distanceToSquared(this.desired.at)<.000001&&Math.abs(this.displayed.fov-this.desired.fov)<.006);
  }
  reset(){this.place="";this.selected="auto";this.privateShot=false;this.story=false;this.dirty=false;this.settle=false;}
  setMode(mode:CameraMode){
    if(this.privateShot || this.selected===mode)return;
    if(mode!=="auto" && this.place){
      // Lock the actual view, not a new default or the previous moving subject.
      this.manual.copy(this.story?this.authored:this.displayed);
      this.pivot();
    }
    this.settle=mode==="auto";this.selected=mode;
  }
  setStoryFocus(value:boolean){
    const active=value&&!this.privateShot;
    if(active===this.story)return false;
    this.story=active;this.settle=true;return true;
  }
  /** Drop the old view before ANY private frame can be shown or manipulated. */
  guard(isPrivate:boolean) {
    if(this.privateShot===isPrivate)return;
    this.privateShot=isPrivate;this.story=false;this.dirty=false;this.settle=false;this.place="";
  }
  recenter(){
    if(this.selected!=="free" || this.privateShot || this.story || !this.place)return;
    this.manual.copy(this.authored);this.pivot();this.dirty=true;
  }
  private pivot(){
    this.origin.copy(this.manual.at);
    this.starting.setFromVector3(this.offset.subVectors(this.manual.eye,this.origin));
    this.spherical.copy(this.starting);
  }
  private get canMove(){return this.selected==="free" && !this.privateShot && !this.story && !!this.place;}
  /** Angles in radians, pan in fractions of the viewport, zoom multiplicative. */
  orbit(yaw:number,pitch:number){
    if(!this.canMove||!Number.isFinite(yaw+pitch))return;
    const s=this.spherical,o=this.starting,span=this.policy.orbit;
    s.theta=clamp(s.theta+yaw,o.theta-span,o.theta+span);
    s.phi=clamp(s.phi+pitch,.34,Math.PI*.53);
    this.dirty=true;
  }
  pan(x:number,y:number) {
    if(!this.canMove||!Number.isFinite(x+y))return;
    this.forward.setFromSpherical(this.spherical).normalize();
    this.side.set(this.forward.z,0,-this.forward.x).normalize();
    this.upward.crossVectors(this.forward,this.side).normalize();
    const scale=2*this.spherical.radius*Math.tan(MathUtils.degToRad(this.manual.fov/2));
    this.manual.at.addScaledVector(this.side,x*scale).addScaledVector(this.upward,y*scale);
    this.manual.at.sub(this.origin).clampLength(0,this.policy.pan).add(this.origin);
    this.manual.at.y=Math.max(this.floor+.18,this.manual.at.y);
    this.dirty=true;
  }
  dolly(factor:number) {
    if(!this.canMove||!(factor>0)||!Number.isFinite(factor))return;
    this.spherical.radius=clamp(this.spherical.radius*factor,
      Math.max(.20,this.starting.radius*.52),Math.max(.35,this.starting.radius*this.policy.zoom));
    this.dirty=true;
  }

  update(base:PerspectiveCamera,distance:number,place:string,inside:boolean,floor:number,isPrivate:boolean,
    dt:number,cut:boolean,reduced:boolean,canTravel?:(from:Vector3,to:Vector3)=>boolean){
    this.guard(isPrivate);
    const change=this.place!==place;
    this.authored.read(base,distance);
    this.floor=floor;
    if(change){
      this.place=place;this.policy=limits[place]??(inside?indoor:outdoor);
      this.manual.copy(this.authored);this.pivot();this.dirty=false;this.settle=false;
    }
    if(this.dirty&&!isPrivate){
      this.offset.setFromSpherical(this.spherical).add(this.manual.at);
      this.offset.y=Math.max(this.floor+.32,this.offset.y);
      // Test only input changes against building meshes; never raycast on idle frames.
      if(!canTravel || canTravel(this.manual.eye,this.offset))this.manual.eye.copy(this.offset);
      else {this.manual.at.copy(this.displayed.at);this.manual.eye.copy(this.displayed.eye);
        this.spherical.setFromVector3(this.offset.subVectors(this.manual.eye,this.manual.at));}
      this.dirty=false;
    }
    const automatic=this.selected==="auto";
    const goal=this.desired.copy(isPrivate||automatic||this.story?this.authored:this.manual);
    if(this.story){
      // One modest push-in; the current action and authored eyeline remain visible.
      // Optical push instead of passing the camera through desks or other actors.
      goal.fov=2*MathUtils.radToDeg(Math.atan(.79*Math.tan(MathUtils.degToRad(goal.fov/2))));
    }
    // A new map/forbidden shot is a cut, never a flight through walls or across actors.
    // Free and fixed cameras do not follow fixture/locomotion cuts within the same place.
    const snap=isPrivate||change||reduced||(!this.settle && (!automatic || cut));
    const t=snap?1:-Math.expm1(-Math.max(0,Math.min(.1,dt))*(this.settle?8:14));
    if(snap)this.displayed.copy(goal);
    else {
      this.displayed.eye.lerp(goal.eye,t);this.displayed.at.lerp(goal.at,t);
      this.displayed.fov+=(goal.fov-this.displayed.fov)*t;
    }
    if(this.settle && !this.moving){
      this.displayed.copy(goal);this.settle=false;
    }
    const c=this.camera;
    c.near=base.near;c.far=base.far;c.position.copy(this.displayed.eye);c.lookAt(this.displayed.at);
    if(c.aspect!==base.aspect||c.fov!==this.displayed.fov||change){
      c.aspect=base.aspect;c.fov=this.displayed.fov;c.updateProjectionMatrix();
    }
    this.distance_=this.displayed.eye.distanceTo(this.displayed.at);return c;
  }
}
