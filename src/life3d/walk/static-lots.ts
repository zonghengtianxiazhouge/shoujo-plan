import * as T from "three";
import type {Plan} from "./path.ts";

type Gate={visible:boolean};
type Row={gate:Gate;geometry:T.BufferGeometry;matrix:T.Matrix4;slot:number};
type Band={material:T.Material;mask:number;cast:boolean;receive:boolean;order:number;rows:Row[]};
type Sight={read:(cam:T.Camera)=>Uint8Array|undefined;slots:Map<Plan["items"][number],number>};
// Keep the little emissive path lamps on their original model-view path:
// rounding a distant transform to a batch texel can change a lit MSAA sample.
export const streetLot=/^(roadPaint_|roadSheet_|wire_|climber$|reed$|herbBed$|rail$)/;
export const indoorLot=/^(classDesk|classChair|chairA|schoolLight|schoolClubs|schoolAgenda|schoolPrints|bookshelf\d+|bookBay\d+|bottle|cubbies|pleat|bulletin|shoeLockers|canteenTable)$/;

// Keep each original distance gate, including its centre for grouped
// placements. A roof camera, work light or reflection then selects its
// own instances *within* the active gates, not the main eye's subset.
function build({material,mask,cast,receive,order,rows}:Band,sight?:Sight){
 const ids=new Map<T.BufferGeometry,number>();
 let vertices=0,indices=0;
 for(const {geometry:g} of rows)if(!ids.has(g)){
  ids.set(g,0);vertices+=g.getAttribute("position").count;indices+=g.index!.count;
 }
 const mesh=new T.BatchedMesh(rows.length,vertices,indices,material);
 mesh.name=order<0?"nearFittings":cast?(mask&4?"townFittings":"bankPlants"):mask&2?"streetSurface":"overheadWires";
 mesh.castShadow=cast;mesh.receiveShadow=receive;mesh.layers.mask=mask;mesh.renderOrder=order;
 mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
 mesh.sortObjects=mesh.perObjectFrustumCulled=false;
 for(const g of ids.keys())ids.set(g,mesh.addGeometry(g));
 const parts=rows.map(({gate,geometry:g,matrix,slot})=>{
  const id=mesh.addInstance(ids.get(g)!);
  mesh.setMatrixAt(id,matrix);
  if(!g.boundingBox)g.computeBoundingBox();
  // Wind on finish 4 and the pleats on finish 37 shift by <= .031 m
  // per axis. Expand in local space before applying the rotation.
  const bounds=g.boundingBox!.clone().expandByScalar(.05).applyMatrix4(matrix);
  return {gate,bounds,id,slot,visible:true};
 });
 mesh.intersectsFrustum=view=>parts.some(p=>p.gate.visible&&view.intersectsBox(p.bounds));
 const clip=new T.Matrix4(),frustum=new T.Frustum();
 function select(camera:T.Camera){
  const array=camera instanceof T.ArrayCamera;
  if(!array){
   clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
  }
  const hidden=sight?.read(camera);
  for(const p of parts){
   const visible=p.gate.visible&&!hidden?.[p.slot]&&(array||frustum.intersectsBox(p.bounds));
   if(visible!==p.visible)mesh.setVisibleAt(p.id,p.visible=visible);
  }
 }
 const view=mesh.onBeforeRender,shadow=mesh.onBeforeShadow;
 mesh.onBeforeRender=function(...args){select(args[2]);view.apply(this,args);};
 mesh.onBeforeShadow=function(...args){select(args[3]);shadow.apply(this,args);};
 return mesh;
}

export function staticLots(sight?:Sight){
 const bands=new Map<string,Band>();
 function band(source:T.Mesh,material:T.Material){
  const mask=source.layers.mask,cast=source.castShadow,receive=source.receiveShadow,order=source.renderOrder;
  const key=[material.id,mask,cast,receive,order].join(":");
  if(!bands.has(key))bands.set(key,{material,mask,cast,receive,order,rows:[]});
  return bands.get(key)!.rows;
 }
 function collect(mesh:T.Mesh,items:Plan["items"]=[]){
  // Only fixed, opaque placements with no interchangeable geometry.
  const street=streetLot.test(mesh.name);
  const room=mesh instanceof T.InstancedMesh&&indoorLot.test(mesh.name);
  if(!(street||room)||mesh.matrixWorldAutoUpdate||!mesh.receiveShadow||!mesh.geometry.index||
     Array.isArray(mesh.material)||mesh.material.transparent||mesh.renderOrder)return;
  const child=mesh.children[0];
  if(child&&(!room||mesh.children.length!==1||!(child instanceof T.InstancedMesh)||
     child.geometry!==mesh.geometry||child.renderOrder!==-1||Array.isArray(child.material)||child.material.colorWrite))return;
  const gate={visible:mesh.visible},geometry=mesh.geometry;
  const rows=band(mesh,mesh.material);
  // nearCover still owns each group's 8 m trigger. Preserve the parent
  // gate as well: a depth-only copy must never survive its colour pass.
  const mask=child instanceof T.InstancedMesh&&!Array.isArray(child.material)?{
   rows:band(child,child.material),gate:{get visible(){return gate.visible&&child.visible;}},
  }:undefined;
  if(mesh instanceof T.InstancedMesh){
   for(let i=0;i<mesh.count;i++){
    const matrix=new T.Matrix4();
    mesh.getMatrixAt(i,matrix);matrix.premultiply(mesh.matrixWorld);
    const slot=sight?.slots.get(items[i]!)??-1;
    rows.push({gate,geometry,matrix,slot});
    mask?.rows.push({gate:mask.gate,geometry,matrix,slot});
   }
  }else rows.push({gate,geometry,matrix:mesh.matrixWorld,slot:sight?.slots.get(items[0]!)??-1});
  return gate;
 }
 function install(scene:T.Scene){
  for(const band of bands.values())scene.add(build(band,sight));
  bands.clear();
 }
 return {collect,install};
}
