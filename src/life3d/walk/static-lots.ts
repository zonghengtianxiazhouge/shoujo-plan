import * as T from "three";
import type {Plan} from "./path.ts";
import {drawStream} from "./draw-stream.ts";
import {shadowCover} from "./shadow-cover.ts";
import {windowCover} from "./window-cover.ts";

type Gate={visible:boolean};
type Row={gate:Gate;geometry:T.BufferGeometry;matrix:T.Matrix4;slot:number};
type Band={material:T.Material;mask:number;cast:boolean;receive:boolean;order:number;rows:Row[];dirty:boolean};
type Run={gate:Gate;start:number;end:number;bounds:T.Box3|undefined;shown:boolean};
type Sight={read:(cam:T.Camera)=>Uint8Array|undefined;slots:Map<Plan["items"][number],number>};

class DistanceGate{
 private band:Band;
 private open:boolean;
 constructor(band:Band,visible:boolean){this.band=band;this.open=visible;}
 get visible(){return this.open;}
 set visible(value:boolean){
  if(value===this.open)return;
  this.open=value;
  this.band.dirty=true;
 }
}

// Within a metre of the last full sweep, only circles crossing that
// disc can change state. The narrow list uses the same strict distance
// test on EVERY step; this is not an extra LOD or a delayed update.
export function distanceGates(chunks:readonly {mesh:Gate;x:number;z:number;max:number;slot?:number}[]){
 const crossing:typeof chunks[number][]=[];
 let anchorX=Infinity,anchorZ=Infinity,lastX=Infinity,lastZ=Infinity;
 let prior=0;
 return (x:number,z:number,slots=0)=>{
  if(x===lastX&&z===lastZ&&prior===slots)return false;
  lastX=x;lastZ=z;
  const sweep=prior!==slots||(x-anchorX)**2+(z-anchorZ)**2>=1;
  prior=slots;
  if(sweep){
   anchorX=x;anchorZ=z;
   crossing.length=0;
  }
  let changed=false;
  for(const b of sweep?chunks:crossing){
   const d=(b.x-x)**2+(b.z-z)**2;
   if(sweep&&Math.abs(Math.sqrt(d)-b.max)<=1.001)crossing.push(b);
   const visible=!((b.slot??0)&slots)&&d<b.max*b.max;
   if(b.mesh.visible!==visible){
    b.mesh.visible=visible;
    changed=true;
   }
  }
  return changed;
 };
}

// Keep the little emissive path lamps on their original model-view path:
// rounding a distant transform to a batch texel can change a lit MSAA sample.
export const streetLot=/^(roadPaint_|roadSheet_|wire_|climber$|reed$|herbBed$|rail$)/;
export const indoorLot=/^(classDesk|classChair|chairA|schoolLight|schoolClubs|schoolAgenda|schoolPrints|bookshelf\d+|bookBay\d+|bottle|cubbies|pleat|bulletin|shoeLockers|canteenTable)$/;

