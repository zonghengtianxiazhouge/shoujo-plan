import type {RoadWorld,RoadSky} from "./road-world.ts";
import {rainFilm} from "./rain-film.ts";
import {directReceiver} from "./direct-receiver.ts";
import {Box3,InstancedMesh,Mesh,MeshToonMaterial,SkinnedMesh,type Object3D} from "three";
import type {RelightApi,RelightBounds,RelightFrame,RelightHandle,RelightMesh,RelightModule,RelightVec3} from "./relight.ts";

type Slot={ key:string;mesh:Mesh;index:number;base:MeshToonMaterial;box:RelightBounds;center:RelightVec3 };
type Overlay={slot:Slot;material:MeshToonMaterial;owner:string;direct:boolean};
const protectedMesh=/^Water$|^Screen|^RainWindow|^Mirror|^SleepingDuvet|^Clock(?:Minute|Hour)|^BathDoor|^CampusGate|Door(?:East|West)$/;
const eps=.0001;
function intersect(a:RelightBounds,b:RelightBounds) {
  return a[0]<=b[3]+eps&&b[0]<=a[3]+eps&&a[1]<=b[4]+eps&&b[1]<=a[4]+eps&&a[2]<=b[5]+eps&&b[2]<=a[5]+eps;
}
function contain(a:RelightBounds,b:RelightBounds) {
  return a[0]<=b[0]+eps&&a[1]<=b[1]+eps&&a[2]<=b[2]+eps&&a[3]>=b[3]-eps&&a[4]>=b[4]-eps&&a[5]>=b[5]-eps;
}
const clone=(original:MeshToonMaterial)=>{
  const copy=original.clone();
  copy.onBeforeCompile=original.onBeforeCompile;
  copy.customProgramCacheKey=original.customProgramCacheKey;
  return copy;
};
const write=(slot:Slot,material:MeshToonMaterial)=>{
  if(Array.isArray(slot.mesh.material)){
    const materials=slot.mesh.material.slice();
    materials[slot.index]=material;
    slot.mesh.material=materials;
  }else slot.mesh.material=material;
};
const valid=(b:RelightBounds)=>b.length===6&&b.every(Number.isFinite)&&b[0]<=b[3]&&b[1]<=b[4]&&b[2]<=b[5];
// The wide street's hot registered receiver shares its geometry with many
// generic materials. Specialize its high-quality clone only. Original base
// programs still warm and share across houses, windows, and low mode.
function specializeStreetSurface(material:MeshToonMaterial){
  const compile=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+":fixed-street-surface:"+material.name;
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    const kind=shader.uniforms.surface?.value;
    const uniform="uniform int surface;";
    if(!Number.isInteger(kind)||kind<-1||kind>18||!shader.vertexShader.includes(uniform)||!shader.fragmentShader.includes(uniform))return;
    const specialize=(src:string)=>src.replace(uniform,`const int surface=${kind};`)
      // Dead wood branches are still parsed by GLSL compilers.
      .replace(/\[\s*surface\s*\]/g,"[clamp(surface,0,2)]");
    shader.vertexShader=specialize(shader.vertexShader);
    shader.fragmentShader=specialize(shader.fragmentShader);
    delete shader.uniforms.surface;
  };
}


