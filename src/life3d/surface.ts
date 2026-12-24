import type { MeshToonMaterial } from "three";
import type { skyUniforms } from "./sky.ts";

const effects=["WoodX","WoodY","WoodZ","Stucco","Fabric","Metal","Glass","Leaf","Curtain",
  "Asphalt","Water","LampCity","Cloth","Jet","Grass","Display","SleepingDuvet","BeddingCover","Studio"];
const common=`
uniform int surface;
uniform float clock;
uniform vec3 folds, gust, drift;
varying vec3 site;
`;
const wind=`
  site=(modelMatrix*vec4(transformed,1.)).xyz;
  if(surface==17 && folds.y>0.){
    vec2 d=site.xz-folds.xz;
    float lift=folds.y*smoothstep(.26,.445,d.x)*(1.-smoothstep(.65,1.22,d.x))*
      (1.-smoothstep(.29,.65,abs(d.y)));
    transformed+=inverse(mat3(modelMatrix))*vec3(0.,lift,0.);
  }
  float sway=0.;
  if(surface==7)sway=.016;
  if(surface==14)sway=.015*smoothstep(.01,.19,site.y);
  if(surface==8)sway=clamp(2.28-site.y,0.,2.)*.033;
  if(surface==12)sway=clamp(1.6-site.y,0.,1.)*.085;
  if(sway>0.) {
    // Keep the rod, clothesline and ground fixed. The broad impulse is
    // shared with the character; neighbouring folds flutter out of phase.
    bool hanging=surface==8 || surface==12;
    vec3 flow=mix(gust,drift,hanging ? .82 : .23);
    float phase=site.x*2.7+site.y*1.9+site.z*3.6;
    float ripple=.68*sin(clock*2.3+phase)+.32*sin(clock*4.6-phase*1.6);
    vec3 side=vec3(-flow.z,.26*length(flow.xz),flow.x);
    vec3 v=flow*(.72+.33*ripple)+side*.38*ripple;
    transformed+=inverse(mat3(modelMatrix))*v*sway;
  }
  if(surface==13){
    // The fountain still sprays in calm air.
    float jet=.61*sin(.93*clock+site.x*3.+site.y*2.)+.39*sin(2.2*clock+site.z*4.);
    vec3 v=vec3(.46,.07,1.)*.024*jet+gust*.021*smoothstep(.5,1.45,site.y);
    transformed+=inverse(mat3(modelMatrix))*v;
  }`;