// Keep each original distance gate, including its centre for grouped
// placements. A roof camera, work light or reflection then selects its
// own instances *within* the active gates, not the main eye's subset.
function build(band:Band,sight?:Sight){
 const {material,mask,cast,receive,order,rows}=band;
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
 const parts=rows.map(({geometry:g,matrix,slot})=>{
  const id=mesh.addInstance(ids.get(g)!);
  mesh.setMatrixAt(id,matrix);
  if(!g.boundingBox)g.computeBoundingBox();
  // Wind on finish 4 and the pleats on finish 37 shift by <= .031 m
  // per axis. Expand in local space before applying the rotation.
  const bounds=g.boundingBox!.clone().expandByScalar(.05).applyMatrix4(matrix);
  return {bounds,id,slot,visible:true};
 });
 // Keep installation order and matrix IDs. A single gate can own ninety
 // desks: bound shorter contiguous runs, without merging distance tests.
 const runs:Run[]=[],open:Run[]=[],closed:Run[]=[];
 for(let start=0;start<rows.length;){
  const gate=rows[start]!.gate;
  let end=start+1;
  while(end<rows.length&&end-start<12&&rows[end]!.gate===gate)end++;
  const bounds=end-start>=4?new T.Box3():undefined;
  if(bounds)for(let i=start;i<end;i++)bounds.union(parts[i]!.bounds);
  runs.push({gate,start,end,bounds,shown:true});
  start=end;
 }
 rows.length=0; // The gates outlive installation; release source matrices.
 function gates(){
  // A near-depth child can change independently of its parent. The other
  // gates change only on a distance transition, not on every camera pass.
  if(!band.dirty&&order>=0)return;
  open.length=closed.length=0;
  for(const r of runs){
   if(r.gate.visible)open.push(r);
   else if(r.shown)closed.push(r);
  }
  band.dirty=false;
 }
 mesh.intersectsFrustum=view=>{
  gates();
  for(const r of open){
   if(r.bounds&&!view.intersectsBox(r.bounds))continue;
   for(let i=r.start;i<r.end;i++)if(view.intersectsBox(parts[i]!.bounds))return true;
  }
  return false;
 };
 const clip=new T.Matrix4(),frustum=new T.Frustum(),corner=new T.Vector3();
 function inside({min,max}:T.Box3){
  // Test the opposite corner to Frustum.intersectsBox for each plane.
  for(const plane of frustum.planes){
   const n=plane.normal;
   corner.set(n.x>0?min.x:max.x,n.y>0?min.y:max.y,n.z>0?min.z:max.z);
   if(plane.distanceToPoint(corner)<0)return false;
  }
  return true;
 }
 function hide(r:Run,mark:(id:number,show:boolean)=>void){
  if(!r.shown)return;
  for(let i=r.start;i<r.end;i++){
   const p=parts[i]!;
   if(p.visible)mark(p.id,p.visible=false);
  }
  r.shown=false;
 }
 drawStream(mesh,(camera,mark)=>{
  const array=camera instanceof T.ArrayCamera;
  if(!array){
   clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
   frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
  }
  const hidden=sight?.read(camera),cover=shadowCover(camera)??windowCover(camera);
  // A nested view may supersede the render-list query. Change the actual
  // commands only here, including retiring the last visible closed runs.
  gates();
  for(const r of closed)hide(r,mark);
  closed.length=0;
  for(const r of open){
   let full=false;
   // The eye already has cheap per-slot sight bits. A single roof panel
   // or lamp cone covering the union also covers every member of a run.
   if(r.bounds&&!array&&!hidden){
    if(!frustum.intersectsBox(r.bounds)||cover?.hides(r.bounds)){hide(r,mark);continue;}
    full=inside(r.bounds);
   }
   r.shown=false;
   for(let i=r.start;i<r.end;i++){
    const p=parts[i]!;
    const visible=!hidden?.[p.slot]&&(array||(full||frustum.intersectsBox(p.bounds))&&!cover?.hides(p.bounds));
    if(visible)r.shown=true;
    if(visible!==p.visible)mark(p.id,p.visible=visible);
   }
  }
 });
 return mesh;
}

export function staticLots(sight?:Sight){
 const bands=new Map<string,Band>();
 function band(source:T.Mesh,material:T.Material){
  const mask=source.layers.mask,cast=source.castShadow,receive=source.receiveShadow,order=source.renderOrder;
  const key=[material.id,mask,cast,receive,order].join(":");
  if(!bands.has(key))bands.set(key,{material,mask,cast,receive,order,rows:[],dirty:true});
  return bands.get(key)!;
 }
 function collect(mesh:T.Mesh,items:Plan["items"]=[]):Gate|undefined{
  // Only fixed, opaque placements with no interchangeable geometry.
  const street=streetLot.test(mesh.name);
  const room=mesh instanceof T.InstancedMesh&&indoorLot.test(mesh.name);
  if(!(street||room)||mesh.matrixWorldAutoUpdate||!mesh.receiveShadow||!mesh.geometry.index||
     Array.isArray(mesh.material)||mesh.material.transparent||mesh.renderOrder)return;
  const child=mesh.children[0];
  if(child&&(!room||mesh.children.length!==1||!(child instanceof T.InstancedMesh)||
     child.geometry!==mesh.geometry||child.renderOrder!==-1||Array.isArray(child.material)||child.material.colorWrite))return;
  const group=band(mesh,mesh.material),rows=group.rows,geometry=mesh.geometry;
  const gate=new DistanceGate(group,mesh.visible);
  // nearCover still owns each group's 8 m trigger. Preserve the parent
  // gate as well: a depth-only copy must never survive its colour pass.
  const mask=child instanceof T.InstancedMesh&&!Array.isArray(child.material)?{
   rows:band(child,child.material).rows,gate:{get visible(){return gate.visible&&child.visible;}},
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
