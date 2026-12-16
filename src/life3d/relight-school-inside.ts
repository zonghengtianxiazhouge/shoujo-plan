import { DataTexture, LinearFilter, Vector3, Vector4 } from "three";
import { unzlibSync } from "three/addons/libs/fflate.module.js";
import { schoolSize, schoolTransfers } from "./relight-school-bake.ts";
import type { RelightModule, RelightZone } from "./relight.ts";

// Only the existing interior material slots. In particular, the school corridor
// shares merged Wood/Studio meshes with the classroom; restrict in the shader too.
const mesh=/^(?:Wood[XYZ]|Stucco|Studio|Metal|Fabric|Glass|WindowFrame|Curtain|Display|)$/;
const zones:readonly RelightZone[]=[
  {id:"classroom.glb",bounds:[-4.65,-.23,-4.34,4.65,3.27,4.29],mesh,partial:true},
  {id:"library.glb",bounds:[-8.15,-.23,-6.15,8.15,3.47,6.15],mesh,partial:true},
  {id:"canteen.glb",bounds:[-9.15,-.23,-6.15,9.15,3.65,6.15],mesh,partial:true},
];

const uniforms=`
uniform sampler2D schTransfer;
uniform vec3 schLo,schHi,schSun,schSunColor;
uniform vec4 schLamp0,schLamp1;
uniform float schLow,schSunPower;
#ifdef SCH_FOOD
  const vec2 schSpan=vec2(18.30,12.30);
  const float schWall=-9.06;
  #define SCH_TOWARDS x
  #define SCH_ALONG z
  #define SCH_WIDTH y
#elif defined(SCH_READ)
  const vec2 schSpan=vec2(16.30,12.30);
  const float schWall=-6.06;
  #define SCH_TOWARDS z
  #define SCH_ALONG x
  #define SCH_WIDTH x
#else
  const vec2 schSpan=vec2(9.30,8.60);
  const float schWall=-4.26;
  #define SCH_TOWARDS z
  #define SCH_ALONG x
  #define SCH_WIDTH x
#endif

// B records the actual light openings after subtracting lintels, frames,
// curtains and distant foliage. Project from the receiving fragment, not the eye.
float schOpening(vec3 p,vec3 ray) {
  float f=-ray.SCH_TOWARDS;
  float t=(p.SCH_TOWARDS-schWall)/max(f,.001);
  vec3 hit=p+t*ray;
  vec2 uv=vec2(.5+hit.SCH_ALONG/schSpan.SCH_WIDTH,hit.y/3.60);
  return smoothstep(.015,.12,f)*smoothstep(-.1,.04,t)*
    (1.-smoothstep(.485,.5,abs(uv.x-.5)))*texture2D(schTransfer,clamp(uv,.0,1.)).b;
}
#ifdef SCH_READ
// Independent, finite second opening of the approved library asset.
// Render approximate indirect sheen, never an extra solar lamp or pass.
float schWestPane(vec2 uv, vec4 bounds) {
  vec2 d=min(uv-bounds.xy,bounds.zw-uv);
  return smoothstep(.02,.105,min(d.x,d.y));
}
float schLibraryWest(vec3 p, vec3 ray) {
  float f=-ray.x;
  float t=(p.x+8.06)/max(f,.015);
  vec2 uv=(p+t*ray).zy;
  float open=max(schWestPane(uv,vec4(-3.33,.96,1.10,2.78)),
                 schWestPane(uv,vec4(1.43,.96,4.83,2.78)));
  // Keep the old interval as trim; fade the finite secondary response at range.
  return open*smoothstep(.02,.13,f)*smoothstep(0.,.09,t)/(1.+.042*t*t);
}
#endif
float schOval(vec2 xy,vec2 halfSize) {
  xy/=halfSize;return 1.-smoothstep(.0,1.,dot(xy,xy));
}
float schBand(float v,float r,float feather) {
  return 1.-smoothstep(r,r+feather,abs(v));
}
float schLamp(vec3 p,vec3 n,vec4 source) {
  vec3 l=source.xyz-p;
  float r2=dot(l,l);
  float up=clamp(dot(n,l)*inversesqrt(.01+r2),0.,1.);
  return source.w*(.17+.83*up)*(1.-smoothstep(.25,15.,r2))/(1.+.14*r2);
}
`;