const noise=`
  uniform vec3 horizon, zenith;
  float rnd(vec2 p) {
    vec3 s=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    s+=dot(s,s.yzx+33.33);return fract((s.x+s.y)*s.z);
  }
  float grain(vec2 p){
    vec2 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(rnd(i),rnd(i+vec2(1,0)),f.x),mix(rnd(i+vec2(0,1)),rnd(i+1.),f.x),f.y);
  }
  float wave(vec2 p) {
    float s=0.;
    for(int i=0;i<2;i++){
      float phase=fract(clock*1.17+rnd(floor(p)));
      float r=length(fract(p)-.5);
      s+=sin((r-phase*.46)*85.)*(1.-smoothstep(.01,.095,abs(r-phase*.46)))*(1.-phase);
      p=p*1.113+14.;
    }
    return s;
  }
`;
const texture=`
  vec3 N=inverseTransformDirection(normal,viewMatrix), V=normalize(cameraPosition-site);
  vec3 q=abs(N);
  vec2 planar= q.y>max(q.x,q.z) ? site.xz : q.x>q.z ? site.zy : site.xy;
  float detail=1.-smoothstep(.001,.008,length(fwidth(planar)));
  if(surface>=0 && surface<=2) {
    vec2 p=vec2(site[surface],dot(site,vec3(1.))-site[surface]);
    float rings=p.y*96.+grain(p*vec2(2.,11.))*1.7+grain(p*vec2(.42,4.))*3.5;
    float wood=(grain(vec2(p.x*.63,rings))-.53)*.19 +
      detail*((grain(vec2(p.x*17.,rings*8.))-.5)*.08-.04*pow(.5+.5*cos(rings*6.28),5.));
    outgoingLight*=1.+wood;
  }
  if(surface==3 || surface==9)outgoingLight*=.975+.05*grain(planar*17.)+.115*detail*(grain(planar*590.)-.5);
  if(surface==4 || surface==8 || surface==12 || surface==16 || surface==17){
    float weave=sin(planar.x*2700.)*sin(planar.y*2650.);
    outgoingLight*=.96+.08*grain(planar*27.)+.045*weave*(1.-smoothstep(.0002,.0013,length(fwidth(planar))));
  }
  if(surface==14)outgoingLight*=.82+.31*grain((site.xz+site.y*.35)*14.);
  if(surface==7){
    // Interleaved lobes of leaves, with indigo between sunlit tufts. Two
    // independent projections avoid a stretched pattern on upright crowns.
    vec2 p=site.xy+site.z*vec2(.61,-.35);
    vec2 q=site.zy+site.x*vec2(.31,.73);
    float clump=.57*grain(p*4.3)+.43*grain(q*5.7);
    float leaf=.52*grain(p*vec2(27.,48.))+.48*grain(q*vec2(18.,31.));
    float layer=smoothstep(.37,.63,mix(clump,leaf,.48));
    outgoingLight*=mix(vec3(.68,.77,.9),vec3(1.26,1.17,1.08),layer);
    if(abs(dot(N,V))<.24 && leaf+.35*clump<.54)discard;
  }
  if(surface==5 || surface==6){
    vec3 r=reflect(-V,N);
    vec3 refl=mix(horizon,zenith,smoothstep(0.,.55,r.y));
    float strip=1.-smoothstep(.0,.03,abs(r.y-.27+sin(r.x)*.26));
    outgoingLight=mix(outgoingLight,refl,surface==6?.48:.13)
      +(.17*strip+.18*pow(1.-abs(dot(N,V)),4.))*refl;
  }
  if(surface==11)outgoingLight=mix(outgoingLight*.72,diffuseColor.rgb*vec3(1.93,1.43,.92),night);
  if(surface==15)outgoingLight=mix(outgoingLight,1.23*diffuseColor.rgb,.64);
  if(surface==9 && wet>0. && N.y>.55){
    float puddle=smoothstep(.44,.68,grain(site.xz*vec2(1.9,1.1)));
#ifdef RR_WATER
    vec4 road=rrClassify(site,N,diffuseColor.rgb);
    float legacy=1.-road.w;
    outgoingLight=mix(outgoingLight,mix(outgoingLight*.61,horizon*.63,puddle*(.15+.61*pow(1.-V.y,3.))),legacy);
    if (legacy>.001)outgoingLight+=legacy*.045*puddle*wave(site.xz*2.);
#else
    outgoingLight=mix(outgoingLight*.61,horizon*.63,puddle*(.15+.61*pow(1.-V.y,3.)));
    outgoingLight+=.045*puddle*wave(site.xz*2.);
#endif
  }
  if(surface==10 || surface==13){
    vec2 p=site.xz;
    float surf=sin(dot(p,vec2(15.,5.))+clock+grain(p*5.)*3.)*.042
      +.027*sin(p.y*33.+clock*1.68)+.05*wet*wave(p*2.8);
    float d=reflect(-V,normalize(N+vec3(surf,0.,surf*.7))).y;
    outgoingLight=mix(outgoingLight,mix(horizon,zenith,smoothstep(.07,.48,d)),.51)
      + (.16+night*.25)*smoothstep(.043,.072,surf);
  }
`;

// World-space metres keep the same texel scale on merged or quantized V2 meshes.
export function finishSurface(shader:Parameters<MeshToonMaterial["onBeforeCompile"]>[0],
  name:string,u:ReturnType<typeof skyUniforms>){
  shader.uniforms.surface={value:effects.findIndex(prefix=>name.startsWith(prefix))};
  shader.uniforms.folds=u.folds;
  shader.uniforms.gust=u.gust;shader.uniforms.drift=u.drift;
  shader.uniforms.clock=u.clock;shader.uniforms.horizon=u.horizon;shader.uniforms.zenith=u.zenith;
  shader.vertexShader=common+shader.vertexShader.replace("#include <project_vertex>",wind+"\n#include <project_vertex>");
  shader.fragmentShader=common+noise+shader.fragmentShader.replace("#include <opaque_fragment>",texture+"\n#include <opaque_fragment>");
}
