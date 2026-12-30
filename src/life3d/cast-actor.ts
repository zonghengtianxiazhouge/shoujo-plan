import { AnimationMixer, Bone, Mesh, Quaternion, SkinnedMesh, Vector3, type Object3D } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { closeStride } from "./pivot-feet.ts";
import { Drape, sampleJoints } from "./drape.ts";
import { Attention } from "./attention.ts";
import { prepareCastViews } from "./cast-views.ts";
import { MioWardrobe } from "./wardrobe.ts";
import wardrobeSlots from "./cast-wardrobe.json" with { type:"json" };

export const cast = {
  mio:        { name:"朝仓澪",     height:151, world:"lead",     outfit:"雾蓝睡衣" },
  chinatsu:   { name:"藤原千夏",   height:155, world:"chinatsu", outfit:"训练服" },
  new_friend: { name:"小林诗织", height:158, world:"shiori",   outfit:"训练服" },
  rina:       { name:"水野莉奈",   height:163, world:"rina",     outfit:"训练服" },
} as const;
export type CastId = keyof typeof cast;
export const castIds = Object.keys(cast) as CastId[];
export function companionAsset(id:string):CastId|undefined {
  if(id==="shiori" || id==="new_friend" || id==="new-friend")return "new_friend";
  if(id==="chinatsu" || id==="rina")return id;
}
export const actorFile=(id:CastId)=>id==="mio"?"mio.glb":`characters/${id}/rigged.glb`;

// These are Blender fit comparisons, not expressions or live cloth controls.
// Leaving even a zero-weight target on the uniform makes Three allocate a
// morph texture and compile separate colour, lamp and sun programs for it.
const fitKeys=new Set(["OriginalCoveredVolume","LongerHem","OriginalSkirtFit"]);
export function omitIdleFitKeys({scene,animations}:Pick<GLTF,"scene"|"animations">){
  if(animations.some(c=>c.tracks.some(t=>t.name.includes("morphTargetInfluences"))))return;
  const pieces:Mesh[]=[];
  scene.traverse(o=>{if(o instanceof Mesh&&o.morphTargetInfluences?.length)pieces.push(o);});
  // All users of shared geometry must agree. Leave future rigs intact.
  if(!pieces.every(o=>{
    const weights=o.morphTargetInfluences!,keys=Object.keys(o.morphTargetDictionary??{});
    return keys.length===weights.length&&keys.every(k=>fitKeys.has(k))&&weights.every(w=>w===0);
  }))return;
  for(const piece of pieces){
    piece.geometry.morphAttributes={};
    piece.morphTargetInfluences=undefined;
    piece.morphTargetDictionary=undefined;
  }
}

const clean=(name:string)=>name.toLowerCase().replace(/[^a-z0-9]/g,"");
const point=new Vector3(), segment=new Vector3(), offset=new Vector3();
type Capsule={a:Object3D;b:Object3D;start:Vector3;end:Vector3;radius:number};
type Probe={bone:Bone;tip:Vector3;rest:Quaternion;final:Quaternion;allowed:number[];capsules:Capsule[];maxAngle:number};

function distanceToTube(p:Vector3,c:Capsule) {
  segment.subVectors(c.end,c.start);
  const t=Math.max(0,Math.min(1,offset.subVectors(p,c.start).dot(segment)/Math.max(1e-12,segment.lengthSq())));
  return offset.addScaledVector(segment,-t).length()-c.radius;
}

