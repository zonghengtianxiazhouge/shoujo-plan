import { Quaternion, type Object3D } from "three";
import poses from "./voice-poses.json" with {type:"json"};
import type { Gesture } from "../interaction/voice-book.ts";

const ease=(x:number)=>x<=0?0:x>=1?1:x*x*(3-2*x);
const joint=(name:string,root:Object3D)=>{
  const bone=root.getObjectByName(name);
  if(!bone)throw Error("动作缺少骨骼 "+name);
  return {bone,pose:new Quaternion()};
};
const read=(q:Quaternion,a:number[],i:number)=>q.set(a[i+1]!,a[i+2]!,a[i+3]!,a[i+4]!).normalize();

// Blend only matched joints from the artist's takes over the seated routine.
// Never switch the character, advance the day or replace the active life action.
export class VoiceMotion {
  private tracks:Record<"heart"|"wave",{bone:Object3D;pose:Quaternion;keys:number[]}[]>;
  private changed:{bone:Object3D;pose:Quaternion}[]=[];
  private hidden:Object3D[]=[];
  private a=new Quaternion();
  private b=new Quaternion();
  constructor(root:Object3D){
    const tracks=(clip:Record<string,number[]>)=>Object.entries(clip).map(([id,keys])=>({...joint(id,root),keys}));
    this.tracks={heart:tracks(poses.heart),wave:tracks(poses.wave)};
  }
  restore(){
    for(const {bone,pose} of this.changed)bone.quaternion.copy(pose);
    for(const mesh of this.hidden)mesh.visible=true;
    this.changed.length=this.hidden.length=0;
  }
  apply(move:Gesture,age:number,props:readonly Object3D[]){
    const throwHand=move==="rock"||move==="paper"||move==="scissors";
    const hands=move==="heart"||move==="wave"||throwHand;
    const weight=ease(age/.42)*ease((4.25-age)/.48);
    if(!weight)return;
    // Hold the left hand still for the reveal. Fingers bend in their own
    // local axes over the existing take, never on the shared skeleton at rest.
    const ms=throwHand?Math.min(1550,age*1400):move==="heart"?Math.min(3500,age*850):hands?age*980:1400;
    for(const track of this.tracks[move==="heart"?"heart":"wave"]){
      const {bone,pose,keys}=track;
      if(!hands&&bone.name!=="head"&&bone.name!=="neck")continue;
      pose.copy(bone.quaternion);
      this.changed.push(track);
      let i=0;
      while(i+5<keys.length&&keys[i+5]!<=ms)i+=5;
      read(this.a,keys,i);
      if(i+5<keys.length)this.a.slerp(read(this.b,keys,i+5),Math.max(0,(ms-keys[i]!)/(keys[i+5]!-keys[i]!)));
      bone.quaternion.slerp(this.a,weight);
      if(throwHand&&bone.name.endsWith("L")){
        const finger=/^(index|middle|ring|little|thumb)0([123])L$/.exec(bone.name);
        if(!finger)continue;
        const part=finger[1],segment=Number(finger[2]);
        const curl=move==="rock"||move==="scissors"&&(part==="little"||part==="ring");
        const closeBy=weight*ease((age-.44)/.47);
        if(part==="thumb"){
          if(move!=="paper")bone.rotateX(.5*closeBy);
        }else if(curl)bone.rotateX((segment===1?.94:segment===2?1.35:1.02)*closeBy);
        else{
          bone.rotateX(-.12*closeBy);
          if(move==="scissors"&&segment===1)bone.rotateZ((part==="index"?.21:-.18)*closeBy);
        }
      }
    }
    if(hands&&weight>.12)for(const mesh of props){
      if(mesh.visible&&(move==="heart"&&mesh.name==="prop_pen"||mesh.name==="prop_novel")){
        this.hidden.push(mesh);mesh.visible=false;
      }
    }
  }
}
