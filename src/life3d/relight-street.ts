import {CafeBounceG5} from "./cafe-bounce.ts";
import {LinearFilter,TextureLoader,type MeshToonMaterial,type Texture} from "three";
import {facadeImg,shadowImg} from "./cafe-probes.ts";
import {cafeShader,interfaces} from "./cafe.ts";
import {lightAtlas} from "./street-probes.ts";
import type {CafeReal} from "./cafe-real.ts";
import type {RelightModule} from "./relight.ts";

const shared=`
float streetSeam(float d,float w,float aa){
 return 1.-smoothstep(w*.34,w+aa*.61,abs(d));
}
float streetRepeat(float w,float p){return (fract(w/p+.5)-.5)*p;}
float streetSeat(vec2 pp){
 return smoothstep(-32.8,-29.5,pp.x)*(1.-smoothstep(60.5,62.8,pp.x));
}
vec3 streetLimit(vec3 c){
 float v=max(c.x,max(c.y,c.z));return c*min(1.,(.73+.265*(1.-exp(-3.25*max(0.,v-.73))))/max(.001,v));
}
uniform float streetLite;
`;
const floorHeader=`uniform sampler2D streetAtlas;
float streetSpec(vec3 L,vec3 V,float roughness){
 return pow(clamp(dot(normalize(L+V),vec3(0.,1.,0.)),0.,1.),mix(99.,13.,roughness));
}`;
const pavement=`
if(site.x> -32.9&&site.x<62.9&&abs(site.z)<6.65&&site.y>-.085&&site.y<.175&&N.y>.46){
  vec2 p=site.xz;
  // The original GLB merges road, kerbs and paving. Keep the C3 frontage
  // under its own meticulously calibrated projection, not this wider recipe.
  float gap=1.-smoothstep(25.2,28.45,p.x)*(1.-smoothstep(37.4,40.7,p.x))*(1.-smoothstep(1.25,2.75,p.y));
  float ext=streetSeat(p)*(1.-smoothstep(5.65,6.66,abs(p.y)))*gap;
  vec2 aa=fwidth(p);
  float grit=1.-smoothstep(.008,.053,length(aa));
  float shoulder=smoothstep(.042,.09,site.y);
  float gutter=exp2(-abs(abs(p.y)-2.64)*9.8);
  vec4 tile=texture2D(streetAtlas,vec2((p.x+33.)/96.,(6.75-p.y)/13.5));
  float row=floor((abs(p.y)-2.76)/.73+.5);
  float segment=p.x+.48*mod(row,2.);
  float jointU=abs(streetRepeat(segment,1.37));
  float jointV=abs(streetRepeat(abs(p.y)-2.76,.73));
  float joint=streetSeam(min(jointU,jointV),.005,length(aa));
  float lip=streetSeam(abs(p.y)-2.813,.018,aa.y);
  float panel=rnd(vec2(floor(segment/1.37+.5),row));
  float dry=wet*(1.-.62*smoothstep(5.2,6.62,abs(p.y)));
  float damp=smoothstep(.26,.64,tile.a)*dry;
  float pooling=smoothstep(.53,.75,tile.a)*damp;
  vec3 stone=diffuseColor.rgb;
  vec3 soot=mix(outgoingLight,stone*vec3(.99,1.0,1.12),.37)*(1.-.26*gutter);
  float grainFine=streetLite>.5?rnd(floor(p*89.)):grain(p*vec2(161.,176.));
  soot*=.88+.19*tile.b+.12*grit*(grainFine-.35);
  vec3 brick=mix(outgoingLight,stone*vec3(1.29,1.12,.96),.38)
    *(.91+.102*panel-.283*joint+.165*lip)*(.89+.15*tile.b)*(1.-.16*gutter);
  brick+=vec3(.023,.018,.013)*grit*max(0.,grainFine-.64);
  vec3 matte=mix(soot,brick,shoulder);
  vec3 ambient=stone*mix(vec3(.38,.52,.72),vec3(.46,.54,.65),shoulder)
    *(.79+.24*tile.b+.31*grit*(grainFine-.50))*(1.-.22*joint*shoulder);
  float bookDoor=exp2(-pow((p.x-42.04)*.55,2.)-pow((p.y+4.68)*.86,2.));
  float bookEave=exp2(-pow((p.x-42.)*.63,2.)-pow((p.y+4.405)*.62,2.));
  vec3 warm=tile.r*vec3(.72,.377,.165)+tile.g*vec3(1.,.49,.215)+
    (bookDoor*.215+bookEave*.09)*vec3(.67,.508,.147);
  float receive=(.062+.62*max(stone.x,max(stone.y,stone.z)))*(1.-.34*joint*shoulder);
  vec3 pool=warm*receive;
  vec3 base=mix(matte,ambient+pool,night);
  float lowAngle=pow(clamp(1.-V.y,0.,1.),2.);
  vec3 shine=mix(horizon,zenith,.15+clamp(reflect(-V,N).y,0.,1.)*.35);
  vec3 relief=(.028*damp+(.18+.055*night)*pooling)*shine*(.46+lowAngle);
  vec3 golden=warm*night*damp*(.06+lowAngle*.30)*( .22+.78*tile.a);
  if(streetLite<.5&&damp>.01){
    float roughness=1.-.8*pooling;
    float lanes=streetRepeat(p.x+2.,9.);
    float focus=streetSpec(vec3(sin(lanes*.17),.53,-sign(p.y)),V,roughness);
    golden+=.18*warm*focus*damp;
    relief+=shine*.015*pooling*wave(p*2.1);
  }
  // Thin films darken the diffuse surface; only the wetter mottles reflect.
  base=base*(1.-.35*damp-.16*pooling)+relief+golden;
  outgoingLight=mix(outgoingLight,streetLimit(base),ext);
}
`;
const facade=`
if(site.x> -32.9&&site.x<62.9&&abs(site.z)>3.68&&abs(site.z)<13.63&&site.y>.19&&site.y<8.76&&abs(N.y)<.82){
  float mixLimit=streetSeat(site.xz)*smoothstep(3.68,4.08,abs(site.z))*(1.-smoothstep(11.8,13.63,abs(site.z)));
  float cafe=(1.-smoothstep(37.45,38.2,site.x))*smoothstep(27.62,28.6,site.x)*
    (1.-smoothstep(3.37,4.46,site.y))*step(site.z,-2.73);
  mixLimit*=1.-cafe;
  if(mixLimit>.00001) {
    vec3 c=outgoingLight;
    vec2 w=vec2(abs(N.x)>abs(N.z)?site.z:site.x,site.y);
    float wide=grain(w*vec2(1.04,.87));
    float crisp=1.-smoothstep(.008,.052,length(fwidth(w)));
    float grains=streetLite>.5?rnd(floor(w*28.)):grain(w*38.);
    float wallBase=exp2(-8.7*max(0.,site.y-.24));
    float level=.80+.19*wide+.09*crisp*(grains-.5);
    float bay=rnd(vec2(floor((site.x+31.6)/4.3),site.z<0.?1.:0.));
    vec3 palette=mix(vec3(.97,1.024,1.054),vec3(1.086,1.022,.919),bay);
    float sill=streetSeam(site.y-.54,.011,fwidth(site.y));
    float lime=1.-smoothstep(.45,.64,site.y);
    vec3 coat=mix(palette,vec3(.75,.69,.62),lime*(.29+.31*wide));
    c*=level*coat*(1.-.28*wallBase-.12*sill);
    if(surface==18){
      // Painted storefront/building fronts: irregular broad wash, less grit,
      // not the masonry pattern and mortar of the individual café façade.
      c=mix(c,outgoingLight*vec3(1.07,1.016,.94),.39);
    }
    float sh=1.-smoothstep(.88,3.77,site.y);
    float lowerDrip=(.38+.62*wide)*wet*sh;
    c*=1.-.215*lowerDrip;
    // Existing light levels remain legible; avoid a second universal ambient.
    c+=diffuseColor.rgb*vec3(.106,.145,.20)*night*(.29+.71*max(0.,N.z))*sh;
    outgoingLight=mix(outgoingLight,streetLimit(c),mixLimit*.77);
  }
}`;
const windows=`
uniform sampler2D frontProbe;
vec3 streetAcross(vec2 hit,float rough){
  float u=.5+(hit.x-33.)/64.;
  float v=clamp(hit.y/12.,.015,.982)*.25;
  // Same measured opposite buildings but a different transparency, roughness,
  // and attenuation response from that of the café.
  vec3 front=textureLod(frontProbe,vec2(u,v+.25*step(.5,night)),rough).rgb;
  return mix(horizon,front*front,smoothstep(.0,.05,min(u,1.-u)));
}
`;
const glazings=`
if(site.x> -32.9&&site.x<62.9&&abs(site.z)<6.15&&abs(site.z)>3.67&&site.y>.27&&site.y<3.22){
  bool cafe=site.x>28.91&&site.x<37.15&&site.z< -4.70&&site.z> -4.79;
  if(!cafe){
    float a=streetSeat(site.xz);
    float direct=clamp(abs(dot(N,V)),0.,1.);
    float edge=pow(1.-direct,3.);
    float var=streetLite>.5?.0:.011*wet*grain(site.xy*vec2(31.,7.));
    float under=exp2(-abs(site.y-1.10)*2.8);
    vec3 glassDay=outgoingLight*vec3(.68,.84,1.04);
    vec3 glassNight=outgoingLight*vec3(.90,.79,.71)+vec3(.020,.033,.059)*(1.-under);
    if(site.z< -3.8&&site.z> -5.27&&N.z>.88&&cameraPosition.z>site.z+.046){
      vec3 ray=reflect(-V,N);
      float dist=(6.15-site.z)/max(.18,ray.z);
      vec2 hit=site.xy+dist*ray.xy;
      vec3 other=streetAcross(hit,.83+.58*wet);
      float crop=smoothstep(-.35,.33,hit.y)*(1.-smoothstep(8.4,10.7,hit.y));
      glassDay=mix(glassDay,other*vec3(.88,.97,1.18),crop*(.33+.40*edge));
      glassNight=mix(glassNight,other*vec3(1.17,1.26,1.43),crop*(.39+.37*edge));
    }
    outgoingLight=mix(outgoingLight,mix(glassDay,glassNight,night),a*(.55-.19*edge));
    diffuseColor.a=mix(diffuseColor.a,clamp(.156+.26*edge+.035*wet+var,.13,.49),a);
  }
}`;

