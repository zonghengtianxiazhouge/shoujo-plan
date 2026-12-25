import { bayMaterial,solarAxis } from "./atelier-bay.ts";
import { sunRoom } from "./atelier-sun.ts";
import { rebuildLot } from "./atelier-lot.ts";
import { Vector4, Vector3, Mesh, MeshStandardMaterial, type Object3D, type Scene, type Texture } from "three";
import { loadPlace, release } from "./assets.ts";
import { pigment } from "./atelier-pigment.ts";

// One instance per active scene. Never register render-only objects with
// navigation, seat pressure, actor selection, or the camera barrier scan.
export class Atelier {
  private group?:Object3D;
  private axis=new Vector3();
  private file:string;
  private closed=false;
  private time={value:new Vector4()};
  private error:unknown;
  private undo:(()=>void)[]=[];
  private bulbs=new Map<MeshStandardMaterial,number>();
  constructor(asset:string, scene:Scene, model:Object3D){
    this.file=asset.replace("-art.glb",".glb");
    void loadPlace(asset).then(({scene:root})=>{
      if(this.closed){release(root);return;}
      this.group=root;
      let oak:Texture|undefined,lime:Texture|undefined;
      root.traverse(o=>{
        if(!(o instanceof Mesh))return;
        const m=o.material;
        if(!(m instanceof MeshStandardMaterial))throw Error("材质格式有误："+o.name);
        if(m.name.startsWith("Bay")){bayMaterial(o,m,this.time,this.axis);return;}
        if(m.map&&/^wood_/.test(m.name))oak=m.map;
        if(m.map&&/^(plaster|stone|ceramic)_/.test(m.name))lime=m.map;
        for(const t of [m.map,m.emissiveMap,m.normalMap])if(t)t.anisotropy=4;
        if(m.transparent)m.depthWrite=false;
        if(/^Lantern/.test(m.name))this.bulbs.set(m,m.emissiveIntensity);
        o.castShadow=!m.transparent&&!m.emissiveMap&&!this.bulbs.has(m);
        o.receiveShadow=true;
      });
      const outside=/^places\/(street|field|rooftop)-art\.glb$/.test(asset);
      if(!outside&&(!oak||!lime))throw Error("缺少木纹或灰泥纹理："+asset);
      this.undo.push(pigment(model,asset==="places/room-art.glb",oak,lime));
      const home=asset==="places/room-art.glb";
      root.userData.isHome=home;
      if(asset!=="places/field-art.glb")this.undo.push(rebuildLot(model,asset));
      sunRoom(root,this.time,asset);
      scene.add(root);
    }).catch(err=>{if(!this.closed)this.error=err;});
  }
  get sky(){return this.time.value;}
  get ready(){
    if(this.error)throw this.error;
    return !!this.group;
  }
  set(night:number,privateView:boolean,hour:number,wet:boolean,seconds:number){
    solarAxis(this.axis,hour,this.file);
    const warm=Math.max(0,1-Math.min(Math.abs(hour-17.68),Math.abs(hour-6.48))/2.05);
    this.time.value.set(night,wet?1:0,seconds,warm);
    if(this.group)this.group.visible=!privateView||this.group.userData.isHome;
    for(const [m,power] of this.bulbs)m.emissiveIntensity=power*(.32+1.19*night);
  }
  dispose(){
    this.closed=true;
    for(const undo of this.undo)undo();
    if(this.group){this.group.removeFromParent();release(this.group);}
    this.bulbs.clear();
  }
}