/** Spring motion from the game's Drape is measured against moving torso, arm and leg capsules. */
class ContactDrape {
  readonly cloth:Drape;
  private probes:Probe[]=[];
  private capsules:Capsule[]=[];
  private sample:()=>void;
  contacts=0;
  maxAngle=0;
  constructor(root:Object3D,height:number) {
    this.cloth=new Drape(root);
    const bone=(name:string)=>{const b=root.getObjectByName(name);if(!(b instanceof Bone))throw Error("角色缺少关节 "+name);return b;};
    const capsule=(a:string,b:string,r:number)=>{
      const c={a:bone(a),b:bone(b),start:new Vector3(),end:new Vector3(),radius:r*height/1.51};
      this.capsules.push(c);return c;
    };
    const torso=capsule("chest","neck",.080);
    const arms=["L","R"].flatMap(s=>[capsule("upper_arm"+s,"forearm"+s,.054),capsule("forearm"+s,"hand"+s,.046)]);
    const thighs=["L","R"].map(s=>capsule("thigh"+s,"shin"+s,.070));
    const add=(name:string,length:number,capsules:Capsule[],maxAngle:number)=>{
      const b=bone(name), child=b.children.find((o):o is Bone=>o instanceof Bone && o.name.endsWith("lower"));
      // In the project armature local +Y runs down each lock and each panel.
      const tip=child ? child.position.clone() : new Vector3(0,length*height/1.51,0);
      this.probes.push({bone:b,tip,rest:new Quaternion(),final:new Quaternion(),allowed:[],capsules,maxAngle});
    };
    for(const side of ["back","frontL","frontR"])for(const depth of ["upper","lower"])
      add("hair"+side+depth,side==="back"?.18:.105,[torso,...arms],depth==="upper"?.19:.24);
    for(const side of ["L","R"])for(const face of ["front","back"])
      add("skirt"+face+side,.17,thighs,.18);
    this.sample=sampleJoints(root,[...this.capsules.flatMap(c=>[c.a,c.b]),...this.probes.map(g=>g.bone)]);
  }
  clear(){this.cloth.clear();this.contacts=0;this.maxAngle=0;}
  restore(){this.cloth.restore();}
  step(dt:number,t:number,seated:boolean,air:number,clip:string,cut:boolean) {
    this.sample();
    for(const c of this.capsules){
      c.start.setFromMatrixPosition(c.a.matrixWorld);
      c.end.setFromMatrixPosition(c.b.matrixWorld);
    }
    for(const g of this.probes){
      g.rest.copy(g.bone.quaternion);point.copy(g.tip).applyMatrix4(g.bone.matrixWorld);
      for(let i=0;i<g.capsules.length;i++)g.allowed[i]=Math.min(0,distanceToTube(point,g.capsules[i]!))-.0015;
    }
    this.cloth.apply(dt,t,seated?"sit":"stand",air,clip,cut);
    this.contacts=0;this.maxAngle=0;
    for(const g of this.probes){
      g.final.copy(g.bone.quaternion);
      const angle=g.rest.angleTo(g.final);
      if(angle<1e-6)continue;
      let max=Math.min(1,g.maxAngle/angle);
      const allowed=(amount:number)=>{
        g.bone.quaternion.slerpQuaternions(g.rest,g.final,amount);
        // Probes run from upper to lower; only this joint changes while
        // narrowing the allowed angle against the baked contact distance.
        g.bone.updateWorldMatrix(false,false);
        point.copy(g.tip).applyMatrix4(g.bone.matrixWorld);
        return g.capsules.every((c,i)=>distanceToTube(point,c)>=g.allowed[i]!);
      };
      if(!allowed(max)){
        let lo=0,hi=max;this.contacts++;
        for(let i=0;i<6;i++){
          const mid=(lo+hi)/2;
          if(allowed(mid))lo=mid;else hi=mid;
        }
        max=lo;allowed(max);
      }
      this.maxAngle=Math.max(this.maxAngle,angle*max);
    }
  }
}

