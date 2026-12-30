import {Group, SkinnedMesh, type Object3D, type Skeleton} from "three";
import {fitArms, type Outfit} from "./mio-fit/arms.ts";
import {fitCloth} from "./mio-fit/cloth.ts";
import {fitHair} from "./mio-fit/hair.mjs";

type Paint=(group:Object3D)=>void;
type Patterns={home?:Object3D;pe?:Object3D};
const homePieces=["Mio10_Top","Mio10_CollarBase","Mio10_Notions","Mio10_Pants","Mio10_Inset",
  "Mio10_CottonSocks","Mio10_SlipperSole","Mio10_SlipperTerry","Mio10_SlipperVamp","Mio10_SlipperMoon"];
const pePieces=["Training_Top","Training_Details","Training_Pants","Training_Socks","Runners"];

function mesh(root:Object3D,name:string){
  const m=root.getObjectByName(name);
  if(!(m instanceof SkinnedMesh))throw Error("澪的衣装缺少蒙皮部件 "+name);
  return m;
}

// The game assets export one joint order. Check it before borrowing immutable
// geometry. Each actor keeps a separate set of morph weights and a single rig.
export function bindPieces(pattern:Object3D,names:readonly string[],anchor:SkinnedMesh){
  const group=new Group(),tested=new Set<Skeleton>();
  for(const name of names){
    const src=mesh(pattern,name),rig=src.skeleton,target=anchor.skeleton;
    if(!tested.has(rig)){
      if(rig.bones.length!==target.bones.length||rig.bones.some((b,i)=>
        b.name!==target.bones[i]!.name||rig.boneInverses[i]!.elements.some((v,k)=>
          !(Math.abs(v-target.boneInverses[i]!.elements[k]!)<1e-5))))
        throw Error("澪的衣装绑定与当前骨架不匹配 "+name);
      tested.add(rig);
    }
    const m=src.clone(false);
    m.bind(target,anchor.bindMatrix);
    m.frustumCulled=false;
    group.add(m);
  }
  group.visible=false;
  return group;
}

export class MioWardrobe {
  readonly uniform:Object3D[];
  private readonly root:Object3D;
  private readonly cardigan:SkinnedMesh;
  private readonly hair:ReturnType<typeof fitHair>;
  private readonly arms:ReturnType<typeof fitArms>;
  private cloth:ReturnType<typeof fitCloth>;
  private readonly tops:Partial<Record<Outfit,SkinnedMesh>>;
  private home:Group|undefined;
  private pe:Group|undefined;
  private current:Outfit="uniform";
  private last:Outfit|undefined;
  private moving=false;

  constructor(root:Object3D){
    this.root=root;
    const body=root.getObjectByName("Mio_Mesh");
    const main=body?.children.find((o):o is SkinnedMesh=>o instanceof SkinnedMesh&&
      o.geometry.getAttribute("position").count===35771);
    const drape=root.getObjectByName("Mio_Drape");
    if(!main||!drape||main.skeleton.bones.length!==565)throw Error("澪的校服网格与换装数据不匹配");
    this.cardigan=main;
    this.uniform=[main,drape,mesh(root,"Mio05_Shirt"),mesh(root,"Mio09_Form")];
    this.tops={uniform:main};
    // Walking and observing start from the same GLB template. Only these
    // three surfaces receive reversible vertex deltas; never mutate the donor.
    for(const part of [main,mesh(root,"Mio05_Head"),mesh(root,"M02_Hair")]){
      if(part.skeleton!==main.skeleton)throw Error("澪的头发没有共用角色骨架");
      part.geometry=part.geometry.clone();
    }
    this.arms=fitArms(main.skeleton);
    this.cloth=fitCloth(main);
    this.hair=fitHair(root,main);
  }

  get mode(){return this.current;}
  get pajamas(){return this.home;}
  // Publish both outfits together. A failed or cancelled load must leave a
  // usable uniform and must not insert half a kit on the next attempt.
  install(patterns:Patterns,paint:Paint){
    if(this.home||this.pe)throw Error("澪已装入衣装");
    const main=this.cardigan;
    const home=patterns.home&&bindPieces(patterns.home,homePieces,main);
    const pe=patterns.pe&&bindPieces(patterns.pe,pePieces,main);
    const lounge=home&&mesh(home,"Mio10_Top"),sport=pe&&mesh(pe,"Training_Top");
    this.reset();
    const cloth=fitCloth(main,lounge,sport);
    if(home){home.name="Mio10_Home";paint(home);}
    if(pe){pe.name="Aoniwa_PE";paint(pe);}
    // Prepare the sparse shoulder contacts before the first visible swap.
    if(lounge)this.hair.prepare(lounge);
    if(sport)this.hair.prepare(sport);
    this.cloth=cloth;
    this.home=home;this.pe=pe;
    for(const group of [home,pe])if(group)main.parent!.add(group);
    if(lounge)this.tops.home=lounge;
    if(sport)this.tops.pe=sport;
  }
  wear(mode:Outfit){
    if(this.current===mode)return;
    if(!this.tops[mode])throw Error("澪的衣装还未载入 "+mode);
    this.current=mode;
    for(const piece of this.uniform)piece.visible=mode==="uniform";
    if(this.home)this.home.visible=mode==="home";
    if(this.pe)this.pe.visible=mode==="pe";
  }
  restore(){
    this.hair.restore();
    this.arms.restore();
  }
  reset(){
    this.hair.clear();
    this.arms.restore();
    this.cloth.restore();
    this.last=undefined;
  }
  // Run after the mixer, expression, hand props and original bone dynamics.
  // The lap curves follow clip time, never the town clock.
  apply(clip:string,time:number,dt:number,posture:string,cut:boolean,dynamic:boolean){
    const mode=this.current,snap=cut||this.last!==mode||this.moving!==dynamic;
    if(snap)this.reset();
    this.root.updateMatrixWorld(true);
    this.arms.apply(mode,clip,time);
    if(mode==="uniform")this.cardigan.skeleton.update();
    this.cloth.apply(mode);
    if(dynamic)this.hair.apply(this.tops[mode]!,dt,posture,clip,snap);
    this.last=mode;
    this.moving=dynamic;
  }
}

// The other three students have their own clothing, rigs and joint orders.
// Only their shoes come from the shared PE file.
export function trackUniform(root:Object3D,pattern:Object3D,paint:Paint,id:string){
  const original=mesh(root,"Shoes");
  const indices=new Map(original.skeleton.bones.map((b,i)=>[b.name,i]));
  const piece=mesh(pattern,"Runners_"+id);
  const shoe=piece.clone(false),geometry=shoe.geometry=piece.geometry.clone();
  const slot=geometry.getAttribute("skinIndex");
  const map=piece.skeleton.bones.map(b=>indices.get(b.name));
  for(let i=0;i<slot.count;i++)for(let k=0;k<slot.itemSize;k++){
    const bone=map[slot.getComponent(i,k)];
    if(bone===undefined&&geometry.getAttribute("skinWeight").getComponent(i,k)!==0)
      throw Error("青庭运动服骨架与角色不匹配 "+piece.name);
    slot.setComponent(i,k,bone??0);
  }
  shoe.bind(original.skeleton,original.bindMatrix);
  const clothes=new Group();
  clothes.name="Aoniwa_PE";
  clothes.add(shoe);
  paint(clothes);
  original.parent!.add(clothes);clothes.visible=false;
  return (enabled:boolean)=>{
    original.visible=!enabled;
    clothes.visible=enabled;
  };
}
