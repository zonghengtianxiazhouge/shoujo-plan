import {rotateWheel,lenses} from './motoring.ts';
import {ambient,type Daylight} from "./daylight.ts";
import {hardwareLight} from './hardware-light.ts';
import {skyGrain,streetRanges,streetSky} from './street-sky.ts';
import * as T from 'three';

// Shared with tools/town-art/aoniwa/build.py. Values are flat on individual faces;
// colour is free to interpolate for wind shadows, timber and ceramic glazing.
export const noise=`
 ${skyGrain}
 float fibres(vec2 p){
  float warp=sin(p.x*3.87+p.y*1.04)*.94+sin(p.x*2.29+p.y*17.85)*.79+grain(p*3.66)*1.87;
  float broad=grain(p*vec2(1.74,38.)+vec2(0.,warp));
  float fine=grain(vec2(p.x*4.3,p.y*113.+1.864*warp));
  return (.327*(fine-.5)+.221*(broad-.45))*(1.-smoothstep(.004,.044,fwidth(p.y)));
 }
`;
// The texels here are procedural. Compute the principal axes of a pixel in
// surface metres once, before material branches, then reuse them at each scale.
export const surfaceFilter=`
 vec4 grainFootprint(vec2 dx,vec2 dy){
  vec2 variance=dx*dx+dy*dy;
  float crossTerm=dx.x*dx.y+dy.x*dy.y;
  float difference=variance.x-variance.y;
  float gap=length(vec2(difference,2.*crossTerm));
  float sum=variance.x+variance.y;
  vec2 axes=sqrt(max(vec2(0.),.5*vec2(sum+gap,sum-gap)));
  float cosine=difference/max(gap,1.e-16);
  vec2 axis=sqrt(max(vec2(0.),.5*vec2(1.+cosine,1.-cosine)));
  if(crossTerm<0.)axis.y=-axis.y;
  float split=smoothstep(.0,.5,1.-axes.y/max(axes.x,1.e-8));
  float width=mix(axes.x,max(axes.y,.5*axes.x),split);
  return vec4(axis*(.25*axes.x*split),axes.x,width);
 }
 float surfaceGrain(vec2 p,float rate,vec4 footprint){
  vec2 q=p*rate;
  float major=footprint.z*rate;
  if(major<=.45)return grain(q);
  // Split a stretched pixel along its long axis. Blend toward the noise
  // mean when even the two half-pixels cannot resolve the grain.
  float width=footprint.w*rate;
  if(width>=1.2)return .5;
  vec2 offset=footprint.xy*(rate*smoothstep(.45,1.,major));
  float value=.5*(grain(q-offset)+grain(q+offset));
  return mix(value,.5,smoothstep(.45,1.2,width));
 }
`;
// The directional shadow camera follows the player. Its rectangular boundary
// can cross the middle of one facade. Fade only direct sun shadows over the
// outer 10% of the map, using the actual (possibly reused) projection.
export const townLights=T.ShaderChunk.lights_fragment_begin.replace(
 "directionalLightShadow.shadowIntensity",
 "directionalLightShadow.shadowIntensity * sunCoverage( vDirectionalShadowCoord[ i ] )"
);
// Keep the live sun shadow (including feet, traffic and moving doors). A
// static DXR hit may occlude more of the sun, never restore a blocked ray.
const surveyLights='float liveSun=1.;\n'+townLights.replace(
 /(directLight\.color \*= )([^;]*getShadow\( directionalShadowMap\[[^;]+);/,
 'liveSun = $2; directLight.color *= liveSun;'
);
const survey=`
 #define TOWN_DXR
 flat in float fixedLot;
 uniform float streetGI;
 ${hardwareLight}
 float surveyWeight(float distanceToEye){
  if(streetQuality<.5||streetGI<.5||raySize==0)return 0.;
  return fixedLot*(1.-smoothstep(48.,72.,distanceToEye));
 }
 vec3 surveyedPane(vec3 point,vec3 fallback,float weight){
  if(weight<=0.)return fallback;
  vec4 pane=projectedLight(rayReflection,point);
  return mix(fallback,pane.rgb,pane.a*weight);
 }
`;
export const sunCoverage=`
 float sunCoverage(vec4 coord){
  vec2 edge=abs(coord.xy/coord.w-.5);
  return 1.-smoothstep(.4,.5,max(edge.x,edge.y));
 }
`;
// The new road surface and the rest of the town share a single wet pass.
export const wetPavement=`
  if(wet>.5&&sheen>.01&&dist<34.&&N.y>.81&&aperture>.621){
   // Water collects in hollows; the high, jointed tiles of the
   // pedestrian way should never turn into a second sheet of glass.
   vec2 wetPos=p*vec2(1.,1.742);
   float skin=kind==7?1.:kind==8?.542:.397;
   float pool=smoothstep(.594,.82,grain(wetPos*.731)+.26*grain(p*3.26)+.077*grit);
   float puddle=skin*(.128+.468*pool)*(.376+.651*sqrt(fresnel))*(1.-smoothstep(19.,34.,dist));
   vec4 proj=probe*vec4(site.x,-site.z,0.,1.);
   vec2 uv=proj.xy/max(.01,proj.w);
   float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
   float drift=grain(p*vec2(7.,13.))-.5;
   vec2 cell=p*1.731,origin=floor(cell);
   float seed=valueAt(origin);
   vec2 q=fract(cell)-vec2(.228+.532*seed,.214+.547*valueAt(origin+37.));
   float t=fract(tick*1.513+valueAt(origin+9.65));
   float front=length(q)-.243*t;
   float wave=(1.-smoothstep(.0,.027,abs(front)))*(1.-t);
   float ring=(1.-smoothstep(.0,.014,abs(front+.047)))*.49*(1.-t);
   float rings=(wave+ring)*pool*(1.-smoothstep(5.,13.,dist));
   uv+=vec2(.0034*grit,.024*drift+.005*grit)*(1.-pool*.617)+q*.129*rings;
   vec3 wetSky=texture2D(pavement,uv).rgb;
   wetSky+=texture2D(pavement,uv+vec2(.001,-.006)).rgb;
   wetSky+=texture2D(pavement,uv+vec2(-.001,.006)).rgb;
   outgoingLight=mix(.764*outgoingLight,wetSky/3.,puddle*smoothstep(.0,.066,edge));
   outgoingLight+=.093*vec3(.49,.61,.716)*rings*(1.-.721*dusk);
  }
`;
const coats=`
 vec3 N=inverseTransformDirection(normal,viewMatrix),A=abs(N);
 vec2 p=A.y>.66?site.xz:(A.x>.66?site.zy:site.xy);
 vec3 D=diffuseColor.rgb;
 vec3 V=normalize(cameraPosition-site);
 float dist=length(cameraPosition-site);
 float spec=clamp(dot(normalize(V+normalize(aim)),N),0.,1.);
 float sun=(1.-.919*dusk)*(1.-.84*wet);
 spec*=1.-.061*dusk-.094*wet;
 float diffuse=max(0.,dot(N,normalize(aim)))*sun;
 float fresnel=pow(1.-abs(dot(N,V)),3.);
 float near=1.-smoothstep(12.,56.,dist);
 vec2 surfaceDx=dFdx(p),surfaceDy=dFdy(p);
 vec4 footprint=grainFootprint(surfaceDx,surfaceDy);
 float mottling=.106*(grain(p*1.49)-.5)+.097*(grain(p*.561)-.5)+.053*(surfaceGrain(p,8.3,footprint)-.5);
 float speckle=near*(surfaceGrain(p,124.6,footprint)-.5);
 float bounce=.021;
 float aperture=skyReach(site,N,dist);
 vec3 cover=mix(vec3(.808,.94,1.093),vec3(1.),smoothstep(.28,.934,aperture));
 vec3 skyGrade=cover*(aperture+.062);
 outgoingLight*=skyGrade;
 float fill=0.;
 if(dist<72.)outgoingLight+=D*illumination(site,N,dusk,wet,fill).rgb*(1.-smoothstep(45.,72.,dist));
 int kind=int(finish+.5);
 vec3 contact=mix(vec3(.064,.082,.166),vec3(1.),softShadows(site,N,dist,fill));
 #ifdef TOWN_DXR
  float traced=surveyWeight(dist);
  // The undeformed wall, timber, roof, paving and yard finishes in the
  // original town survey. Exclude foliage, moving water and emissive signs.
  bool masonry=(kind>=0&&kind<=3)||(kind>=6&&kind<=11)||kind==13;
  if(traced>0.&&(masonry||kind==31||kind==33||kind==48||kind==52)){
   float visibility;
   vec4 incident=projectedLight(rayDiffuse,site,true,visibility);
   float weight=traced*incident.a;
   if(visibility>=0.){
    float lost=max(0.,liveSun-visibility)/max(.0001,liveSun);
    outgoingLight-=weight*lost*reflectedLight.directDiffuse*skyGrade;
   }
   // Replace only Lambert's hemisphere. The integral already includes
   // static occlusion; cancel the final contact multiplier for it alone.
   // The original coat, moving feet, task lamps and wet pass stay live.
   vec3 bounceLight=incident.rgb*D*(1.12*footVisibility(site,N,dist))/contact;
   outgoingLight+=.83*weight*(bounceLight-reflectedLight.indirectDiffuse*skyGrade);
   bounce*=1.-.83*weight;
  }
 #endif
 // Verified once per shared geometry on installation. The generic shader
 // keeps every branch for mixed or newly introduced materials.
 #if defined(COAT_TOWN)
 const bool buildings=true,landscape=false,equipment=true,paving=true;
 #elif defined(COAT_LAND)
 const bool buildings=false,landscape=true,equipment=false,paving=true;
 #elif defined(COAT_VEHICLE)
 const bool buildings=false,landscape=false,equipment=true,paving=false;
 #else
 const bool buildings=true,landscape=true,equipment=true,paving=true;
 #endif
 #ifndef CROWD_BAND
 #ifndef TREE_BAND
 if(buildings&&(kind==1||kind==6)){
  vec2 uv=kind==6?p.yx:p;
  float tooth=fibres(uv);
  outgoingLight*=vec3(1.029,.996,.963)*(1.+1.283*tooth+1.104*mottling);
  outgoingLight+=vec3(.092,.073,.061)*pow(spec,32.)*(.82+2.*tooth)*diffuse;
 }else if(buildings&&kind==35){
  // Powder caught in long, gently curved felt-eraser marks on the slate.
  vec2 uv=p+vec2(0.,.077*sin(1.79*p.x+.88*p.y)+.059*grain(.936*p));
  float felt=.38*grain(uv*vec2(1.2,6.9))+.44*grain(uv*vec2(1.588,32.8))+.18*grain(uv*vec2(1.52,116.73));
  outgoingLight*=.807+felt*.369+mottling+speckle*.144;
  outgoingLight+=vec3(.078,.084,.079)*(.24+pow(felt,3.6))*(1.-.83*dusk);
 }else if(buildings&&kind==36){
  float grit=surfaceGrain(p,285.15,footprint);
  outgoingLight*=.912+.266*speckle+.312*(grit-.5);
 }else
 #endif
 if(buildings&&kind==3){
  // The blues of window glass follow the reflected view, not a projected image.
  vec3 r=reflect(-V,N);
  float sky=smoothstep(-.31,.44,r.y);
  vec3 glazing=mix(vec3(.039,.068,.089),vec3(.278,.522,.722),sky);
  float sheen=.071+.129*smoothstep(.24,.737,abs(r.x-r.z));
  if(dist<32.)glazing=reflected(site,r,glazing,1.486);
  #ifdef TOWN_DXR
   glazing=surveyedPane(site,glazing,traced);
  #endif
  outgoingLight=mix(outgoingLight*.56,glazing,(.483+.297*fresnel+sheen));
  outgoingLight+=.026*(.5+grain(p*vec2(.899,31.))*.25)*sky;
  // Opaque pane behind a modelled sash. Let whole rooms light up,
  // while the unlit panes keep a quiet blue reflection.
  float room=valueAt(floor(vec2((site.x+site.z*.19)/6.05,(site.z+site.x*.09)/7.13))+floor(site.y/3.1)*.24);
  float home=smoothstep(.253,.597,room);
  float curtain=1.-.172*smoothstep(.34,.5,abs(fract((p.x+.6)*2.42)-.5));
  vec3 interior=mix(vec3(.083,.143,.249),vec3(.715,.421,.182)*curtain,home);
  outgoingLight=mix(outgoingLight,interior*(.736-.324*fresnel),dusk*.823);
  outgoingLight+=vec3(.45,.498,.6)*pow(spec,78.);
 }else if(buildings&&kind==4){
  float sunlit=.6+.44*N.y;
  float tint=grain(site.xz*2.63+site.y*.473);
  vec3 backlight=vec3(.223,.229,.114)*smoothstep(.3,.86,-dot(normalize(aim),V));
  outgoingLight=outgoingLight*(.69+.41*tint+.123*max(0.,N.y))+
                D*(backlight+.146*vec3(1.,1.1,.86)*sunlit)*(1.-dusk*.847);
  vec2 leaf=vec2(p.x+.34*p.y,p.y-.21*p.x)*vec2(7.143,11.3);
  float breaks=grain(leaf*.692);
  float specks=smoothstep(.37,.739,grain(leaf*1.67+3.64*breaks));
  outgoingLight*=.677+.525*breaks+.293*specks;
  outgoingLight+=D*(vec3(.15,.214,.056)*specks)*aperture*(1.-.81*dusk);
  outgoingLight+=vec3(.008,.015,.027)*(1.-breaks);
 #ifndef TREE_BAND
 }else if(buildings&&kind==23){
  // Broad transmission instead of a hard N.L across each folded petal.
  float s=grain(site.xz*vec2(2.8,3.4)+site.y*1.17);
  vec3 scattered=mix(vec3(.741,.799,.96),vec3(1.11,.982,.932),s);
  outgoingLight=mix(outgoingLight,D*scattered*vec3(1.035,.972,1.)*(.233+.584*aperture)*(1.-.783*dusk),.635);
  outgoingLight+=D*vec3(.181,.101,.091)*sun*smoothstep(.04,.9,-dot(normalize(aim),V));
 #endif
 }else if(buildings&&kind==24){
  vec2 st=vec2(site.x-.72*site.z,site.y);
  float groove=grain(st*vec2(36.,2.87)+grain(st*6.44)*2.03);
  float streak=grain(st*vec2(112.,9.131)+groove*2.03);
  outgoingLight*=.674+.382*groove+.297*streak;
  outgoingLight+=vec3(.017,.027,.01)*sun*smoothstep(.61,.833,grain(st*3.01));
 #ifndef TREE_BAND
 }else if(equipment&&(kind==26||kind==27)){
  // Cooled steel and tinted automotive glass. Reflections use the roof
  // probe, not the random lit-window treatment of static houses.
  vec3 ray=reflect(-V,N);
  float t=smoothstep(-.18,.311,ray.y);
  vec3 env=mix(vec3(.069,.094,.117),.47*horizon+.56*zenith,t);
  env=mix(env,vec3(.054,.079,.152),dusk);
  if(dist<38.)env=reflected(site,ray,env,1.117);
  float shine=pow(spec,93.);
  if(kind==27){
   outgoingLight=mix(.13*outgoingLight,env,.246+.393*fresnel);
   outgoingLight+=vec3(.011,.029,.038)+.441*shine;
   outgoingLight+=vec3(.092,.111,.134)*smoothstep(.24,.79,abs(ray.x+ray.z))*(1.-dusk*.83);
  }else{
   outgoingLight*=.939+.038*speckle;
   outgoingLight+=env*(.047+.137*fresnel+.071*t);
   outgoingLight+=vec3(.438,.456,.472)*(shine+.12*pow(spec,11.));
  }
 }else if(landscape&&kind==31&&streetQuality>.5&&site.y<-.007){
  // The compacted layer of the yard sits below the pavers. The town's
  // raised dirt paths use the same finish ID but have grass in the cracks.
  float coarse=surfaceGrain(p,17.35,footprint)-.5;
  float chips=surfaceGrain(p,48.7,footprint)-.5;
  float wash=grain(p*2.1)-.5;
  vec3 sand=mix(vec3(.902,.922,.948),vec3(1.021,.986,.93),.5+wash);
  outgoingLight*=sand*(.946+.263*coarse+.42*chips+.383*speckle+.155*wash+mottling);
  outgoingLight*=1.-wet*(.156+.151*wash);
 }else if(landscape&&kind==31){
  // Modelled unpaved paths: the earth follows their actual bends.
  float n1=grain(p*.571),n2=grain(p*2.92),n3=surfaceGrain(p,22.417,footprint);
  float grit=.57*n1+.27*n2+.16*n3;
  float weed=smoothstep(.59,.766,grit);
  outgoingLight*=mix(vec3(.977,.939,.893),vec3(.562,.875,.372),weed)*
   (.643+.756*grit+.318*speckle+.173*(n3-.5));
  float gravel=smoothstep(.758,.898,surfaceGrain(p,39.71,footprint)+.057*n2)*near;
  outgoingLight+=vec3(.17,.14,.107)*gravel*(1.-weed)*sun;
  outgoingLight*=1.-wet*.193;
 }else if(buildings&&kind==29){
  // Young leaves sweep in broad, translucent waves across the paddies.
  float wave=.46+.46*sin(tick*1.88+site.z*.717+site.x*.521);
  outgoingLight=mix(outgoingLight,D*(.72+.18*wave),.324*(1.-dusk));
  outgoingLight+=D*(1.-dusk)*(.157+.093*wave)*(.6+.4*(1.-wet));
 }else if(landscape&&kind==30){
  // Standing water and paver puddles share an actual reflection plane.
  vec3 pane=mix(horizon,zenith,smoothstep(0.,.5,V.y));
  vec2 st=site.xz*vec2(4.5,15.);
  float flake=grain(st+vec2(.946,-1.147)*tick);
  if(sheen>.01&&dist<64.){
   vec4 hit=probe*vec4(site.x,-site.z,0.,1.);
   vec2 uv=hit.xy/max(.001,hit.w);
   float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
   uv+=vec2(.0021,.0123)*(flake-.5);
   pane=mix(pane,texture2D(pavement,uv).rgb,smoothstep(.001,.048,edge)*(1.-smoothstep(46.,64.,dist)));
  }
  outgoingLight=mix(outgoingLight*.47+vec3(.013,.041,.026)*(1.-dusk),pane,.27+.573*fresnel);
  outgoingLight+=sun*.381*smoothstep(.776,.91,flake)*pow(spec,11.);
 }else if(equipment&&kind==28){
  outgoingLight+=D*vec3(.371,.338,.261)*(.481+.514*dusk);
 }else if(equipment&&(kind==5||kind==14)){
  float emit=kind==5?.65+.622*dusk:.59+.218*dusk;
  // At the first meeting the monitor is still on. At bedtime even the
  // luminous materials follow the switch, not just their pools of light.
  if(quietBounds.x>0.&&(kind==5||quietBounds.w>0.))emit*=sqrt(homePower(site));
  outgoingLight+=D*emit;
 }else if(paving&&(kind==7||kind==8||kind==33)){
  float grit=surfaceGrain(p,29.,footprint)-.5;
  float low=grain(p*.419)-.5;
  outgoingLight*=1.+mottling*.88+speckle*.117+.131*near*grit+.131*low;
  if(kind==8&&A.y>.75&&site.y<.14){
   vec2 st=site.xz*vec2(2.3416,3.149);
   st.x+=mod(floor(st.y),2.)*.5;
   vec2 joint=abs(fract(st)-.5);
   vec2 e=fwidth(st)*.5;
   float seam=max(smoothstep(.481-e.x,.497+e.x,joint.x),smoothstep(.481-e.y,.497+e.y,joint.y));
   float fade=1.-smoothstep(6.,22.,dist);
   float variation=valueAt(floor(st));
   outgoingLight*=1.+.115*(variation-.5)-.22*fade*seam;
   outgoingLight+=vec3(.016,.009,.005)*(1.-variation);
  }
  if(landscape&&kind==33){
   float chips=grain(p*18.74+.37*grit)*.41+surfaceGrain(p,47.,footprint)*.35+grain(p*2.1)*.24;
   float wear=(1.-smoothstep(.144,.377,chips))*(1.-smoothstep(.018,.069,length(fwidth(p))));
   outgoingLight*=vec3(.914,.931,.922)*(1.-.721*wear+.109*speckle);
  }
  if(landscape&&kind==7){
   float stain=smoothstep(.392,.521,grain(p*.311)+.1*grain(p*4.));
   outgoingLight*=mix(vec3(.774,.811,.893),vec3(1.,1.,1.032),stain);
   outgoingLight+=vec3(.019,.021,.021)*near*smoothstep(.783,.91,surfaceGrain(p,118.21,footprint));
  }
  outgoingLight+=pow(spec,18.)*vec3(.026,.033,.043);
  ${wetPavement}
 }else if(landscape&&kind==52){
  // Coarse and fine recycled rubber, worn smoother along the centre
  // of each lane, outside the hand-painted lane dividers.
  vec2 delta=site.xz-vec2(177.,-128.);
  float radius=length(vec2(delta.x,max(abs(delta.y)-42.19469,0.)));
  float lane=sin(3.14159265*(radius-36.5)/1.22);
  float flecks=surfaceGrain(site.xz,78.,footprint)-.5;
  float grainy=surfaceGrain(site.xz,22.677,footprint)-.5;
  outgoingLight*=.981+.115*lane*lane+.14*grainy*near+.34*flecks*near+.13*mottling;
  outgoingLight+=vec3(.024,.019,.016)*near*smoothstep(.193,.374,flecks);
  outgoingLight+=vec3(.029,.031,.029)*pow(spec,11.);
 }else if(landscape&&kind==10){
  float meadow=grain(p*.66);
  outgoingLight*=mix(vec3(.89,1.,.94),vec3(1.052,1.,.81),.8*meadow)*
                  (1.+.213*speckle+.42*mottling+.477*(meadow-.5)+.389*(surfaceGrain(p,7.46,footprint)-.5));
  if(dist<48.){
   float sod=.46*grain(p*.731)+.31*grain(p*2.72+grain(p*2.16))+.23*surfaceGrain(p,28.,footprint);
   float dry=smoothstep(.478,.733,sod);
   outgoingLight*=mix(vec3(.775,.893,.763),vec3(1.16,.986,.779),dry);
   vec2 blades=vec2(37.21,78.45);
   vec4 grassPixel=grainFootprint(surfaceDx*blades,surfaceDy*blades);
   outgoingLight*=1.+.63*(surfaceGrain(p*blades,1.,grassPixel)-.5)*(1.-smoothstep(4.,19.,dist));
  }
 }else if(buildings&&kind==32){
  float bank=.818+.224*grain(site.xz*2.316);
  outgoingLight=(outgoingLight+.071*D*(1.-.91*dusk))*bank;
 #endif
 }else if(kind==2||kind==11||kind==15){
  float reflectance=kind==2?.064:.155;
  outgoingLight+=vec3(.76,.86,.962)*(.049*fresnel+.087*max(0.,N.y))*reflectance*4.;
  outgoingLight+=pow(spec,46.)*vec3(1.,.955,.818)*reflectance*1.82;
 #ifndef TREE_BAND
 }else if(landscape&&kind==16){
  vec2 pos=site.xz;
  bool stream=site.y<-.21&&site.y>-.65;
  if(stream&&site.y>-.5)pos.y-=.389*tick;
  float swell=grain(pos*vec2(1.19,3.25)-vec2(.279*tick,.13*tick));
  float tip=grain(pos*vec2(4.133,11.106)+vec2(.47*tick,1.73*swell));
  float ripple=grain(pos*vec2(16.141,21.732)-vec2(tip,.62*tick));
  vec3 sky=reflected(site,normalize(vec3(-V.x+.03*(swell-.47),V.y+.161*(tip-.47),-V.z)),vec3(.471,.718,.856),.626);
  if(stream&&sheen>.01&&dist<56.){
   vec4 image=probe*vec4(site.x,-site.z,0.,1.);
   vec2 uv=image.xy/max(.001,image.w);
   float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
   uv+=vec2(.006,.019)*(tip-.532)+vec2(.003,.008)*(ripple-.548);
   sky=mix(sky,texture2D(pavement,uv).rgb,smoothstep(.006,.079,edge)*(1.-smoothstep(33.,56.,dist)));
  }
  outgoingLight=mix(outgoingLight,sky,(stream?.275:.14)+.416*fresnel+.165*(tip-.381));
  float light=stream?(.163+.513*sun):1.;
  outgoingLight+=light*(vec3(.083*(ripple-.397))+vec3(.722,.971,1.)*smoothstep(.76,.954,.562*tip+.438*ripple));
  if(stream){
   vec2 off=site.xz-millAxis.xy;
   vec2 drift=vec2(dot(off,millAxis.zw),dot(off,vec2(-millAxis.w,millAxis.z)));
   float foam=(1.-smoothstep(.31,.822,abs(drift.y)+.207*tip))*(1.-smoothstep(.13,2.97,abs(drift.x-.384)));
   outgoingLight=mix(outgoingLight,vec3(.516,.743,.683)*(.157+.744*sun),foam*smoothstep(.46,.84,.44*swell+.56*ripple));
  }
 #endif
 }else
 #endif
 #ifndef TREE_BAND
 if(buildings&&kind==50){
  // Annual rings on a newly cut log. The radial coordinate is interpolated
  // from the pith of each trunk, not repeated in a world-aligned grid.
  float radial=(finish-50.)*2.265;
  float ring=radial*16.73+.283*grain(p*43.)+1.422*grain(p*7.31);
  float resolve=1.-smoothstep(.278,.826,fwidth(ring));
  float latewood=smoothstep(.358,.97,cos(6.283*ring));
  outgoingLight*=1.03-.208*latewood*resolve-.199*(1.-smoothstep(.37,.799,radial))+.198*speckle;
  outgoingLight+=vec3(.032,.015,.003)*radial*sun;
 }else if(landscape&&kind==48){
  // Loose crushed stone: worn through at foot level, no lane markings.
  float ballast=surfaceGrain(p,39.27,footprint);
  float dirt=grain(p*2.19)+.157*grain(p*12.7);
  float edge=1.-smoothstep(.017,.073,length(fwidth(p)));
  outgoingLight*=.804+.32*dirt+mottling+.447*(ballast-.54)*edge+.244*speckle;
  outgoingLight+=vec3(.124,.119,.101)*smoothstep(.737,.921,ballast)*edge*sun;
  outgoingLight*=1.-wet*.153;
 }else if(kind==49||finish>=51.&&finish<52.){
  float suds=.066+.279*grain(site.xz*22.-vec2(tick*3.03,tick*.618));
  outgoingLight=mix(outgoingLight,D*(.228+.74*sun),.716)+suds*(.187+.33*sun);
 }else if(landscape&&kind==17){
  float bubbles=sin(site.y*32.+tick*9.21+site.x*23.7);
  outgoingLight=mix(outgoingLight,vec3(.469,.756,.86),.317)+vec3(.259,.537,.732)*smoothstep(.44,1.,bubbles);
 }else
 #endif
 if(kind==9){
  outgoingLight+=vec3(.178,.208,.239)*pow(spec,91.)+.031*fresnel;
 #ifndef TREE_BAND
 }else if(kind>=40&&kind<=50){
  // Ink and cloth get sky fill rather than the mottling of a plaster wall.
  float rim=pow(fresnel,2.2);
  outgoingLight+=D*(.147+.061*rim)*(1.-.771*dusk);
  outgoingLight+=vec3(.059,.068,.078)*rim*(1.-.68*dusk);
  if(kind==40||kind==43||kind==44)outgoingLight*=1.+.106*speckle;
 }else if(kind==12||kind==37){
  outgoingLight*=1.+.126*speckle+.131*mottling;
  outgoingLight+=vec3(.025,.023,.021)*fresnel;
 #endif
 }else{
  outgoingLight*=1.+.097*speckle+.913*mottling;
 }
 outgoingLight+=D*bounce*(1.-dusk*.64);
 if((kind==12||kind==37)&&dist<4.){
  vec2 w=p*vec2(816.,1166.);
  float knit=sin(w.x+.713*sin(w.y))*sin(w.y);
  outgoingLight*=1.+knit*.056*clamp(1.-length(fwidth(p))*213.,0.,1.);
 }
 outgoingLight*=contact;
 if(kind!=7&&kind!=8&&kind!=10&&A.y<.85){
  float floorY=site.y;
  if(site.x>15.9&&site.x<96.1&&site.z< -83.95&&site.z> -98.05)
     floorY=mod(site.y+.01,3.6);
  outgoingLight*=mix(.68,1.,smoothstep(-.03,.481,floorY));
 }
`;
const glass=`
 vec3 V=normalize(cameraPosition-site);
 vec3 n=inverseTransformDirection(normal,viewMatrix);
 vec3 ray=reflect(-V,n);
 float f=pow(1.-abs(dot(n,V)),3.);
 float edge=smoothstep(-.28,.57,ray.y);
 float lead=.5+.5*sin((ray.x+ray.z+ray.y*.6)*24.);
 vec3 cool=mix(vec3(.113,.162,.18)*(1.-.7*dusk),mix(horizon,zenith,.364),edge);
 vec3 pane=reflected(site,ray,cool,1.26);
 #ifdef TOWN_DXR
  pane=surveyedPane(site,pane,surveyWeight(length(cameraPosition-site)));
 #endif
 outgoingLight=pane*(.833+lead*.167)+.32*pow(max(0.,dot(ray,normalize(aim))),136.);
 diffuseColor.a=.134+.381*f+.102*edge;
 if(frontPlane.w>0.&&abs(dot(frontPlane.xy,site.xz)+frontPlane.z)<.033&&abs(dot(frontPlane.xy,n.xz))>.995){
   vec4 q=frontProject*vec4(site,1.);
   if(q.w>0.){
     vec3 view=texture2D(frontView,clamp(q.xy/q.w,0.,1.)).rgb;
     outgoingLight=mix(outgoingLight,view*vec3(.941,.979,.993),.934*frontPlane.w);
     diffuseColor.a=mix(diffuseColor.a,.222+.391*f+.058*edge,frontPlane.w);
   }
 }
`;
const water=`
 vec2 p=site.xz;
 float wave=grain(p*vec2(.78,4.811)+vec2(.31*tick,.17*tick));
 float ripple=grain(p*vec2(4.6,15.13)+vec2(tick*.8,wave*.575));
 float glitter=smoothstep(.74,.96,wave*.493+.507*ripple);
 vec3 V=normalize(cameraPosition-site);
 float view=pow(1.-max(0.,V.y),3.);
 vec3 col=mix(outgoingLight*.751,vec3(.265,.566,.697),.55*view);
 col+=vec3(.034,.081,.102)*(wave+ripple-.96);
 outgoingLight=(col+vec3(.561,.76,.847)*glitter)*(1.-dusk*.852);
`;
// The underside of a cloud is nearly parallel to the ground. A single
// projection there turned the fine shadows into parallel scratch marks.
// Instead index adjacent noise planes and interpolate through the volume.
const scatter=`
 float vapour(vec3 p){
  vec2 phase=vec2(37.,73.);
  vec2 st=p.xz+floor(p.y)*phase;
  float h=fract(p.y);
  return mix(grain(st),grain(st+phase),h*h*(3.-2.*h))-.5;
 }
`;
// A person may pass between the shoulder camera and the protagonist.
// The seat depth and colour passes must leave exactly the same holes.
const silhouette=`
   vec3 base=modelMatrix[3].xyz;
   vec3 eye=lead-cameraPosition;
   float ratio=clamp(dot(base.xz-cameraPosition.xz,eye.xz)/max(.001,dot(eye.xz,eye.xz)),0.,1.);
   vec3 gap=base-cameraPosition-ratio*eye;
   gap.y=max(abs(gap.y+.94)-.85,0.);
   coverage=smoothstep(.241,.479,length(gap));
`;
const feather=`
   if(coverage<1.&&coverage<=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837)))))discard;
`;

export function seatDepth(day:Daylight){
 const depth=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false});
 depth.customProgramCacheKey=()=>"seat-depth";
 depth.onBeforeCompile=s=>{
  s.uniforms.lead=day.uniforms.lead;
  s.vertexShader="uniform vec3 lead; varying float coverage;\n"+s.vertexShader.replace(
   "#include <project_vertex>",silhouette+"#include <project_vertex>");
  s.fragmentShader=`varying float coverage; void main(){ ${feather} gl_FragColor=vec4(0.); }`;
 };
 return depth;
}

