import {Matrix4,Vector3,type Bone,type SkinnedMesh} from "three";
import {fitPlacket} from "./placket.ts";

type Outfit="uniform"|"home"|"pe";
function curve(x:number){
  const t=Math.min(1,Math.max(0,x));
  return t*t*(3-2*t);
}
const smooth=(a:number,b:number,d:number)=>curve((d-a)/(b-a));

// Sample the bent arm relative to the top so a turn, a staircase or a trip
// across town cannot change the fit. The two garments have separate sculpts.
function fitSleeves(top:SkinnedMesh,home:boolean){
  const weights=top.morphTargetInfluences,keys=top.morphTargetDictionary;
  if(!weights||!keys||weights.length!==(home?18:12))throw Error("澪的上衣缺少肩袖形态 "+top.name);
  const used=new Set<number>();
  const joints=new Map(top.skeleton.bones.map(b=>[b.name.replaceAll(".",""),b]));
  const points:{bone:Bone;position:Vector3}[]=[];
  function point(name:string){
    const bone=joints.get(name);
    if(!bone)throw Error("澪的上衣缺少关节 "+name);
    const position=new Vector3();
    points.push({bone,position});
    return position;
  }
  const spine=point("spine"),chest=point("chest"),left=point("upper_armL"),right=point("upper_armR");
  const hips=home?point("hips"):undefined;
  const side=(id:"L"|"R",arm:Vector3,opposite:Vector3)=>{
    const elbow=point("forearm"+id),wrist=point("hand"+id);
    function slot(name:string){
      const key=(home?"Mio10_":"Mio11_")+name+"_"+id;
      const index=keys![key];
      if(index===undefined||!Number.isInteger(index)||index<0||index>=weights!.length||used.has(index))
        throw Error("澪的肩袖形态不匹配 "+key);
      used.add(index);
      return index;
    }
    const pad=slot("Side"),reach=slot("Reach");
    if(hips){
      const shin=point("shin"+id),lap=slot("Lap"),fold=slot("Fold"),cross=slot("Cross");
      const bend=slot("Bend"),cuff=slot("Cuff"),close=slot("Close"),knee=slot("Knee");
      return ()=>{
        const a=elbow.distanceTo(spine),h=wrist.distanceTo(spine),b=arm.distanceTo(wrist);
        const c=elbow.distanceTo(chest),o=elbow.distanceTo(opposite),u=wrist.distanceTo(chest);
        weights[pad]=smooth(205,143,Math.min(a+3,c))*smooth(423,322,h);
        weights[lap]=smooth(224,145,a)*smooth(299,201,h);
        weights[fold]=smooth(287,202,b)*smooth(267,205,u)*smooth(235,174,c);
        weights[reach]=smooth(357,243,o)*smooth(277,376,h);
        weights[cross]=smooth(303,230,o)*smooth(317,380,h)*smooth(252,166,c);
        weights[bend]=smooth(201,111,b);
        weights[cuff]=smooth(336,404,b)*smooth(286,240,h)*smooth(281,225,wrist.distanceTo(hips));
        weights[close]=smooth(193,123,u)*smooth(324,246,b);
        weights[knee]=smooth(344,409,b)*smooth(150,105,wrist.distanceTo(shin));
      };
    }
    const flex=slot("Elbow"),brace=slot("Brace"),curl=slot("Curl"),near=slot("Near");
    return ()=>{
      const e=elbow.distanceTo(spine),h=wrist.distanceTo(spine),c=elbow.distanceTo(chest);
      const o=opposite.distanceTo(elbow),d=arm.distanceTo(wrist);
      weights[flex]=curve((.196-d)/.093);
      weights[reach]=curve(Math.min((.339-o)/.109,(h-.306)/.128,(.324-e)/.061,(d-.137)/.110));
      weights[brace]=curve(Math.min((c-.214)/.030,(.360-h)/.035,(d-.298)/.049,(.403-o)/.042));
      weights[curl]=curve(Math.min((.167-e)/.058,(.169-c)/.063));
      weights[near]=curve(Math.min((.189-wrist.distanceTo(chest))/.034,(.209-d)/.049,(.228-c)/.043));
      weights[pad]=curve(Math.min((.390-h)/.060,Math.max((.205-e-.34*Math.max(0,h-.210))/.040,(.194-c)/.041,(.211-h)/.031)));
    };
  };
  // The pajama sculpts were calibrated in millimetres, the track kit in metres.
  const unit=home?1000:1,basis=new Matrix4(),onLeft=side("L",left,right),onRight=side("R",right,left);
  return {
    restore(){weights.fill(0);},
    apply(){
      basis.copy(top.matrixWorld).invert();
      for(const {position,bone} of points)position.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(basis).multiplyScalar(unit);
      onLeft();onRight();
    },
  };
}

export function fitCloth(cardigan:SkinnedMesh,home?:SkinnedMesh,pe?:SkinnedMesh){
  for(const top of [home,pe])if(top&&top.skeleton!==cardigan.skeleton)throw Error("澪的上衣没有绑定到同一骨架");
  const layers={uniform:fitPlacket(cardigan),home:home&&fitSleeves(home,true),pe:pe&&fitSleeves(pe,false)};
  let active:ReturnType<typeof fitPlacket>|undefined;
  return {
    restore(){active?.restore();active=undefined;},
    apply(mode:Outfit){
      const next=layers[mode];
      if(!next)throw Error("澪的衣装尚未装入 "+mode);
      if(next!==active){active?.restore();active=next;}
      next.apply();
    },
  };
}
