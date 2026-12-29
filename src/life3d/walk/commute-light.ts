import {Box3,Mesh,MeshStandardMaterial,Vector3,type Group,type Texture} from 'three';
import {ambient,type Daylight} from './daylight.ts';
import {noise,sunCoverage,surfaceFilter,townLights,wetPavement} from './surface.ts';
import {homes,roadside,trees} from './commute-layout.ts';
import {streetIndirect} from './street-rays.ts';
import type {WindowPane} from './shopglass.ts';

// Each fixed glass sash is two triangles. Group coplanar windows so the
// shopfront camera can serve a whole elevation with one reflection.
export function homeWindows(root:Group){
 const panes:WindowPane[]=[];
 const point=new Vector3(),n=new Vector3(),extent=new Vector3();
 root.traverse(o=>{
  if(!(o instanceof Mesh)||o.material.name!=='HomeGlass')return;
  const geo=o.geometry,index=geo.index;
  const pos=geo.getAttribute('position'),normal=geo.getAttribute('normal');
  if(!normal)return;
  for(let i=0;i<(index?.count??pos.count);i++){
   const id=index?index.getX(i):i;
   point.fromBufferAttribute(pos,id).applyMatrix4(o.matrixWorld);
   n.fromBufferAttribute(normal,id).transformDirection(o.matrixWorld);
   if(Math.abs(n.y)>.01)continue;
   const plane=n.dot(point);
   let pane=panes.find(p=>p.normal.dot(n)>.99999&&Math.abs(p.center.dot(n)-plane)<.065);
   if(!pane){
    pane={center:point.clone(),normal:n.clone(),box:new Box3(),outer:new Box3(),large:false};
    panes.push(pane);
   }
   pane.box.expandByPoint(point);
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
 vec4 point=vec4(transformed,1.);
 #ifdef USE_INSTANCING
  point=instanceMatrix*point;
 #endif
 site=(modelMatrix*point).xyz;
 #include <project_vertex>
`;
const localLight=`
 vec3 N=inverseTransformDirection(normal,viewMatrix);
 vec3 V=normalize(cameraPosition-site);
 vec3 L=normalize(aim);
 float dist=length(cameraPosition-site);
 float nv=clamp(dot(N,V),0.,1.);
 vec3 ray=reflect(-V,N);
 float gloss=1.-roughnessFactor;
 #ifdef STREET_LEAF
  float through=max(0.,dot(-N,L));
  // Keep the shaded side cool. Curl and inclination affect transmission.
  N.y=abs(N.y);
 #endif
 float aperture=skyReach(site,N,dist);
 float fill=0.;
 vec3 lamps=vec3(0.);
 if(dist<72.)lamps=illumination(site,N,dusk,wet,fill).rgb*(1.-smoothstep(45.,72.,dist));
 float shade=softShadows(site,N,dist,fill);
 vec3 cover=mix(vec3(.63,.804,1.042),vec3(1.),smoothstep(.31,.956,aperture));
 vec3 contact=mix(vec3(.123,.176,.26),vec3(1.),shade);
 vec3 key=reflectedLight.directDiffuse+reflectedLight.directSpecular;
 vec3 indirect=reflectedLight.indirectDiffuse;
 float transfer=streetGI*(1.-smoothstep(32.,54.,dist));
 vec4 bounce=vec4(0.);
 if(transfer>0.)bounce=incident(site,N)*transfer;
 // A direct beam has already passed the sun shadow test. Low eaves
 // occlude the hemisphere, not the part of the sun still in view.
 vec3 skyLight=indirect*cover*(.161+.883*aperture)*(1.-.79*bounce.a);
 vec3 bounced=diffuseColor.rgb*(1.-metalnessFactor)*bounce.rgb;
 vec3 ambience=lamps*diffuseColor.rgb+skyLight+bounced;
 outgoingLight=totalEmissiveRadiance+key*mix(vec3(1.),contact,.37)+ambience*contact;
 #ifdef STREET_LEAF
  vec3 lit=diffuseColor.rgb*vec3(1.16,1.017,.647);
  float facing=pow(clamp(dot(-V,L),0.,1.),4.);
  outgoingLight+=lit*(.093+through*(.284+.438*facing))*aperture*
    (1.-.927*dusk)*(1.-wet*.75)*mix(vec3(1.),contact,.56);
 #else
  // The dielectric coat reflects a broad lobe. Polished metal additionally
  // follows the real surface behind the observer, including off-screen lots.
  vec3 F0=mix(vec3(.04),diffuseColor.rgb,metalnessFactor);
  vec3 F=F0+(max(vec3(gloss),F0)-F0)*pow(1.-nv,5.);
  vec3 env=streetSky(ray);
  if(transfer>0.){
   vec4 field=incident(site,ray)*transfer;
   env=mix(env,env*(1.-field.a)+field.rgb,smoothstep(.04,.23,gloss));
  }
  #ifdef STREET_MIRROR
   if(gloss>.305&&dist<31.){
    // A single microfacet is much smaller than the broad reflection on
    // rolled metal. Preserve relief for direct light, use the mean normal
    // for the direction of the reflected street.
    vec3 meanN=inverseTransformDirection(nonPerturbedNormal,viewMatrix);
    vec3 specN=normalize(mix(N,meanN,smoothstep(.115,.427,roughnessFactor)));
    vec3 direction=reflect(-V,specN);
    vec3 precise=streetMirror(site,specN,direction,env);
    #ifdef STREET_PAINT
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
    env=mix(env,precise,smoothstep(.422,.891,gloss)*(1.-smoothstep(19.,31.,dist)));
   }
  #endif
  outgoingLight+=F*env*contact*(.12+gloss*.93)*(.32+.68*aperture);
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
  const pane=list.some(m=>m.name==='HomeGlass'||m.name==='VanGlass');
  const flat=/^(Soil|Meadow|Flowers|Litter|TreeBeds|LawnBlades|GardenSoil|LaneAsphalt|Garden(Lawn|Edge|Gravel|Trim|Mulch)|Court(Path|Roof)|Yard(Paving|Aggregate|Polycarbonate)|Block(Glass|Path))/.test(o.name);
  // These horizontal fades overlap within a few millimetres. Sort by
  // physical layer rather than by the moving view of each batch centre.
  if(o.name==='GardenEdge')o.renderOrder=-4;
  if(o.name==='Soil'||o.name==='TreeBeds')o.renderOrder=-3;
  if(o.name==='GardenMulch'||o.name==='LaneAsphaltEdge')o.renderOrder=-2;
  o.receiveShadow=true;
  o.castShadow=!pane&&!flat;
  if(!pane&&!flat&&(slot===homes||slot===roadside&&o.name!=='GardenFoliage'||/^(Street|Garden)Trunks/.test(o.name))){
   o.layers.enable(1);
   if(slot===homes||slot===roadside)o.layers.enable(2);
  }
  for(const m of list)if(m instanceof MeshStandardMaterial)materials.add(m);
 });
 if(!materials.size)throw Error('通学路模型缺少材质');
 for(const m of materials){
  for(const map of [m.map,m.normalMap,m.roughnessMap,m.metalnessMap,m.alphaMap])if(map)maps.add(map);
  const pane=m.name==='HomeGlass'||m.name==='VanGlass',road=m.name.startsWith('LaneAsphalt');
  if(m.name==='VanGlass')m.defines={...m.defines,STREET_WINDSCREEN:1};
  if(m.name==='VanPaint')m.defines={...m.defines,STREET_PAINT:1};
  const lamp=m.name==='HomeLight'||m.name==='LampOpal';
  const leaf=slot===trees&&(m.alphaTest>0||m.name==='Fine fescue'||m.name==='Lawn blades'||m.name==='Hydrangea petals')||m.name==='BlockGarden'
   ||m.name==='GardenFoliage'||m.name.startsWith('HomeFoliage');
  if(leaf)m.defines={...m.defines,STREET_LEAF:1};
  if(leaf&&m.alphaTest>0)m.alphaToCoverage=true;
  if(m.name==='Fine fescue'||m.name==='Lawn blades')m.defines={...m.defines,STREET_GRASS:1};
  const mirror=pane||m.metalness>.08;
  if(mirror)m.defines={...m.defines,STREET_MIRROR:1};
  const wheel=m.name==='LaneAsphalt';
  if(pane){
   m.transparent=true;
   m.depthWrite=false;
   m.forceSinglePass=true;
  }
  m.customProgramCacheKey=()=>pane?'lane-window':wheel?'lane-tread':road?'lane-paving':lamp?'lane-glow':'lane';
  m.onBeforeCompile=s=>{
   Object.assign(s.uniforms,day.uniforms,day.street.uniforms,{tick:clock,aim:axis});
   // A subpixel blade or window slat need not cover the pixel centre.
   // Sample its colour and normal inside the covered triangle.
   s.vertexShader='#undef varying\n#define varying centroid out\nvarying vec3 site;\n'+s.vertexShader.replace('#include <project_vertex>',position);
   s.fragmentShader=`
    #undef varying
    #define varying centroid in
    uniform float tick;
    uniform vec3 aim;
    varying vec3 site;
    ${pane?'uniform vec4 frontPlane; uniform sampler2D frontView; uniform mat4 frontProject;':''}
    ${road?noise+surfaceFilter:''}
    ${sunCoverage}
    ${ambient}
    ${streetIndirect}
   `+s.fragmentShader.replace('#include <lights_fragment_begin>',townLights)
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
    vec3 plantN=inverseTransformDirection(normal,viewMatrix);
    plantN.y=abs(plantN.y);
    #ifdef STREET_GRASS
     plantN=mix(plantN,vec3(0.,1.,0.),.55*smoothstep(2.5,10.,length(cameraPosition-site)));
    #endif
    normal=normalize(mat3(viewMatrix)*plantN);
   `);
   if(wheel)s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    #ifdef USE_COLOR_ALPHA
     roughnessFactor=clamp(roughnessFactor*(1.-.24*vColor.a),.43,.96);
     diffuseColor.a=1.;
    #endif
   `);
   if(lamp)s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`
    #include <emissivemap_fragment>
    totalEmissiveRadiance*=mix(.04,.9,smoothstep(.06,.75,dusk));
   `);
  };
 }
 root.updateMatrixWorld(true);
 root.matrixWorldAutoUpdate=false;
 for(const map of maps)map.anisotropy=8;
 return maps;
}