export function ink(kind:string,clock:{value:number},axis:{value:T.Vector3},day:Daylight,controls?:{value:T.Vector4}){
 const people=kind==='walkby',sky=kind==='cloud',sea=kind==='riverWater',distant=kind==='hill';
 const m=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,flatShading:!sky&&!distant&&kind!=='commuters'&&kind!=='walkby'});
 if(people)m.defines={CROWD_BAND:1};
 if(distant)m.color.setScalar(.84);
 if(kind==='Glass'){m.transparent=true;m.depthWrite=false;m.forceSinglePass=true;}
 m.customProgramCacheKey=()=>kind;
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,day.uniforms);s.uniforms.tick=clock;s.uniforms.aim=axis;
  if(controls)s.uniforms.motor=controls;
  // Only fixed plans can use the native triangle survey. The moving doors
  // and train glass are ordinary meshes. Stationary panes are instanced.
  const traced=day.street?.hardware&&!controls&&(
   kind==='architecture'&&(s.batching||s.instancing||s.defines?.COAT_LAND)||
   kind==='Glass'&&s.instancing);
  if(traced)Object.assign(s.uniforms,day.street.uniforms);
  // The canopy batches in grove.ts are placed with translation and yaw
  // only. Read the first and fourth columns of Three's matrix texture;
  // the other two are exact copies/sign flips, including after wind and LOD.
  if(kind==="canopy"&&T.REVISION==="187")
   s.vertexShader=s.vertexShader.replace("#include <batching_vertex>",`
    #ifdef USE_BATCHING
     int offset=int(getIndirectIndex(gl_DrawID))*4;
     int edge=textureSize(batchingTexture,0).x;
     ivec2 tc=ivec2(offset%edge,offset/edge);
     vec4 axis=texelFetch(batchingTexture,tc,0);
     vec4 anchorPosition=texelFetch(batchingTexture,tc+ivec2(3,0),0);
     mat4 batchingMatrix=mat4(axis,vec4(0.,1.,0.,0.),vec4(-axis.z,0.,axis.x,0.),anchorPosition);
    #endif
   `);
  s.vertexShader=`
    ${traced?'flat out float fixedLot;':''}
    ${controls?'uniform vec4 motor; varying float cabinZ;':''}
    ${people?'uniform vec3 lead;varying float coverage;':''}
    uniform float tick;
    attribute float _surface;
    varying vec3 site;
    varying float finish;
  `+s.vertexShader.replace('#include <project_vertex>',`
   finish=_surface;
   ${people?silhouette:''}
   ${controls?rotateWheel+'cabinZ=transformed.z;':''}
   #ifdef USE_BATCHING
     site=(modelMatrix*batchingMatrix*vec4(transformed,1.)).xyz;
   #elif defined(USE_INSTANCING)
     site=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
   #else
     site=(modelMatrix*vec4(transformed,1.)).xyz;
   #endif
   ${traced?`
    // All ground-level fixtures and road batches have zero-height anchors.
    // Crossing booms are raised, and saloon doors ride a moving parent.
    #ifdef USE_BATCHING
     fixedLot=all(equal(modelMatrix[3].xyz,vec3(0.)))&&batchingMatrix[3].y==0.?1.:0.;
    #elif defined(USE_INSTANCING)
     fixedLot=${kind==='Glass'?'1.':'instanceMatrix[3].y==0.?1.:0.'};
    #else
     fixedLot=modelMatrix[3].y==0.?1.:0.;
    #endif
   `:''}
   #ifndef CROWD_BAND
   if(finish>=51.&&finish<52.){
    float phase=fract(finish);
    float t=fract(phase+tick*(1.331+.562*fract(phase*74.)));
    float h=fract(phase*7.967);
    vec3 dx=vec3(t*(.17+h*.31),t*(1.-t)*(.197+.493*h),t*.28*(fract(phase*23.)-.5));
    transformed+=dx;site+=dx;
   }
   if(abs(finish-25.)<.15){
    float t=max(0.,transformed.x-.058);
    transformed.z+=.102*t*sin(t*5.61+transformed.y-tick*3.36);
    transformed.y+=.059*t*sin(t*3.16+tick*2.39);
   }
   if(abs(finish-29.)<.25){
    float t=tick*1.88+site.z*.717+site.x*.521;
    transformed.x+=transformed.y*(.22*sin(t)+.083*sin(2.1*t+2.224*site.z));
    transformed.z+=transformed.y*.091*cos(t*2.207+2.487*site.x);
   }
   if(abs(finish-32.)<.2){
    float w=sin(tick*1.841+site.x*2.32+site.z*3.19);
    transformed.xz+=max(.0,transformed.y)*vec2(.094*w,.051*sin(tick*2.61+site.x+site.z));
   }
   if(abs(finish-37.)<.2){
    float w=1.-smoothstep(.805,1.472,transformed.y);
    float t=tick*1.283+site.x*.751+transformed.y*2.56;
    transformed.z+=w*(.018*sin(t)+.013*cos(t*1.437));
    transformed.x+=w*.017*cos(t*.781);
   }
   if(abs(finish-4.)<.25||abs(finish-23.)<.15){
    float t=sin(site.x*3.32+tick*1.34+site.z*.937);
    transformed.x+=.013*t;
    transformed.z+=.011*cos(tick*1.28+site.y*5.22+site.x*1.31);
   }
   ${sea?'transformed.y+=.037*sin(.821*site.x+site.z*2.436+tick*.881);':''}
   ${sky?'transformed.x+=2.1*sin(.014*tick+site.z*.108);':''}
   #endif
   #include <project_vertex>`);
  s.fragmentShader=`
   ${kind==="canopy"?"#define TREE_BAND":""}
   ${people?'varying float coverage;':''}
   uniform float tick;
   ${controls?'uniform vec4 motor; varying float cabinZ;':''}
   ${kind==='Glass'?'uniform vec4 frontPlane; uniform sampler2D frontView; uniform mat4 frontProject;':''}
   uniform vec3 aim;
   varying vec3 site;
   varying float finish;
   ${noise}
   ${surfaceFilter}
   ${sunCoverage}
   ${ambient}
   ${sky||distant?scatter:''}
   ${distant?streetRanges:'uniform float streetQuality;'}
   ${traced?survey:''}
  `+s.fragmentShader.replace('#include <lights_fragment_begin>',traced?surveyLights:townLights).replace('#include <opaque_fragment>',`
   ${sky?`
   if(streetQuality>.5)discard;
   float churn=.165*vapour(site*.29)+.124*vapour(site*.852)+.097*vapour(site*2.27);
   float lofty=smoothstep(.396,.981,diffuseColor.r+churn);
   vec3 N=inverseTransformDirection(normal,viewMatrix);
   float side=dot(N,normalize(aim));
   float face=smoothstep(.34,.951,side);
   vec3 floorLight=mix(horizon,zenith,.337)+vec3(.029,.042,.075);
   vec3 paper=vec3(1.016,1.019,1.037);
   vec3 cloud=mix(floorLight,paper,smoothstep(.026,.896,.781*lofty+.19*face+.127*side+churn));
   cloud=mix(cloud,horizon*.664+.32*zenith+.072*lofty,wet*.93);
   outgoingLight=mix(cloud,mix(zenith,horizon,.336+.32*lofty)+vec3(.008,.012,.019),dusk);
   `:distant?`
    vec3 N=inverseTransformDirection(normal,viewMatrix);
    vec3 S=normalize(aim);
    float lit=clamp(dot(N,S)*.567+.48,.0,1.);
    float elevation=smoothstep(3.,77.,site.y);
    // Domain-warped 3-D relief also on west-facing cliffs: no projection
    // parallel to a wall. Sample the sunward edge of each crown.
    float width=length(fwidth(site));
    vec3 pos=site*vec3(.219,.177,.219);
    float broad=vapour(pos*.216);
    pos+=vec3(.836,.417,.665)*broad;
    float pine=vapour(pos);
    float bush=vapour(pos*2.283);
    float shoots=vapour(pos*5.873)*(1.-smoothstep(.847,1.96,width));
    float detail=vapour(pos*12.14)*(1.-smoothstep(.493,1.14,width));
    float leaves=pine*.373+bush*.285+shoots*.202+detail*.124;
    float tip=(pine-vapour(pos+S*.573))*.28+(bush-vapour(pos*2.283+S*.641))*.497;
    float s=.381*broad+leaves;
    float newLeaves=smoothstep(-.102,.192,s+.091*lit);
    vec3 verdant=mix(vec3(.719,.832,.986),vec3(1.29,1.166,.885),newLeaves);
    vec3 patches=diffuseColor.rgb*verdant*clamp(.677+.437*lit+tip+.338*shoots+.307*detail,.37,1.38);
    vec3 wetStone=mix(vec3(.039,.088,.107),vec3(.11,.183,.214),lit+.119*tip);
    vec3 rainLight=vec3(.017,.038,.065)*(.526+.518*elevation);
    vec3 land=mix(patches,wetStone,elevation*.312);
    outgoingLight=(land+rainLight)*mix(1.,.081,dusk)*mix(1.,.849,wet);
    if(streetQuality>.5)outgoingLight=streetRidge(site,N,diffuseColor.rgb,broad,leaves,tip,fogDensity);
   `:sea?water:kind==='Glass'?glass:coats}
   ${controls?lenses:''}
   #include <opaque_fragment>`);
  if(people)s.fragmentShader=s.fragmentShader.replace('#include <clipping_planes_fragment>',`
   #include <clipping_planes_fragment>
   #ifndef FULL_COVER
   ${feather}
   #endif
  `);
  if(sky||distant){
   // Tall cumulus is above most of the valley mist. Retain contours on
   // the furthest mountain range, instead of flattening it into the horizon.
   s.fragmentShader=s.fragmentShader.replace('#include <fog_fragment>',`
    float density=fogDensity*${sky?'.354':'.62'};
    float viewDistance=length(site-cameraPosition);
    float haze=1.-exp(-density*density*viewDistance*viewDistance);
    ${distant?`
    // Mist settles between the nearer foothills and the higher ridges.
    float valley=1.-smoothstep(-3.,43.,site.y);
    float base=1.-exp(-viewDistance*(.00052+valley*.00092));
    haze=mix(haze,base,.124)+.12*valley*(1.-haze);`:''}
    ${distant?'if(streetQuality<.5)':''}gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,haze);
   `);
  }
 };
 return m;
}

export function skies(day:Daylight,aim:{value:T.Vector3},tick:{value:number}){
 return new T.Mesh(new T.SphereGeometry(620,44,21),new T.ShaderMaterial({
  uniforms:{...day.uniforms,aim,tick},
  side:T.BackSide,depthWrite:false,vertexShader:`
  varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}`,
  fragmentShader:noise+`
  uniform vec3 horizon,zenith;
  uniform float dusk,wet;
  varying vec3 direction;
  ${streetSky}
  void main(){
   vec3 v=normalize(direction);
   vec3 c=mix(horizon,zenith,smoothstep(-.106,.551,v.y));
   float d=smoothstep(.073,.489,v.y);
   if(dusk>.56&&v.y>0.&&wet<.08){
    vec2 p=v.xz/max(.051,v.y+.21)*318.;
    float s=valueAt(floor(p));
    float star=(1.-smoothstep(.028,.417,length(fract(p)-.5)))*step(.9984,s);
    c+=star*.308*d*smoothstep(.576,.997,dusk);
   }
   if(streetQuality>.5)c=streetDome(v,c);
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
  }`
 }));
}
