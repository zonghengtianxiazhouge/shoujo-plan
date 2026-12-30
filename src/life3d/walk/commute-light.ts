import {Box3,InstancedMesh,Matrix3,Matrix4,Mesh,MeshStandardMaterial,Vector3,type Group,type Texture} from 'three';
import {ambient,type Daylight} from './daylight.ts';
import {noise,sunCoverage,surfaceFilter,townLights,wetPavement} from './surface.ts';
import {campus,homes,interiors,paving,roadside,trees} from './commute-layout.ts';
import {streetIndirect} from './street-rays.ts';
import type {WindowPane} from './shopglass.ts';

const glazing=/^(HomeGlass|VanGlass|YardPolycarbonate|YardAcrylic|CourtRoof|CampusGlass|CampusCanopy|KioskGlass)$/;

// Each fixed glass sash is two triangles. Group coplanar windows so the
// shopfront camera can serve a whole elevation with one reflection.
export function homeWindows(root:Group){
 const panes:WindowPane[]=[];
 const point=new Vector3(),n=new Vector3(),extent=new Vector3();
 const transform=new Matrix4(),inverseTranspose=new Matrix3();
 root.traverse(o=>{
  if(!(o instanceof Mesh)||!['HomeGlass','CampusGlass','KioskGlass'].includes(o.material.name))return;
  const geo=o.geometry,index=geo.index;
  const pos=geo.getAttribute('position'),normal=geo.getAttribute('normal');
  if(!normal)return;
  for(let instance=0;instance<(o instanceof InstancedMesh?o.count:1);instance++){
   if(o instanceof InstancedMesh){
    o.getMatrixAt(instance,transform);
    transform.premultiply(o.matrixWorld);
   }else transform.copy(o.matrixWorld);
   inverseTranspose.getNormalMatrix(transform);
   for(let i=0;i<(index?.count??pos.count);i++){
    const id=index?index.getX(i):i;
    point.fromBufferAttribute(pos,id).applyMatrix4(transform);
    n.fromBufferAttribute(normal,id).applyNormalMatrix(inverseTranspose);
    if(Math.abs(n.y)>.01)continue;
    const plane=n.dot(point);
    let pane=panes.find(p=>p.normal.dot(n)>.99999&&Math.abs(p.center.dot(n)-plane)<.065);
    if(!pane){
     pane={center:point.clone(),normal:n.clone(),box:new Box3(),outer:new Box3(),large:false};
     panes.push(pane);
    }
    pane.box.expandByPoint(point);
   }
  }
 });
 for(const pane of panes){
  pane.box.getCenter(pane.center);
  pane.outer.copy(pane.box).expandByScalar(.09);
  pane.box.getSize(extent);
  pane.large=extent.y>.71&&Math.hypot(extent.x,extent.z)>.58;
 }
 return panes;
}

