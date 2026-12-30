import {commuteDetail} from "./commute-detail.ts";
import {buildingSlot,campus,commuteRays,millRays,millSurface,paving,roadside,schoolRays,woodland} from "./commute-layout.ts";
import { travelCheck } from "./travel-check.ts";
import {townQuality,defaultQuality,type Quality} from "../quality.ts";
import {alongRail,shift} from './geography.ts';
import {stageStreet,streetscape} from './grove.ts';
import {roadMirrors,walkerLayer} from './mirrors.ts';
import {makeGround} from './ground.ts';
import {duvet,type Bedding} from './bedcloth.ts';
import * as T from "three";
import {loadPlace,release,retained} from "../assets.ts";
import {type Plan,type TownPath,type Point} from "./path.ts";
import type {Traffic} from "./traffic.ts";
import { ink, seatDepth, skies } from "./surface.ts";
import {opaqueCrowd} from "./opaque-crowd.ts";
import { Daylight } from './daylight.ts';
import {season,shower} from './weather.ts';
import {frontWindows} from './shopglass.ts';
import {puddles} from './puddles.ts';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {liveWater} from './canal.ts';
import {driveControls,watchVehicle} from './motoring.ts';
import {trackClub,practiceTime} from './track-club.ts';
import {staff} from './duty.ts';
import {classmates,type SchoolTime} from './classmates.ts';
import {footTraffic} from './neighbors.ts';
import {benchCats} from './cats.ts';
import {sparrows} from './sparrows.ts';
import { Contact,floatTarget } from "./contact.ts";
import { nearCover } from "./occlusion.ts";
import {paintLayouts} from "./paint-layout.ts";
import {backdrop,cloudBounds} from "./backdrop.ts";
import {addRibbon} from "./static-ribbons.ts";
import {distanceGates,staticLots} from "./static-lots.ts";
import {solidPanels,watchFixed} from "./sight.ts";
import {installShadowCover} from "./shadow-cover.ts";
import {StreetSun} from "./street-sun.ts";
import {LightCadence} from "./light-cadence.ts";
import {homeLighting} from "./house-light.ts";
import {beginCastViews,endCastViews} from "../cast-views.ts";
import {crossingArms,slidingDoors} from "./sliding.ts";
import {linkSurvey,linkCasterLayouts,resolvePrograms} from "./opening-programs.ts";

export async function prepareDistrict(render:T.WebGLRenderer,scene:T.Scene,contact?:Contact,actor?:T.Object3D,lighting?:{day:Daylight;facade:T.Material},crowd?:T.SkinnedMesh){
 // The same layered surface is used with plain, instanced, batched,
 // morph and skinned vertices. Link the variants together, not one per
 // first sighting (e.g. on arrival of the first train).
 if(render.extensions.has('KHR_parallel_shader_compile')){
  const camera=new T.PerspectiveCamera();
  // Link the actor against the actual town lights in the same batch,
  // without reparenting the live actor or drawing a provisional frame.
  const prepare=()=>{
   if(lighting)linkCasterLayouts(render,camera,scene,lighting.day,actor,lighting.facade);
   if(crowd)render.compile(crowd,camera,scene);
   // Visitors use the same mapped portrait shader, without the lead's
   // expression targets. Link that variant too, before compiling the real
   // face. Its material keeps both programs alive for this district.
   const face=actor?.getObjectByName("Mio_Face");
   if(face instanceof T.SkinnedMesh){
    const plain=new T.SkinnedMesh(new T.BufferGeometry(),face.material);
    plain.geometry.attributes={...face.geometry.attributes};
    try{render.compile(plain,camera,scene);}finally{plain.geometry.dispose();}
   }
   return Promise.all([
    render.compileAsync(scene,camera),
    actor&&render.compileAsync(actor,camera,scene),
   ]);
  };
  if(contact)await contact.prepare(render,prepare);
  else await prepare();
  if(lighting)resolvePrograms(render);
  if(actor&&contact)primeWritingTools(render,contact,scene,actor,camera);
 }
}

// Linking alone leaves the driver work for the first draw with a particular
// vertex layout. Ink (skinned) and pen (rigid) represent the two prop layouts
// first revealed mid-lesson. Exercise them on Contact's initial 1×1 target,
// never the display or a live shadow. No change to prop visibility or pose.
function primeWritingTools(render:T.WebGLRenderer,contact:Contact,town:T.Scene,actor:T.Object3D,camera:T.PerspectiveCamera){
 const sheet=new T.Scene();
 sheet.fog=town.fog;
 for(const name of ["prop_ink","prop_pen"]){
  const source=actor.getObjectByName(name);
  if(!(source instanceof T.Mesh))continue;
  const sample=source.clone(false);
  sample.visible=true;sample.frustumCulled=false;sample.layers.enable(0);
  sheet.add(sample);
 }
 if(!sheet.children.length)return;
 for(const child of town.children){
  if(!(child instanceof T.DirectionalLight||child instanceof T.HemisphereLight))continue;
  const light=child.clone(false);
  if(light instanceof T.DirectionalLight)light.shadow.autoUpdate=light.shadow.needsUpdate=false;
  sheet.add(light);
 }
 camera.position.z=3;
 contact.prepare(render,()=>render.render(sheet,camera));
}

