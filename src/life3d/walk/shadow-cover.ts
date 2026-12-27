import * as T from 'three';
import {cone,type Panel,type Point3} from './sight-cones.ts';

type View=T.Camera|T.Frustum|T.FrustumArray;
type Cover={hides(box:T.Box3):boolean};
type Lamp=Cover&{camera:T.PerspectiveCamera;view:T.Frustum};
const suns=new WeakMap<View,()=>Cover|undefined>();
const rooms=new WeakMap<T.Scene,(camera:T.PerspectiveCamera)=>Lamp|undefined>();
let active:Lamp|undefined;

// Test whole caster envelopes against the ORIGINAL depth-only geometry.
// Neither the surface shader nor the main eye's visibility applies here.
// Every ray through a rejected box must hit a nearer opaque triangle.
function behindRoof({min,max}:T.Box3,camera:T.OrthographicCamera,slabs:T.Box3[]){
 const e=camera.matrixWorld.elements;
 const dx=e[8],dy=e[9],dz=e[10]; // towards the orthographic light
 if(dy<.1)return false;
 const sx=dx/dy,sz=dz/dy;
 for(const slab of slabs){
  const y=slab.min.y;
  if(max.y+.04>=y)continue;
  // At the slab, x' = x + (slabY-y)*sx. Take both extreme
  // intercepts, not the projection of the centre or a single corner.
  const left=min.x+sx*(y-(sx>0?max.y:min.y)),right=max.x+sx*(y-(sx>0?min.y:max.y));
  if(left<=slab.min.x||right>=slab.max.x)continue;
  const back=min.z+sz*(y-(sz>0?max.y:min.y)),front=max.z+sz*(y-(sz>0?min.y:max.y));
  if(back<=slab.min.z||front>=slab.max.z)continue;
  // Even the nearest point of this rectangle must survive near clipping.
  const depth=dx*(e[12]-(dx>0?right:left))+dy*(e[13]-y)+dz*(e[14]-(dz>0?front:back));
  if(depth>camera.near+.06)return true;
 }
 return false;
}

type Face={panel:Panel;box:T.Box3};
// Mirror visibility may use the same original walls, but only if the
// shell is opaque and submitted in BOTH views, not just the depth pass.
const partitions=new WeakMap<T.Scene,(view:T.Frustum,horizontal:boolean)=>readonly Face[]|undefined>();
export function schoolPartitions(scene:T.Scene,view:T.Frustum,horizontal=false){
 return partitions.get(scene)?.(view,horizontal);
}

function lampCones(faces:Face[],eye:Point3,near:number,view:T.Frustum){
 const cones:NonNullable<ReturnType<typeof cone>>[]=[];
 for(const {panel,box} of faces){
  if(!view.intersectsBox(box))continue;
  const {u}=panel,center:Point3=[...panel.center];
  let {w,h}=panel;
  // This camera looks straight down. Clip the tops of upright walls
  // below its near plane before forming the same safe cones as sight.ts.
  const clip=box.max.y-(eye[1]-near-.06);
  if(clip>0){
   if(clip>=box.max.y-box.min.y)continue;
   if(u[1])w-=clip*.5;else h-=clip*.5;
   center[1]-=clip*.5;
  }
  const planes=cone({...panel,center,w,h},eye);
  if(planes)cones.push(planes);
 }
 return cones;
}

