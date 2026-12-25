import { Mesh, MeshToonMaterial, type Object3D, type Texture } from "three";

// The shipped meshes contain vertex-paint and the town's motion channels,
// but no UVs. Project the same pigment as the Blender joinery in world metres.
// The program is layered after the game's pressure, wind, rain and probe code.
const paper=(paint:boolean)=>`
  vec3 artN=abs(inverseTransformDirection(normal,viewMatrix));
  vec2 artP=artN.y>max(artN.x,artN.z)?site.xz:(artN.x>artN.z?site.zy:site.xy);
  float artSky=(1.-night)*(1.-.74*wet);
  vec3 artBase=diffuseColor.rgb;
  float artTooth=${paint?'texture2D(artLime,artP*.85).g-.70':'0.'};
  vec3 artWood=vec3(0.);
  if(surface>=0&&surface<=2){
    vec3 axis=surface==0?vec3(1.,0.,0.):surface==1?vec3(0.,1.,0.):vec3(0.,0.,1.);
    float lengthwise=dot(axis,site);
    vec2 uv=vec2(dot(site,1.-axis),lengthwise);
    float ink=${paint?'texture2D(artOak,uv*vec2(1.34,.69)).g-.704':'(.044*sin(uv.x*121.+sin(uv.y*3.3)*.56)+.028*sin(uv.x*347.))'};
    outgoingLight*=vec3(1.06,.942,.83)*(.98+.52*ink+.09*artTooth);
    artWood=vec3(1.);
  }
  if(surface==3||surface==9||surface==18) outgoingLight*=1.+artTooth*(surface==18?.21:.36);
  if(surface==4||surface==8||surface==16||surface==17)outgoingLight*=.95+.39*artTooth;
  if(surface==5)outgoingLight*=vec3(.88,.91,.95)+artTooth*.13;
  if(surface==7)outgoingLight*=vec3(.87,1.01,.91);
  if(surface==3||surface==18)outgoingLight+=artBase*vec3(.047,.029,.014)*(1.-night*.65);
`;
const room=`
  float sill=clamp(1.-abs(site.z+2.84)*.267,0.,1.);
  float apron=smoothstep(.04,1.12,site.y);
  float corner=smoothstep(.0,.24,2.5-abs(site.x))*smoothstep(.0,.25,3.+site.z);
  float page=smoothstep(-2.45,-1.6,site.x);
  float zone=1.-smoothstep(-.09,.27,site.z);
  if(surface==3){
    // Reflected oak from the low walls; warm lime paint above.
    vec3 shade=vec3(1.31,1.125,.924);
    outgoingLight*=mix(vec3(1.),shade,zone*.92);
    outgoingLight+=artBase*vec3(.23,.136,.066)*artSky*(.41+sill*.65);
    outgoingLight*=.87+.13*apron;
  }
  if(surface==8){
    float hem=1.-smoothstep(.002,.006,abs(site.y-.273));
    float stripe=step(.48,fract(site.x*33.+site.z*2.));
    outgoingLight*=vec3(.91,1.45,1.02)*(.81+.052*stripe);
    outgoingLight+=vec3(.019,.038,.024)*artSky+.016*hem;
  }
  if(surface==17||surface==16){
    // Woven checks stay fixed to the cover when its vertex shader lifts it.
    vec2 weave=abs(fract(site.xz*7.8)-.5);
    float line=1.-smoothstep(.024,.037,min(weave.x,weave.y));
    float band=1.-smoothstep(.106,.109,min(weave.x,weave.y));
    outgoingLight*=mix(vec3(1.24,1.18,1.09),vec3(.44,.67,.883),.56*band+.37*line);
  }
  if(surface==4)outgoingLight*=vec3(.96,1.105,1.03);
  if(artWood.r>.5&&site.y<.01)outgoingLight*=.76+.24*corner;
  vec3 deskGlow=(site-vec3(-2.051,1.054,-2.21))*vec3(1.2,1.47,1.2);
  vec3 bedGlow=site-vec3(2.186,.66,-2.36);
  vec3 hobGlow=site-vec3(2.188,1.26,.76);
  float bulb= .76*exp(-dot(deskGlow,deskGlow)*2.)+.93*exp(-dot(bedGlow,bedGlow)*1.75)+.45*exp(-dot(hobGlow,hobGlow)*1.84);
  outgoingLight*=mix(1.,.79,night);
  outgoingLight+=artBase*vec3(1.,.52,.194)*bulb*(.092+.51*night+.18*wet);
  if(surface!=15 && surface!=6){
    vec3 bounce=vec3(.063,.042,.013)*(.3+.7*apron);
    outgoingLight+=artBase*artSky*sill*(bounce+vec3(.014,.025,.038)*page);
  }
`;

export function pigment(root:Object3D,home:boolean,oak?:Texture,lime?:Texture){
  const restore:(()=>void)[]=[];
  root.traverse(o=>{
    if(!(o instanceof Mesh)||!(o.material instanceof MeshToonMaterial)||
      !/^(Studio|Wood.|Metal|Fabric|BeddingCover|SleepingDuvet|Leaf|Stucco|Curtain|Asphalt|WindowFrame)/.test(o.name))return;
    const m=o.material as MeshToonMaterial;
    const apply=m.onBeforeCompile,cache=m.customProgramCacheKey;
    const paint=!!oak&&!!lime;
    const id=cache.call(m)+":atelier:"+(home?"room":paint?"town":"solid");
    m.customProgramCacheKey=()=>id;
    m.onBeforeCompile=function(s,r){
      apply.call(m,s,r);
      if(paint){s.uniforms.artOak={value:oak};s.uniforms.artLime={value:lime};}
      s.fragmentShader=(paint?"uniform sampler2D artOak,artLime;\n":"")+s.fragmentShader.replace("#include <opaque_fragment>",
        "{"+paper(paint)+(home?room:"")+"}\n#include <opaque_fragment>");
    };
    m.needsUpdate=true;
    restore.push(()=>{m.onBeforeCompile=apply;m.customProgramCacheKey=cache;m.needsUpdate=true;});
  });
  return ()=>restore.forEach(fn=>fn());
}
