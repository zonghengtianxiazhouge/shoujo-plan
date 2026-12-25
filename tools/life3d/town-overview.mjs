import * as T from 'three';
import {loadPlace} from '../../src/life3d/assets.ts';
import {nameOf} from '../../src/life3d/walk/atlas.ts';
import {fromPaper} from '../../src/life3d/walk/geography.ts';
import {chart} from '../../src/player/atlas-data.ts';
import {fetchGameAsset} from '../../src/adapters/game-assets.ts';
import {TownPath} from '../../src/life3d/walk/path.ts';
// Paint the actual placements, not a reconstruction from the road graph.
// Paper north is rotated relative to the school-aligned Blender axes.
const canvas=document.querySelector('canvas');
const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
const library=Promise.all([fetchGameAsset('life3d/plan.json').then(r=>r.json()),loadPlace('town.glb')]);
window.townView=async(width,settings)=>{
 const [plan,{scene:source}]=await library;
 const {target,span,pitch,aspect}=settings;
 const [cx,cz]=fromPaper(plan.frame,...target),angle=pitch*Math.PI/180,heading=plan.frame.angle+(settings.turn??0);
 const height=Math.round(width/aspect),detail=span<520;
 renderer.setSize(width,height);
 const scene=new T.Scene();
 scene.background=new T.Color(0xb1bda4);
 const sun=new T.DirectionalLight(0xffedd2,2.525);
 const area=span*1.21,top=area+142;
 sun.position.set(cx-.52*top,top,cz+.347*top);sun.target.position.set(cx,0,cz);
 sun.castShadow=true;
 sun.shadow.mapSize.set(4096,4096);
 Object.assign(sun.shadow.camera,{left:-area/2,right:area/2,top:area/2,bottom:-area/2,near:8,far:top*2.4});
 sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=area*.000111;sun.shadow.bias=-.000065;
 sun.shadow.radius=1.429;
 scene.add(sun,sun.target,new T.HemisphereLight(0xf0f7ff,0xead7c9,1.672));
 const shapes=new Map();
 for(const m of source.children){
  if(!m.geometry.hasAttribute('normal'))m.geometry.computeVertexNormals();shapes.set(m.name,m.geometry);
 }
 const buckets=new Map();
 const stamp=([name,x,y,z,a])=>{
  if(/^(cloud|Glass|junctionLens|commuter)/.test(name))return;
  if((x||z)&&Math.hypot(x-cx,z-cz)>area*.752+64)return;
  if(!detail){
   if(/^(leafCrown|dogwoodSprays|hydrangea|meadow|seedRows|wheatRows|climber|terraceHerbs|cycle|rootBed|grassTassels)/.test(name))return;
   if(/^tree(Wood)?\d/.test(name))name=name.replace('tree','distantTree');
  }
  if(shapes.has('mid_'+name))name='mid_'+name;
  let batch=buckets.get(name);
  if(!batch)buckets.set(name,batch=[]);
  batch.push([x,y,z,a]);
 };
 plan.items.forEach(stamp);plan.doors.forEach(stamp);
 plan.traffic.forEach(([n,x,z,a])=>stamp([n,x,0,z,a]));
 const [,u,v,t]=plan.traffic[0];
 for(const [n,x,y,z,a] of plan.consist)stamp([n,u+x*Math.cos(t)+z*Math.sin(t),y,v+z*Math.cos(t)-x*Math.sin(t),a+t]);
 const mapSize=width>2500?6144:4096;
 const floor=new T.WebGLRenderTarget(mapSize,mapSize,{depthTexture:new T.DepthTexture(mapSize,mapSize)});
 const ceiling=new T.OrthographicCamera(-area/2,area/2,area/2,-area/2,1,260);
 ceiling.up.set(0,0,-1);ceiling.position.set(cx,230,cz);ceiling.lookAt(cx,0,cz);
 const pigment=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 pigment.onBeforeCompile=s=>{
  s.uniforms.extent={value:area};s.uniforms.survey={value:floor.depthTexture};s.uniforms.origin={value:new T.Vector2(cx,cz)};
  s.vertexShader='varying vec3 spot; attribute float _surface; varying float paint;\n'+s.vertexShader.replace('#include <project_vertex>',`
   spot=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
   paint=_surface;
   #include <project_vertex>`);
  s.fragmentShader=`uniform float extent; uniform sampler2D survey; uniform vec2 origin;
   varying vec3 spot; varying float paint;
   float mottled(vec2 u){
    vec2 p=fract(u);p=p*p*(3.-2.*p);vec2 i=floor(u);
    vec4 a=vec4(i.x,i.x+1.,i.x,i.x+1.);
    vec4 b=vec4(i.y,i.y,i.y+1.,i.y+1.);
    vec4 f=fract(sin(a*41.791+b*91.37)*15677.32);
    return mix(mix(f.x,f.y,p.x),mix(f.z,f.w,p.x),p.y);
   }
  `+s.fragmentShader.replace('#include <opaque_fragment>',`
   vec2 coord=vec2(.5)+(spot.xz-origin)*vec2(1.,-1.)/extent;
   float occ=0.;
   float theta=6.28*fract(dot(fract(spot.xz*121.312),vec2(14.733,21.624)));
   for(int j=0;j<17;j++){
    float radius=.222+.0134*float(j*j);theta+=2.4;
    vec2 delta=radius*vec2(cos(theta),sin(theta));
    float h=229.-texture2D(survey,coord+delta/extent).x*259.;
    float d=h-spot.y;
    occ+=smoothstep(.039,.094+radius*.67,d)*exp(-max(0.,d)*.09);
   }
   int p=int(paint+.5);
   vec3 tone=outgoingLight;
   float k=p==4||p==10||p==29?.797:.702;
   tone*=vec3(1.)-vec3(1.075,.98,.892)*occ*(k/17.);
   if(p==3)tone=mix(tone,vec3(.173,.274,.328),.43);
   if(p==4||p==10||p==31||p==29)tone*=vec3(.848,1.072,.911);
   if(p==10){
    vec2 g=spot.xz;
    float meadow=mottled(g*.061)*.47+mottled(g*.22)*.28+mottled(g*1.575)*.25;
    float shade=mottled(g*.014);
    tone*=mix(vec3(.68,.88,.81),vec3(1.21,1.01,.63),meadow)*(.55+.48*meadow+.39*shade);
   }
   if(p==16||p==30){
    vec2 g=spot.xz;
    vec2 along=vec2(g.x*.987+g.y*.159,g.y*.987-g.x*.159);
    float sky=mottled(along*.032),wake=mottled(along*vec2(.186,1.625)+sky*.53);
    float glint=mottled(along*vec2(.385,3.751)+vec2(wake*.75,.65*sky));
    float bank=smoothstep(.032,.35,occ/17.);
    tone=mix(tone,mix(vec3(.051,.215,.277),vec3(.187,.442,.577),sky),.61);
    tone*=.817+.262*wake+.106*glint;
    tone+=vec3(.536,.655,.714)*smoothstep(.68,.94,.61*glint+.39*wake)*(.36+sky*.67);
    tone=mix(tone,vec3(.056,.147,.142),bank*.67);
   }
   tone=mix(vec3(dot(tone,vec3(.21,.72,.07))),tone,1.096);
   outgoingLight=tone;
   #include <opaque_fragment>`);
 };
 const temp=new T.Object3D();
 let count=0;
 for(const [name,placements] of buckets){
  const shape=shapes.get(name);
  if(!shape)throw Error(name);
  const mesh=new T.InstancedMesh(shape,pigment,placements.length);
  for(let i=0;i<placements.length;i++){
   const [x,y,z,a]=placements[i];temp.position.set(x,y,z);temp.rotation.y=a;temp.updateMatrix();
   mesh.setMatrixAt(i,temp.matrix);
  }
  count+=placements.length;
  mesh.name=name;
  mesh.castShadow=!/^(hill|road\d|ground|canal|riverWater|forecourt|levee|seedRows|yellowBlock|rail$|wire|utility)/.test(name);
  mesh.receiveShadow=true;scene.add(mesh);
 }
 renderer.shadowMap.enabled=false;
 scene.overrideMaterial=new T.MeshDepthMaterial({side:T.DoubleSide});
 renderer.setRenderTarget(floor);renderer.render(scene,ceiling);renderer.setRenderTarget(null);
 scene.overrideMaterial.dispose();scene.overrideMaterial=null;
 const camera=new T.OrthographicCamera(-span/2,span/2,span/2/aspect,-span/2/aspect,.2,2.4*top);
 camera.position.set(cx+top*Math.cos(angle)*Math.sin(heading),top*Math.sin(angle),cz+top*Math.cos(angle)*Math.cos(heading));
 camera.up.set(-Math.sin(heading),0,-Math.cos(heading));camera.lookAt(cx,0,cz);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 renderer.render(scene,camera);
 const project=([x,y,z])=>{
  const p=new T.Vector3(x,y,z).project(camera);return [(1+p.x)*width/2,(1-p.y)*height/2];
 };
 const goals={...plan.sites,...plan.visits};
 const marks=Object.entries(goals).map(([id,p])=>({id,name:nameOf(id),at:project(p)}));
 const zones=chart.districts.map(({name,p})=>{const [x,z]=fromPaper(plan.frame,...p);return {name,at:project([x,0,z])}});
 const nav=new TownPath(plan);
 const itinerary=keys=>{
  let length=0;
  let p=goals[keys[0]].slice(0,3);
  const line=[project(p)];
  for(const id of keys.slice(1)){
   const path=nav.route(p,goals[id].slice(0,3));
   if(!path)throw Error('unreachable: '+id);
   for(const next of path){
    length+=Math.hypot(next[0]-p[0],next[2]-p[2]);
    p=next;line.push(project(p));
   }
  }
  return {keys,length,line};
 };
 const routes=detail?[]:[
   itinerary(['room','school','classroom']),
   itinerary(['station','studio','cafe','bookstore']),
   itinerary(['room','ajisai','paddies','inaho']),
   itinerary(['leisure','park','river','cinema']),
 ];
 floor.dispose();pigment.dispose();sun.shadow.dispose();
 for(const m of scene.children)if(m.isInstancedMesh)m.dispose();
 return {width,height,target,aspect,marks,zones,routes,count,span,pitch,cats:plan.cats.map(([,x,y,z])=>project([x,y,z])),tris:renderer.info.render.triangles};
};