export function installShadowCover(scene:T.Scene,light:T.DirectionalLight,extract:(g:T.BufferGeometry)=>Panel[]){
 const wing=scene.children.find(o=>o.name==='schoolWing');
 if(!(wing instanceof T.Mesh)||wing instanceof T.InstancedMesh||wing instanceof T.SkinnedMesh||
    wing instanceof T.BatchedMesh||wing.matrixWorldAutoUpdate||!(wing.material instanceof T.MeshLambertMaterial))return;
 const g:T.BufferGeometry=wing.geometry,m=wing.material;
 const origin=new T.Vector3().setFromMatrixPosition(wing.matrixWorld);
 const placement=new T.Matrix4().makeTranslation(origin);
 if(!wing.matrixWorld.equals(placement))return;
 const slabs:T.Box3[]=[],faces:Face[]=[];
 for(const p of extract(g)){
  // Only broad floors, roofs and partitions are worth testing. The
  // extractor has already inset the real triangle pair on all sides.
  if(p.w*p.h<7)continue;
  const c=new T.Vector3(...p.center).add(origin);
  const extent=new T.Vector3(...p.u).multiplyScalar(p.w).addScaledVector(new T.Vector3(...p.v),p.h);
  extent.set(Math.abs(extent.x),Math.abs(extent.y),Math.abs(extent.z));
  const box=new T.Box3(c.clone().sub(extent),c.clone().add(extent));
  if(p.normal[1]&&p.w*p.h>30)slabs.push(box);
  faces.push({panel:{...p,center:c.toArray()},box});
 }
 if(!faces.length)return;
 // The caller's casters use only layers 0..2. Require the shell on all
 // three, including when a reflected camera triggers the sun update.
 const submitted=(view:T.Frustum)=>{
  return scene.visible&&wing.parent===scene&&wing.visible&&wing.castShadow&&wing.layers.mask===7&&
   wing.geometry===g&&wing.material===m&&wing.matrixWorld.equals(placement)&&!wing.customDepthMaterial&&
   g.drawRange.start===0&&!!g.index&&g.drawRange.count>=g.index.count&&m.visible&&m.depthWrite&&!m.transparent&&
   m.side===T.DoubleSide&&(m.shadowSide===null||m.shadowSide===T.DoubleSide)&&!m.wireframe&&
   !m.alphaTest&&!m.alphaToCoverage&&!m.displacementMap&&!m.clippingPlanes?.length&&
   (!wing.frustumCulled||wing.intersectsFrustum(view));
 };
 const walls=faces.filter(f=>!f.panel.normal[1]),floors=faces.filter(f=>f.panel.normal[1]);
 partitions.set(scene,(view,horizontal)=>!scene.overrideMaterial&&m.depthTest&&m.colorWrite&&!m.polygonOffset&&
  !m.alphaHash&&!m.stencilWrite&&m.depthFunc===T.LessEqualDepth&&submitted(view)?horizontal?floors:walls:undefined);
 const camera=light.shadow.camera,view=light.shadow.getFrustum();
 const sun={hides:(box:T.Box3)=>behindRoof(box,camera,slabs)};
 const read=()=>submitted(view)?sun:undefined;
 suns.set(camera,read);suns.set(view,read);

 const clip=new T.Matrix4(),previous=new T.Matrix4(),frustum=new T.Frustum();
 let cones:ReturnType<typeof lampCones>=[];
 function hides({min,max}:T.Box3){
  outer:for(const planes of cones){
   for(const {x,y,z,d} of planes){
    if(x*(x>0?max.x:min.x)+y*(y>0?max.y:min.y)+z*(z>0?max.z:min.z)>=d-.04)continue outer;
   }
   return true;
  }
  return false;
 }
 rooms.set(scene,lamp=>{
  lamp.updateMatrixWorld();
  if(lamp.parent||lamp.matrixWorld.elements[9]<1-1e-12)return;
  clip.multiplyMatrices(lamp.projectionMatrix,lamp.matrixWorldInverse);
  frustum.setFromProjectionMatrix(clip,lamp.coordinateSystem,lamp.reversedDepth);
  if(!submitted(frustum))return;
  if(!previous.equals(clip)){
   previous.copy(clip);
   cones=lampCones(faces,lamp.position.toArray(),lamp.near,frustum);
  }
  if(cones.length)return {camera:lamp,view:frustum,hides};
 });
}

// The directional light owns its frustum. The lamp shares the renderer's
// scratch frustum with the main, roof and mirror views: never cache its
// identity. Match all planes and scope it to this synchronous pass only.
export function shadowCover(view:View):Cover|undefined{
 const sun=suns.get(view);
 if(sun)return sun();
 if(!active||view===active.camera)return active;
 if(!(view instanceof T.Frustum)||view.planes.length!==6)return;
 for(let i=0;i<6;i++)if(!active.view.planes[i]!.equals(view.planes[i]!))return;
 return active;
}

export function renderLamp(render:T.WebGLRenderer,scene:T.Scene,camera:T.PerspectiveCamera){
 const previous=active;
 active=rooms.get(scene)?.(camera);
 try{render.render(scene,camera);}
 finally{active=previous;}
}
