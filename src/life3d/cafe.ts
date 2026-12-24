import type {MeshToonMaterial,Texture} from "three";

// R63 / coffee frontage. World-space receiver masks, no replacement meshes.
// Keep the two baked orthographic strips in one texture, with day and night
// variants. +Z looks towards the houses; -Z looks back at the storefront.
const probe=`
uniform sampler2D cafeProbe;
uniform float cafeLite;
vec3 cafeTrace(vec2 p,float across,float roughness){
  float u=.5+mix(1.,-1.,across)*(p.x-33.)/64.;
  float v=clamp(p.y/12.,.012,.988);
  vec2 coord=vec2(u,.5*(1.-across)+v*.25);
  vec3 a,b;
  if(cafeLite>.5&&(night<.002||night>.998)){
    a=textureLod(cafeProbe,coord+vec2(0.,night>.5?.25:0.),roughness).rgb;b=a;
  }else{
    a=textureLod(cafeProbe,coord,roughness).rgb;
    b=textureLod(cafeProbe,coord+vec2(0.,.25),roughness).rgb;
  }
  float coverage=smoothstep(.0,.045,min(u,1.-u))*(1.-smoothstep(10.,12.,p.y));
  return mix(mix(horizon,zenith,.23),mix(a*a,b*b,night),coverage);
}`;
const helpers=`
float cafeLobe(vec2 p){return exp2(-dot(p,p));}
float cafeSeam(float d,float w,float a){return 1.-smoothstep(w*.33,w+max(.0006,a*.7),abs(d));}
float cafeRepeat(float v,float w){return (fract(v/w+.5)-.5)*w;}
vec3 cafeKnee(vec3 c){
  float peak=max(c.r,max(c.g,c.b));
  return c*min(1.,(.72+.27*(1.-exp(-max(0.,peak-.72)*3.55)))/max(.001,peak));
}
`;
const glass=`
if(site.x>28.925 && site.x<37.14 && site.y<2.835 && site.z< -4.71 && site.z> -4.78 && cameraPosition.z> -4.71 && abs(N.z)>.94){
  vec3 ray=reflect(-V,vec3(0.,0.,1.));
  float cosi=clamp(abs(ray.z),.001,1.);
  vec2 hit=site.xy+ray.xy*((6.15-site.z)/cosi);
  float covered=smoothstep(1.45,2.58,site.y);
  vec2 g=site.xy*vec2(29.,5.3);
  g.y+=.49*clock+rnd(vec2(floor(g.x),0.))*8.;
  float chance=rnd(floor(g));vec2 sub=fract(g)-.5;
  sub.x+=.049*sin(sub.y*8.+chance*10.);
  float bead=(1.-smoothstep(.06,.18,length(sub*vec2(1.,4.7))))*step(.8,chance)*wet*(1.-covered);
  float run=(1.-smoothstep(.012,.046,abs(sub.x)))*smoothstep(-.04,.08,sub.y)*(1.-smoothstep(.2,.5,sub.y))*step(.8,chance)*wet*(1.-covered);
  vec3 ref=cafeTrace(hit+vec2(.11*bead,.047*run),1.,.18+.38*wet);
  float edge=pow(1.-cosi,4.);
  // Two air/glass interfaces, plus a restrained art-direction bias that
  // increases only at a grazing angle. Keep straight-on sightlines clear.
  float F0=.0413;
  float F=F0+(1.-F0)*edge*(1.-cosi);
  float fresnel=2.*F/(1.+F)+mix(.033,.047,night)+.238*pow(1.-cosi,1.13);
  float env=1.-smoothstep(.12,.76,-hit.y);
  ref=mix(vec3(.058,.071,.09)*(1.-.7*night),ref,env);
  ref=ref*mix(vec3(1.1,1.2,1.24),vec3(1.55,1.88,2.26),night);
  float hairline=1.-smoothstep(.006,.025,abs(site.y-(1.93+.12*(site.x-31.7))));
  float sheen=.02*hairline+.072*exp2(-pow(abs(site.y-(2.06+.12*(site.x-31.7)))*4.,2.));
  vec3 tint=mix(vec3(.018,.055,.082),vec3(.007,.016,.048),night);
  outgoingLight=cafeKnee(ref+tint+(sheen*(1.-night*.72)+.4*bead+.051*run)*vec3(.65,.88,1.));
  diffuseColor.a=clamp(fresnel+.24*bead+.026*covered,.09,.84);
}
`;
const paving=`
if(site.x>25.5&&site.x<40.5&&site.z> -4.79&&site.z<2.67&&site.y<.182){
  float patchWeight=smoothstep(25.5,28.45,site.x)*(1.-smoothstep(37.4,40.5,site.x))*(1.-smoothstep(1.35,2.67,site.z));
  vec2 pos=site.xz;
  vec3 d=diffuseColor.rgb;
  vec3 sh=texture2D(cafeVisibility,vec2((site.x-26.)/14.,1.-(site.z+5.)/7.)).rgb;
  bool road=site.y<.02&&site.z> -2.74;
  float warm=cafeLobe((pos-vec2(33.,-4.4))/vec2(1.68,1.87))*sh.g;
  float pole=cafeLobe((pos-vec2(28.,-3.49))/vec2(2.06,2.41))*sh.b;
  float east=cafeLobe((pos-vec2(37.08,-4.04))/vec2(1.39,1.65));
  float spray=grain(pos*vec2(1.7,3.41))*.57+grain(pos*vec2(7.6,9.3))*.26+grain(pos*vec2(23.,49.))*.17;
  float catchment=road?1.:smoothstep(-4.32,-3.56,pos.y+.14*(spray-.5));
  float pools=.76*spray+.24*grain(pos*vec2(2.6,1.4)+vec2(-16.,3.));
  float fill=smoothstep(.44,.59,pools)*catchment*wet;
  float puddle=smoothstep(.553,.603,pools)*catchment*wet;
  vec3 mat=mix(outgoingLight,d*vec3(.54,.63,.79),.3);
  float closeup=1.-smoothstep(.006,.043,length(fwidth(pos)));
  if(!road){
    vec2 grid=vec2(pos.x,pos.y+4.46);
    vec2 delta=vec2(cafeRepeat(grid.x,1.),cafeRepeat(grid.y,.8));
    float joint=min(abs(delta.x),abs(delta.y));
    float aw=length(fwidth(pos));
    float seam=cafeSeam(joint,.004,aw);
    float line=1.-smoothstep(.0,.018+aw,abs(joint-.012));
    float slab=rnd(floor(grid*vec2(1.,1.25)));
    mat*=vec3(1.06,.97,.92)*(.81+.18*slab+.16*line-.61*seam);
    mat*=1.-.36*exp2(-abs(pos.y+4.66)*17.)-.24*exp2(-abs(pos.y+2.86)*43.);
    mat*=mix(vec3(.64,.71,.82),vec3(1.15,1.1,.99),smoothstep(-4.2,-3.37,pos.y));
    mat+=vec3(.009,.01,.014)*smoothstep(.68,.89,grain(pos*135.))*closeup;
  }else{
    float grains=grain(pos*vec2(171.,183.));
    mat=mix(mat,d*vec3(.45,.51,.58),.49)*(.74+.43*spray+.31*closeup*(grains-.5));
    mat*=.56+.44*smoothstep(-2.78,-2.46,pos.y);
  }
  vec3 dark=d*vec3(.102,.162,.296);
  vec3 light=vec3(1.,.507,.19)*warm*1.025+vec3(1.,.708,.385)*pole*.69+vec3(1.,.607,.30)*east*.75;
  float relief=.81+.28*grain(floor((pos+vec2(0.,4.46))*vec2(1.,1.25)));
  vec3 nightMat=dark+light*(.066+d*.86);
  if(!road){
    float edge=min(abs(cafeRepeat(pos.x,1.)),abs(cafeRepeat(pos.y+4.46,.8)));
    nightMat*=relief*(1.-.37*cafeSeam(edge,.005,length(fwidth(pos))));
  }
  if(!road){
    float daylightEdge=smoothstep(-3.65,-3.58,pos.y-.16*(pos.x-32.));
    mat*=mix(vec3(.84,.9,1.),vec3(1.24,1.18,1.018),daylightEdge);
  }
  mat=mix(mat,nightMat,night);
  mat*=.29+.71*sh.r;
  if(wet>.0&&V.y>.0){
    float slope=grain(pos*vec2(14.,166.))-.5;
    float ripple=wave(pos*2.15)*.026*puddle;
    float roughness=.22+.73*(1.-fill);
    vec3 ray=reflect(-V,vec3(0.,1.,0.));
    vec2 uv=site.xy+ray.xy*((site.z+4.69)/max(.028,-ray.z));
    uv+=vec2(.084*slope,.68*slope)*roughness+vec2(.74,3.5)*ripple;
    vec3 reflection=cafeTrace(uv,0.,.53+2.14*roughness);
    float facing=smoothstep(.0,.45,-ray.z);
    float rim=pow(1.-clamp(V.y,.0,1.),2.);
    float reflected=wet*catchment*facing*(.022+.109*fill+.238*puddle)*(.35+.95*rim);
    float band=uv.x-33.;
    float streak=1.27*cafeLobe(vec2(band/(.21+.17*roughness), (uv.y-3.104)/1.85))+
                 .89*cafeLobe(vec2((uv.x-28.)/.19,(uv.y-3.98)/1.94))+
                 .6*cafeLobe(vec2((uv.x-37.08)/.22,(uv.y-2.38)/1.28));
    vec3 glint=vec3(1.,.6,.245)*night*streak*(.86+.55*slope);
    mat=mat*(1.-.39*wet*catchment-.18*fill)+reflected*(reflection*vec3(1.06,1.08,1.18)+glint*2.32);
    mat+=night*light*(.02+.09*fill)*rim+max(.0,ripple)*vec3(.32,.48,.65);
  }
  outgoingLight=mix(outgoingLight,cafeKnee(mat),patchWeight);
}
`;
const local=`
if(site.x>27.85&&site.x<38.1&&site.z< -2.735&&site.z> -13.41&&site.y<4.42){
  float blend=smoothstep(27.85,28.49,site.x)*(1.-smoothstep(37.48,38.1,site.x))*(1.-smoothstep(3.4,4.42,site.y));
  vec3 src=outgoingLight,d=diffuseColor.rgb;
  float height=site.y;
  if(site.z< -4.785){
    // Warm pools below three actual pendants; cold spill fades away from the windows.
    float fixtures=min(abs(site.x-31.95),min(abs(site.x-33.86),abs(site.x-35.64)));
    float pendant=cafeLobe(vec2(fixtures*.78,(site.z+10.41)*.56));
    float lower=1.-smoothstep(2.31,2.69,height);
    float bounce=exp2(-abs(site.z+4.83)*.6);
    float dayPatch=smoothstep(-8.25,-5.25,site.z-.13*(site.x-33.));
    vec3 daylight=src*vec3(.68,.72,.79)+d*dayPatch*vec3(.73,.54,.29);
    vec3 lamp=(vec3(1.,.506,.201)*(.24+1.69*pendant*lower+.74*bounce)+vec3(.073,.071,.091))*d;
    float penumbra=exp2(-abs(height-1.08)*1.1);
    lamp+=vec3(1.,.49,.146)*(.017+.123*pendant)*lower*(.38+.62*penumbra);
    lamp*=1.-.21*smoothstep(2.36,2.87,height);
    if(height<.16){
      vec2 sill=site.xz+vec2(-32.74,4.78);
      lamp+=vec3(.111,.046,.014)*cafeLobe(sill*vec2(.75,.49));
      lamp+=vec3(.145,.057,.018)*cafeLobe(vec2(fixtures*1.04,(site.z+9.75)*.49));
    }
    daylight+=vec3(.23,.14,.046)*pendant*lower*(d+.05);
    daylight*=.95-.33*smoothstep(1.5,2.9,height);
    float paneSun=smoothstep(-7.78,-7.24,site.z+.26*(site.x-32.))*(1.-smoothstep(1.06,1.23,height));
    daylight+=vec3(1.,.65,.27)*d*(.34*paneSun);

    src=mix(daylight,lamp,night);
    if(height<.135){
      float plank=cafeRepeat(site.x,.19);
      src*=1.-.34*cafeSeam(plank,.003,fwidth(site.x));
    }
  }else if(site.z> -2.872&&height<.19){
    float tile=cafeRepeat(site.x,1.);
    float k=cafeSeam(tile,.006,fwidth(site.x));
    float nearEdge=1.-smoothstep(.0,.014,abs(height-.179));
    float cap=smoothstep(.16,.18,height);
    src=(.65+.15*rnd(vec2(floor(site.x),0.))+.19*cap-.57*k+.17*nearEdge*cap)*d*mix(vec3(1.,.93,.85),vec3(.21,.235,.32),night);
    src+=night*vec3(.22,.106,.036)*cafeLobe(vec2((site.x-33.)*.5,.43))*(.42+.58*cap);
  }else{
    float warm=cafeLobe((site.xy-vec2(33.,3.104))/vec2(1.55,1.57));
    float lower=cafeLobe((site.xy-vec2(32.74,.51))/vec2(1.77,1.15));
    float lamp=cafeLobe((site.xy-vec2(28.,3.979))/vec2(2.2,2.95))+
                .85*cafeLobe((site.xy-vec2(37.08,2.384))/vec2(1.27,1.82));
    vec3 illumination=vec3(.145,.195,.316)+vec3(1.,.53,.205)*(1.17*warm+.49*lower)+vec3(1.,.664,.307)*lamp;
    vec3 daylight=src*mix(vec3(.69,.81,.93),vec3(1.32,1.14,.91),smoothstep(2.96,3.36,height));
    vec3 lamplight=illumination*d+.022*vec3(1.,.54,.27)*lower;
    float spill=smoothstep(3.82,4.91,site.x-28.)*(1.-smoothstep(4.91,6.17,site.x-28.));
    vec3 gold=vec3(1.,.71,.31);
    if(surface==18 && site.z> -4.62 && site.z< -3.67 && height>2.18 && height<=2.854 && site.x>29.16 && site.x<36.85){
      float fabric=cafeRepeat(site.x,.4);
      float sew=cafeSeam(fabric,.005,fwidth(site.x));
      float hem=cafeSeam(height-2.211,.006,fwidth(height));
      d*=1.-.23*sew-.24*hem;
      daylight*=1.-.2*sew-.23*hem;
      lamplight*=1.-.2*sew-.23*hem;
    }
    if(height>2.31){
      daylight+=d*gold*(.11+.38*smoothstep(-4.46,-3.6,site.z));
      lamplight+=d*gold*.31*warm;
    }
    if(abs(site.z+4.74)<.18 && height<2.82 && surface==18){
      float metalLine=.34*exp2(-abs(height-1.1)*3.2)+.8*exp2(-abs(height-2.39)*7.);
      lamplight+=gold*(.025+.075*spill)*metalLine;
      daylight+=vec3(.015,.022,.037)*metalLine;
    }
    if(height<1.25&&site.z> -4.53){
      float acc=cafeLobe((site.xy-vec2(31.18,.91))*vec2(1.3,2.67));
      daylight*=1.+.13*acc;
      lamplight+=vec3(.69,.39,.23)*acc*d;
    }
    src=mix(daylight,lamplight,night);
    if(surface==3){
      float aw=length(fwidth(planar));
      float grout=cafeRepeat(height-.163,.116);
      float vertical=cafeRepeat(site.x+.154*mod(floor((height-.163)/.116),2.),.308);
      float joint=min(abs(grout),abs(vertical));
      float tile=rnd(vec2(floor((site.x+.154*mod(floor((height-.163)/.116),2.))/.308),floor((height-.163)/.116)));
      float moulding=1.-smoothstep(.68,.704,height);
      float reveal=1.-.39*exp2(-abs(height-.66)*22.)-.37*exp2(-abs(height-.13)*17.);
      src*=mix(vec3(1.05,1.,.94),vec3(.83,.70,.61)*(.68+tile*.43-.44*cafeSeam(joint,.004,aw)+.18*cafeSeam(grout-.008,.004,aw)),moulding);
      src*=reveal*(.97+.068*grain(site.xy*23.));
      src*=.78+.22*smoothstep(.0,.18,abs(height-2.85));
      src+=vec3(.071,.048,.026)*exp2(-abs(height-.694)*143.);
    }
    if(surface==5||surface==18){
      float edge=pow(max(0.,1.-abs(dot(N,V))),4.);
      src+=vec3(.059,.061,.08)*edge;
    }
  }
  outgoingLight=mix(outgoingLight,cafeKnee(src),blend);
}
`;
// Keep the projected sample and every original vertex invariant. Change
// transmission through the two glass interfaces in the fragment shader only.
export const interfaces=`
if(site.x>28.925&&site.x<37.14&&site.y<2.835&&site.z< -4.71&&site.z> -4.78&&cameraPosition.z> -4.71&&abs(N.z)>.94){
  // Beer length through an 8 mm parallel slab at n=1.51. No displaced
  // furniture, vertex warp, extra scene capture, or rejected back surface.
  vec3 insideRay=refract(-V,vec3(0.,0.,1.),1./1.51);
  float glassDepth=.008/max(.30,abs(insideRay.z));
  vec3 paneT=exp(-vec3(4.65,1.71,.91)*glassDepth);
  float totalOpacity=clamp(1.-(1.-diffuseColor.a)*dot(paneT,vec3(.2126,.7152,.0722)),.055,.90);
  // Two original door panes: divide opacity optically, (1-a)^2=1-aTotal.
  bool doublePane=site.x>31.94&&site.x<33.54;
  diffuseColor.a=doublePane?1.-sqrt(max(.0,1.-totalOpacity)):totalOpacity;
  outgoingLight*=mix(paneT,vec3(1.),.41);
}
`;
export function cafeShader(m:MeshToonMaterial,facades:{value:Texture|null},masks:{value:Texture|null},low:{value:number}){
  const isGlass=m.name==="Glass",isStreet=m.name==="Asphalt";
  const before=m.onBeforeCompile,key=m.customProgramCacheKey();
  m.customProgramCacheKey=()=>key+(isGlass?":glass63":isStreet?":paving63":":shop63");
  m.onBeforeCompile=function(s,r){
    before.call(this,s,r);
    s.uniforms.cafeProbe=facades;s.uniforms.cafeVisibility=masks;s.uniforms.cafeLite=low;
    const header=helpers+(isGlass||isStreet?probe:"")+(isStreet?"uniform sampler2D cafeVisibility;\n":"");
    const fragment=isGlass?glass:isStreet?paving:local;
    s.fragmentShader=s.fragmentShader.replace("void main() {",header+"\nvoid main() {").replace("#include <opaque_fragment>",fragment+"\n#include <opaque_fragment>");
  };
}
