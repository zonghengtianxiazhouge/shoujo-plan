import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, UnsignedByteType,
  Vector3, Vector4,
} from "three";
import { unzlibSync } from "three/addons/libs/fflate.module.js";
import type { RelightFrame, RelightModule, RelightZone } from "./relight.ts";
import { airMaps } from "./relight-open-air-maps.ts";

/**
 * Open air, 3e59728. Field/school and park/leisure each share physical meshes.
 * The relighter owns only designated static material slots, no scene objects.
 * Sky, camera, existing shadows, moving surfaces, navigation, character and the
 * high-quality River reflector remain under the stock renderer's control.
 */
const layers = [
  {file:"field.glb",   define:"AIR_FIELD", id:"south-and-track", bounds:[-64,-.17,-94,66,15.9,116]},
  {file:"rooftop.glb", define:"AIR_ROOF",  id:"roof-deck",       bounds:[-13,-.15,-9,13,6,9]},
  {file:"park.glb",    define:"AIR_PARK",  id:"garden-path",     bounds:[-32,-.16,-29,31,12,39]},
  {file:"river.glb",   define:"AIR_RIVER", id:"riverbanks",      bounds:[-49,-1.15,-26,55,11,28]},
] as const;

const zones:readonly RelightZone[]=layers.map(({file,id,bounds})=>({
  id,bounds,partial:true,
  // LampCity also contains the guard-room panes. Its bulbs are explicitly excluded in airPane.
  mesh:file==="field.glb" ? /^(?:Asphalt|Wood[XYZ]|Stucco|Leaf|Grass|Studio|Metal|Scenery|LampCity)$/ :
       file==="river.glb" ? /^(?:Asphalt|Wood[XYZ]|Stucco|Leaf|Grass|Studio|Metal|Scenery)$/ :
                           /^(?:Asphalt|Wood[XYZ]|Stucco|Leaf|Grass|Studio|Metal)$/,
}));

