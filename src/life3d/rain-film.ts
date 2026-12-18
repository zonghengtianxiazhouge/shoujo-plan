import { DataTexture, LinearFilter, LinearMipMapLinearFilter, RGBAFormat, UnsignedByteType, Vector4, type MeshToonMaterial } from "three";
import { unzlibSync } from "three/addons/libs/fflate.module.js";
import { returns } from "./rain-returns.ts";

// Terrain-local reflected facade and catchment. Never projects the player or
// invents storefronts; the colour/depth and cover come from this actual GLB.
// One lazy GPU texture, no offscreen camera or self-reflection pass.
const header=`
uniform sampler2D filmAtlas;
uniform vec4 filmClip,filmDepth;
uniform float filmOn,filmCached;
vec4 filmWall(vec2 uv,float side,float lod) {
  vec2 p=vec2(clamp(uv.x,.003,.997),(clamp(uv.y,.016,.984)+side)/4.);
  return textureLod(filmAtlas,p,lod);
}
vec4 filmDetails(vec2 at, float lod) {
  return textureLod(filmAtlas,vec2(clamp(at.x,.003,.997),(clamp(at.y,.026,.974)+3.)*.25),lod);
}
vec3 filmReceiver(vec3 old,vec3 pt,vec3 eye,vec3 norm,float footprint,float mixRoad,float lowRoad,float amount) {
  vec2 uv=(pt.xz-filmClip.xy)/filmClip.zw;
  vec2 border=min(uv,1.-uv)*filmClip.zw;
  float limit=smoothstep(0.,.67,min(border.x,border.y))*smoothstep(.71,.96,norm.y);
  limit*=1.-smoothstep(.17,.27,pt.y);
  if(limit<=0.)return old;
  vec4 capture=textureLod(filmAtlas,vec2(uv.x,(uv.y+2.)/4.),.8);
  float catchment=1.-smoothstep(.12,.96,capture.r*.72+capture.a*.28);
  float walls=max(capture.g*.84,capture.b*.42);
  vec2 p=pt.xz;
  float broad=grain(p*vec2(.71,1.62)+vec2(.925,9.7));
  float lift=grain(p*vec2(1.87,3.85)+vec2(9.8,2.7));
  float thin=grain(p*vec2(8.6,21.1));
  float drain=rxStreet*exp2(-abs(abs(p.y)-2.65)*4.84);
  float basins=.52*broad+.36*lift+.12*thin+.16*drain;
  float pool=smoothstep(.43,.685,basins);
  float arrive=catchment*(1.-.66*walls)*amount;
  // Fill is a connected low spot. Upper porous aggregate darkens in the
  // same substrate layer but never becomes a continuous image of the sky.
  float depression=smoothstep(.36,.76,lowRoad)*smoothstep(.18,.78,amount);
  pool=mix(pool,depression,mixRoad);
  arrive*=mix(1.,depression,mixRoad);
  if(arrive<.001)return old;
  float fine=smoothstep(.11,.38,eye.y);
  // The two cast kerbs of this street straddle |z|=2.81. Runoff and
  // broken grit at the outer paving band scatter light more than the
  // sheltered inner tiles. Decay with the projected pixel footprint; this
  // is in physical units and follows the road if the camera is rotated.
  float seam=smoothstep(2.53,2.86,abs(p.y))*(1.-smoothstep(3.20,3.59,abs(p.y)));
  float unresolved=smoothstep(.011,.042,footprint);
  float grit=rxStreet*seam*(.70+.30*unresolved);
  // Distant waves become sub-pixel; blend them into a soft reflection.
  float t=(.74*wave(p*1.76+vec2(9.4,1.85))+.40*wave(p*.952))*(.42+.58*fine);
  t*=mix(1.,wet,mixRoad);
  float micro=(thin-.5)*(.009+.012*fine)+.033*t*pool;
  float ripple=1.-.64*grit;
  vec3 filmN=normalize(vec3(micro*ripple,1.,(.015*(lift-.5)-.031*t*ripple)*pool));
  vec3 ray=reflect(-eye,filmN);
  float side=step(0.,ray.z);
  float pos=mix(-1.,1.,side);
  float az=max(.076,abs(ray.z));
  // A short parallax correction from the actual depth on the first ray.
  float nominal=rxStreet>.5?mix(4.96,5.72,side):mix(4.56,2.96,side);
  float from=(pt.z-filmDepth.x)*pos;
  float dist=clamp((nominal-from)/az,0.,43.);
  vec2 hit=pt.xy+dist*ray.xy;
  vec2 look=vec2((hit.x-filmClip.x)/filmClip.z,hit.y/filmDepth.y);
  vec4 metrics=filmDetails(look,1.45+.66*(1.-fine)+1.04*grit);
  float inDepth=mix(metrics.r,metrics.g,side)*filmDepth.z;
  float valid=smoothstep(.1,1.05,inDepth-from);
  float delta=clamp(inDepth-nominal,-1.95,1.95);
  dist=clamp(dist+delta*valid*(.52+.16*fine)*(1.-.26*grit)/az,0.,43.);
  hit=pt.xy+dist*ray.xy;
  look=vec2((hit.x-filmClip.x)/filmClip.z,hit.y/filmDepth.y);
  float lod=min(3.55,mix(2.11,.90,pool)+.92*(1.-fine)+grit*(1.26+.39*unresolved));
  vec4 wall=filmWall(look,side,lod);
  vec4 bulbs=filmDetails(look,min(3.72,lod+.55));
  float catchLight=mix(bulbs.b,bulbs.a,side);
  catchLight=mix(smoothstep(.012,.62,catchLight),.79*catchLight,grit);
  float across=smoothstep(0.,.025,min(look.x,1.-look.x))*
               smoothstep(.07,.20,abs(ray.z))*(1.-smoothstep(.87,1.01,look.y));
  float found=across*smoothstep(.09,.72,wall.a)*smoothstep(.0,.48,dist)*(1.-smoothstep(17.,32.,dist));
  vec3 sky=mix(horizon,zenith,smoothstep(.03,.68,ray.y));
  vec3 source=wall.rgb*wall.rgb;
  vec3 day=source*vec3(.68,.79,.92)+sky*.095;
  vec3 dusk=source*vec3(.135,.177,.284)+vec3(.012,.022,.046);
  vec3 returnLight=mix(sky*.81,mix(day,dusk,night)+catchLight*vec3(.86,.55,.26)*(.31+.67*night),found);
  float grazing=pow(clamp(1.-eye.y,0.,1.),3.);
  float fres=.035+.77*grazing;
  // Keep the open reserves between puddles rough, never one mirror strip.
  float mirror=clamp((.048+fres)*(.36+1.08*pool)+.093*pool,0.,.60);
  mirror*=1.-.30*grit;
  vec3 damp=old*mix(vec3(.829,.87,.916),vec3(.485,.554,.631),pool);
  vec3 material=mix(damp,returnLight,mirror);
  material+=sky*(.014+.055*pool)*max(0.,t)*(.35+.65*fine);
  return mix(old,material,limit*arrive*(1.-.136*grit));
}
`;
export function rainFilm(id:string){
  const map=returns[id];if(!map)return;
  const {w,h,x0,x1,zmin,zmax,centre,spanY,maxDepth}=map;
  const texture:{value:DataTexture|null}={value:null};
  const on={value:0}, cached={value:0};
  const uniforms={
    filmAtlas:texture,filmOn:on,filmCached:cached,
    filmClip:{value:new Vector4(x0,zmin,x1-x0,zmax-zmin)},
    filmDepth:{value:new Vector4(centre,spanY,maxDepth,0)},
  };
  return {
    layer(m:MeshToonMaterial){
      if(m.name!=="Asphalt")return;
      const old=m.onBeforeCompile,key=m.customProgramCacheKey();
      m.onBeforeCompile=function(shader,r){
        old.call(this,shader,r);
        const src=shader.fragmentShader;
        const def="void main() {", end="#include <opaque_fragment>";
        if(!src.includes(def)||!src.includes("void rxPrepare(")||!src.includes(end))return;
        Object.assign(shader.uniforms,uniforms);
        shader.fragmentShader=src.replace(def,header+"\n"+def).replace(end,`float filmSpan=max(length(dFdx(site.xz)),length(dFdy(site.xz)));
float roadFilmMix=0.;
float roadFilmLow=0.;
float roadFilmAmount=wet;
#ifdef RR_WATER
vec4 asphalt=rrClassify(site,N,diffuseColor.rgb);
if(filmCached>.5 && (wet>0. || rrSaturation>.012) && asphalt.w>.001){
  roadFilmMix=asphalt.w;
  roadFilmLow=rrPond(site.xz,asphalt);
  roadFilmAmount=mix(wet,rrSaturation,roadFilmMix);
}
#endif
if(rxScope>0.&&((filmOn>.5&&wet>0.) || (roadFilmMix>.001&&roadFilmLow>.012))){
  outgoingLight=mix(outgoingLight,filmReceiver(outgoingLight,site,V,N,filmSpan,
     roadFilmMix,roadFilmLow,roadFilmAmount),rxScope);
}
`+end);
      };
      m.customProgramCacheKey=()=>key+":sky-catch-road";
    },
    update(wet:boolean){
      if(wet&&!texture.value){
        const raw=atob(map.encoded); const bytes=new Uint8Array(raw.length);
        for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
        const a=unzlibSync(bytes);if(a.length!==w*h*16)throw Error("Rain transfer length mismatch");
        const tex=texture.value=new DataTexture(a,w,h*4,RGBAFormat,UnsignedByteType);
        tex.name="Rain / "+id;tex.magFilter=LinearFilter;tex.minFilter=LinearMipMapLinearFilter;
        tex.generateMipmaps=true;tex.needsUpdate=true;cached.value=1;
      }
      on.value=wet?1:0;
    },
    active(){return Boolean(texture.value)&&on.value>0;},
    dispose(){texture.value?.dispose();texture.value=null;on.value=0;cached.value=0;},
  };
}
