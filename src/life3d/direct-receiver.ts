import {Vector3,Vector4,type MeshToonMaterial} from "three";
import type {RelightBounds} from "./relight.ts";

/**
 * Half-vector highlight evaluated *inside* Three's loop, after its distance,
 * shadow and colour terms. No extra lamps, screen effects, geometry or pass.
 * Deliberately leave skin, display ink, light emitters, reflectors, projection
 * glass, glass-specific glints and private props entirely to their owners.
 * [matte response mix, perceptual roughness, specular lobe, wet-film gain].
 */
type Coat=readonly [number,number,number,number];
const measured:Readonly<Record<string,Coat>>={
  WoodX:[.64,.49,.58,.34], WoodY:[.64,.49,.58,.34], WoodZ:[.64,.49,.58,.34],
  Metal:[.91,.36,.90,.32], WindowFrame:[.79,.39,.72,.33],
  Stucco:[.72,.84,.18,.47], Asphalt:[.70,.78,.27,1],
  Studio:[.62,.63,.31,.51], Leaf:[.47,.58,.24,.65], Grass:[.49,.72,.14,.72],
  Fabric:[.78,.91,.085,0], Curtain:[.46,.88,.08,0], Cloth:[.62,.87,.10,0],
  Scenery:[.73,.76,.16,.24],
};
// Borrowed light-field probes must keep their contrast at close range;
// notably the room's practical desk lamp and the library's west opening.
const response:Readonly<Record<string,readonly [number,number,number]>>={
  "street.glb":[.86,.88,1], "field.glb":[.88,.91,1], "rooftop.glb":[.82,.81,1],
  "park.glb":[.84,.72,1], "river.glb":[.81,.88,1],
  "room.glb":[.46,.30,0], "chinatsu-home.glb":[.59,.48,0],
  "rina-home.glb":[.53,.42,0], "shiori-home.glb":[.56,.46,0],
  "bookstore.glb":[.71,.52,0], "cafe.glb":[.71,.68,0], "cinema.glb":[.39,.20,0],
  "convenience.glb":[.63,.55,0], "supermarket.glb":[.65,.59,0],
  "classroom.glb":[.63,.45,0], "library.glb":[.61,.48,0], "canteen.glb":[.72,.62,0],
};

const defs=`
uniform vec3 rxMin,rxMax;
uniform vec4 rxCoat;
uniform float rxStreet;
float rxScope; float rxFilm; float rxRough;
void rxPrepare(vec3 p,vec3 wn){
  vec3 inside=min(p-rxMin,rxMax-p);
  rxScope=smoothstep(0.,.037,min(inside.x,min(inside.y,inside.z)));
  float farFade=1.-smoothstep(19.,44.,distance(cameraPosition,p));
  rxScope*=farFade;
  if(rxStreet>.5){
    // Retain G5's already calibrated frontage, sill and probe response.
    float cx=smoothstep(25.2,28.45,p.x)*(1.-smoothstep(37.4,40.7,p.x));
    rxScope*=1.-cx*(1.-smoothstep(1.25,2.75,p.z));
  }
  float fall=clamp(.19+.81*wn.y,0.,1.);
  rxFilm=rxCoat.w*wet*fall;
  if(rxStreet>.5)rxFilm*=1.-smoothstep(4.4,6.28,abs(p.z));
  rxRough=clamp(mix(rxCoat.y,.29,rxFilm),.29,.94);
}
void rxIncident(const in IncidentLight light,const in vec3 pos,const in vec3 n,const in vec3 v,
                const in vec3 coatNormal,const in ToonMaterial mat,inout ReflectedLight sum){
  float nl=dot(n,light.direction);
  float nv=clamp(dot(n,v),.04,1.);
  vec3 wrapped=getGradientIrradiance(n,light.direction);
  // Smooth form shadow on rounded metal and furniture. Keep soft diffuse
  // scattering at the terminator instead of an unlit black edge.
  float soft=clamp((nl+.085)/1.085,0.,1.);
  vec3 matte=mix(wrapped,vec3(soft),rxCoat.x*rxScope);
  sum.directDiffuse+=matte*light.color*BRDF_Lambert(mat.diffuseColor);
  if(nl<=0.||rxScope<=0.)return;
  vec3 h=light.direction+v;
  h*=inversesqrt(max(.00001,dot(h,h)));
  float nh=clamp(dot(h,n),0.,1.);
  float vh=clamp(dot(h,v),0.,1.);
  // Height-correlated Smith visibility and GGX NDF with bounded
  // linear-light range for punctual sources on painted miniature surfaces.
  float a=rxRough*rxRough; float a2=a*a;
  float tmp=1.-nh*nh*(1.-a2);
  float D=a2/(3.14159265*tmp*tmp);
  float ggxV=nl*sqrt(nv*nv*(1.-a2)+a2);
  float ggxL=nv*sqrt(nl*nl*(1.-a2)+a2);
  float vis=.5/max(.001,ggxV+ggxL);
  float f0=surface==5?.122:.036;
  float fres=f0+(1.-f0)*pow(1.-vh,5.);
  float response=nl*D*vis*fres;
  sum.directSpecular+=light.color*(rxScope*response*(rxCoat.z+.26*rxFilm));
}
#undef RE_Direct
#define RE_Direct rxIncident
`;
const finish=`
{
  // The authored contact and accessibility layers still own the local key.
  // Suppress a highlight on a shaded receiver, and leave legibility headroom.
  vec3 ss=max(vec3(0.),reflectedLight.directSpecular);
  float peak=max(ss.x,max(ss.y,ss.z));
  float ceiling=mix(.091,.152,rxFilm);
  float ambient=max(outgoingLight.x,max(outgoingLight.y,outgoingLight.z));
  float access=smoothstep(.014,.123,ambient)*(1.-smoothstep(.58,.96,ambient));
  outgoingLight+=ss*(access*ceiling/(ceiling+peak));
}
`;
export function directReceiver(m:MeshToonMaterial,sceneId:string,box:RelightBounds):boolean{
  const coat=measured[m.name], tune=response[sceneId];
  if(!coat||!tune||(sceneId==="street.glb"&&m.name==="Scenery"))return false;
  const old=m.onBeforeCompile,key=m.customProgramCacheKey();
  const uniforms={
    rxCoat:{value:new Vector4(coat[0]*tune[0],coat[1],coat[2]*tune[1],coat[3]*tune[2])},
    rxStreet:{value:sceneId==="street.glb"?1:0},
    rxMin:{value:new Vector3(box[0],box[1],box[2])},rxMax:{value:new Vector3(box[3],box[4],box[5])},
  };
  m.onBeforeCompile=function(shader,r){
    old.call(this,shader,r);
    const src=shader.fragmentShader;
    const def="#include <lights_toon_pars_fragment>", prep="#include <lights_toon_fragment>", end="#include <opaque_fragment>";
    if(!src.includes(def)||!src.includes(prep)||!src.includes(end)||!src.includes("varying vec3 site;"))return;
    Object.assign(shader.uniforms,uniforms);
    shader.fragmentShader=src.replace(def,def+"\n"+defs)
      .replace(prep,"rxPrepare(site,inverseTransformDirection(normal,viewMatrix));\n"+prep)
      .replace(end,finish+"\n"+end);
  };
  m.customProgramCacheKey=()=>key+":direct-ggx-1";
  return true;
}