export function crowdFinishes(shapes:Iterable<T.BufferGeometry>){
 for(const shape of shapes){
  if(!shape.hasAttribute('skinWeight'))continue;
  const surface=shape.getAttribute('_surface');
  if(!surface)return false;
  for(let i=0;i<surface.count;i++){
   const tag=surface.getX(i);
   if(!(tag>=40&&tag<=50))return false;
  }
 }
 return true;
}

// Observation and a walk never submit at the same time. All pixels of
// Contact's two scratch targets are rewritten on each draw. Keep the
// camera-dependent light maps and mirrors separate, never the final frame.
type TownResources={contact:Contact|undefined;lamps:T.DataTexture;level:Quality;commute?:ReadonlyMap<string,T.Group>;
 terrain?:ReturnType<typeof makeGround>};
export function townPass(render:T.WebGLRenderer,plan:Plan,shared?:TownResources){
 const contact=shared?shared.contact:render.extensions.has(floatTarget)?new Contact():undefined;
 const scene=new T.Scene();
 const day=new Daylight(plan,shared?.lamps);
 const light=new T.DirectionalLight(0xfff1d7,2.89);
 const street=new StreetSun(render,light);
 scene.add(street);
 // Shade distant silhouettes only where nearer opaque geometry leaves sky.
 const clock={value:0},axis={value:new T.Vector3(-27,36,-21)};
 const sky=skies(day,axis,clock);sky.renderOrder=6;scene.add(sky);
 const fog=scene.fog=new T.FogExp2(0xc2d9e7,.00384);
 const hemi=new T.HemisphereLight(0xc5dcff,0xf6e0d4,1.943);
 // Survey and lamp passes override all surfaces with unlit materials and
 // disable shadow updates. Keep their light list stable: toggling it to
 // empty invalidates every lit program on the next eye / mirror pass.
 for(const lamp of [hemi,light]){lamp.layers.enable(1);lamp.layers.enable(2);}
 scene.add(light,light.target,hemi);
 light.castShadow=true;light.shadow.autoUpdate=false;
 Object.assign(light.shadow.camera,{left:-24,right:24,bottom:-24,top:24,far:116,near:.5});
 light.shadow.camera.updateProjectionMatrix();
 light.shadow.normalBias=.017;light.shadow.bias=-.00026;light.shadow.radius=3;
 return {scene,contact,day,sky,clock,axis,light,hemi,fog,street,
  dispose(owner?:ReturnType<typeof retained>){
   street.dispose();day.dispose();
   if(!shared)contact?.dispose();
   light.shadow.dispose();release(scene,owner);
  }};
}

// Link the heavy shader variants while the two GLBs are still loading.
// Instancing, batching and the two bedding morphs change the program key.
// The empty layouts submit no pixels. Real meshes still go through prepareDistrict.
export function linkTownCoats(render:T.WebGLRenderer,pass:ReturnType<typeof townPass>){
 const {clock,axis,day,scene,contact}=pass;
 const layout=new T.BufferGeometry();
 for(const [key,size] of [["position",3],["normal",3],["color",4]] as const)
  layout.setAttribute(key,new T.Float32BufferAttribute([],size));
 const driver={value:new T.Vector4()};
 const variants=new T.Group();
 const bedding=new T.BufferGeometry();
 bedding.attributes={...layout.attributes};
 bedding.morphAttributes.position=[new T.Float32BufferAttribute([],3),new T.Float32BufferAttribute([],3)];
 const batch=(kind:string)=>{
  const mesh=new T.BatchedMesh(1,1,3,ink(kind,clock,axis,day));
  mesh.geometry.attributes={...layout.attributes};
  return mesh;
 };
 const walls=batch("architecture"),instance=new T.InstancedMesh(layout,ink("architecture",clock,axis,day),1);
 const plain=new T.Mesh(layout,ink("architecture",clock,axis,day));
 const bed=new T.Mesh(bedding,ink("architecture",clock,axis,day));
 const road=batch("architecture"),ground=new T.Mesh(layout,ink("architecture",clock,axis,day));
 const motor=new T.Mesh(layout,ink("motor",clock,axis,day,driver));
 const commuters=new T.Mesh(layout,ink("commuters",clock,axis,day,driver));
 for(const mesh of [walls,plain,instance,bed])mesh.material.defines={COAT_TOWN:1};
 for(const mesh of [road,ground])mesh.material.defines={COAT_LAND:1};
 for(const mesh of [motor,commuters])mesh.material.defines={COAT_VEHICLE:1};
 const skin=new T.SkinnedMesh(layout,ink("walkby",clock,axis,day));
 const solid=new T.SkinnedMesh(layout,ink("walkby",clock,axis,day));
 solid.material.defines={CROWD_BAND:1,FULL_COVER:1};
 variants.add(walls,batch("canopy"),instance,bed,plain,skin,solid,motor,commuters,road,ground);
 const compile=()=>{
  const camera=new T.PerspectiveCamera();
  render.compile(variants,camera,scene);
  if(contact)linkSurvey(render,camera,scene,day,[walls,instance,plain,skin,bed]);
 };
 // Keep material references until the real meshes acquire the cached
 // programs, or the pending scene is discarded. Never detach a live actor.
 const clear=()=>{
  for(const child of variants.children)if(child instanceof T.Mesh){
   child.material.dispose();
   if(child instanceof T.BatchedMesh||child instanceof T.InstancedMesh)child.dispose();
  }
  layout.dispose();bedding.dispose();
 };
 try{if(contact)contact.prepare(render,compile);else compile();}
 catch(error){clear();throw error;}
 return clear;
}