const bookSpill=`
if(site.x>37.88&&site.x<46.15&&site.y>-.06&&site.y<3.15&&site.z< -4.79&&site.z> -15.41&&night>.001){
  // Projected fill below the original fluorescent and shelf-side pendants.
  // Two narrower warm desk pools, unlike the three-lamp café.
  vec2 p=site.xz;
  float soft=1.-smoothstep(2.1,3.09,site.y);
  float pane=exp2(-pow((site.z+5.2)*.42,2.));
  float shelf=exp2(-pow((p.x-40.57)*1.21,2.)-pow((p.y+8.2)*.69,2.))+
              exp2(-pow((p.x-41.66)*1.16,2.)-pow((p.y+8.19)*.64,2.));
  float rear=.45*exp2(-pow((p.x-42.17)*.51,2.)-pow((p.y+11.54)*.38,2.));
  float frameIn=smoothstep(37.88,38.17,p.x)*(1.-smoothstep(45.88,46.15,p.x))*
    (1.-smoothstep(14.94,15.41,-p.y))*smoothstep(4.79,5.26,-p.y);
  vec3 add=vec3(.74,.58,.337)*(.44*shelf+.57*rear+ .19*pane)*soft+
    vec3(.092,.132,.14)*soft;
  vec3 z=outgoingLight*(.995+.056*pane)+add*(.069+.72*diffuseColor.rgb);
  outgoingLight=mix(outgoingLight,streetLimit(z),frameIn*night*.84);
}`;