const finish=`
if(all(greaterThanEqual(site,schLo))&&all(lessThanEqual(site,schHi))){
  vec3 p=site;
  vec3 a=diffuseColor.rgb;
  vec4 contact=texture2D(schTransfer,.5+p.xz/schSpan);
  bool timber=surface>=0&&surface<=2;
  bool paint=surface==3, textile=surface==4, rail=surface==5, pane=surface==6;
  bool drape=surface==8, item=surface==18;
  bool faceUp=N.y>.55;
  bool ground=faceUp&&p.y<.04;
  bool desk=faceUp&&timber&&abs(p.y-.73)<.028;
  float d=max(0.,p.SCH_TOWARDS-schWall);
  float portal=1.-smoothstep(.0,4.80,d);
  float direct=schOpening(p,schSun);
  float incidence=max(0.,dot(N,schSun));
  float luma=max(.018,dot(a,vec3(.22,.69,.09)));
  float hit=dot(reflectedLight.directDiffuse,vec3(.22,.69,.09))/luma;
  // The high tier also has the moving directional shadow. Do not project a
  // bright 'window' through a seated actor. The low tier gets the apertures
  // and three baked contact planes without enabling a shadow render pass.
  float vis=mix(smoothstep(.05,.33,hit),1.,schLow);
  float sun=direct*schSunPower*vis*smoothstep(.025,.53,incidence);
  float pool=schLamp(p,N,schLamp0)+schLamp(p,N,schLamp1);
  float day=1.-night;
  float sky=portal*(.12+.88*day)*(1.-.25*wet);
  float facing=clamp(abs(dot(V,N)),0.,1.);
  float fres=pow(1.-facing,3.);
  vec3 r=reflect(-V,N);
  float shine=schOpening(p,r);
  if(schLow<.5&&(rail||desk||pane||ground)){
    // Let rough lacquer and enamel broaden the reflected opening; its
    // direction is still recomputed from the actual view for every fragment.
    vec3 blur=vec3(rail?.036:.024,.028,.018);
    shine=shine*.42+.145*(schOpening(p,r+blur)+schOpening(p,r-blur)+
      schOpening(p,r+vec3(blur.x,-blur.y,0.))+schOpening(p,r-vec3(blur.x,-blur.y,0.)));
  }
  float occ=ground?contact.r:desk?contact.g:
    faceUp&&abs(p.y-.41)<.035?contact.a:0.;
  float shelter=1.-sun;
  // Preserve the underlying swatches and hand-painted AO, then separate
  // reflected sky, diffuse paper light and the sunlit band in linear space.
  vec3 c=outgoingLight;
  if(schLow>.5)c-=reflectedLight.directDiffuse*(1.-direct)*(.68*day);
  vec3 cool=mix(vec3(.57,.69,.88),vec3(.59,.67,.82),night);
  c*=mix(cool,vec3(1.14,1.03,.91),sun);
  c+=sky*(.28+.72*abs(N.SCH_TOWARDS))*(a*vec3(.13,.22,.36)+vec3(.008,.016,.025));
  c+=sun*schSunColor*(a*vec3(.30,.205,.103)+vec3(.047,.029,.009));
  c+=pool*(a*vec3(.64,.39,.2)+vec3(.025,.013,.004));
  if(paint) {
    // Cool recess under the sill and warmer reflected light off adjacent wood.
    float lower=1.-smoothstep(.40,1.13,p.y);
    float offSide=schSpan.SCH_WIDTH*.5-abs(p.SCH_ALONG);
    float corner=(1.-smoothstep(.0,.75,d))*(1.-smoothstep(.0,.63,offSide));
    float sill=schBand(p.y-.75,.015,.19)*(1.-smoothstep(.06,.38,d));
    float bounce=schBand(p.y-.86,.0,.95)*sky;
    c*=1.-.26*lower-.30*corner-.29*sill;
    c+=a*(vec3(.29,.15,.055)*bounce+vec3(.015,.09,.21)*sky*(1.-lower));
    c*=.962+.056*grain(planar*4.72)+.063*detail*(grain(planar*97.)-.5);
  }
  if(drape){
    float edge=smoothstep(.12,.91,abs(N.x));
    c*=vec3(.88,.93,1.16)+vec3(.11,.13,.19)*edge;
    c+=day*(1.-.6*wet)*(.33+.67*edge)*vec3(.52,.35,.14);
  }
  if(timber){
    float coat=desk?.78:ground?.50:.27;
    float comb=grain(vec2(p[surface]*2.13,(p.x+p.z+p.y-p[surface])*112.));
    c*=mix(vec3(.91,.88,.89),vec3(1.1,1.025,.94),comb);
    c+=vec3(.09,.043,.016)*sky*coat;
    c+=vec3(.74,.89,1.)*coat*shine*sky*(.026+.26*fres)*(.72+.4*comb);
    // Satin band on a finished top; narrow exposed end-grain on the lip.
    if(desk) {
      c+=vec3(.053,.032,.017)*sky*max(0.,1.-facing);
      c+=vec3(.021,.014,.009)*shelter;
    }
    if(!faceUp)c+=schBand(p.y-.726,.001,.004)*vec3(.23,.14,.063)*(.38+sky);
  }
  if(rail||pane){
    // Remove the broad generic sky mirror from covered interior metal.
    c*=pane?vec3(.64,.80,.98):vec3(.64,.75,.83);
    c+=vec3(.57,.79,1.)*(.15+.62*fres)*shine*(.14+.86*day);
    c+=vec3(.92,.63,.31)*pool*(.07+.38*fres);
    if(pane) {
      diffuseColor.a=min(.52,diffuseColor.a+.11+.20*fres);
      c+=vec3(.42,.61,.75)*sky*fres;
    }
  }
  if(textile) {
    c*=vec3(.83,.86,1.06);
    c+=vec3(.022,.037,.065)*sky*(.1+.9*fres);
  }
#ifdef SCH_CLASS
  // The cubbies are recessed behind the desk row, not a continuation of the wall.
  if(timber&&p.x<-4.075&&p.y<.66)c*=.74+.26*smoothstep(-4.6,-4.075,p.x);
  if(desk) {
    vec2 cell=abs(vec2(mod(p.x+3.22+.645,1.29)-.645,
      mod(abs(p.z)-.79+.566,1.133)-.566));
    float edge=min(.226-cell.x,.331-cell.y);
    float abraded=schBand(edge-.011,.003,.006)*(.42+.58*grain(p.xz*38.));
    c+=vec3(.14,.091,.046)*abraded*(.4+sky);
  }
  if(rail&&p.y>.71&&p.y<.965) {
    // Enamel and translucent cap of the water flask.
    vec2 delta=p.xz+vec2(1.76,3.31);
    if(p.x<-2.9)delta=p.xz+vec2(3.09,1.66);
    if(p.x>0.)delta=p.xz-vec2(.81,.56);
    if(dot(delta,delta)<.00165){
      float band=schBand(delta.y+.014,.001,.011);
      float lip=schBand(p.y-.907,.0005,.0035);
      float cover=smoothstep(.899,.912,p.y);
      c=mix(c,.62*a*vec3(.78,.93,1.08),.34+.28*cover);
      c*=.78+.26*smoothstep(.74,.89,p.y);
      c+=sky*(vec3(.055,.094,.11)*band+vec3(.115,.156,.194)*fres)*(1.-.63*cover);
      c+=vec3(.09,.11,.13)*lip*(.26+sky);
    }
  }
#endif
#ifdef SCH_READ
  // Banker's lamps: coordinates are the fitted centres of the authored shades.
  vec2 q0=vec2(min(abs(p.x+1.88),abs(p.x+5.19)),p.z+3.905);
  vec2 q1=vec2(min(abs(p.x+1.48),abs(p.x+4.58)),p.z-.125);
  vec2 arm=dot(q0,q0)<dot(q1,q1)?q0:q1;
  vec2 shade=arm+vec2(0.,.092);
  float bulb=schOval(shade,vec2(.52,.44))*(.8+.6*night+.2*wet);
  if(p.y>.704&&p.y<.94&&N.y>.20){
    c+=bulb*(vec3(.67,.34,.11)*a+vec3(.086,.041,.013));
  }
  if(p.y>.944&&p.y<1.09&&length(shade)<.115&&item){
    float trim=schBand(p.y-.959,.0008,.003);
    float glint=smoothstep(.80,.98,dot(r,normalize(vec3(-.57,.74,-.36))));
    float back=1.-smoothstep(.957,.98,p.y);
    c*=vec3(.34,.88,.79);
    c+=vec3(.005,.056,.047)*(.3+.65*sky);
    c+=vec3(.39,.60,.53)*(glint*.65+.22*shine+.12*fres)*sky;
    c+=vec3(1.,.58,.20)*(trim*.49+.25*max(0.,-N.y)+.09*back);
  }
  if(rail&&p.y>.728&&p.y<1.06&&length(arm)<.126){
    c*=vec3(1.19,.86,.50);
    c+=vec3(.20,.116,.035)*(.21+.62*fres+shine+schBand(N.x+.67,.04,.22)*.62);
  }
  // The library's linen-bound volumes are authored separately from Mio's book.
  if(item&&p.y>.729&&p.y<.78&&abs(p.x+1.37)<.097&&abs(p.z+3.55)<.13){
    bool topBook=p.y>.7498;
    vec2 off=p.xz+(topBook?vec2(1.365,3.549):vec2(1.38,3.56));
    float edge=min(.085-abs(off.x),.1175-abs(off.y));
    float ink=schBand(edge-.012,.0006,.0015)+.65*schBand(edge-.018,.0004,.0012);
    if(faceUp){
      float spine=schBand(abs(off.x)-.071,.001,.0015);
      c+=vec3(.64,.34,.076)*ink*(.33+.53*sky);
      c+=vec3(.07,.033,.016)*spine;
      c*=1.-.30*schBand(off.x+.069,.001,.002);
      c*=.98+.052*grain(off*153.);
    }else{
      c*=.90+.07*cos(p.y*1640.)*detail;
      c+=vec3(.086,.063,.036)*sky;
    }
  }
  if(item&&p.y>.14&&p.y<1.96&&abs(p.x+1.37)>.4&&!faceUp&&length(arm)>.65){
    c*=.83+.17*smoothstep(.15,1.0,p.y);
    c+=vec3(.04,.024,.015)*fres*(.3+sky);
  }
#endif
#ifdef SCH_FOOD
  if(ground&&item){
    vec2 grout=abs(fract(p.xz/.60+.5)-.5)*.6;
    float width=max(.002,min(.019,length(fwidth(p.xz))*.46));
    float seam=schBand(min(grout.x,grout.y),.001,width);
    c*=vec3(.74,.86,.94)*(1.-seam*.19);
    c+=vec3(.49,.71,.96)*shine*(.12+.5*fres)*sky;
    c+=vec3(.047,.033,.017)*pool;
  }
  if(item&&p.y>.728&&p.y<.86){
    // Glazed stoneware: sharper highlights than the matte laminate.
    c+=vec3(.75,.88,1.)*sky*(.13*shine+.18*fres);
    c+=vec3(.135,.079,.035)*pool*fres;
  }
  // The table zone and the serving rail have different luminaries. The
  // second real light sits above the counter (-2.71, 2.76, -2.19). Shape a
  // shallow bounce beneath it without warming the tables or sky reflections.
  if(p.z<-.90){
    float rimFalloff=1.-smoothstep(-1.77,-.90,p.z);
    float railArea=schOval((p.xz-schLamp1.xz),vec2(4.28,1.65));
    float counterBand=schBand(p.z+2.7,.32,.56)*schBand(p.y-1.05,.42,.65);
    float heat=rimFalloff*railArea*(.52+.45*schLamp1.w)*counterBand;
    float daylight=1.-.52*night;
    c+=a*vec3(.33,.20,.09)*heat;
    if(faceUp&&rail&&p.y>.87&&p.y<1.03){
      float polish=schBand(p.z+2.33,.014,.09);
      c+=vec3(.16,.088,.039)*heat+vec3(.12,.09,.053)*polish*heat;
      c+=vec3(.036,.049,.063)*smoothstep(.14,.82,fres)*daylight;
    }
    if(p.y>1.032&&p.y<1.115&&p.z<-2.58&&p.z>-2.86&&p.x>-5.55&&p.x<-2.56&&(rail||item)){
      // Buns share two slots with the stand. Restore their diffuse response
      // only in the tray volume; keep hardware outside of that volume cool.
      float dome=smoothstep(1.035,1.12,p.y);
      c=mix(c,a*vec3(1.09,.88,.68),.34+.26*dome);
      c+=vec3(.21,.096,.025)*heat*max(0.,N.y);
    }
    if(pane){
      float lip=schBand(p.y-1.397,.002,.008)+schBand(p.y-1.591,.002,.010);
      vec3 towardLamp=normalize(schLamp1.xyz-p);
      float lampSpec=pow(max(dot(r,towardLamp),0.),38.);
      c=mix(c,vec3(.66,.67,.61),.13+.24*heat);
      c+=vec3(.43,.29,.13)*(.21*lip+.55*lampSpec*heat);
      diffuseColor.a=clamp(.17+.14*fres+.12*lip,.16,.38);
    }
    if(ground||paint){
      float bounce=rimFalloff*schOval((p.xz-schLamp1.xz),vec2(5.40,3.40))*schBand(p.y-.73,.47,1.63);
      c+=a*vec3(.245,.132,.042)*bounce*(.7+.3*schLamp1.w);
    }
  }
  if(rail&&p.y<.71)c*=vec3(.72,.86,.98);
  if(item&&p.y>.25&&p.y<.83&&p.z>-.5)c*=vec3(.90,1.07,1.04);
#endif
#ifdef SCH_READ
  // West-window lobe only on shelf/table hard receivers, while the northern
  // main window, static contact maps, actors and daylight vectors stay as-is.
  if(schLow<.5 && (desk||rail)){
    float side=schLibraryWest(p,r);
    vec3 sl=vec3(0.,.016,.023);
    side=.62*side+.19*(schLibraryWest(p,r+sl)+schLibraryWest(p,r-sl));
    float daylight=(.19+.81*day)*(1.-.30*wet);
    c+=side*daylight*(.056+.19*fres)*vec3(.61,.78,1.)*(desk?.80:1.);
  }
#endif
  c*=mix(vec3(1.),vec3(.34,.39,.50),occ);
  // Keep legibility on notices, books and dishes without blowing out highlights.
  float peak=max(c.x,max(c.y,c.z));
  if(peak>.81)c*=(.81+.19*(1.-exp((.81-peak)/.19)))/peak;
  outgoingLight=max(vec3(0.),c);
}
`;