function transferTexture(file:string) {
  const item=airMaps[file];
  if(!item)throw new Error("No open-air tile for "+file);
  const bytes=atob(item.data);
  const compressed=new Uint8Array(bytes.length);
  for(let i=0;i<bytes.length;i++)compressed[i]=bytes.charCodeAt(i);
  const pixels=unzlibSync(compressed);
  if(pixels.length!==4*item.width*item.height)throw new Error("Invalid transfer atlas");
  const tex=new DataTexture(pixels,item.width,item.height,RGBAFormat,UnsignedByteType);
  tex.name="Air / "+file;tex.generateMipmaps=true;
  tex.minFilter=LinearMipmapLinearFilter;tex.magFilter=LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

export const relightOpenAir:RelightModule={
  id:"open-air",
  scenes:layers.map(z=>z.file),
  zones,
  attach(api){
    const zone=layers.find(z=>z.file===api.sceneId);
    if(!zone)return;
    const slots=api.meshes(zone.id);
    if(!slots.length)return;
    const [x,y,z,u,v,w]=zone.bounds;
    const transfer=transferTexture(zone.file);
    const sun=new Vector3();
    const bulb0=new Vector4(0,0,0,0),bulb1=new Vector4(0,0,0,0);
    const color0=new Vector3(),color1=new Vector3(),fine={value:1};
    const uniforms={
      airTransfer:{value:transfer},airMin:{value:new Vector3(x,y,z)},airMax:{value:new Vector3(u,v,w)},
      airSun:{value:sun},airBulb0:{value:bulb0},airBulb1:{value:bulb1},
      airColor0:{value:color0},airColor1:{value:color1},airFine:fine,
    };
    const header="#define "+zone.define+" 1\n"+glsl;
    let owned=0;
    for(const slot of slots){
      if(slot.name!==slot.materialName)continue;
      const applied=api.layer(zone.id,slot.key,copy=>{
        const previous=copy.onBeforeCompile, previousKey=copy.customProgramCacheKey();
        copy.onBeforeCompile=function(shader,renderer){
          previous.call(this,shader,renderer);
          const src=shader.fragmentShader;
          const rainStart="if(surface==9 && wet>0. && N.y>.55){";
          const opaque="#include <opaque_fragment>";
          // An unknown renderer revision must retain its authored shader verbatim.
          if(!src.includes(rainStart)||!src.includes(opaque)||!src.includes("void main() {"))return;
          Object.assign(shader.uniforms,uniforms);
          shader.fragmentShader=src
            .replace("void main() {",header+"\nvoid main() {")
            .replace(rainStart,"vec3 airDry=outgoingLight;\n  "+rainStart)
            .replace(opaque,body+"\n"+opaque);
        };
        copy.customProgramCacheKey=()=>previousKey+":air-v2:"+zone.define;
      });
      if(applied)owned++;
    }
    if(!owned){transfer.dispose();return;}
    return {
      update(frame:RelightFrame){
        // Match the LightRig exterior sun clamp and use its two actual lamps.
        const angle=(frame.minuteOfDay/60-12)*Math.PI/14;
        sun.set(-Math.sin(angle),Math.max(.07,Math.abs(Math.cos(angle))),-.62).normalize();
        sun.y=Math.max(.23,sun.y);sun.normalize();
        fine.value=frame.quality==="low"?0:1;
        bulb0.w=bulb1.w=0;
        let count=0;
        for(const light of frame.lights){
          if(light.kind!=="point"||light.range<=0||light.intensity<=0)continue;
          const bulb=count===0?bulb0:bulb1, color=count===0?color0:color1;
          bulb.set(...light.position,light.intensity);color.fromArray(light.color);
          if(++count===2)break;
        }
      },
      dispose(){ transfer.dispose(); },
    };
  },
};

const glsl=`
// Compiled separately per active physical mesh set. Coordinates are world metres.
uniform vec3 airMin, airMax, airSun, airColor0, airColor1;
uniform vec4 airBulb0, airBulb1;
uniform float airFine;
uniform sampler2D airTransfer;

float airSat(float v) { return clamp(v,0.,1.); }
float airSquare(float v) { return v*v; }
float airBox(vec2 p, vec2 a, vec2 b, float w) {
  vec2 q = min(p-a,b-p);
  return smoothstep(0.,w,min(q.x,q.y));
}
vec4 airTile(vec2 p, vec2 lo, vec2 size, vec2 origin, vec2 extent) {
  vec2 uv=(p-lo)/size;
  float fade=airBox(p,lo,lo+size,.48);
  return texture2D(airTransfer,origin+extent*clamp(uv,.004,.996))*fade;
}
vec4 airAtlas(vec2 p) {
#if defined(AIR_FIELD)
  if(p.y>86.)return airTile(p,vec2(-12.,90.),vec2(33.,24.),vec2(0.),vec2(.7,480./864.));
  return airTile(p,vec2(29.,-24.),vec2(35.,106.),vec2(.7,0.),vec2(.3,1.));
#elif defined(AIR_ROOF)
  return airTile(p,vec2(-11.5,-7.5),vec2(23.,15.),vec2(0.),vec2(1.));
#elif defined(AIR_PARK)
  return airTile(p,vec2(-28.,-24.),vec2(52.,60.),vec2(0.),vec2(1.));
#else
  return airTile(p,vec2(-42.,-18.),vec2(92.,42.),vec2(0.),vec2(1.));
#endif
}
float airStripe(float d, float r, float px) {
  return (1.-smoothstep(max(0.,r-.48*px), r+.58*px,d))*min(1.,r*2./px);
}
// Ground joints are integer courses, not an albedo tiled over several receivers.
// Return reveal, edge highlight and the tiny value change of each independent stone.
vec3 airCourses(vec2 p,vec2 size,float bond,float jointWidth,float px) {
  vec2 uv=p/size;
  uv.x+=bond*mod(floor(uv.y),2.);
  vec2 edge=(fract(uv+.5)-.5)*size;
  vec2 nearEdge=abs(edge);
  float gap=min(nearEdge.x,nearEdge.y);
  float seam=airStripe(gap,jointWidth,px);
  float bevel=airStripe(abs(gap-jointWidth*1.96),jointWidth*.56,px)*(1.-seam);
  float weight=1.-smoothstep(.15,.55,px/min(size.x,size.y));
  return weight*vec3(seam,bevel,rnd(floor(uv))-.5);
}
// Real lights, passed by the active LightRig; no shadow, camera or emitter mutations.
vec3 airSpec(vec4 fixture,vec3 lightColor,vec3 N,vec3 V,float power,float spark) {
  vec3 toLight=fixture.xyz-site;
  float d2=max(dot(toLight,toLight),.025);
  vec3 L=toLight*inversesqrt(d2);
  vec3 H=L+V;H*=inversesqrt(max(dot(H,H),.00001));
  float nh=airSat(dot(N,H));
  float aperture=airSquare(1.-smoothstep(2.6,5.98,sqrt(d2)));
  float gain=airSat(fixture.w*aperture/(1.65+d2));
  float lobe=pow(nh,power)*(.17+spark*.83)+.048*pow(nh,power*.094);
  return lightColor*gain*lobe*max(dot(N,L),.05);
}
vec3 airLights(vec3 normalWS,vec3 eyeWS,float power,float shine) {
  return airSpec(airBulb0,airColor0,normalWS,eyeWS,power,shine)
       + airSpec(airBulb1,airColor1,normalWS,eyeWS,power,shine);
}
float airDapple(vec2 p,float h,float px) {
#if defined(AIR_ROOF)
  return 0.;
#else
  // A one-layer approximation, not a second static directional shadow. It
  // follows the same sun direction as LightRig and fades under wet skies.
  vec2 ray=airSun.xz/max(.32,airSun.y);
  vec2 top=p+ray*max(0.,4.7-h);
  float crown=airAtlas(top).a;
  float detailWeight=1.-smoothstep(.02,.10,px);
  float speck=grain(top*3.25);
  if(airFine>.5)speck=.62*speck+.38*grain(top*11.5);
  return crown*mix(.66,.29+.71*smoothstep(.26,.69,speck),detailWeight);
#endif
}
// A restrained mineral aggregate. Keep its very fine octave out of low quality
// and fade it before the average spacing of grains becomes subpixel.
float airMineral(vec2 p,float px) {
  float v=.13*(grain(p*3.7)-.5)+.05*(grain(p*.73)-.5);
  v+=.17*(grain(p*28.)-.5)*(1.-smoothstep(.013,.04,px));
  if(airFine>.5)v+=.26*(grain(p*112.)-.5)*(1.-smoothstep(.003,.009,px));
  return v;
}

// A near-grazing wet return stretches along the projected lamp direction.
// Gate by the actual point's activation, range, visibility and open-air mask.
vec3 airStreak(vec4 bulb,vec3 colour,vec3 eye,float wobble,float gloss) {
  vec3 d=bulb.xyz-site;
  float d2=dot(d.xz,d.xz);
  if(bulb.w<=0.||d.y<.12||d2>25.)return vec3(0.);
  vec2 band=vec2(d.x+wobble*d.z,d.z-wobble*d.x);
  float correlation=dot(band,-eye.xz)*inversesqrt(max(.0001,dot(band,band)*dot(eye.xz,eye.xz)));
  float streak=pow(airSat(correlation),78.+116.*gloss);
  float vertical=eye.y-d.y*inversesqrt(d2+d.y*d.y);
  float response=exp(-4.16*vertical*vertical)*max(0.,1.-d2/25.);
  return colour*response*streak*min(1.,bulb.w/1.7)*(.072+.29*gloss);
}
#if defined(AIR_FIELD)
// The east wing's original lit windows face the track at x = 50.86 m.
// The wet, porous track catches a soft broken smear, never a copy of the skybox.
float airWindow(vec2 p,vec2 lo,vec2 hi,float blur) {
  vec2 margin=min(p-lo,hi-p);
  return smoothstep(-blur,blur,min(margin.x,margin.y));
}
float airWing(vec3 eye,float ripple) {
  if(site.x<36.4||site.x>46.29||site.z<24.||site.z>81.||eye.x>-.17)return 0.;
  float t=(50.86-site.x)/(-eye.x);
  vec2 ip=vec2(site.z,site.y)+t*vec2(-eye.z+ripple*.067,eye.y+ripple*.14);
  float soft=.16+t*.038;
  float source=airWindow(ip,vec2(33.299,.94),vec2(40.701,2.639),soft)
    +airWindow(ip,vec2(73.299,.94),vec2(80.701,2.639),soft)
    +airWindow(ip,vec2(25.299,4.29),vec2(32.701,5.989),soft)
    +airWindow(ip,vec2(65.299,4.29),vec2(72.701,5.989),soft)
    +airWindow(ip,vec2(57.299,7.64),vec2(64.701,9.339),soft);
  float k=airSat((46.9-site.x)/(50.86-site.x));
  vec4 tree=airAtlas(vec2(46.9,mix(site.z,ip.x,k)));
  float canopy=tree.a*smoothstep(1.65,3.1,ip.y*k);
  return source*(1.-.8*max(tree.r,canopy))*(1.-smoothstep(15.,24.,t));
}
#endif
#if defined(AIR_RIVER)
// Inner stone edges surveyed at 4 m knots on the original curved banks (x=-48..56).
float airBank(vec2 p){
  const vec2 knots[27]=vec2[27](
    vec2(15.5774,11.5715),vec2(15.2015,11.9891),vec2(14.9057,12.3276),vec2(14.6877,12.5879),
    vec2(14.5464,12.7696),vec2(14.4783,12.8747),vec2(14.4077,12.9776),vec2(14.3054,13.1059),
    vec2(14.1749,13.255),vec2(14.0206,13.4193),vec2(13.8477,13.5928),vec2(13.6621,13.7692),
    vec2(13.47,13.9419),vec2(13.2779,14.1046),vec2(13.0923,14.2514),vec2(12.9194,14.3767),
    vec2(12.7651,14.4761),vec2(12.6346,14.5459),vec2(12.5323,14.5835),vec2(12.4433,14.6059),
    vec2(12.2595,14.7234),vec2(11.9638,14.9555),vec2(11.5562,15.3044),vec2(11.0356,15.7736),
    vec2(10.3996,16.3675),vec2(9.645,17.0912),vec2(8.7673,17.9508));
  float u=clamp((p.x+48.)*.25,1.,24.99);
  int j=int(floor(u));float t=fract(u);
  vec2 a=knots[j-1],b=knots[j],c=knots[j+1],d=knots[j+2];
  vec2 edge=b+.5*t*(c-a+t*(2.*a-5.*b+4.*c-d+t*(-a+3.*b-3.*c+d)));
  return abs(p.y)-(p.y>0.?edge.x:edge.y);
}
#endif

vec3 airWet(vec3 body,vec3 V,float px,float exposure,float channel,float retention,float porous,float transfer) {
  vec2 p=site.xz;
  float broad=grain(p*vec2(1.12,.86)+2.23);
  float broken=grain(p*vec2(3.7,6.2));
  float film=.64*broad+.25*broken+.11*grain(p*vec2(17.,32.));
  float pool=smoothstep(.50,.72,film+retention*.11-channel*.072);
  float gloss=pool*(1.-.52*porous);
  float fresnel=pow(1.-airSat(V.y),3.);
  vec3 reflected=mix(horizon,zenith,smoothstep(.09,.49,V.y));
  vec3 value=body*mix(.71,.53,pool);
  value+=gloss*reflected*(.088+.39*fresnel);
  value+=reflected*.038*fresnel;
  vec3 n=normalize(vec3((broken-.5)*.069,1.,(film-.5)*.045));
  value+=airLights(n,V,75.+130.*gloss,gloss)*(.68+.38*night);
  // Wet stone only: no additive streak on a sheltered or occluded tile.
  if(night>.035&&transfer>.001){
    float wobble=(broken-.5)*.123;
    vec3 lamp=airStreak(airBulb0,airColor0,V,wobble,gloss)+airStreak(airBulb1,airColor1,V,wobble,gloss);
    float visible=smoothstep(.001,.037,transfer)*(.45+.55*sqrt(transfer));
    value+=lamp*visible*(1.-.76*channel)*(.57+.94*broken)*night;
  }
#if defined(AIR_FIELD)
  if(night>.11&&airFine>.5)value+=vec3(.086,.071,.049)*night*airWing(V,broken-.5)*(.066+.74*gloss);
#endif
  if(airFine>.5){
    float hit=wave(p*1.5+vec2(broad,broken)*.058);
    value+=hit*gloss*(1.-smoothstep(.009,.027,px))*(.003+.024*reflected);
  }
  return mix(body,max(value,vec3(0.)),wet*exposure);
}

// Return a floor profile; every branch uses actual planar dimensions from the source mesh.
vec3 airPaving(vec3 dry,vec3 V,vec4 atlas,float px,float receiving,float lit) {
  vec2 p=site.xz;
  vec3 base=dry;
  float retention=.0, porosity=.36;
  vec3 joint=vec3(0.);
  float aggregate=airMineral(p,px);
#if defined(AIR_FIELD)
  // The straights touch both 36.5 m turns at +/-42.195 m. Use the same
  // distance coordinate around the entire track; never paint over the chalk.
  float radius=length(vec2(p.x,max(0.,abs(p.y)-42.195)));
  bool track=radius>36.46&&radius<46.31&&p.y<88.6&&p.y> -88.6&&site.y<.08;
  if(track){
    float lane=(radius-36.5)/1.22;
    float run=fract(lane);
    float shoulder=smoothstep(.31,.492,abs(run-.5));
    float wear=(1.-shoulder)*(.56+.44*grain(vec2(p.x*.62,p.y*.71)));
    float pigment=.95+.057*mod(floor(lane),2.)+.07*wear;
    float binding=1.-smoothstep(.0,.083,min(run,1.-run));
    float split=airStripe(abs(abs(run-.5)-.419)*1.22,.0036,px);
    base*=vec3(1.07,.89,.855)*(pigment-.12*binding-.105*split);
    // EPDM wears into broad foot corridors, not concrete squares or repeated puddles.
    base+=dry*vec3(.009,.066,.093)*wear;
    base*=1.+.153*(grain(p*8.3)-.5)*(1.-smoothstep(.032,.112,px));
    aggregate*=1.32;
    retention=-.38+.27*wear;porosity=.82;
    if(p.x>40.&&p.x<51.&&p.y<78.){
      float edge=1.-smoothstep(.2,5.2,abs(p.x-46.26));
      base*=1.-.15*edge;
    }
  }else if(p.y>85.6){
    if(p.y>111.27&&site.y<.0){
      aggregate*=1.35;porosity=.72;
    } else {
      vec2 local=vec2(p.x,p.y-107.);
      // Smooth granite at the threshold, warmer rain-safe setts at the board / staff entrance.
      float strip=1.-smoothstep(.315,.322,abs(abs(local.x)-2.145));
      float threshold=1.-smoothstep(.19,.205,abs(local.y));
      float band=max(strip,threshold);
      vec3 setts=airCourses(local,vec2(.66,.435),.5,.0055,px);
      vec3 kerb=airCourses(local,vec2(.33,.2175),0.,.0045,px);
      joint=mix(setts,kerb,band);
      float tone=smoothstep(.22,.79,grain(local*.51));
      base*=mix(vec3(.855,.875,.902),vec3(1.09,1.025,.914),tone);
      base*=mix(vec3(1.),vec3(.64,.663,.725),band);
      retention=.15+.46*band;
      // Directly under the entrance eave. Covers the top of the raised step as well.
      float lip=airBox(p,vec2(7.26,99.),vec2(14.74,101.96),.19);
      base*=mix(vec3(1.),vec3(.72,.78,.89),lip);
    }
  }else{
    joint=airCourses(p,vec2(.81,.52),.5,.005,px);
    base*=vec3(.91,.965,1.);
  }
#elif defined(AIR_ROOF)
  // Roof membrane, concrete access plates and a darker drainage apron against the parapet.
  vec2 rim=vec2(10.965,6.965)-abs(p);
  float edge=min(rim.x,rim.y);
  float upstand=1.-smoothstep(.271,.282,edge);
  float flashing=airStripe(abs(edge-.254),.008,px);
  joint=airCourses(p+vec2(.59,.34),vec2(1.18,1.08),0.,.006,px);
  base*=vec3(.82,.925,1.042)*(1.-.27*upstand-.25*flashing);
  base*=.96+.085*grain(p*vec2(.58,1.9));
  float falloff=1.-smoothstep(.11,.45,edge);
  float drain=airStripe(abs(edge-.185),.022,px);
  base*=1.-.32*falloff-.49*drain;
  base+=dry*vec3(.14,.158,.175)*airStripe(abs(edge-.218),.006,px);
  retention=upstand*.6+.08;
#elif defined(AIR_PARK)
  // Distinct fired pavers at the entrance, larger pale border stones at the basin;
  // the central path remains sandy, with a sparse aggregate rather than a grid.
  float basin=length(p-vec2(-4.1,-3.72));
  if(p.y>20.955&&p.y<25.872&&p.x> -9.467&&p.x<3.34&&site.y>.019&&site.y<.023){
    joint=airCourses(p-vec2(-3.06,20.98),vec2(.32,.162),.5,.004,px);
    base*=vec3(.914,.79,.716);
    retention=.12;
  }else if(abs(site.y-.039)<.002&&basin<3.23){
    joint=airCourses(p-vec2(-4.1,-3.72),vec2(.54,.36),.5,.005,px);
    retention=.36;porosity=.25;
    base*=vec3(.96,1.,1.032);
  }else{
    float fade=smoothstep(26.,29.,p.y);
    float stone=grain(p*vec2(.87,.63));
    base*=mix(vec3(.81,.762,.752),vec3(1.03,1.,.967),stone);
    // The axial approach is set in larger bond. Do not stamp its joints onto the circular jog path.
    if(fade>0.)joint=airCourses(p-vec2(-1.62,25.84),vec2(.69,.46),.5,.0053,px)*fade;
    porosity=.62;aggregate*=1.21;
  }
#else
  // The river promenade turns gently; follow the actual bend instead of the global grid.
  float bank=airBank(p);
  bool bridge=p.x>5.39&&p.x<8.23&&p.y> -14.45&&p.y<13.39&&site.y>.958;
  if(bridge){
    joint=airCourses(p-vec2(6.8,-.54),vec2(.45,.79),0.,.005,px);
    base*=vec3(.78,.842,.924);
  }else{
    vec2 coord=vec2(p.x,bank);
    float trim=1.-smoothstep(.095,.102,abs(bank-.134));
    joint=airCourses(coord,vec2(.77,2.71/7.),.5,.006,px);
    base*=mix(vec3(.926,.96,1.025),vec3(.67,.708,.812),trim);
    retention=smoothstep(.2,.8,grain(coord*.61))*.42;
  }
#endif
  base*=max(.28,1.+aggregate-.51*joint.x+.23*joint.y+.164*joint.z);
  float canopy=receiving*airDapple(p,site.y,px);
  float cover=atlas.g*receiving;
  float contact=atlas.r*receiving;
  // Cool sky in occluded half tones; preserve existing dynamic actor/contact shadows.
  base*=mix(vec3(1.),vec3(.34,.40,.52),contact);
  base*=mix(vec3(1.),vec3(.51,.638,.833),canopy*lit);
  base*=mix(vec3(.92,.96,1.),vec3(1.08,1.023,.936),lit*(1.-cover));
  float lamp=night*atlas.b*receiving;
  base+=lamp*(1.-.42*contact)*(base+.106)*vec3(.67,.333,.117);
  if(wet>0.)base=airWet(base,V,px,1.-cover,joint.x,retention,porosity,atlas.b*receiving);
  return base;
}

#if defined(AIR_FIELD)
// Four localized projections. Only the physical glass planes are selected;
// the window and the bulbs happen to share the authored LampCity material.
vec3 airPane(vec3 old,vec3 N,vec3 V,float px) {
  vec2 p=site.xz;
  bool east=abs(p.x-50.86)<.002&&p.y>25.&&p.y<81.&&N.x<-.98;
  bool front=abs(p.y-99.14)<.002&&p.x>7.&&p.x<55.&&N.z>.98;
  bool side=abs(p.x-6.215)<.002&&p.y>104.65&&p.y<106.43&&N.x<-.98;
  bool booth=abs(p.y-106.672)<.002&&p.x>6.48&&p.x<8.84&&N.z>.98;
  if(!(east||front||side||booth))return old;
  if((side||booth)&&(site.y<1.065||site.y>2.119||surface!=11))return old;
  if((east||front)&&(site.y<.19||site.y>13.5))return old;
  vec3 r=reflect(-V,N);
  vec2 local=vec2((east||side)?p.y:p.x,site.y);
  vec2 slope=vec2((east||side)?r.z:r.x,r.y)/max(.24,abs(dot(r,N)));
  vec2 offset=local+slope*(east?2.58:front?6.88:side?3.74:5.64);
  vec2 lo=east?vec2(-4.,0.):front?vec2(-10.,0.):side?vec2(96.,0.):vec2(-4.,0.);
  vec2 size=east?vec2(88.,13.):front?vec2(74.,12.):side?vec2(18.,7.):vec2(23.,9.);
  vec4 tile=east?vec4(0.,492.,672.,102.):front?vec4(0.,747.,672.,110.):
    side?vec4(0.,604.,338.,132.):vec4(350.,604.,322.,132.);
  vec2 uv=(offset-lo)/size;
  vec4 appearance=texture2D(airTransfer,(tile.xy+clamp(uv,.011,.989)*tile.zw)/vec2(960.,864.));
  appearance.a*=airBox(uv,vec2(0.),vec2(1.),.04);
  vec3 sky=mix(horizon,zenith,smoothstep(-.035,.64,r.y));
  vec3 reflection=mix(vec3(.135,.156,.175)*(1.-.73*night),sky,smoothstep(-.065,.076,r.y));
  reflection=mix(reflection,appearance.rgb*mix(vec3(.72,.72,.79),vec3(.12,.17,.29),night),appearance.a);
  float rim=pow(1.-airSat(dot(N,V)),3.);
  float frameShade=(side||booth)?smoothstep(1.835,2.123,site.y):
    smoothstep(2.16,2.74,mod(site.y,3.35));
  float glint=pow(max(0.,dot(r,airSun)),180.)*(1.-night)*(1.-wet);
  vec3 pane=old*mix(vec3(.78,.86,1.),vec3(1.,.82,.69),night)*(1.-.38*frameShade);
  float streak=grain(local*vec2(18.,.82));
  pane+=.20*glint*vec3(1.,.872,.595);
  if(airFine>.5&&wet>0.){
    float drops=smoothstep(.68,.96,grain(local*vec2(88.,37.)));
    pane+=sky*(.046*drops+.065*smoothstep(.7,.88,streak))*(1.-smoothstep(.004,.016,px));
  }
  return mix(pane,reflection,(.214+.39*rim+.038*streak)*(1.-.33*night));
}
#endif

vec3 airArchitecture(vec3 old,vec3 N,vec3 V,vec2 planar,float px,float lit,float height,float key) {
  vec3 value=old;
  float up=airSat(N.y), vertical=1.-abs(N.y);
  float rim=pow(1.-airSat(dot(N,V)),3.);
  vec2 p=site.xz;
  float footing=1.-smoothstep(.01,.42,height);
#if defined(AIR_FIELD)
  if(surface==-1||surface==11)return airPane(old,N,V,px);
#else
  if(surface==11)return old;
#endif
  if(surface==3){
    // Stipple and a pale wash on rendered concrete, deep foot and under-sill shade.
    float flow=grain(planar*vec2(6.2,.57));
    float chalk=airMineral(planar,px)*.57;
    value*=mix(vec3(.78,.846,.975),vec3(1.14,1.057,.962),key);
    value*=1.+chalk+.084*(flow-.48)-.25*footing;
    value*=1.-wet*vertical*(.064+.169*smoothstep(.44,.83,flow));
#if defined(AIR_FIELD)
    if(abs(p.y-107.)<.195&&site.y<.91&&vertical>.94){
      vec3 tile=airCourses(planar-vec2(.04,.004),vec2(.327,.1485),.5,.005,px);
      float cap=1.-smoothstep(0.,.087,.892-site.y);
      value*=vec3(1.12,.935,.86)*(1.+.236*tile.z+.14*tile.y-.42*cap);
      value=mix(value,old*vec3(1.31,1.69,1.96),tile.x*.63);
    }else if((abs(p.y-106.64)<.11||abs(p.x-6.245)<.11)&&p.y>104.4&&site.y<2.49){
      float sill=1.-smoothstep(0.,.12,1.027-site.y);
      float shade=1.-smoothstep(.04,.22,2.34-site.y);
      value*=1.-.29*shade-.21*sill*step(site.y,1.027);
      if(site.y<.59){
        vec3 plinth=airCourses(planar,vec2(.395,.196),.5,.0045,px);
        value*=vec3(.62,.665,.734)*(1.+plinth.z*.13-.45*plinth.x+.19*plinth.y);
      }
    }else if(vertical>.93&&site.y<13.8){
      float floorY=mod(site.y,3.35);
      float lip=1.-smoothstep(.016,.285,3.35-floorY);
      float sill=1.-smoothstep(.006,.112,.86-floorY);
      float panel=airStripe(abs(mod(planar.x-.25,1.)-.5),.006,px);
      value*=1.-.31*lip-.24*sill*step(floorY,.86)-.23*panel;
    }
#elif defined(AIR_PARK)
    if(abs(p.y-21.)<.18&&vertical>.98&&site.y<.85){
      vec3 brick=airCourses(planar-vec2(.106,0.),vec2(.342,.164),.5,.005,px);
      float line=1.-smoothstep(0.,.097,.84-site.y);
      value*=1.+.246*brick.z-.38*brick.x+.17*brick.y-.42*line;
    }
#elif defined(AIR_ROOF)
    if(vertical>.92){
      vec3 panels=airCourses(planar,vec2(.94,.49),0.,.0038,px);
      float damp=smoothstep(.41,.82,flow)*footing;
      value*=1.-.21*panels.x+.065*panels.y-.38*damp;
      if(site.y<.348&&max(abs(p.x)/11.,abs(p.y)/7.)>.97){
        float run=abs(p.y)>6.83?p.x:p.y;
        float post=1.-smoothstep(.025,.17,abs(mod(run+.998,2.)-.998));
        float lip=1.-smoothstep(.004,.057,.34-site.y);
        float salt=grain(vec2(run*24.,site.y*4.7));
        value*=vec3(.84,.948,1.102)*(1.-.42*lip-.16*post+.16*(salt-.5));
        value+=vec3(.021,.024,.026)*airStripe(abs(site.y-.287),.004,px);
      }
    }
#endif
  }else if(surface>=0&&surface<3){
    float along=site[surface],across=dot(site,vec3(1.))-along;
    float fibre=grain(vec2(along*1.48,across*62.6+grain(planar*2.1)*.63));
    float sheen=pow(max(0.,dot(reflect(-V,N),airSun)),16.);
    value*=mix(vec3(.738,.674,.65),vec3(1.088,1.037,.943),key);
    value*=.93+.19*fibre+.044*grain(planar*6.);
    value*=1.-.21*wet;
    value+=lit*sheen*(.055+.12*wet)*vec3(1.,.872,.596);
    value+=(.024+.115*wet)*airLights(N,V,68.,.63);
    value+=vec3(.025,.027,.034)*(rim+up)*(.41+.55*lit+.3*wet);
  }else if(surface==5){
    float sheen=pow(max(0.,dot(reflect(-V,N),airSun)),32.);
    // Authored metal receives a colder underside and a narrow sunward glint.
    value*=mix(vec3(.63,.725,.88),vec3(1.12,1.056,.99),key);
    value+=lit*(sheen*.153+key*rim*.061+up*.026)*vec3(1.,.864,.682);
    value+=(.068+.192*wet)*airLights(N,V,103.,.92);
#if defined(AIR_ROOF)
    if(max(abs(p.x)/11.,abs(p.y)/7.)>.977&&site.y>.35&&site.y<1.611){
      vec3 reflected=reflect(-V,N);
      float ridge=smoothstep(.09,.64,reflected.y);
      float wear=grain(planar*vec2(6.5,42.));
      float frame=max(smoothstep(1.425,1.476,site.y),1.-smoothstep(.387,.438,site.y));
      value*=vec3(.63,.807,.945)*(.85+.247*wear);
      value+=mix(horizon,zenith,ridge)*(.034+.123*ridge)*(.67+.45*frame);
      value+=lit*vec3(.218,.168,.107)*pow(up,3.)*(.5+.5*wear);
      value+=wet*vec3(.025,.032,.047)*ridge*smoothstep(.63,.85,wear);
    }
#endif
  }else if(surface==18){
    value*=mix(vec3(.81,.885,1.),vec3(1.113,1.044,.949),key);
    value*=1.-.192*footing;
#if defined(AIR_FIELD)
    if(abs(abs(p.x)-2.58)<.30&&abs(p.y-107.)<.32&&site.y>.049&&site.y<1.83&&vertical>.93){
      float fillet=1.-smoothstep(.01,.139,1.8-site.y);
      float heel=1.-smoothstep(.012,.159,site.y-.054);
      float reveal=airStripe(abs(site.y-.251),.006,px);
      float cap=airStripe(abs(site.y-1.718),.007,px);
      float stone=airMineral(planar,px);
      float side=1.-smoothstep(.236,.285,abs(abs(p.x)-2.58));
      float wetting=wet*(.066+.158*grain(planar*vec2(15.4,1.46)));
      value*=1.+stone-.236*fillet-.28*heel-.34*reveal-.24*cap-wetting;
      if(site.y<.251)value*=vec3(.578,.627,.736);
      value+=old*vec3(.17,.10,.054)*(1.-side)*lit;
      value+=night*vec3(.203,.106,.042)*exp(-3.9*(1.83-site.y));
    }
    // Thin graphite top and chalk return on the existing parapet cap.
    if(abs(p.y-107.)<.218&&site.y>=.885&&site.y<.988)
      value*=1.-.31*airStripe(abs(fract((p.x-.18)/.685)-.5)*.685,.005,px);
#endif
#if defined(AIR_ROOF)
    if(up>.6)value+=.038*lit*vec3(1.,.882,.624);
    if(max(abs(p.x)/11.,abs(p.y)/7.)>.969&&site.y>.332&&site.y<.371){
      float run=abs(p.y)>6.83?p.x:p.y;
      float joint=airStripe(abs(fract(run/1.225)-.5)*1.225,.006,px);
      value*=1.-.62*joint-.13*vertical;
      value+=up*mix(vec3(.071,.082,.127),vec3(.148,.121,.062),lit)*(.61+.39*grain(planar*54.));
    }
#endif
  }
#if defined(AIR_RIVER)
  if(surface==18&&height>.015&&height<1.01&&abs(airBank(p)+.069)<.282){
    float top=smoothstep(.5,.96,N.y);
    float satin=pow(max(0.,dot(reflect(-V,N),airSun)),14.);
    value*=vec3(.75,.897,.976);
    value+=(.031+.058*wet)*horizon*top;
    value+=lit*(.048*top+.115*satin)*vec3(1.,.86,.61);
    value+=airLights(N,V,85.,.91)*(.105+.18*wet);
  }
  if(surface==-1&&site.y> -1.05&&site.y<-.166&&abs(site.z)<18.){
    vec3 stone=airCourses(vec2(site.x,site.y+.93),vec2(.654,.247),.5,.0085,px);
    float tide=1.-smoothstep(-.925,-.55,site.y+.09*grain(site.xz*vec2(1.4,3.7)));
    value*=mix(vec3(.842,.91,.963),vec3(.37,.541,.596),tide);
    value*=1.-.58*stone.x+.17*stone.y+.20*stone.z;
  }
#endif
  return value;
}
`;

const body=`
// A merged mesh can run several hundred metres. Gate every change, including
// wet-response replacement, to the intended world box and taper the outer edge.
{
  float footprint=max(.00065,.7071*length(fwidth(planar)));
  vec3 edgeAir=min(site-airMin,airMax-site);
  float border=min(edgeAir.x,edgeAir.z);
  float extent=distance(cameraPosition,site);
  float weightAir=smoothstep(0.,1.6,border)*smoothstep(0.,.058,edgeAir.y)
       *(1.-smoothstep(30.,49.,extent));
  if(weightAir>0.){
    float h=site.y;
#if defined(AIR_RIVER)
    h-=.947;
#elif defined(AIR_ROOF)
    h-=.034;
#endif
    float lit=(1.-night)*(1.-.79*wet);
    float direct=dot(N,airSun);
    float key=.33+.25*N.y+lit*(.22*direct+.35*smoothstep(-.07,.52,direct));
    key=airSat(key);
    vec3 shade=outgoingLight;
    if(surface==9&&N.y>.55){
      float pass=1.-smoothstep(.153,.37,abs(h));
      vec4 atlas=airAtlas(site.xz);
      shade=airPaving(airDry,V,atlas,footprint,pass,lit);
    } else if(surface==7){
      // Keep the clumped silhouettes already cut out by the base material.
      vec2 lobes=site.xz+site.y*vec2(.541,.976);
      float high=smoothstep(.06,.73,h);
      float facet=grain(lobes*2.07);
      float top=smoothstep(-.16,.58,direct+(facet-.5)*.66);
      float cavity=(1.-high)*.41+.14*(1.-smoothstep(-.41,.77,N.y));
      vec3 colour=mix(vec3(.622,.762,.926),vec3(1.36,1.19,.878),top*lit);
      shade*=colour*(1.-cavity)*(.93+.18*facet);
      float leafEdge=pow(1.-airSat(dot(V,N)),2.);
      float thin=smoothstep(.63,.92,dot(-V,airSun));
      shade+=diffuseColor.rgb*vec3(.58,.516,.228)*lit*high*(thin+.31*top)*leafEdge;
      shade+=airLights(N,V,41.,.26)*(.008+.052*wet);
    }else if(surface==14){
      vec4 atlas=airAtlas(site.xz);
      float shadow=airDapple(site.xz,h,footprint);
      float mow=.5+.5*sin(site.z*.48+site.x*1.235);
      float moss=grain(site.xz*.45);
      shade*=mix(vec3(.675,.799,.849),vec3(1.153,1.086,.905),moss);
      shade*=1.-.47*atlas.r-.135*wet-.31*shadow*lit;
      shade*=.89+.18*mow;
      shade+=night*vec3(.035,.025,.010)*atlas.b*(1.-atlas.r);
    }else if(surface!=9){
      shade=airArchitecture(shade,N,V,planar,footprint,lit,h,key);
    }
    outgoingLight=mix(outgoingLight,max(vec3(0.),shade),weightAir);
  }
}
`;