// Start decoding while the GLB is in flight. Ownership passes to this
// scene's host on mount; a superseded flight may dispose before that point.
export function prepareStreetMaps(){
  const loader=new TextureLoader();
  const atlas:{value:Texture|null}={value:null};
  const facadeProbe:{value:Texture|null}={value:null};
  const shadowProbe:{value:Texture|null}={value:null};
  let stopped=false;
  const handles:Texture[]=[];
  const dispose=()=>{
    if(stopped)return;
    stopped=true;
    atlas.value=facadeProbe.value=shadowProbe.value=null;
    for(const tex of handles)tex.dispose();
  };
  const load=(url:string,target:{value:Texture|null},mipmaps:boolean)=>{
    const tex=loader.load(url,t=>{if(!stopped)target.value=t;},undefined,dispose);
    tex.generateMipmaps=mipmaps;
    if(!mipmaps)tex.minFilter=LinearFilter;
    if(stopped)tex.dispose();else handles.push(tex);
  };
  load(lightAtlas,atlas,false);
  load(facadeImg,facadeProbe,true);
  load(shadowImg,shadowProbe,true);
  return {atlas,facadeProbe,shadowProbe,dispose,
    ready:()=>!!(atlas.value&&facadeProbe.value&&shadowProbe.value),
    failed:()=>stopped};
}