export const relightSchoolInside:RelightModule={
  id:"school-inside",
  scenes:zones.map(z=>z.id),zones,
  attach(api){
    const id=api.sceneId, bytes=schoolTransfers[id], zone=zones.find(z=>z.id===id);
    if(!zone||!bytes)return;
    const pixels=unzlibSync(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)));
    const texture=new DataTexture(pixels,schoolSize[0],schoolSize[1]);
    texture.minFilter=texture.magFilter=LinearFilter;texture.needsUpdate=true;
    const b=zone.bounds,food=id==="canteen.glb";
    const variant=food?"SCH_FOOD":id==="library.glb"?"SCH_READ":"SCH_CLASS";
    const up=new Vector3(0,1,0);
    const u={
      schLo:{value:new Vector3(b[0],b[1],b[2])},schHi:{value:new Vector3(b[3],b[4],b[5])},
      schTransfer:{value:texture},schLow:{value:0},schSun:{value:new Vector3()},
      schSunPower:{value:0},schSunColor:{value:new Vector3(1,1,1)},
      schLamp0:{value:new Vector4(0,0,0,0)},schLamp1:{value:new Vector4(0,0,0,0)},
    };
    for(const slot of api.meshes(id)){
      api.layer(id,slot.key,m=>{
        const prior=m.onBeforeCompile;
        const key=m.customProgramCacheKey();
        m.customProgramCacheKey=()=>key+(food?"-campus-inside-v3-":id==="library.glb"?"-campus-library-west-r1-":"-campus-inside-v2-")+variant;
        m.onBeforeCompile=function(shader,r){
          prior.call(this,shader,r);
          Object.assign(shader.uniforms,u);
          shader.fragmentShader="#define "+variant+"\n"+uniforms+"\n"+
            shader.fragmentShader.replace("#include <opaque_fragment>",finish+"\n#include <opaque_fragment>");
        };
      });
    }
    return {
      update(frame){
        const angle=(frame.minuteOfDay/60-12)*Math.PI/14;
        // Same light direction as LightRig.set: the camera-tracking directional
        // light's absolute position would make the window stripe follow Mio.
        const v=u.schSun.value;
        if(food)v.set(-1,.70,.12);else v.set(.08,.70,-1);
        v.applyAxisAngle(up,.29*Math.sin(angle));
        v.y*=.44+.66*Math.max(0,Math.cos(angle));v.normalize();
        u.schLow.value=frame.quality==="low"?1:0;
        for(const l of frame.lights){
          if(l.key==="sun"){
            u.schSunPower.value=l.intensity/2.74;
            u.schSunColor.value.fromArray(l.color);
          }else if(l.key==="rig-0"||l.key==="rig-1"){
            const dest=l.key==="rig-0"?u.schLamp0.value:u.schLamp1.value;
            dest.set(l.position[0],l.position[1],l.position[2],Math.min(1.8,Math.sqrt(l.intensity)*1.09));
          }
        }
      },
      dispose(){texture.dispose()},
    };
  },
};