export class CastActor {
  readonly root:Object3D;
  readonly bones=new Map<string,Bone>();
  readonly clips=new Map<string,GLTF["animations"][number]>();
  readonly dynamics:ContactDrape;
  readonly wardrobe?:MioWardrobe;
  readonly skinCount:number;
  readonly original:Object3D[]=[];
  readonly alternate:Object3D[]=[];
  private readonly releaseViews:()=>void;
  private mixer:AnimationMixer;
  private attention:Attention;
  private active?:ReturnType<AnimationMixer["clipAction"]>;
  clip=""; alternateOn=false;
  readonly id:CastId;
  constructor(id:CastId,data:GLTF,home?:Object3D) {
    this.id=id;
    this.root=data.scene;
    this.root.userData.castAsset=id;
    const clothing=id==="mio"?undefined:wardrobeSlots[id];
    const defaultWear=new Set(clothing?.uniform.show.map(clean));
    const trainingWear=new Set(clothing?.training.show.map(clean));
    let count=0;
    this.root.traverse(o=>{
      if(o instanceof Bone){this.bones.set(clean(o.name),o);return;}
      if(o instanceof SkinnedMesh)count++;
      const raw=clean(o.userData.name??o.name);
      if(o.name.startsWith("prop_"))o.visible=false;
      if(defaultWear.has(raw))this.original.push(o);
      if(trainingWear.has(raw)){this.alternate.push(o);o.visible=false;}
      if(o instanceof Mesh)o.frustumCulled=false;
    });
    this.skinCount=count;
    if(!count)throw Error("没有蒙皮网格 "+id);
    this.mixer=new AnimationMixer(this.root);
    this.attention=new Attention(this.root);
    for(const c of data.animations)this.clips.set(c.name,c);
    if(id==="mio" && !this.clips.has("idle") && this.clips.has("stand"))this.clips.set("idle",this.clips.get("stand")!);
    for(const name of ["idle","walk","sit"])if(!this.clips.has(name))throw Error(id+" 缺少共享动作 "+name);
    this.dynamics=new ContactDrape(this.root,cast[id].height/100);
    this.releaseViews=prepareCastViews(this.root);
    if(id==="mio"){
      this.wardrobe=new MioWardrobe(this.root);
      this.original.push(...this.wardrobe.uniform);
      if(home){
        // The cast inspector paints the whole actor after construction.
        this.wardrobe.install({home},()=>{});
        this.alternate.push(this.wardrobe.pajamas!);
      }
    }
  }
  get canChange(){return this.original.length>0 && this.alternate.length>0;}
  wear(alternate:boolean) {
    if(!this.canChange)return false;
    this.alternateOn=alternate;
    if(this.wardrobe){this.wardrobe.wear(alternate?"home":"uniform");return true;}
    for(const o of this.original)o.visible=!alternate;
    for(const o of this.alternate)o.visible=alternate;
    return true;
  }
  // The inspector presents this pose directly. In company the hands and
  // foot placement still need to settle before the wardrobe can be fitted.
  pose(name:string,time:number,dt:number,dynamic:boolean,air=.023,hardCut=false,turn=0,gather=0,
    layers:"all"|"body"="all") {
    const clip=this.clips.get(name);
    if(!clip)throw Error(this.id+" 缺少动作 "+name);
    const wardrobe=layers==="all"?this.wardrobe:undefined;
    wardrobe?.restore();
    this.dynamics.restore();
    this.attention.restore();
    const change=this.clip!==name;
    if(change){
      this.dynamics.clear();
      this.active?.stop();
      this.active=this.mixer.clipAction(clip).reset().play();
      this.active.paused=true;this.clip=name;
    }
    this.active!.time=((time%clip.duration)+clip.duration)%clip.duration;
    if(gather)closeStride(this.active!,this.clips.get("sit_down")!,gather);
    else this.mixer.update(0);
    this.attention.look(turn);
    if(dynamic && name!=="sit_down" && name!=="rise")this.dynamics.step(Math.min(Math.max(dt,0),.1),time,name==="sit",air,name,change||hardCut);
    else this.dynamics.clear();
    wardrobe?.apply(name,this.active!.time,dt,name==="sit"?"sit":"stand",change||hardCut,dynamic);
    return this.active!.time;
  }
  free(){this.wardrobe?.reset();this.releaseViews();this.dynamics.clear();this.mixer.stopAllAction();this.mixer.uncacheRoot(this.root);}
}
