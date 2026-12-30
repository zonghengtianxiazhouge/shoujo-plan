import {
  AnimationMixer, Bone, LoopOnce, Mesh,
  type AnimationAction, type AnimationClip, type Object3D,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { Expression } from "../observation/town.ts";
import { familyOf, type Clips } from "./catalog.ts";
import { marks } from "./ink.ts";
import { closeStride } from "./pivot-feet.ts";
import { Drape } from "./drape.ts";
import { MioWardrobe } from "./wardrobe.ts";
import { Attention } from "./attention.ts";
import { prepareCastViews } from "./cast-views.ts";
import { VoiceMotion } from "./voice-motion.ts";
import type { Gesture, VisualReply } from "../interaction/voice-book.ts";

const faceKeys = ["BlinkL","BlinkR","LookLeft","LookRight","LookUp","LookDown",
  "MouthA","MouthI","MouthU","MouthE","MouthO","Smile","Tired","Sad","Surprise","Upset"];
const sin=Math.sin;
const faceContact=new Set(["lesson__recall","music","music__adjust","music__chorus","stand__tuck","bench__drift",
  "bench__breeze","sit__think","window__shade","browse__near","movie__react","write__rest","draw__rest"]);
const bookish=(clip:string)=>["read","write","flip","draw"].includes(clip);
export const smooth=(x:number)=>x<0?0:x>=1?1:x*x*(3-2*x);

function curve(keys:[number,number][],t:number){
  for(let i=1;i<keys.length;i++){
    const [y,b]=keys[i]!;
    if(t>y)continue;
    const [x,a]=keys[i-1]!;
    return a+(b-a)*smooth((t-x)/(y-x));
  }
  return keys.at(-1)![1];
}

export class Mio {
  readonly root:Object3D;
  readonly head:Object3D;
  readonly hands:Object3D[];
  readonly drape:Drape;
  readonly wardrobe:MioWardrobe;
  private readonly releaseViews:()=>void;
  private mixer:AnimationMixer;
  private animations:Map<string,AnimationClip>;
  private action:AnimationAction|undefined;
  private props:Object3D[]=[];
  private tray:Object3D|undefined;
  private faces:Mesh[]=[];
  private attention:Attention;
  private name="";
  private marks:Map<string,Mesh>;
  private previous:AnimationAction|undefined;
  private blend=1;
  private clips:Clips;
  private replyAt=-10;
  private motion:VoiceMotion;
  private sign:{gesture:Gesture;silent:boolean;age:number}|undefined;
  private moods:Record<Expression,number>={Calm:1,Tired:0,Smile:0,Sad:0,Surprise:0,Upset:0};
  private lastExpression=-1;

  constructor(gltf:Pick<GLTF,"scene"|"animations">,clips:Clips){
    this.clips=clips;
    this.root=gltf.scene;
    this.drape=new Drape(this.root);
    this.marks=marks(clips);
    for(const mesh of this.marks.values())this.root.add(mesh);
    this.head=this.root.getObjectByName("head")!;
    this.hands=["handL","handR"].map(id=>this.root.getObjectByName(id)!);
    this.attention=new Attention(this.root);
    this.motion=new VoiceMotion(this.root);
    this.mixer=new AnimationMixer(this.root);
    this.animations=new Map(gltf.animations.map(a=>[a.name,a]));
    for(const key in clips)if(!this.animations.has(key))throw new Error("模型里没有动作 "+key);
    this.root.traverse(o=>{
      if(o.name.startsWith("prop_") && !(o instanceof Bone))this.props.push(o);
      if(o.name==="prop_tray")this.tray=o;
      if(o instanceof Mesh && o.morphTargetDictionary?.BlinkL!==undefined)this.faces.push(o);
    });
    this.releaseViews=prepareCastViews(this.root);
    this.wardrobe=new MioWardrobe(this.root);
  }
  clearReaction(){this.replyAt=-10;this.sign=undefined;}
  react(time:number,response:VisualReply=true){
    this.replyAt=typeof response==="object"?-10:time;
    this.sign=typeof response==="object"?{gesture:response.gesture,silent:response.silent,age:0}:undefined;
  }
  get gesture(){return this.sign;}
  advanceGesture(dt:number){
    if(this.sign&&(this.sign.age+=dt)>4.6)this.clearReaction();
  }
  motionClip(id:string){return this.animations.get(id);}
  visibleProps(){return this.props.filter(o=>o.visible).map(o=>o.name);}
  restore(){
    this.wardrobe.restore();
    this.drape.restore();
  }
  reset(){
    this.wardrobe.reset();
    this.drape.clear();
    this.clearReaction();this.lastExpression=-1;
    this.name="";this.blend=1;this.action=this.previous=undefined;
    this.mixer.stopAllAction();
  }

  visibleInk(){return [...this.marks].filter(([,mesh])=>mesh.visible).map(([id])=>id);}
  pose(clip:string, at:number, dt:number, cut:boolean, ink?:readonly string[], softenedWalkEntry=false,hotMeal=false,gather=0) {
    this.restore();
    const meta=this.clips[clip]!,paper=meta.props.includes("prop_notes")||meta.props.includes("prop_sketch");
    for(const [name,mesh] of this.marks)
      mesh.visible=!!ink&&paper&&(ink.includes(name)||name===clip&&at>=meta.seconds*.94);
    this.attention.restore();
    this.motion.restore();
    if(clip!==this.name){
      this.previous?.stop();
      const old=this.action;
      // Allocate track interpolants only for gestures actually observed.
      const action=this.action=this.mixer.clipAction(this.animations.get(clip)!);
      action.setLoop(LoopOnce,1);action.clampWhenFinished=true;
      const prev=this.clips[this.name];
      // Do not interpolate the global transforms of a pen and a different prop.
      // Pen and paper keep their mounts during the hand-off. The extra
      // ink mesh for a live stroke must not cause a hard cut in the arm.
      const sameTool=prev && (clip.startsWith("leave_")||this.name.startsWith("arrive_")) &&
        ["prop_pen","prop_pencil"].some(p=>
        prev.props.includes(p)&&meta.props.includes(p));
      const blend=old && !cut && (!meta.stride||softenedWalkEntry) && (prev!.posture===meta.posture ||
        prev!.posture==="transition" || meta.posture==="transition") &&
        (sameTool || prev!.props.join()===meta.props.join());
      if(!blend)old?.stop();
      this.previous=blend?old:undefined;
      this.blend=blend?0:1;
      action.reset().play();action.paused=true;
      this.name=clip;
      for(const o of this.props)o.visible=meta.props.includes(o.name);
    }
    if(this.tray)this.tray.visible=meta.props.includes("prop_tray")||hotMeal&&meta.props.includes("prop_bento");
    if(this.previous){
      const seconds=clip.startsWith("leave_")?.52:.22;
      this.blend=cut?1:Math.min(1,this.blend+dt/seconds);
      this.previous.setEffectiveWeight(1-smooth(this.blend));
      if(this.blend>=1){this.previous.stop();this.previous=undefined;}
    }
    const action=this.action!;
    action.setEffectiveWeight(smooth(this.blend));
    action.time=Math.min(at,action.getClip().duration);
    if(gather){
      const key=clip==="walk"?"sit_down":clip.replace(/_walk$/,"_down");
      closeStride(action,this.animations.get(key)!,gather);
    }else this.mixer.update(0);
  }

  express(time:number, mood:Expression, partnerYaw:number, cameraYaw:number, at:number, glance=0,sharing=false,focus?:{yaw:number;pitch:number}) {
    const ease=this.lastExpression<0 || time<=this.lastExpression?1:1-Math.exp(-9*(time-this.lastExpression));
    this.lastExpression=time;
    const moods=this.moods;
    for(const k of Object.keys(moods) as Expression[])
      moods[k]+=ease*(Number(k===mood)-moods[k]);
    const clip=familyOf(this.name), asleep=clip==="sleep",meta=this.clips[this.name]!;
    const fraction=at/meta.seconds;
    const still=/__(pause|check|portion|roll)$/.test(this.name);
    const bite=!still&&(clip==="eat"||clip==="pudding"||(clip==="toast"&&!!meta.mouthContact));
    const drink=!still&&["drink","drink_sit","drink_milk","sip"].includes(clip);
    // Do not pull her head away from a spoon, cup rim, towel or earpiece.
    const free=bite||drink?1-smooth((fraction-.12)/.14)*smooth((.89-fraction)/.13):1;
    const shut=meta.eyesClosed?curve(meta.eyesClosed,fraction):0;
    const pinned=asleep||clip==="call"||clip==="wash"||this.name.endsWith("__wipe")||faceContact.has(this.name)||meta.lockHead;
    const move=this.sign?.gesture, replyAge=this.sign?.age??time-this.replyAt;
    if(move&&!asleep)this.motion.apply(move,replyAge,this.props);
    const reply=asleep?0:free*(1-shut)*smooth(replyAge/.35)*smooth((4.6-replyAge)/.52);
    const turning=clip==="talk_sit"||clip==="listen_sit"||clip==="gaze_sit"||(sharing&&clip==="lesson");
    const talk=clip==="talk"||clip==="talk_sit"||clip==="call"&&!["call__listen","call__ponder"].includes(this.name);
    const across=clip==="walk"?.23:clip==="jog"?.11:bookish(clip)?.025:.06;
    const pulseAt=(t:number,span:number)=>smooth(1-Math.abs(replyAge-t)/span);
    const shift=move==="look"?.55*(pulseAt(1.2,1)-pulseAt(2.9,1.1)):
      move==="shake"?.39*Math.sin((replyAge-.5)*6)*smooth((replyAge-.45)/.5)*smooth((3.2-replyAge)/.5):0;
    const nod=move==="nod"?.34*(pulseAt(1.18,.5)+.85*pulseAt(2.25,.55)):0;
    const attending=focus&&!pinned&&!move?focus:undefined;
    const gaze=attending?attending.yaw:pinned&&!move?0:((turning?partnerYaw:0)+across*glance*free)*(1-reply)+(move==="look"?0:cameraYaw)*reply+shift;
    this.attention.look(gaze,attending?.pitch??nod);
    const beat=(time+.52*sin(time*.49)+.81*sin(time*.217))%4.65;
    let blink=asleep?1:Math.max(shut,smooth((beat-3.4)/.066)*smooth((3.61-beat)/.12));
    if(clip==="lie_down")blink=Math.max(blink,smooth((at-this.clips[clip]!.seconds+.6)/.6));
    if(clip==="get_up")blink=Math.max(blink,1-smooth(at/.45));
    const book=bookish(clip);
    let lookingDown=clip==="write"||clip==="draw"
      ? smooth(fraction/.065)*smooth((.92-fraction)/.12)
      : clip==="lesson"?smooth((fraction-.33)/.15)*smooth((.92-fraction)/.16):book?1:0;
    if(meta.lookDown)lookingDown=curve(meta.lookDown,fraction);
    if(attending)lookingDown=Math.min(1,2.26*attending.pitch);
    const side=meta.lookAcross ? .65*curve(meta.lookAcross,fraction)*(1-reply) + gaze*.4 :
      .11*sin(time*(book?1.43:.51))+gaze*.4+.08*glance*free;
    const phrase=smooth(fraction/.08)*smooth((.94-fraction)/.08);
    // The cup, straw or spoon follows the retimed hands, not a fixed fraction
    // of the clip. Original (unretimed) previews use the authored fractions.
    const lips=meta.mouthContact?curve(meta.mouthContact,fraction):
      bite?smooth((fraction-.36)/.056)*smooth((.50-fraction)/.06):
      drink?smooth((fraction-.30)/.07)*smooth((.70-fraction)/.08):0;
    const voice=asleep||this.sign?.silent?0:Math.max(reply,talk?.68*phrase:0);
    const pulse=voice*(.23+.18*sin(time*18)+.04*sin(time*43));
    for (const face of this.faces) {
      const dict=face.morphTargetDictionary!, weights=face.morphTargetInfluences!;
      const set=(name:string,value:number)=>{if(dict[name]!==undefined)weights[dict[name]!]=value;};
      for(const key of faceKeys)set(key,0);
      set("BlinkL",blink);set("BlinkR",blink);
      if(asleep)continue;
      set(side>0?"LookLeft":"LookRight",Math.abs(side));
      set("LookDown",(.03+.58*lookingDown)*(1-reply));
      for(const key of ["Tired","Sad","Upset"] as const)set(key,.68*moods[key]);
      set("Surprise",.68*moods.Surprise+.46*moods.Calm*reply*smooth((1.05-replyAge)/.54));
      set("Smile",.74*moods.Smile+moods.Calm*((move==="look"?0:.53)*reply*smooth((replyAge-.75)/.7)+(clip==="music"?.23:0)));

      set("MouthA",pulse*(1-lips)+(bite?.66*lips:0));
      set("MouthU",drink?lips:0);
      set(sin(time*9)>0?"MouthI":"MouthO",voice*(1-lips)*Math.abs(sin(time*9))*.28);
      const weight=(name:string)=>weights[dict[name]!]??0;
      const close=blink*(1-.095*weight("Smile")-.32*weight("Sad")-.425*weight("Tired")-.19*weight("Upset"));
      set("BlinkL",close);set("BlinkR",close);
    }
  }
  dispose(){this.wardrobe.reset();this.releaseViews();this.mixer.stopAllAction();this.mixer.uncacheRoot(this.root);}
}