function street(real?:CafeReal,prepared?:ReturnType<typeof prepareStreetMaps>):RelightModule{return {
  id:"relight-street",scenes:["street.glb"],zones:[{
    id:"street-fronts",bounds:[-32.9,-.085,-13.63,62.9,8.76,13.63],
    // Material-merged meshes from the original verified GLB.
    mesh:/^(Asphalt|Ceiling|Display|Fabric|Glass|Leaf|Metal|Stucco|Studio|WindowFrame|WoodX|WoodY|WoodZ|Scenery)$/,
    partial:true,
  }],
  attach(api){
    const maps=prepared??prepareStreetMaps();
    const {atlas,facadeProbe,shadowProbe}=maps;
    const low={value:0}, bounce=new CafeBounceG5();
    let mounted=false;
    const install=(m:MeshToonMaterial)=>{
      bounce.attach(m);
      if(m.name==="Scenery")return;
      const asphalt=m.name==="Asphalt",glass=m.name==="Glass",vertical=m.name==="Stucco"||m.name==="Studio";
      {
        const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
        const finish=asphalt?pavement:glass?glazings:(vertical?facade:"")+bookSpill;
        m.customProgramCacheKey=()=>key+(asphalt?":street-floor":vertical?":street-wall":glass?":street-pane":":street-spill");
        m.onBeforeCompile=function(s,r){
          previous.call(this,s,r);
          s.uniforms.streetLite=low;
          if(asphalt)s.uniforms.streetAtlas=atlas;
          if(glass)s.uniforms.frontProbe=facadeProbe;
          s.fragmentShader=s.fragmentShader.replace("void main() {",shared+(asphalt?floorHeader:glass?windows:"")+"\nvoid main() {")
            .replace("#include <opaque_fragment>",finish+"\n#include <opaque_fragment>");
        };
      }
      cafeShader(m,facadeProbe,shadowProbe,low);
      real?.layer(m,shadowProbe);
      if(glass){
        const previous=m.onBeforeCompile,key=m.customProgramCacheKey();
        m.onBeforeCompile=function(shader,r){
          previous.call(this,shader,r);
          const end="#include <opaque_fragment>";
          shader.fragmentShader=shader.fragmentShader.replace(end,interfaces+"\n"+end);
        };
        m.customProgramCacheKey=()=>key+":slab-stock-2";
      }
    };
    return {
      update(frame){
        bounce.sync(frame);
        low.value=frame.quality==="low"?1.:0.;
        if(mounted||!maps.ready())return;
        mounted=true;
        for(const row of api.meshes("street-fronts"))api.layer("street-fronts",row.key,m=>install(m));
      },
      dispose:maps.dispose,
    };
  },
};}
export const relightStreet=street();
export const relightStreetReal=(real:CafeReal|undefined,maps:ReturnType<typeof prepareStreetMaps>)=>street(real,maps);
