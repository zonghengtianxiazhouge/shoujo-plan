import {Box3,Mesh,MeshStandardMaterial,Vector3,type Group} from 'three';
import {ambient,type Daylight} from './daylight.ts';
import {noise,sunCoverage,surfaceFilter,townLights,wetPavement} from './surface.ts';
import {homes,roadside,trees} from './commute-layout.ts';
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
 float dist=length(cameraPosition-site);
 #ifdef STREET_LEAF
  // Thin laminae transmit a portion of the direct beam. Either face
  // can see the upper hemisphere, even when viewed from the underside.
  float through=max(0.,dot(-N,normalize(aim)));
  N.y=abs(N.y);
 #endif
 float aperture=skyReach(site,N,dist);
 float fill=0.;
 vec3 lamps=vec3(0.);
 if(dist<72.)lamps=illumination(site,N,dusk,wet,fill).rgb*(1.-smoothstep(45.,72.,dist));
 vec3 cover=mix(vec3(.81,.94,1.09),vec3(1.),smoothstep(.28,.93,aperture));
 outgoingLight*=cover*(.18+.86*aperture);
 #ifdef STREET_LEAF
  outgoingLight+=diffuseColor.rgb*vec3(1.1,1.,.69)*(.087+.25*through)
     *aperture*(1.-.89*dusk)*(1.-wet*.65);
 #endif
 outgoingLight+=diffuseColor.rgb*(lamps+.021*(1.-dusk*.64));
 outgoingLight*=mix(vec3(.12,.15,.21),vec3(1.),softShadows(site,N,dist,fill));
`;
const glass=`
 vec3 N=inverseTransformDirection(normal,viewMatrix);
 vec3 V=normalize(cameraPosition-site);
 vec3 ray=reflect(-V,N);
 float rim=pow(1.-clamp(abs(dot(N,V)),0.,1.),4.);
 float sky=smoothstep(-.31,.47,ray.y);
 vec3 tint=mix(vec3(.063,.101,.125)*(1.-.86*dusk),mix(horizon,zenith,.43),sky);
 vec3 view=tint*vec3(.72,.87,1.);
 if(frontPlane.w>0.&&abs(dot(frontPlane.xy,site.xz)+frontPlane.z)<.072&&abs(dot(frontPlane.xy,N.xz))>.995){
  vec4 q=frontProject*vec4(site,1.);
  if(q.w>0.){
   vec2 uv=clamp(q.xy/q.w,0.,1.);
   vec2 radius=vec2(1.12)/vec2(textureSize(frontView,0));
   vec3 street=.28*texture2D(frontView,uv).rgb;
   street+=.18*(texture2D(frontView,uv+radius*vec2(.31,1.)).rgb
               +texture2D(frontView,uv-radius*vec2(.31,1.)).rgb
               +texture2D(frontView,uv+radius*vec2(1.,-.31)).rgb
               +texture2D(frontView,uv-radius*vec2(1.,-.31)).rgb);
   view=mix(view,street*vec3(.81,.91,1.),.77*frontPlane.w);
  }
 }
 outgoingLight=.12*outgoingLight+view+.21*pow(max(0.,dot(ray,normalize(aim))),168.)*(1.-wet)*(1.-dusk);
 diffuseColor.a=clamp(.31+.14*sky+.46*rim-.14*dusk,.17,.93);
`;
const asphalt=`
 vec2 p=site.xz;
 float fresnel=pow(1.-abs(dot(N,normalize(cameraPosition-site))),3.);
 const int kind=7;
 float grit=surfaceGrain(p,29.,grainFootprint(dFdx(p),dFdy(p)))-.5;
 ${wetPavement}
`;

export function finishStreet(root:Group,slot:number,day:Daylight,clock:{value:number},axis:{value:Vector3}){
 const materials=new Set<MeshStandardMaterial>();
 root.traverse(o=>{
  if(!(o instanceof Mesh))return;
  const list=Array.isArray(o.material)?o.material:[o.material];
  const pane=list.some(m=>m.name==='HomeGlass');
  const flat=/^(Soil|Meadow|Flowers|Litter|TreeBeds|LaneAsphalt|Garden(Lawn|Edge|Gravel|Trim|Mulch))/.test(o.name);
  // These horizontal fades overlap within a few millimetres. Sort by
  // physical layer rather than by the moving view of each batch centre.
  if(o.name==='GardenEdge')o.renderOrder=-4;
  if(o.name==='Soil'||o.name==='TreeBeds')o.renderOrder=-3;
  if(o.name==='GardenMulch'||o.name==='LaneAsphaltEdge')o.renderOrder=-2;
  o.receiveShadow=true;
  o.castShadow=!pane&&!flat;
  if(!pane&&!flat&&(slot===homes||slot===roadside&&o.name!=='GardenFoliage'||o.name.startsWith('StreetTrunks'))){
   o.layers.enable(1);
   if(slot===homes||slot===roadside)o.layers.enable(2);
  }
  for(const m of list)if(m instanceof MeshStandardMaterial)materials.add(m);
 });
 if(!materials.size)throw Error('通学路模型缺少材质');
 for(const m of materials){
  for(const map of [m.map,m.normalMap,m.roughnessMap,m.metalnessMap,m.alphaMap])if(map)map.anisotropy=8;
  const pane=m.name==='HomeGlass',road=m.name.startsWith('LaneAsphalt');
  const lamp=m.name==='HomeLight'||m.name==='LampOpal';
  const leaf=slot===trees&&(m.alphaTest>0||m.name==='Fine fescue'||m.name==='Hydrangea petals')
   ||m.name==='GardenFoliage'||m.name.startsWith('HomeFoliage');
  if(leaf)m.defines={...m.defines,STREET_LEAF:1};
  if(pane){
   m.transparent=true;
   m.depthWrite=false;
   m.forceSinglePass=true;
  }
  m.customProgramCacheKey=()=>pane?'lane-window':road?'lane-paving':lamp?'lane-glow':'lane';
  m.onBeforeCompile=s=>{
   Object.assign(s.uniforms,day.uniforms,{tick:clock,aim:axis});
   s.vertexShader='varying vec3 site;\n'+s.vertexShader.replace('#include <project_vertex>',position);
   s.fragmentShader=`
    uniform float tick;
    uniform vec3 aim;
    varying vec3 site;
    ${pane?'uniform vec4 frontPlane; uniform sampler2D frontView; uniform mat4 frontProject;':''}
    ${road?noise+surfaceFilter:''}
    ${sunCoverage}
    ${ambient}
   `+s.fragmentShader.replace('#include <lights_fragment_begin>',townLights)
    .replace('#include <opaque_fragment>',(pane?glass:localLight)+(road?asphalt:'')+'\n#include <opaque_fragment>');
   if(lamp)s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`
    #include <emissivemap_fragment>
    totalEmissiveRadiance*=mix(.04,.9,smoothstep(.06,.75,dusk));
   `);
  };
 }
 root.updateMatrixWorld(true);
 root.matrixWorldAutoUpdate=false;
}
