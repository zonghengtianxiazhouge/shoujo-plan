import { Matrix4, SkinnedMesh, Vector3, type Object3D } from "three";
import type { Posture } from "./catalog.ts";
import { Garment } from "./garment.ts";
import { Supports } from "./cloth-contact.ts";
import { breeze } from "./wind.ts";

export class Clothing {
  enabled=true;
  private uniform?:SkinnedMesh;
  private matrices:Matrix4[]=[];
  private clothes=new Map<SkinnedMesh,Garment>();
  private active:Garment|undefined;
  private pleats?:Garment;
  private supports=new Supports();
  private wind=new Vector3();
  private origin=new Vector3();
  private up=new Vector3();
  private root:Object3D;
  constructor(root:Object3D){
    this.root=root;
    const mesh=root.getObjectByName("Mio_Mesh")?.children.find((o):o is SkinnedMesh=>
      o instanceof SkinnedMesh&&o.geometry.getAttribute("position").count===35771);
    if(!mesh?.skeleton.getBoneByName("knitsideL"))return;
    this.uniform=mesh;
    this.matrices=mesh.skeleton.bones.map(()=>new Matrix4());
    // 08 keeps the old skirt vertices for sleepwear but only draws the separate pleated mesh.
    const skirt=root.getObjectByName("Mio_Drape")?.children.find((o):o is SkinnedMesh=>
      o instanceof SkinnedMesh&&o.geometry.getAttribute("_mio_panel")?.getX(0)===4);
    if(skirt)this.pleats=new Garment(skirt,this.matrices,"pleats");
  }
  clear(){
    if(this.active?.mesh===this.uniform)this.pleats?.reset();
    this.active?.reset();this.active=undefined;
  }
  update(dt:number,time:number,posture:Posture,air:number,cut:boolean,physics:boolean,desk?:Vector3){
    const body=this.uniform;
    if(!body||!this.enabled||!physics||posture==="lie"){
      this.clear();return;
    }
    const m=body.visible?body:body.parent!.getObjectByName("pajama_top");
    if(!(m instanceof SkinnedMesh)||!m.visible){this.clear();return;}
    if(this.active?.mesh!==m){
      this.clear();
      let outfit=this.clothes.get(m);
      if(!outfit){
        outfit=new Garment(m,this.matrices,m===body?"uniform":"sleepwear");
        this.clothes.set(m,outfit);
      }
      this.active=outfit;cut=true;
    }
    if(!dt&&!cut)return;
    const sk=m.skeleton;
    sk.bones[0]!.updateWorldMatrix(true,true);
    const world=this.root.matrixWorld;
    breeze(this.wind,time,this.origin.setFromMatrixPosition(world),air);
    for(let i=0;i<sk.bones.length;i++){
      this.matrices[i]!.multiplyMatrices(sk.bones[i]!.matrixWorld,sk.boneInverses[i]!).multiply(m.bindMatrix);
    }
    // Fade out over the pillow and keep the seated constraints through
    // the part of a stand/sit transfer where the hips meet the seat.
    const hips=this.origin.setFromMatrixPosition(sk.getBoneByName("hips")!.matrixWorld);
    const upright=this.up.setFromMatrixPosition(sk.getBoneByName("neck")!.matrixWorld).sub(hips).normalize().y;
    const blend=posture==="transition"?Math.max(0,Math.min(1,(upright-.51)/.34)):1;
    const seated=posture==="sit"||posture==="transition"&&hips.y-world.elements[13]<.66;
    const pleats=m===body?this.pleats:undefined;
    if(cut||dt>.16){
      for(const sheet of this.active.patches)sheet.reset();
      if(pleats)for(const sheet of pleats.patches)sheet.reset();
      dt=0;
    }
    this.supports.begin(m,world,desk);
    const weight=blend*blend*(3-2*blend);
    this.active.step(dt,time,this.wind,seated,this.supports,weight);
    pleats?.step(dt,time,this.wind,seated,this.supports,weight);
  }
}