/** Owned by active physical place, not the global renderer, its cache, or the world simulator. */
export class RelightHost {
  private overlays=new Map<string,Overlay>();
  private live:{id:string;handle:RelightHandle;revoke:()=>void}[]=[];
  private alive=true;
  private film:ReturnType<typeof rainFilm>;
  private logs=new Set<string>();
  readonly road:ReturnType<RoadWorld["bind"]>;
  constructor(file:string,root:Object3D,registry:readonly RelightModule[],roadWorld:RoadWorld,sky:RoadSky){
    const sceneId=file.split("/").at(-1)!;
    const modules=registry.filter(m=>m.scenes.includes(sceneId));
    this.road=roadWorld.bind(file);
    if(!modules.length&&!this.road)return;
    this.film=rainFilm(sceneId);
    root.updateWorldMatrix(true,true);
    const slots:Slot[]=[];
    let index=0;
    root.traverse(o=>{
      if(!(o instanceof Mesh)||o instanceof InstancedMesh||o instanceof SkinnedMesh||protectedMesh.test(o.name))return;
      const mats=Array.isArray(o.material)?o.material:[o.material];
      if(!mats.some(m=>m instanceof MeshToonMaterial && !protectedMesh.test(m.name)))return;
      // Read geometry, do not alter position attributes, bounds or physics.
      const existing=o.geometry.boundingBox;
      const local=existing??new Box3().setFromBufferAttribute(o.geometry.getAttribute("position"));
      const box=local.clone().applyMatrix4(o.matrixWorld);
      const v=Object.freeze([box.min.x,box.min.y,box.min.z,box.max.x,box.max.y,box.max.z] as const);
      if(!valid(v))return;
      const center=Object.freeze([(v[0]+v[3])/2,(v[1]+v[4])/2,(v[2]+v[5])/2] as const satisfies RelightVec3);
      const slotGroup=index++;
      mats.forEach((m,i)=>{
        if(m instanceof MeshToonMaterial&&!protectedMesh.test(m.name))slots.push({key:slotGroup+"/"+i,mesh:o,index:i,base:m,box:v,center});
      });
    });
    const ids=new Set<string>();
    for(const module of modules){
      if(ids.has(module.id)){this.note("duplicate-module:"+module.id);continue;}
      ids.add(module.id);
      const zones=new Map<string,Map<string,{slot:Slot;view:RelightMesh}>>();
      for(const z of module.zones){
        if(!valid(z.bounds)||zones.has(z.id)){this.note("invalid-zone:"+module.id+"/"+z.id);continue;}
        const matches=new Map<string,{slot:Slot;view:RelightMesh}>();
        const selector=z.mesh&&new RegExp(z.mesh.source,z.mesh.flags.replace(/[gy]/g,""));
        for(const s of slots){
          const wholly=contain(z.bounds,s.box);
          if((!wholly&&(!z.partial||!intersect(s.box,z.bounds))) || (selector&&!selector.test(s.mesh.name)))continue;
          matches.set(s.key,{slot:s,view:Object.freeze({key:s.key,name:s.mesh.name,materialName:s.base.name,
            bounds:s.box,center:s.center,fullyContained:wholly})});
        }
        zones.set(z.id,matches);
      }
      let enabled=true;
      const api:RelightApi=Object.freeze({
        sceneId,
        meshes:(zoneId:string)=>Object.freeze(Array.from(zones.get(zoneId)?.values()??[],r=>r.view)),
        layer:(zoneId:string,key:string,factory:Parameters<RelightApi["layer"]>[2])=>{
          if(!this.alive||!enabled)return false;
          const row=zones.get(zoneId)?.get(key);
          if(!row){this.note("out-of-scope:"+module.id+"/"+zoneId+"/"+key);return false;}
          const existing=this.overlays.get(key);
          const provisional=existing?.owner==="road-world"?existing:undefined;
          if(existing&&!provisional){this.note("slot-conflict:"+key+":"+existing.owner+"/"+module.id);return false;}
          const {slot,view}=row;
          // Shared assets never flow into setters, other than read-only texture refs as documented.
          let draft=clone(slot.base);
          try {
            factory(draft,view);
            const direct=directReceiver(draft,sceneId,module.zones.find(z=>z.id===zoneId)!.bounds);
            if(direct)this.film?.layer(draft);
            if(!view.fullyContained){
              // Keep clone hooks but ignore property mutations on a merged cross-zone receiver.
              const scoped=clone(slot.base);
              scoped.onBeforeCompile=draft.onBeforeCompile;
              scoped.customProgramCacheKey=draft.customProgramCacheKey;
              draft.dispose();draft=scoped;
            }
            if(this.road)roadWorld.apply(this.road,draft,slot,sky);
            if(sceneId==="street.glb")specializeStreetSurface(draft);
            write(slot,draft);
            provisional?.material.dispose();
            this.overlays.set(key,{slot,owner:module.id,material:draft,direct});
            return true;
          }catch(e){
            draft.dispose();this.note("layer-failed:"+module.id+"/"+key+":"+String(e));
            return false;
          }
        },
      });
      try{
        const h=module.attach(api);
        if(h)this.live.push({id:module.id,handle:h,revoke:()=>{enabled=false;}});
      }catch(e){enabled=false;this.remove(module.id);this.note("attach-failed:"+module.id+":"+String(e));}
    }
    // Outside window backdrop is not always registered by its interior
    // module. Never pre-claim a merged Asphalt slot from the street light.
    if(this.road?.profile.slot==="Outside")for(const slot of slots){
      if(this.overlays.has(slot.key)||slot.base.name!=="Outside"||slot.mesh.name!=="Outside")continue;
      const copy=clone(slot.base);
      if(!roadWorld.apply(this.road,copy,slot,sky)){copy.dispose();continue;}
      write(slot,copy);
      this.overlays.set(slot.key,{slot,material:copy,owner:"road-world",direct:false});
    }
  }
  private note(message:string){this.logs.add(message);}
  diagnostics(){
    return {active:this.overlays.size,wetReturn:this.film?.active()??false,direct:Array.from(this.overlays.values()).filter(x=>x.direct).length, issues:[...this.logs],modules:[...new Set([...this.live.map(r=>r.id),...Array.from(this.overlays.values(),r=>r.owner)])]};
  }
  update(frame:RelightFrame){
    if(this.film){
      try{this.film.update(frame.rain&&frame.quality==="high");}
      catch(e){this.film.dispose();this.film=undefined;this.note("rain-map:"+String(e));}
    }
    for(const item of this.live){
      if(!item.handle.update)continue;
      try {item.handle.update(frame);}
      catch(e){
        const h=item.handle;item.revoke();item.handle={};
        this.remove(item.id);this.note("update-failed:"+item.id+":"+String(e));
        try{h.dispose?.();}catch(err){this.note("dispose-failed:"+item.id+":"+String(err));}
      }
    }
  }
  private remove(id?:string){
    for(const [key,x] of this.overlays){
      if(id!==undefined&&id!==x.owner)continue;
      write(x.slot,x.slot.base);x.material.dispose();this.overlays.delete(key);
    }
  }
  dispose(){
    if(!this.alive)return;
    this.alive=false;this.film?.dispose();this.film=undefined;
    this.remove();
    for(const item of this.live){
      item.revoke();
      try{item.handle.dispose?.();}
      catch(e){this.note("dispose-failed:"+item.id+":"+String(e));}
    }
    this.live=[];
  }
}
