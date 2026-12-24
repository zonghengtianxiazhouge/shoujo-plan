import {cafeLightTransfer} from "./cafe-light-transfer.ts";
import {LinearFilter, LinearMipmapLinearFilter, NoColorSpace, TextureLoader,
  type MeshToonMaterial, type Texture} from "three";
import {detailAtlas} from "./cafe-real-atlas.ts";
import {cafeRealLamps} from "./cafe-real-light.ts";
import {materialPrelude,materialBody} from "./cafe-real-glsl.ts";

// Only the original GLB's named material slots. No new geometry is added to the scene.
const cafeNewReceivers=/^(WindowFrame|Metal|Stucco|Asphalt|Glass|Studio|Ceiling|Wood[XYZ]|Fabric)$/;
const lampCalls=cafeRealLamps.map((p,i)=>
  `crLit(${i===0?"vv.g":i===1?"vv.b":"1."},vec3(${p.world.map(x=>x.toFixed(4)).join(",")}),
    vec3(${p.rgb.map(x=>x.toFixed(4)).join(",")})*${p.power.toFixed(4)},${p.radius.toFixed(4)},p,nn,V,d,f0,ra,deltaD,deltaS);`).join("\n");

export class CafeReal {
  private stopped=false;
  private readonly transfer:Texture;
  private readonly texture:Texture;
  readonly latest={issue:""};
  readonly uniforms={
    crTransfer:{value:null as Texture|null},crTransferReady:{value:0},
    crAtlas:{value:null as Texture|null},crEnable:{value:0.},
    crCanopyDamp:{value:0},crCanopyRun:{value:0},crShadow:{value:null as Texture|null},
    crHasShadow:{value:0.},crNight:{value:0.},crWet:{value:0.},
  };
  constructor(){
    // Linear data, never sRGB. Four padded square tiles, periodic at each edge.
    this.transfer=new TextureLoader().load(cafeLightTransfer,t=>{
      if(this.stopped){t.dispose();return;}
      this.uniforms.crTransfer.value=t;
      this.uniforms.crTransferReady.value=1;
    },undefined,()=>{this.latest.issue="shop-transfer";});
    this.transfer.colorSpace=NoColorSpace;
    this.transfer.generateMipmaps=false;
    this.transfer.minFilter=LinearFilter;
    this.texture=new TextureLoader().load(detailAtlas,t=>{
      if(this.stopped){t.dispose();return;}
      this.uniforms.crAtlas.value=t;this.uniforms.crEnable.value=1;
    },undefined,()=>{this.latest.issue="detail-atlas";});
    this.texture.colorSpace=NoColorSpace;
    this.texture.anisotropy=4;
    this.texture.minFilter=LinearMipmapLinearFilter;
    this.texture.magFilter=LinearFilter;
  }

  layer(material:MeshToonMaterial,mask:{value:Texture|null}){
    const name=material.name;
    if(!cafeNewReceivers.test(name))return;
    this.uniforms.crShadow.value=mask.value;
    this.uniforms.crHasShadow.value=Number(!!mask.value);
    const slot=name==="Asphalt"?0:name==="Stucco"?1:
      name==="Glass"?2:/^(Studio|Ceiling|Fabric|Wood)/.test(name)?4:3;
    const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+`:cafereal2-${slot}-0`;
    material.onBeforeCompile=(shader,renderer)=>{
      previous.call(material,shader,renderer);
      if(!shader.fragmentShader.includes("varying vec3 site;"))return;
      Object.assign(shader.uniforms,this.uniforms,{crShadow:mask});
      const pre=`#define CR_SLOT ${slot}\n#define CR_ADDED 0\n`+materialPrelude;
      shader.fragmentShader=shader.fragmentShader.replace("void main() {",pre+"\nvoid main() {")
        .replace("#include <opaque_fragment>",materialBody.replace("CR_LAMPS",lampCalls)+"\n#include <opaque_fragment>");
    };
  }
  release(){
    this.stopped=true;this.uniforms.crEnable.value=0;
    this.uniforms.crTransfer.value=null;this.transfer.dispose();
    this.uniforms.crAtlas.value=null;this.texture.dispose();
  }
}