// Feed the new PBR surfaces the same live roof, sky, local lamp, headlight
// and foot-contact samples as the town. Surface maps stay in glTF.
const position=`
 #if defined(STREET_GRAIN) && defined(USE_INSTANCING)
  // Bend from the rooted foot. Neighbouring ears in one gust follow a
  // travelling wave, with a small secondary motion along the furrow.
  vec2 plot=instanceMatrix[3].xz;
  float gust=sin(dot(plot,vec2(.817,.533))-tick*1.47);
  vec2 wind=vec2(.018*gust+.008*sin(dot(plot,vec2(1.84,-2.25))-tick*2.09),
                 .009*cos(dot(plot,vec2(.68,1.17))-tick*1.13));
  transformed.xz+=vec2(dot(instanceMatrix[0].xz,wind),dot(instanceMatrix[2].xz,wind))*
                  pow(clamp(position.y*1.35,0.,1.),2.);
 #endif
 vec4 point=vec4(transformed,1.);
 #ifdef USE_INSTANCING
  point=instanceMatrix*point;
 #endif
 site=(modelMatrix*point).xyz;
 #include <project_vertex>
`;
// Read the same sun visibility used by the BRDF. This includes blockers above
// a backlit leaf even when its geometric normal points away from the sun.
const transmitted=townLights.replace(
 /(directLight\.color \*= )([^;]*getShadow\( directionalShadowMap\[[^;]+);/,
 'beamVisibility = $2; directLight.color *= beamVisibility;'
);
// The two recessed bars above the school nameplates and the inner clock
// bezel belong to the new façade. Distances below are in world metres.
const schoolLamps=`
 // A diffuser is a 1.045 m strip, 20 mm across. Integrate cosines and
 // inverse-square falloff along its finite length. Limiting the integral
 // to front-facing points avoids washing the back of a can with light.
 #ifdef STREET_CABINET
 vec3 displayStrip(vec3 sitePoint,vec3 n,vec3 v,float rough){
  vec3 origin=sitePoint.z< -80.?vec3(49.,0.,-116.334)
      :vec3(sitePoint.x<38.747?38.102:39.392,.011,-44.014);
  vec3 p=sitePoint-origin;
  float shelf=.886+.298*clamp(floor((p.y-.886)/.298),0.,2.);
  float h=p.y-shelf;
  if(abs(p.x)>.55||p.z<.151||p.z>.387||h<.041||h>.241)return vec3(0.);
  vec2 toLight=vec2(.2398-h,.317-p.z);
  float r2=max(dot(toLight,toLight),.000625);
  float r=sqrt(r2);
  float facing=dot(n.yz,toLight);
  float a=-.5225-p.x,b=.5225-p.x;
  if(n.x>.0001)a=max(a,-facing/n.x);
  if(n.x<-.0001)b=min(b,-facing/n.x);
  vec3 energy=vec3(.915,.978,1.0)*9.1;
  vec3 bounce=.014*energy*max(0.,n.z);
  if(a>=b||toLight.x<=0.)return bounce;
  vec2 ends=vec2(a,b);
  vec2 inv=1./(r2+ends*ends);
  vec2 integral=(ends*inv+atan(ends/r)/r)*(.5/r2);
  float cosine=facing*(integral.y-integral.x)-.5*n.x*(inv.y-inv.x);
  float irradiance=clamp(cosine*toLight.x*(.02/3.141593),0.,.35);
  vec3 ray=reflect(-v,n);
  float u=clamp(ray.x*dot(ray.yz,toLight)/max(.001,dot(ray.yz,ray.yz)),a,b);
  vec3 dir=normalize(vec3(u,toLight));
  float spec=pow(max(0.,dot(ray,dir)),mix(410.,15.,rough));
  return energy*irradiance*(1.+.74*spec)+bounce;
 }
 #endif
 #ifdef STREET_SCHOOL
 vec3 nightSign(vec3 p,vec3 n,vec3 v){
  float power=smoothstep(.1,.73,dusk);
  if(power<=0.||n.z<.06)return vec3(0.);
  vec2 clock=p.xy-vec2(56.,8.134);
  float r=length(clock);
  float inner=1.-smoothstep(1.354,1.42,r);
  if(abs(p.z+82.536)<.072&&inner>0.)
   return power*n.z*inner*vec3(1.,.897,.708)*(.18+.24*pow(r/1.42,6.));
  vec3 q=vec3(abs(p.x-56.)-4.738,p.y-2.554,p.z+36.098);
  if(abs(q.x)>.54||abs(q.z+.125)>.116||q.y>0.||q.y< -2.16)return vec3(0.);
  vec3 l=-q;
  l.x+=clamp(q.x,-.257,.257);
  vec3 d=normalize(l);
  float cone=smoothstep(.33,.97,dot(d,vec3(0.,.992,.123)));
  float penumbra=1.-smoothstep(.3,.54,abs(q.x));
  float falloff=(1.-smoothstep(1.76,2.16,-q.y))/(1.+.65*dot(l,l));
  return power*vec3(1.41,1.015,.59)*cone*penumbra*falloff*
    (.32+.6*max(.0,dot(n,d))+.1*pow(max(0.,dot(n,normalize(d+v))),14.));
 }
 #endif
`;
const localLight=`
 vec3 N=inverseTransformDirection(normal,viewMatrix);
 vec3 V=normalize(cameraPosition-site);
 vec3 L=normalize(aim);
 float dist=length(cameraPosition-site);
 float nv=clamp(dot(N,V),0.,1.);
 vec3 ray=reflect(-V,N);
 float gloss=1.-roughnessFactor;
 vec3 dN=max(abs(dFdx(N)),abs(dFdy(N)));
 float curvature=clamp(max(dN.x,max(dN.y,dN.z)),0.,1.);
 #ifdef STREET_LEAF
  float through=max(0.,dot(-bladeNormal,L));
  // Keep the shaded side cool. Curl and inclination affect transmission.
  N.y=abs(N.y);
 #endif
 float aperture=skyReach(site,N,dist);
 float fill=0.;
 vec3 lamps=vec3(0.);
 if(dist<72.)lamps=illumination(site,N,dusk,wet,fill).rgb*(1.-smoothstep(45.,72.,dist));
 #ifdef STREET_SCHOOL
  lamps+=nightSign(site,N,V);
 #endif
 float shade=softShadows(site,N,dist,fill);
 vec3 cover=mix(vec3(.63,.804,1.042),vec3(1.),smoothstep(.31,.956,aperture));
 vec3 contact=mix(vec3(.123,.176,.26),vec3(1.),shade);
 #ifdef STREET_LEAF
  // The sky-facing shading normal softens the diffuse leaf canopy.
  // Only the wax film on the visible side can return a sun glint.
  float wax=smoothstep(.013,.261,dot(bladeNormal,L))*smoothstep(.008,.163,nv);
  vec3 key=reflectedLight.directDiffuse+reflectedLight.directSpecular*wax;
 #else
  vec3 key=reflectedLight.directDiffuse+reflectedLight.directSpecular;
 #endif
 vec3 indirect=reflectedLight.indirectDiffuse;
 // A direct beam has already passed the sun shadow test. Low eaves
 // occlude the hemisphere, not the part of the sun still in view.
 vec3 skyLight=indirect*cover*(.161+.883*aperture)*contact;
 float directOcclusion=.37;
 #ifdef STREET_DXR
  if(streetGI>.5&&raySize>0){
   float sun;
   vec4 rayLight=projectedLight(rayDiffuse,site,true,sun);
   float actualSun=sun<0.?beamVisibility:mix(beamVisibility,min(beamVisibility,sun),rayLight.a);
   key*=actualSun/max(.0001,beamVisibility);
   beamVisibility=actualSun;
   vec3 diffuse=rayLight.rgb*diffuseColor.rgb*(1.-metalnessFactor);
   // Static occlusion is already in the path integral. Keep contact from
   // the moving feet without shadowing the same roof for a second time.
   skyLight=mix(skyLight,diffuse*footVisibility(site,N,dist)*1.12,.83*rayLight.a);
   directOcclusion*=1.-.83*rayLight.a;
  }
 #endif
 vec3 ambience=lamps*diffuseColor.rgb*contact+skyLight;
 #ifdef STREET_CABINET
  // The emitter is inside the case and cannot be occluded by an outdoor
  // overhang. The lamp in the town grid lights the approach, not the shelf.
  ambience+=displayStrip(site,N,V,roughnessFactor)*diffuseColor.rgb*(1.-metalnessFactor);
 #endif
 outgoingLight=totalEmissiveRadiance+key*mix(vec3(1.),contact,directOcclusion)+ambience;
 #ifdef STREET_LEAF
  vec3 lit=diffuseColor.rgb*vec3(1.224,1.055,.683);
  float facing=pow(clamp(dot(-V,L),0.,1.),4.);
  float transmittedSun=through*(.31+.763*facing);
  outgoingLight+=lit*(.024*aperture+transmittedSun*beamVisibility)*
    (1.-.927*dusk)*(1.-wet*.85)*mix(vec3(1.),contact,.51);
 #else
  // The dielectric coat reflects a broad lobe. Polished metal additionally
  // follows the real surface behind the observer, including off-screen lots.
  vec3 F0=mix(vec3(.04),diffuseColor.rgb,metalnessFactor);
  float reflectance=gloss;
  #ifdef STREET_VARNISH
   // Smooth top coat on open-grained wood and sealed terrazzo.
   F0=vec3(.054);
   reflectance=max(.89,reflectance);
  #endif
  // Broadening of the lobe at a rolled edge or a distant moulding.
  float grazing=pow(1.-nv,5.)/(1.+curvature*3.2);
  vec3 F=F0+(max(vec3(reflectance),F0)-F0)*grazing;
  vec3 env=streetSky(ray);
  float local=0.;
  #ifdef STREET_MIRROR
   if(raySize>0&&reflectance>.28&&dist<53.){
    // A single microfacet is much smaller than the broad reflection on
    // rolled metal. Preserve relief for direct light, use the mean normal
    // for the direction of the reflected street.
    vec3 meanN=inverseTransformDirection(nonPerturbedNormal,viewMatrix);
    vec3 specN=normalize(mix(N,meanN,smoothstep(.115,.427,roughnessFactor)));
    vec3 direction=reflect(-V,specN);
    #ifdef STREET_DXR
     vec4 traced=projectedLight(rayReflection,site);
     vec3 precise=traced.rgb;
     local=traced.a*smoothstep(.24,.597,reflectance)*(1.-smoothstep(33.,53.,dist));
    #else
     vec3 precise=streetMirror(site,specN,direction,env);
     local=smoothstep(.31,.808,reflectance)*(1.-smoothstep(33.,53.,dist));
    #endif
    #if defined(STREET_PAINT) && !defined(STREET_DXR)
     // Integrate the solid angle of the glossy lobe on the curved panels.
     // A fixed spiral avoids noise when the vehicle is viewed at rest.
     if(raySize>0&&dist<18.){
      vec3 bx=normalize(cross(direction,abs(direction.y)<.8?vec3(0.,1.,0.):vec3(1.,0.,0.)));
      vec3 by=cross(direction,bx);
      vec2 turn=vec2(.6,.8);
      vec3 sum=vec3(0.);
      for(int j=0;j<8;j++){
       float spread=roughnessFactor*roughnessFactor*sqrt((float(j)+.5)*.32);
       vec3 d=normalize(direction+(turn.x*bx+turn.y*by)*spread);
       sum+=streetMirror(site,specN,d,env);
       turn=mat2(-.737369,-.67549,.67549,-.737369)*turn;
      }
      precise=mix(sum*.125,precise,.11+.89*smoothstep(12.,18.,dist));
     }
    #endif
    env=mix(env,precise,local);
   }
  #endif
  // Only the far-field approximation needs an aperture factor. An actual
  // reflection has already tested all walls, window openings and furniture.
  vec3 visibility=mix(contact*(.32+.68*aperture),vec3(1.),local);
  #ifdef STREET_VARNISH
   outgoingLight*=1.-F*local;
  #endif
  outgoingLight+=F*env*visibility*(.12+reflectance*.93);
  #ifdef STREET_PAINT
   // Uncoloured clear coat above the pigmented automotive finish.
   outgoingLight=mix(outgoingLight,env,.042+.337*pow(1.-nv,3.4));
  #endif
 #endif
`;
const glass=`
 vec3 N=inverseTransformDirection(normal,viewMatrix);
 vec3 V=normalize(cameraPosition-site);
 vec3 ray=reflect(-V,N);
 float rim=pow(1.-clamp(abs(dot(N,V)),0.,1.),4.);
 vec3 tint=streetSky(ray);
 vec3 view=raySize>0?streetMirror(site,N,ray,tint):reflected(site,ray,tint,1.12);
 #ifndef STREET_WINDSCREEN
 if(frontPlane.w>0.&&abs(dot(frontPlane.xy,site.xz)+frontPlane.z)<.072&&abs(dot(frontPlane.xy,N.xz))>.995){
  vec4 q=frontProject*vec4(site,1.);
  if(q.w>0.){
   vec2 uv=q.xy/q.w;
   vec2 radius=vec2(1.06)/vec2(textureSize(frontView,0));
   vec3 street=.32*texture2D(frontView,uv).rgb;
   street+=.17*(texture2D(frontView,uv+radius*vec2(.31,1.)).rgb
               +texture2D(frontView,uv-radius*vec2(.31,1.)).rgb
               +texture2D(frontView,uv+radius*vec2(1.,-.31)).rgb
               +texture2D(frontView,uv-radius*vec2(1.,-.31)).rgb);
   float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
   view=mix(view,street,.933*frontPlane.w*smoothstep(.001,.024,edge));
  }
 }
 #endif
 float glint=pow(max(0.,dot(ray,normalize(aim))),196.)*(1.-wet)*(1.-dusk);
 outgoingLight=.061*outgoingLight+view*vec3(.818,.928,1.02)+.37*glint;
 #ifdef STREET_WINDSCREEN
  diffuseColor.a=clamp(.224+.526*rim-.101*dusk,.145,.81);
 #elif defined(STREET_CANOPY)
  diffuseColor.a=mix(diffuseColor.a,.87,rim);
  outgoingLight=mix(outgoingLight,view*vec3(.719,.864,.935),.55);
 #elif defined(STREET_ACRYLIC)
  diffuseColor.a=mix(diffuseColor.a,.78,rim);
 #elif defined(STREET_CAMPUS)
  diffuseColor.a=clamp((gl_FrontFacing?.247:.113)+.49*rim-.075*dusk,.075,.812);
 #else
 diffuseColor.a=clamp(.371+.491*rim-.17*dusk,.179,.922);
 #endif
`;
const asphalt=`
 vec2 p=site.xz;
 float fresnel=pow(1.-nv,3.);
 const int kind=7;
 float grit=surfaceGrain(p,29.,grainFootprint(dFdx(p),dFdy(p)))-.5;
 if(wet<.5&&sheen>.01&&dist<37.&&N.y>.74){
  // Integrate the rough lobe over the live reflection, preserving broad
  // silhouettes and sky brightness without mirror edges on dry aggregate.
  vec4 coord=probe*vec4(site.x,-site.z,0.,1.);
  vec2 uv=coord.xy/max(.01,coord.w);
  float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
  float r=clamp(roughnessFactor,.415,.967);
  vec2 spread=vec2(.0195,.072)*r;
  uv+=vec2(.036,.09)*N.xz;
  float level=1.64+4.67*r;
  vec3 spec=textureLod(pavement,uv,level).rgb*.42;
  spec+=.29*textureLod(pavement,uv+spread,level-.28).rgb;
  spec+=.29*textureLod(pavement,uv-spread,level-.28).rgb;
  float grazing=(.106+.619*fresnel)*pow(1.-.849*r,1.21);
  float weight=grazing*smoothstep(.001,.041,edge)*(1.-smoothstep(22.,37.,dist));
  outgoingLight=mix(outgoingLight,spec*vec3(.85,.924,.973),weight);
 }
 ${wetPavement}
`;

export function finishStreet(root:Group,slot:number,day:Daylight,clock:{value:number},axis:{value:Vector3}){
 const materials=new Set<MeshStandardMaterial>(),maps=new Set<Texture>();
 root.traverse(o=>{
  if(!(o instanceof Mesh))return;
  const list=Array.isArray(o.material)?o.material:[o.material];
  const pane=list.some(m=>glazing.test(m.name));
  const flat=/^(Soil|Meadow|Flowers|Litter|TreeBeds|LawnBlades|GardenSoil|LaneAsphalt|LaneMastic|Garden(Lawn|Edge|Gravel|Trim|Mulch)|Court(Path|Roof)|Yard(Paving|Aggregate|Polycarbonate)|Block(Glass|Path))/.test(o.name);
  // These horizontal fades overlap within a few millimetres. Sort by
  // physical layer rather than by the moving view of each batch centre.
  if(/^(GardenEdge|WoodlandEarth(Mat|West|Bank)|ShioriEarth|LibraryEarth)$/.test(o.name))o.renderOrder=-4;
  if(o.name==='Soil'||o.name.startsWith('TreeBeds')||o.name.startsWith('WoodlandEarthRoot'))o.renderOrder=-3;
  if(o.name==='GardenMulch'||o.name==='LaneAsphaltEdge')o.renderOrder=-2;
  o.receiveShadow=true;
  o.castShadow=slot!==paving&&!pane&&!flat&&!list.some(m=>m.name==='HomeVoile'||/^(WoodlandEarth|Fallow|TennisNet|TennisFence)/.test(m.name));
  const building=slot===homes||slot===interiors||slot===campus;
  const openNet=list.some(m=>m.name==='TennisNet'||m.name==='TennisFence');
  if(!pane&&!flat&&!openNet&&(building||slot===roadside&&o.name!=='GardenFoliage'||/^(Street|Garden|Woodland|Bankside)Trunks/.test(o.name))){
   o.layers.enable(1);
   if(building||slot===roadside)o.layers.enable(2);
  }
  for(const m of list)if(m instanceof MeshStandardMaterial)materials.add(m);
 });
 if(!materials.size)throw Error('通学路模型缺少材质');
 for(const m of materials){
  if(day.street?.hardware)m.defines={...m.defines,STREET_DXR:1};
  if(slot===campus&&m.name.startsWith('Campus'))m.defines={...m.defines,STREET_SCHOOL:1};
  if(slot===campus&&m.name.startsWith('Kiosk')&&!glazing.test(m.name))m.defines={...m.defines,STREET_CABINET:1};
  for(const map of [m.map,m.normalMap,m.roughnessMap,m.metalnessMap,m.alphaMap,m.aoMap,m.emissiveMap])if(map)maps.add(map);
  const pane=glazing.test(m.name);
  const road=m.name.startsWith('LaneAsphalt')||m.name==='LaneMastic';
  if(m.name==='YardPolycarbonate'||m.name==='CourtRoof'||m.name==='CampusCanopy')m.defines={...m.defines,STREET_CANOPY:1};
  if(m.name==='YardAcrylic'||m.name==='KioskGlass')m.defines={...m.defines,STREET_ACRYLIC:1};
  if(m.name==='CampusGlass')m.defines={...m.defines,STREET_CAMPUS:1};
  if(m.name==='VanGlass')m.defines={...m.defines,STREET_WINDSCREEN:1};
  if(m.name==='VanPaint')m.defines={...m.defines,STREET_PAINT:1};
  const lamp=m.name==='HomeLight'||m.name==='LampOpal'||m.name==='CampusOpal'||m.name==='ClassOpal'||m.name==='KioskOpal';
  if(lamp&&slot===interiors)m.defines={...m.defines,STREET_INDOOR:1};
  if(m.name==='ClassOpal'||m.name==='KioskOpal')m.defines={...m.defines,STREET_CLASS:1};
  const grain=m.name.startsWith('RipeWheat');
  if(grain)m.defines={...m.defines,STREET_GRAIN:1};
  const grass=grain||m.name==='Fine fescue'||m.name==='Lawn blades'||m.name==='Fescue cuticle'||m.name==='CampusLawn'||m.name==='WoodlandFernSedge';
  const leaf=slot===trees&&m.alphaTest>0||grass||m.name==='Hydrangea petals'||m.name==='BlockGarden'
   ||m.name==='GardenFoliage'||m.name.startsWith('HomeFoliage')||m.name==='HomeVoile'
   ||/^Campus(Bud|Petals|Lawn|Leaf)|^Woodland(Broadleaf|Needles|Fern)/.test(m.name);
  if(leaf)m.defines={...m.defines,STREET_LEAF:1};
  if(leaf&&m.alphaTest>0)m.alphaToCoverage=true;
  if(grass)m.defines={...m.defines,STREET_GRASS:1};
  const varnish=/^(HomeTile|HomeGlaze|HomeCeramic|HomeCedar|HomeFloor|HomeEnamel|ShioriCeramic|ClassOak|ClassMaple|ClassTerrazzo|ClassPorcelain|ClassBirch|ClassWalnut|CampusPorcelain|KioskEnamel)$/.test(m.name);
  if(varnish)m.defines={...m.defines,STREET_VARNISH:1};
  const mirror=pane||m.metalness>.08||varnish||road;
  if(mirror)m.defines={...m.defines,STREET_MIRROR:1};
  const wheel=m.name==='LaneAsphalt'||slot===paving&&road;
  if(m.name==='HomeVoile')m.opacity=.69;
  if(pane||m.name==='HomeVoile'||m.name==='TennisNet'||m.name==='TennisFence'){
   m.transparent=true;
   m.depthWrite=false;
   m.forceSinglePass=true;
  }
  m.customProgramCacheKey=()=>pane?'lane-window':wheel?'lane-tread':road?'lane-paving':lamp?'lane-glow':'lane';
  m.onBeforeCompile=s=>{
   Object.assign(s.uniforms,day.uniforms,day.street.uniforms,{tick:clock,aim:axis});
   // A subpixel blade or window slat need not cover the pixel centre.
   // Sample its colour and normal inside the covered triangle.
   s.vertexShader='#undef varying\n#define varying centroid out\nvarying vec3 site;\nuniform float tick;\n'+s.vertexShader.replace('#include <project_vertex>',position);
   s.fragmentShader=`
    #undef varying
    #define varying centroid in
    uniform float tick;
    uniform vec3 aim;
    varying vec3 site;
    ${pane?'uniform vec4 frontPlane; uniform sampler2D frontView; uniform mat4 frontProject;':''}
    ${road?noise+surfaceFilter:''}
    ${sunCoverage}
    #define STREET_LAMP_SPREAD 1
    ${ambient}
    ${schoolLamps}
    ${streetIndirect}
   `+s.fragmentShader.replace('#include <lights_fragment_begin>','float beamVisibility=1.;\n'+transmitted)
    .replace('#include <opaque_fragment>',(pane?glass:localLight)+(road?asphalt:'')+`
     #include <opaque_fragment>
     #ifdef OPAQUE
      #ifdef STREET_LEAF
       gl_FragColor.a=.25;
      #else
       gl_FragColor.a=.5;
      #endif
     #elif defined(ALPHA_TO_COVERAGE)
      // Preserve full four-sample coverage while separating a covered
      // leaf from the sky for the temporal pass.
      gl_FragColor.a=min(gl_FragColor.a,.984375);
     #endif
    `);
   if(leaf)s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    vec3 bladeNormal=inverseTransformDirection(normal,viewMatrix);
    vec3 plantN=bladeNormal;
    plantN.y=abs(plantN.y);
    #ifdef STREET_GRASS
     plantN=mix(plantN,vec3(0.,1.,0.),.55*smoothstep(2.5,10.,length(cameraPosition-site)));
    #endif
    normal=normalize(mat3(viewMatrix)*plantN);
   `);
   if(road)s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    #ifdef USE_AOMAP
     vec2 maintenance=texture2D(aoMap,vAoMapUv).gb-.5;
     roughnessFactor=clamp(roughnessFactor+maintenance.x*.32,.38,.96);
     diffuseColor.rgb*=1.+maintenance.y*.6;
    #endif
    #if defined(USE_COLOR_ALPHA) && ${wheel?1:0}
     roughnessFactor=clamp(roughnessFactor*(1.-.24*vColor.a),.43,.96);
     diffuseColor.a=1.;
    #endif
   `);
   if(lamp)s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`
    #include <emissivemap_fragment>
    #ifdef STREET_INDOOR
     totalEmissiveRadiance*=homePower(site)*mix(.74,1.,dusk);
    #elif defined(STREET_CLASS)
     totalEmissiveRadiance*=mix(1.,.76,dusk);
    #else
     totalEmissiveRadiance*=mix(.04,.9,smoothstep(.06,.75,dusk));
    #endif
   `);
  };
 }
 root.updateMatrixWorld(true);
 root.matrixWorldAutoUpdate=false;
 for(const map of maps)map.anisotropy=16;
 return maps;
}
