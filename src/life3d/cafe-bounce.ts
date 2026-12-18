import type {MeshToonMaterial} from "three";
import type {RelightFrame} from "./relight.ts";

/** Bounce on stock foliage, the terracotta pot, the original A-board and lettering.
 * These are merged meshes. Limit the light term in world metres, never rewrite
 * indices/attributes, discard pixels, move vertices or replace parts of the model. */
export class CafeBounceG5 {
  private readonly u={g5Sky:{value:[0,0,0]},g5Shop:{value:[0,0,0]}};
  sync(frame:RelightFrame) {
    const a=this.u.g5Sky.value,b=this.u.g5Shop.value;
    const sky=frame.lights.find(s=>s.key==="sky"), lamp=frame.lights.find(s=>s.key==="rig-0");
    const clamp=(v:number|undefined,m:number)=>Math.min(m,Math.max(0,v||0));
    const avail=clamp(sky?.intensity,2.4),gloss=clamp(lamp?.intensity,18);
    const wet=clamp(frame.wetness,1);
    for(let i=0;i<3;i++){
      a[i]=avail*(.29+.20*clamp(sky?.color[i],1))*(1-.18*wet);
      b[i]=gloss*.043*clamp(lamp?.color[i],1);
    }
  }
  attach(m:MeshToonMaterial) {
    const slots:Record<string,number>={Scenery:1,WoodY:2,Studio:3,Leaf:4};
    const slot=slots[m.name];
    if(!slot)return;
    const base=m.onBeforeCompile,key=m.customProgramCacheKey(),u=this.u;
    m.customProgramCacheKey=()=>key+"|CafeOriginalBounce:"+slot;
    m.onBeforeCompile=function(shader,renderer){
      base.call(this,shader,renderer);
      const begin="#include <common>",end="#include <lights_fragment_end>";
      if(![begin,end,"varying vec3 site;"].every(t=>shader.fragmentShader.includes(t)))return;
      Object.assign(shader.uniforms,u);
      shader.fragmentShader=shader.fragmentShader.replace(begin,begin+`
#define G5_SLOT ${slot}
uniform vec3 g5Sky;
uniform vec3 g5Shop;
`).replace(end,end+`
  // Extents measured on the original place. 'site' already belongs to the
  // standard finishSurface shader, so this path does not edit the vertex stage.
  if(site.x>29.36&&site.x<31.42&&site.z>-4.55&&site.z< -3.79&&site.y>.11&&site.y<1.13) {
    float g5Fade=1.-smoothstep(5.58,6.25,length(max(abs(cameraPosition-vec3(30.34,.63,-4.1725))-vec3(1.10,.50,.4025),vec3(0.))));
    bool g5Pot=site.x>29.42&&site.x<29.91&&site.z> -4.32&&site.z< -3.84&&site.y<.51;
    bool g5Sign=site.x>30.68&&site.x<31.41&&site.z< -3.94&&site.y<1.08;
    vec3 g5N=normalize(normal);
    vec3 g5WindowDir=normalize(mat3(viewMatrix)*(vec3(30.78,1.57,-4.64)-site));
    float g5H=max(dot(g5N,mat3(viewMatrix)*vec3(.30,.61,.732)),0.);
    float g5P=max(dot(g5N,normalize(mat3(viewMatrix)*(vec3(31.4,.13,-2.83)-site))),0.);
    float g5W=max(dot(g5N,g5WindowDir),0.);
    float g5Open=smoothstep(.14,.60,site.y);
    vec3 g5Soft=vec3(0.);
    #if G5_SLOT == 1
      if(g5Sign)g5Soft=g5Sky*(.14+.58*g5H)+g5Shop*(.105*g5P);
    #elif G5_SLOT == 4
      if(site.x<29.98&&site.y>.57){
        g5Soft=g5Sky*(.035+.48*g5H)*(.64+.36*g5Open)
              +g5Shop*(.35*g5W+.16*max(-dot(g5N,g5WindowDir),0.))*g5Open;
      }
    #else
      if(g5Sign){
        g5Soft=g5Sky*(.045+.41*g5H)*(.35+.65*g5Open)+g5Shop*(.10*g5P+.28*g5W)*g5Open;
      }
      #if G5_SLOT == 3
        if(g5Pot)g5Soft=g5Sky*(.035+.36*g5H)*(.22+.78*g5Open)+g5Shop*(.18*g5P+.31*g5W)*g5Open;
      #endif
    #endif
    reflectedLight.indirectDiffuse+=material.diffuseColor*g5Soft*g5Fade;
  }
`);
    };
  }
}
