import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping,
  UnsignedByteType, type Color, type Mesh, type MeshToonMaterial,
} from "three";
import {unzlibSync} from "three/addons/libs/fflate.module.js";
import {roadMineralData} from "./road-mineral-data.ts";
import {roadRegions} from "./road-regions.ts";
import {roadFunctions,roadSurface,roadOutsideNoise} from "./road-shader.ts";
import {RoadWeather} from "./road-weather.ts";
import type {RelightBounds} from "./relight.ts";

export type RoadSky={horizon:{value:Color};zenith:{value:Color}};
type RoadMaterialSlot={key:string;mesh:Mesh;box:RelightBounds};
type RoadRegion={slot:string; signature:readonly [number,number,readonly number[]];mask:string};
const profiles:Readonly<Record<string,RoadRegion>>=roadRegions;
type RoadBinding={id:string;profile:RoadRegion;wet:{value:number};bound:Set<string>;compiled:Set<string>;issues:Set<string>};

/** One shared linear texture and temporal state per renderer, never per room. */
export class RoadWorld {
  private texture:DataTexture|undefined;
  private weather=new RoadWeather();
  setClockLoaded(){this.weather.loaded();}
  bind(file:string):RoadBinding|undefined{
    const id=file.split("/").at(-1)!;
    const profile=profiles[id];
    return profile?{id,profile,wet:{value:this.weather.value(id)},bound:new Set(),compiled:new Set(),issues:new Set()}:undefined;
  }
  update(binding:RoadBinding|undefined,file:string,time:number,rain:boolean){
    const id=file.split("/").at(-1)!;
    const wet=this.weather.update(profiles[id]?id:undefined,time,rain);
    if(binding)binding.wet.value=wet;
  }
  diagnostics(binding:RoadBinding|undefined){
    if(binding && !binding.bound.size)binding.issues.add(binding.id+": verified vehicle road receiver missing");
    return binding?{
      ready:!!this.texture,saturation:binding.wet.value,profile:binding.id,
      receivers:binding.bound.size,compiled:binding.compiled.size,entry:this.weather.entry,
      issues:[...binding.issues],
    }:undefined;
  }
  private prepare(){
    if(this.texture)return this.texture;
    const bytes=Uint8Array.from(atob(roadMineralData),c=>c.charCodeAt(0));
    const data=unzlibSync(bytes);
    if(data.byteLength!==512*512*4)throw Error("road atlas size mismatch");
    const t=this.texture=new DataTexture(data,512,512,RGBAFormat,UnsignedByteType);
    t.colorSpace=NoColorSpace;t.name="Road/World mineral";t.wrapS=t.wrapT=RepeatWrapping;
    t.minFilter=LinearMipmapLinearFilter;t.magFilter=LinearFilter;t.generateMipmaps=true;
    t.anisotropy=4;t.needsUpdate=true;
    return t;
  }
  apply(binding:RoadBinding,material:MeshToonMaterial,slot:RoadMaterialSlot,sky:RoadSky){
    if(binding.profile.slot!==material.name||slot.mesh.name!==material.name)return false;
    const geometry=slot.mesh.geometry,[vertices,indices,bounds]=binding.profile.signature;
    if(!geometry.hasAttribute("normal")||!geometry.hasAttribute("color")||
      geometry.getAttribute("position")?.count!==vertices||geometry.index?.count!==indices||
      slot.box.some((x,i)=>Math.abs(x-bounds[i]!)>.005)){
      binding.issues.add(binding.id+": unreviewed GLB geometry; original road material retained");
      return false;
    }
    const before=material.onBeforeCompile, key=material.customProgramCacheKey();
    const outside=binding.profile.slot==="Outside";
    const uniforms={rrMineralMap:{value:this.prepare()},rrSaturation:binding.wet,
      ...(outside?{rrSkyHorizon:sky.horizon,rrSkyZenith:sky.zenith}:{})};
    const prelude="#define RR_ROAD 1\n#define RR_COLOR 1\n#define RR_WATER 1\n"+roadFunctions+binding.profile.mask;
    material.customProgramCacheKey=()=>key+"|road-world/"+binding.id;
    material.onBeforeCompile=function(shader,renderer){
      before.call(this,shader,renderer);
      let fragment=shader.fragmentShader, vertex=shader.vertexShader;
      const main="void main() {", out="#include <opaque_fragment>", project="#include <project_vertex>";
      if(!fragment.includes(main)||!fragment.includes(out)||(!outside&&!fragment.includes("varying vec3 site;"))||
         (outside&&!fragment.includes("varying vec3 site;")&&!vertex.includes(project))){
        binding.issues.add(binding.id+": incompatible road shader; original road material retained");return;
      }
      let header=prelude, body=roadSurface;
      if(outside){
        if(!fragment.includes("varying vec3 site;")){
          vertex="varying vec3 site;\n"+vertex.replace(project,"site=(modelMatrix*vec4(transformed,1.)).xyz;\n"+project);
          fragment="varying vec3 site;\n"+fragment;
        }
        header="uniform vec3 rrSkyHorizon,rrSkyZenith;\n"+(!fragment.includes("float grain(")?roadOutsideNoise:"")+header;
        body="vec3 rrOutsideN=inverseTransformDirection(normal,viewMatrix);vec3 rrOutsideV=normalize(cameraPosition-site);\n"+
          body.replace(/\bN\b/g,"rrOutsideN").replace(/\bV\b/g,"rrOutsideV")
            .replace(/\bhorizon\b/g,"rrSkyHorizon").replace(/\bzenith\b/g,"rrSkyZenith");
      }
      Object.assign(shader.uniforms,uniforms);shader.vertexShader=vertex;
      shader.fragmentShader=fragment.replace(main,header+"\n"+main).replace(out,body+"\n"+out);
      binding.compiled.add(slot.key);
    };
    binding.bound.add(slot.key);return true;
  }
  dispose(){this.texture?.dispose();this.texture=undefined;this.weather.clear();}
}