// Even a foreground load must let the shell handle Escape, paint and
// window events. Resume at the same priority; no timer or extra frame
// between small batches. Borrowed visits have their own idle budget.
function responsiveLoad(){
 const scheduler=(globalThis as {scheduler?:{yield():Promise<void>}}).scheduler;
 if(!scheduler?.yield)return;
 let start=performance.now();
 return async()=>{
  if(performance.now()-start<10)return;
  await scheduler.yield();
  start=performance.now();
 };
}

// Static architecture, moving parts and lighting are shared between the
// observer and the optional walk. Callers own the actors and WebGLRenderer.
export type TownAssets={city:Awaited<ReturnType<typeof loadPlace>>,surface:ReturnType<typeof makeGround>,
 nav:TownPath,scenery:ReturnType<typeof streetscape>,resources:TownResources};
export async function buildDistrict(render:T.WebGLRenderer,plan:Plan,nav:TownPath,traffic:Traffic,signal?:AbortSignal,prepared?:{city:Awaited<ReturnType<typeof loadPlace>>,actor?:T.Object3D,next?:()=>Promise<void>,pass:ReturnType<typeof townPass>|undefined},borrowed?:TownAssets){
 const city=prepared?.city??borrowed?.city??await loadPlace("town.glb");
 const owner=borrowed&&retained(city.scene);
 signal?.throwIfAborted();
 const next=prepared?.next??(!borrowed&&prepared?.pass?responsiveLoad():undefined);
 if(!borrowed){
  if(city.preparation)render.domElement.dataset.townPreparation=JSON.stringify(city.preparation);
  render.info.autoReset=false;
 }
 const pass=prepared?.pass??townPass(render,plan,borrowed?.resources);
 const {scene,contact,day,sky,clock,axis,light,hemi,fog}=pass;
 // Switching grades preserves the base scene, traffic and character clock.
 // Only the optional street detail can load on entering the top grade.
 let budget:(typeof townQuality)[Quality]=townQuality[defaultQuality];
 const linkStreet=async(root:T.Group,maps:ReadonlySet<T.Texture>,signal:AbortSignal)=>{
  day.street.prepare(render,day.uniforms,axis.value);
  const compile=()=>render.compileAsync(root,new T.PerspectiveCamera(),scene);
  if(contact)await contact.prepare(render,compile);
  else await compile();
  if(signal.aborted)return;
  // Upload maps before the swap. Otherwise the first visible frame pays
  // for every image and mip level on both sides of the street at once.
  const pause=responsiveLoad();
  for(const map of maps){
   if(signal.aborted)return;
   render.initTexture(map);
   if(pause)await pause();
  }
 };
 const commute=commuteDetail(scene,day,clock,axis,borrowed?.resources.commute,undefined,linkStreet);
 const resources:TownResources={contact,lamps:day.lamps,level:defaultQuality,commute:commute.models};
 const cadence=new LightCadence();
 let slots=0;
 const anchor=new T.Vector3(),sun=new T.Vector3();
 function quality(level:Quality){
  resources.level=level;
  budget=townQuality[level];
  const ultra=level==='ultra';
  day.uniforms.streetQuality.value=ultra?1:0;
  const size=Math.min(budget.shadow,render.capabilities?.maxTextureSize??budget.shadow);
  light.shadow.mapSize.set(size,size);
  light.shadow.normalBias=ultra?.0051:.017;
  light.shadow.bias=ultra?-.000077:-.00026;
  light.shadow.radius=ultra?4.2:3;
  contact?.quality(level);
  cadence.reset();
 }
 if(!borrowed)quality(defaultQuality);
 const drops=shower(clock,day);scene.add(drops);
 const climate=season(day,axis.value,light,hemi,fog);
 const shapes=new Map<string,T.BufferGeometry>(),mats=new Map<string,T.MeshLambertMaterial>();
 city.scene.traverse(o=>{
  if(o instanceof T.Mesh){
   // The duvet's morph targets belong to the individual visit.
   shapes.set(o.name,borrowed&&o.name.startsWith("linen")?o.geometry.clone():o.geometry);
  }
 });
 // Borrow the immutable survey, never the observer's active quality mask.
 const terrain=resources.terrain=borrowed?.resources.terrain??borrowed?.surface??makeGround(plan,shapes);
 function surface(x:number,z:number,y:number,seat=false){
  const height=seat?y:terrain(x,z,y);
  return slots&woodland?millSurface(x,z,height):height;
 }
 function material(name:string){
  const kind=/^(cloud|hill|Glass)/.exec(name)?.[0]??(name==='riverWater'?name:'architecture');
  if(!mats.has(kind))mats.set(kind,ink(kind,clock,axis,day));
  return mats.get(kind)!;
 }
 if(next)await next();
 const flock=sparrows(scene,plan.sparrows,shapes.get('sparrow')!,shapes.get('sparrowFan')!,material('sparrow'));
 const cloth=ink('walkby',clock,axis,day);
 const extras:T.Object3D[]=[],offLens:T.Object3D[]=[];
 const neighbors=footTraffic(scene,nav,shapes,cloth,surface,extras);
 const practice=trackClub(scene,plan.oval,shapes,cloth,surface,extras);
 const cats=benchCats(scene,plan.cats,shapes,cloth);
 const duty=staff(scene,plan,shapes,cloth,extras,material('architecture'));
 const school=classmates(scene,nav,shapes,cloth,surface);
 // Also inspect the spare models that can replace a seated pupil at lunch.
 // New finishes outside the crowd range keep the unabridged material.
 const uniformCrowd=crowdFinishes(shapes.values());
 if(!uniformCrowd)cloth.defines=undefined;
 else school.addDepth(seatDepth(day));
 if(next)await next();
 const corners=roadMirrors(scene,plan,shapes.get('junctionLens')!,day);
 const walls=material('architecture'),canopy=ink('canopy',clock,axis,day);
 const layouts=paintLayouts(render,walls);
 const args=[pass.street,plan,shapes,layouts.street,canopy] as const;
 const scenery=borrowed?.scenery??(next?await stageStreet(next,...args):streetscape(...args));
 const visit=borrowed?.scenery.visit(pass.street,layouts.street,canopy);
 if(next)await next();
 const batches=new Map<string,Plan['items']>();
 const cover=nearCover();
 for(const rec of scenery.rest){
  const [name,x,y,z]=rec;
  if(name==='junctionLens')continue;
  const side=name.startsWith('hillTree')?238:/^(littleDaisies|coffeeService|spongeAndCream|pencils|dailyBooks)/.test(name)?16:36;
  // Only split instances whose original parts share the same replacement
  // gate. The same shelf, chair or window elsewhere must stay visible.
  const slot=buildingSlot(name,x,z,y);
  const k=(/^(shortHand|longHand|sweepHand|duck|skiff|classFan)/.test(name)?name+':'+x+':'+z:name+':'+Math.floor(x/side)+':'+Math.floor(z/side))+':'+slot;
  if(!batches.has(k))batches.set(k,[]);
  batches.get(k)!.push(rec);
 }
 const bedStates=new Map<string,ReturnType<typeof duvet>>();
 const hands:T.Mesh[]=[],fans:T.Mesh[]=[];
 const notices:T.Mesh[]=[];
 const afloat:{mesh:T.Mesh,x:number,y:number,z:number,a:number}[]=[];
 let mill:T.Mesh|undefined,rotor:T.Mesh|undefined,barber:T.Mesh|undefined,tag:T.Mesh|undefined;
 const windows=contact?frontWindows(plan,shapes,day):undefined;
 const wetStreet=contact?puddles(day,plan):undefined;
 const vanity=plan.homes['rina-home']!;
 const glass=new Reflector(new T.PlaneGeometry(1.142,.958),{textureWidth:768,textureHeight:432,multisample:0,color:0xb7bfc7});
 const vanityYaw=plan.frames["rina-home"]![2];
 const [gx,gz]=shift([vanity[0],vanity[2],vanityYaw],.351,-1.293);
 glass.position.set(gx,vanity[1]+1.314,gz);
 glass.rotation.y=Math.PI/2+vanityYaw;glass.visible=false;scene.add(glass);
 const water=contact?liveWater(shapes.get('riverWater')!,clock,day,plan.banks):undefined;
 if(water)scene.add(water.surface);
 let distantWater:T.Mesh|undefined;
 const pivot=new T.Object3D(),chunks:{mesh:{visible:boolean},x:number,z:number,max:number,slot:number}[]=[];
 const lots=staticLots(scenery.sight);
 const horizon=new Map<string,Plan["items"][]>();
 const firstFixed=scene.children.length;
 let placed=0;
 for(const items of batches.values()){
  if(next&&placed++%32===0)await next();
  const [name,x,y,z,a]=items[0]!;
  const g=shapes.get(name);if(!g)throw Error('缺少模型 '+name);
  const m=material(name);
  // Keep singletons (including all clouds) on the original model-view
  // path. Instancing them changes subpixel projection at this distance.
  if(name.startsWith("hillTree")&&items.length>1){
   if(!horizon.has(name))horizon.set(name,[]);
   horizon.get(name)!.push(items);
   continue;
  }
  let mesh:T.Mesh;
  if(items.length>1){
   const group=new T.InstancedMesh(g,m,items.length);
   items.forEach(([,u,v,w,angle],j)=>{
    pivot.position.set(u,v,w);pivot.rotation.y=angle;pivot.updateMatrix();group.setMatrixAt(j,pivot.matrix);
   });mesh=group;
  }else{mesh=new T.Mesh(g,m);mesh.position.set(x,y,z);mesh.rotation.y=a}
  mesh.name=name;
  // Only defer the distant backdrop. Keep opaque walls and street batches
  // in the same sort group as doors and traffic so shared materials stay
  // together and nearby buildings can occlude the vehicles behind them.
  if(name.startsWith("cloud"))mesh.renderOrder=5;
  else if(name.startsWith("hill"))mesh.renderOrder=4;
  if(name==='classFan')fans.push(mesh);
  if(name==='railNoteApproach')notices.push(mesh);
  if(name==='duck'||name.startsWith('skiff'))afloat.push({mesh,x,y,z,a});
  if(name==='windTag')tag=mesh;
  if(name==='millWheel')mill=mesh;
  if(name==='cupRotor')rotor=mesh;
  if(name==='spiral')barber=mesh;
  mesh.castShadow=!/^(hill|farLots|fringe|cloud|Glass|road|wire_|canal|ground|rail$|athletics|campusPaving|parkLawn|lawnTrail|forecourt|riverWater|sewer|grate|yellowBlock|utility)/.test(name);
  mesh.receiveShadow=!/^(cloud|hill)/.test(name);
  // Indoor task lamps never illuminate a tree through a solid ceiling.
  // Keep outdoor plant batches in the sun and roofline passes, not the
  // near-field shadow cone that follows actors from lamp to lamp.
  if(mesh.castShadow&&!/^(climber|willow|grassTassels|moss|reed|wisteria)/.test(name))
   mesh.layers.enable(2);
  if(!/^(shortHand|longHand|sweepHand|classFan|skiff|duck|millWheel|cupRotor|windTag|spiral)/.test(name)){
   mesh.updateMatrixWorld(true);mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
  }
  if(name.startsWith("cloud")&&items.length===1)cloudBounds(mesh,items[0]!,scenery.sight);
  if(name.startsWith("hillTree")){
   const bounds=new T.Box3().setFromObject(mesh).expandByScalar(.1);
   mesh.intersectsFrustum=frustum=>frustum.intersectsBox(bounds);
  }
  if(/^(shortHand|longHand|sweepHand)/.test(name))hands.push(mesh);
  if(name.startsWith('linen')){
   const place=name.slice(5);
   bedStates.set(place,duvet(mesh,shapes.get('asleep'+place)!));
  }
  if(m===mats.get('architecture'))cover.add(mesh);
  if(name==='riverWater')distantWater=mesh;
  if(!/^(hill|farLots|fringe|cloud|Glass|riverWater|wire|utility|grassTassels)/.test(name))mesh.layers.enable(1);
  const lot=lots.collect(mesh,items);
  if(!lot&&!addRibbon(scene,mesh)){
   if(m===walls)watchFixed(mesh,items,scenery.sight);
   scene.add(mesh);
  }
  const slot=buildingSlot(name,x,z,y);
  const limited=mesh.castShadow||m.transparent||/^(rail$|yellowBlock|sewer|grate|utility)/.test(name);
  if(slot||limited){
   const max=/^(shortHand|longHand|sweepHand)/.test(name)?109:/^(littleDaisies|coffeeService|spongeAndCream|pencils|dailyBooks|loosePrint|entryShoes|news|backpack|till|plateSetting)/.test(name)?44:
    /^(grate|yellowBlock|sewer|climber)/.test(name)?36:/^(bench|mail)/.test(name)?64:
    name==='radioMast'?740:/^(edgeHome|railTunnel|outRoad|floodgate)/.test(name)?384:/^(schoolWing|rail$)/.test(name)?268:138;
   const cx=items.reduce((sum,t)=>sum+t[1],0)/items.length;
   const cz=items.reduce((sum,t)=>sum+t[3],0)/items.length;
   chunks.push({mesh:lot??mesh,x:cx,z:cz,max:limited?max:Infinity,slot});
  }
 }
 if(next)await next();
 lots.install(scene);
 if(next)await next();
 pass.street.includeFixed(scene.children.slice(firstFixed));
 for(const [name,groups] of horizon)scene.add(backdrop(name,shapes.get(name)!,material(name),groups,scenery.sight));
 if(next)await next();
 const ranges=distanceGates(chunks);
 function moving(name:string,controls?:{value:T.Vector4}){
  const o=new T.Mesh(shapes.get(name)!,controls?ink('motor',clock,axis,day,controls):material(name));
  o.castShadow=o.receiveShadow=!o.material.transparent;
  if(o.castShadow)o.layers.enable(2);
  scene.add(o);return o;
 }
 const doors=plan.doors.map(([name,x,y,z,a,travel])=>{
  const door=moving(name);
  door.position.set(x,y,z);door.rotation.y=a;
  if(!door.geometry.boundingBox)door.geometry.computeBoundingBox();
  const bounds=door.geometry.boundingBox!;
  const u=Math.cos(a),v=-Math.sin(a);
  const loY=bounds.min.y+y,hiY=bounds.max.y+y;
  function covers(X:number,Y:number,Z:number,open=false){
   const px=X-(open?x+u*travel:door.position.x),pz=Z-(open?z+v*travel:door.position.z);
   const long=px*u+pz*v,short=pz*u-px*v;
   return Y>loY-.095&&Y<hiY+.095&&long>bounds.min.x-.105&&long<bounds.max.x+.105
     &&short>bounds.min.z-.105&&short<bounds.max.z+.105;
  }
  return {door,x,z,covers,dx:Math.cos(a)*travel,dz:-Math.sin(a)*travel,amount:0};
 });
 const cabin={value:new T.Vector4(0,2,1,0)};
 // The workshop exports the complete pair at its stopping pose. Split the
 // indexed shells at the coupling once; bogies then follow separate chords.
 const train=new T.Group();scene.add(train);
 const coaches=[new T.Group(),new T.Group()] as const;train.add(...coaches);
 function shells(name:string){
  const m=moving(name,name==='train'?cabin:undefined);
  const whole=m.geometry,index=whole.index!,vertices=whole.attributes.position!;
  const halves:[number[],number[]]=[[],[]];
  for(let j=0;j<index.count;j+=3){
   const a=index.getX(j),b=index.getX(j+1),c=index.getX(j+2);
   halves[vertices.getX(a)+vertices.getX(b)+vertices.getX(c)<0?0:1].push(a,b,c);
  }
  for(const [j,coach] of coaches.entries()){
   const car=j?m.clone():m;
   const body=new T.BufferGeometry();
   for(const key in whole.attributes)body.setAttribute(key,whole.attributes[key]!);
   body.setIndex(halves[j]!);car.geometry=body;coach.add(car);
  }
 }
 shells('train');
 const passengers=ink('commuters',clock,axis,day,cabin);
 const cars=traffic.cars.map(car=>{
  const engine=driveControls(car),model=moving(car.name,engine);
  watchVehicle(model,scenery.sight);
  return {engine,car,model};
 });
 const panels=slidingDoors(coaches,plan.consist,shapes.get("saloonDoor")!,walls);
 const consist=panels.rest.filter(([name])=>{
  if(name==='GlassSaloon'||name==='GlassCab'){shells(name);return false;}
  return true;
 }).map(([name,x,y,z,a,travel])=>{
  const occupied=name.startsWith('commuter');
  const m=occupied?new T.Mesh(shapes.get(name),passengers):moving(name);
  if(occupied)m.receiveShadow=m.castShadow=true;
  coaches[x<0?0:1].add(m);m.position.set(x,y,z);m.rotation.y=a;
  return {m,x,travel};
 });
 const arms=crossingArms(scene,plan.railStops,shapes.get("barrier")!,shapes.get("blinker")!,walls);
 arms(traffic,clock.value);

 if(next)await next();
 const nearDoors:typeof doors=[];
 // A seek can put the camera in a different doorway before draw().
 // Set the nearby panels from this footprint, not the previous shot.
 function doorways([x,y,z]:Point,dt=0,cut=true,corridor:readonly Point[]=[]){
  nearDoors.length=0;
  for(const panel of doors){
   const {door,dx,dz}=panel;
   const d=(panel.x-x)**2+(panel.z-z)**2;
   door.visible=d<89**2;
   if(!door.visible)continue;
   if(d<13**2&&!door.material.transparent)nearDoors.push(panel);
   const open=d<2.55**2&&Math.abs(door.position.y-y)<1.8||d<36**2&&corridor.some(([a,h,b])=>
    Math.abs(h-door.position.y)<1.83&&(panel.x-a)**2+(panel.z-b)**2<2.46**2);
   panel.amount=T.MathUtils.damp(panel.amount,open?1:0,open?11:5,cut?10:dt);
   door.position.x=panel.x+panel.amount*dx;door.position.z=panel.z+panel.amount*dz;
  }
 }
 const switchLights=homeLighting(plan,day.uniforms);
 function bed(place:string,pose:Bedding,firstDesk=false){
  if(switchLights(place,pose.sleep,firstDesk))cadence.reset();
  for(const [name,apply] of bedStates)apply(name===place?pose:undefined);
 }
 function update(point:Point,dt:number,cut:boolean,hour=15.21,rain=false,others:readonly T.Object3D[]=[],period:SchoolTime="empty",weekday=0,scheduled=false){
  if(cut||drops.visible!==rain){cadence.reset();contact?.resetHistory();}
  climate(hour,rain);drops.visible=rain;
  for(const arm of hands)arm.rotation.z=-Math.PI*2*hour/(arm.name.startsWith('shortHand')?12:arm.name.startsWith('longHand')?1:1/60);
  const [x,y,z]=point;
  clock.value+=dt;
  duty(point,others,weekday,hour,clock.value,dt,cut);
  const corridor=school.update(point,clock.value,dt,weekday,hour,rain,period,others,cut);
  const nearby=cats(point,clock.value,dt,cut,hour,rain);
  practice(point,dt,clock.value,practiceTime(weekday,hour,rain),cut,others,scheduled?hour*3600:undefined);
  const walkers=neighbors(point,dt,clock.value,hour,rain,cut,others);
  flock(point,dt,clock.value,hour,rain,walkers);
  if(barber&&hour>=8&&hour<19)barber.rotation.y+=dt*1.712;
  if(tag){
   const t=clock.value;
   const breeze=.11+.08*Math.sin(t*1.51)+.032*Math.sin(t*2.3);
   tag.rotation.z=breeze*Math.sin(4.89*t+.27*Math.cos(t));
   tag.rotation.x=.083*Math.sin(4.79*t);
   tag.rotation.y=.214+.553*Math.sin(1.71*t+.521);
  }
  if(hour>=8&&hour<17)for(const fan of fans)fan.rotation.y+=dt*(1.864+Math.sin(fan.position.z)*.224);
  if(mill)mill.rotation.z+=dt*(rain?.447:.328);
  if(rotor)rotor.rotation.y+=dt*(2.24+Math.sin(clock.value*.733)+(rain?1.91:0));
  const active=commute.update(resources.level,x,z);
  (visit??scenery).update(x,z,active);
  if(ranges(x,z,active)||active!==slots)pass.street.fixedChanged();
  if(active!==slots){
   slots=active;
   day.uniforms.roofCenter.value.setScalar(Infinity);
   day.uniforms.below.value.setScalar(Infinity);
   cadence.reset();
  }
  doorways(point,dt,cut,corridor);
  const announcement=shapes.get('railNote'+traffic.announcement)!;
  for(const sign of notices)sign.geometry=announcement;
  train.visible=traffic.train>=plan.rail[0]![2]&&traffic.train<=plan.rail.at(-1)![2];
  const [tx,tz]=alongRail(plan.rail,traffic.train);
  for(const [i,coach] of coaches.entries()){
   const [u,v]=alongRail(plan.rail,traffic.train+(i?19.2:-19.2));
   coach.position.set(tx,0,tz);coach.rotation.y=i?-Math.atan2(v-tz,u-tx):-Math.atan2(tz-v,tx-u);
  }
  for(const {m,x,travel} of consist)m.position.x=x+travel*traffic.door;
  panels.move(traffic.door);
  const {oncoming,drivers}=day.uniforms;
  oncoming.value=0;
  const beams=day.uniforms.dusk.value>.018||rain;
  for(const {engine,car:c,model:m} of cars){
   m.position.set(c.x,.029,c.z);m.rotation.y=c.angle;
   engine.update(dt,clock.value);
   if(beams&&(c.x-x)**2+(c.z-z)**2<69**2){
    const u=Math.sin(c.angle),v=Math.cos(c.angle);
    drivers.value[oncoming.value++]!.set(c.x+1.74*u,c.z+1.74*v,u,v);
   }
  }
  if(train.visible&&beams&&Math.hypot(tx-x,tz-z)<89){
   const [u,v,t]=alongRail(plan.rail,traffic.train+19.16);
   drivers.value[oncoming.value++]!.set(u,v,Math.cos(t),-Math.sin(t));
  }
  for(const {mesh,x:X,y:Y,z:Z,a} of afloat){
   if(!mesh.visible)continue;
   const t=clock.value;
   if(mesh.name==='duck'){
    const phi=t*.116+(X>130?Math.PI:X>90?-.811:0);
    mesh.position.x=X+Math.sin(phi)*2.678;
    mesh.position.z=Z+Math.cos(phi)*2.678;
    mesh.rotation.y=phi+a*.062+.116*Math.sin(X*8.061+t*1.82);
   }else{
    mesh.rotation.z=.016*Math.cos(X+t*1.821);
    mesh.rotation.x=.009*Math.sin(Z+t*1.204);
   }
   mesh.position.y=Y+.024*Math.sin(.821*mesh.position.x+mesh.position.z*2.436+t*.881);
  }
  arms(traffic,clock.value);

  light.target.position.set(Math.round(x*16)/16,y,Math.round(z*16)/16);
  light.position.copy(light.target.position).add(axis.value);
  return nearby;

 }
 function obstructed(X:number,H:number,Z:number,margin=.135,preview=false){
   let hit=false;
   if(X>16&&X<96&&Z< -84&&Z> -98){
    for(const [cx,s,e,f,dir] of plan.steps){
     const stair=Math.abs(X-cx)<1.563&&Z<=s&&Z>=e;
     if(stair){
      const top=f+(dir===1?s-Z:Z-e)*.45;
      if(H<top+.289&&H>top-.344)hit=true;
     }else if(H>f+3.284&&H<f+3.732)hit=true;
    }
   }

   return hit||nav.blocked(X,Z,H-.09,H+.1,margin)||nearDoors.some(piece=>piece.covers(X,H,Z,preview))
     ||(!preview&&H<2.139&&traffic.cars.some(c=>Math.abs(c.x-X)<3.3&&Math.abs(c.z-Z)<3.3&&c.touches(X,Z,c,-.101)))
     ||(!preview&&H<4.31&&traffic.onTrain(X,Z));
 }
 const canTravel=travelCheck(obstructed);

 // Every pass renders the same pose. Update visible roots once, not every
 // hidden pedestrian's skeleton again for the sun, glass and work lights.
 // Both reflectors are stationary but may be enabled after this update.
 scene.updateMatrixWorld(true);
 scene.matrixWorldAutoUpdate=false;
 installShadowCover(scene,light,solidPanels);
 let opaque:ReturnType<typeof opaqueCrowd>|undefined;
 function draw(cam:T.PerspectiveCamera,point:Point,focus=0){
  const [x,y,z]=point;
  school.visibleFrom(cam.position);
  // A following camera can overtake a pedestrian (or a runner on
  // another lane). Keep the cast visible without changing traffic.
  const eye=cam.position;
  cover.update(eye);
  for(const m of extras){
   const p=m.position;
   if(m.visible&&Math.hypot(p.x-eye.x,p.z-eye.z)<1.28&&Math.abs(p.y+1.11-eye.y)<1.21){
    m.visible=false;offLens.push(m);
   }
  }
  sky.position.copy(cam.position);
  glass.visible=false;
  if(water&&distantWater){water.surface.visible=false;distantWater.visible=true;}
  for(const root of scene.children)if(root.visible&&root.matrixWorldAutoUpdate)root.updateMatrixWorld();
  render.info.reset();
  // Keep the last sun map briefly between frames. A jump in geography,
  // sun angle or shot must get a new map on the very first visible frame.
  const shifted=sun.distanceToSquared(axis.value)>.0625;
  if(shifted)contact?.resetHistory();
  cadence.step(performance.now(),budget.shadowHz,
     anchor.distanceToSquared(light.target.position)>.25||shifted);
  if(cadence.sun){
   anchor.copy(light.target.position);sun.copy(axis.value);
   pass.street.focusAt(x,y,z);
   light.shadow.needsUpdate=true;
  }
  beginCastViews();
  try{
   day.sample(render,scene,x,y,z,cadence.local);
   const {streetGI,raySize}=day.street.uniforms;
   const gi=streetGI.value,rays=raySize.value;
   const chart=slots&campus?schoolRays:slots&woodland?millRays:commuteRays;
   day.street.update(render,day.uniforms,axis.value,!!(slots&~paving)&&!!(slots&paving),
    {models:commute.models,light,hemi,cam,sky:day.uniforms,tick:clock.value,blocked:obstructed},chart);
   if(gi!==streetGI.value||rays!==raySize.value)contact?.resetHistory();
   day.uniforms.sheen.value=0;
   day.uniforms.frontView.value=null;day.uniforms.frontPlane.value.w=0;
   const vanityVisible=!!contact&&(cam.position.x-gx)*Math.cos(vanityYaw)>(cam.position.z-gz)*Math.sin(vanityYaw)&&cam.position.distanceToSquared(glass.position)<22;
   const riverVisible=!!(water&&distantWater&&budget.reflections&&water.view(cam));
   // Auxiliary views already supply one full reflection. Keep their
   // own mirrors from recursively tracing the same part of the street.
   const primary=raySize.value;
   raySize.value=0;
   try{
    corners.view(render,cam,budget.reflections,!!(slots&roadside));
    scenery.sight?.view(cam,x,z);
    if(budget.reflections){
     wetStreet?.view(render,scene,cam,!!(slots&(paving|roadside)));
     windows?.view(render,scene,cam,cadence.local,vanityVisible||riverVisible?undefined:scenery.sight?.windows(cam),train,commute.windows());
    }
   }finally{raySize.value=primary;}
   glass.visible=vanityVisible;
   if(glass.visible)glass.getReflectionCamera(cam).layers.enable(walkerLayer);
   if(water&&distantWater){
    water.surface.visible=riverVisible;
    if(water.surface.visible)water.surface.getReflectionCamera(cam).layers.enable(walkerLayer);
    distantWater.visible=!water.surface.visible;
   }
   if(!vanityVisible&&!riverVisible&&!cam.parent)opaque?.select(eye,day.uniforms.lead.value);
   if(contact)contact.draw(render,scene,cam,focus,!!slots,day.street.transport);else render.render(scene,cam);
  }finally{
   opaque?.restore();
   endCastViews();
   for(const m of offLens)m.visible=true;
   offLens.length=0;
  }
 }

 const toe=new T.Vector3();
 function footContact(root:T.Object3D){
  const soles=['L','R'].map(side=>[root.getObjectByName('foot'+side)!,root.getObjectByName('toe'+side)!] as const);

  return ()=>{
   soles.forEach(([ankle,tip],i)=>{
    const heel=day.uniforms.heel.value[i]!;
    if(!root.visible){heel.setScalar(-500);return;}
    ankle.getWorldPosition(heel);tip.getWorldPosition(toe);heel.lerp(toe,.674);heel.y-=.039;
   });
  };
 }
 function dispose(){
  commute.dispose();
  visit?.dispose();
  if(borrowed)contact?.quality(borrowed.resources.level);
  opaque?.dispose();
  layouts.dispose();
  if(!borrowed)scenery.sight?.dispose();
  glass.dispose();windows?.dispose();corners.dispose();wetStreet?.dispose();water?.surface.dispose();
  scene.traverse(o=>{if(o instanceof T.InstancedMesh||o instanceof T.BatchedMesh)o.dispose()});
  pass.dispose(owner);if(!borrowed)release(city.scene);
 }
 // The suspended observer already holds the linked town programs on this renderer.
 const changing=new Set<T.BufferGeometry>();
 for(const [name,shape] of shapes)if(/^(linen|asleep|railNote)/.test(name))changing.add(shape);
 layouts.install(scene,mats.values(),{shared:scenery.wallBatches,changing});
 if(uniformCrowd)opaque=opaqueCrowd(scene,cloth);
 try{
  await commute.placeCourts(nav,signal);
  signal?.throwIfAborted();
  if(!borrowed)await prepareDistrict(render,scene,contact,prepared?.actor,
   contact&&prepared?.pass?{day,facade:layouts.facade}:undefined,opaque?.sample);
 }
 catch(error){dispose();throw error;}
 return {scene,quality,resources,useLights:day.useLights.bind(day),scenery,lighting:day.uniforms,source:city.scene,bed,footContact,update,surface,draw,dispose,canTravel,obstructed,doorways,
  get street(){return !slots?'base':slots===paving?'paving':day.street.uniforms.streetGI.value?'indirect':day.street.uniforms.raySize.value?'reflections':'detail';}
 };
}
