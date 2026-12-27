import {Box3,DynamicDrawUsage,InstancedMesh,Object3D,Sphere,type BufferGeometry,Frustum,type FrustumArray,type Material,type Mesh} from "three";
import type {Plan} from "./path.ts";
import {windowCover} from "./window-cover.ts";

type Placement=Plan["items"][number];
type Sight={
 slots:ReadonlyMap<Placement,number>;
 readFrustum(view:Frustum|FrustumArray):Uint8Array|undefined;
};

// Keep each cloud's original sphere test and single-mesh projection.
// Wind in surface.ts displaces local X, before the authored rotation.
export function cloudBounds(mesh:Mesh,record?:Placement,sight?:Sight){
 if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
 const box=mesh.geometry.boundingBox!.clone().expandByScalar(.1);
 box.min.x-=2.1;box.max.x+=2.1;
 box.applyMatrix4(mesh.matrixWorld);
 const sphere=mesh.intersectsFrustum;
 // The worker knows only the plan's unscaled, yaw-only placements.
 const slot=record&&mesh.scale.x===1&&mesh.scale.y===1&&mesh.scale.z===1?sight?.slots.get(record):undefined;
 mesh.intersectsFrustum=view=>sphere.call(mesh,view)&&view.intersectsBox(box)&&
  (slot===undefined||!sight?.readFrustum(view)?.[slot])&&!windowCover(view)?.hides(box);
}

// Only the opaque, unshadowed backdrop uses this stream. Shadow casters
// can be drawn between projecting the eye and drawing its render list.
export function backdrop(name:string,geometry:BufferGeometry,material:Material,groups:Plan["items"][],sight?:Sight){
 const total=groups.reduce((sum,items)=>sum+items.length,0);
 const mesh=new InstancedMesh(geometry,material,total);
 mesh.name=name;mesh.renderOrder=4;
 mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false;
 if(!geometry.boundingBox)geometry.computeBoundingBox();
 const local=geometry.boundingBox!.clone().expandByScalar(.1);
 const pivot=new Object3D(),bounds=new Box3(),boxes:Box3[]=[];
 const slots=new Int32Array(sight?total:0);
 const patches=groups.map(items=>{
  const start=boxes.length,box=new Box3();
  for(const record of items){
   const [,x,y,z,yaw]=record;
   if(sight)slots[boxes.length]=sight.slots.get(record)??-1;
   pivot.position.set(x,y,z);pivot.rotation.y=yaw;pivot.updateMatrix();
   mesh.setMatrixAt(boxes.length,pivot.matrix);
   const item=local.clone().applyMatrix4(pivot.matrix);
   boxes.push(item);box.union(item);
  }
  bounds.union(box);
  return {start,end:boxes.length,box};
 });
 mesh.boundingBox=bounds;
 mesh.boundingSphere=bounds.getBoundingSphere(new Sphere());

 // Keep one hardware-instanced draw per prototype. Three uploads the
 // instance matrix just after intersectsFrustum, before onBeforeRender.
 const stream=mesh.instanceMatrix.setUsage(DynamicDrawUsage);
 const source=stream.array.slice(),packed=new Uint32Array(total),kept=new Uint8Array(total);
 for(let i=0;i<total;i++)packed[i]=i;
 // Cache only the geometry test. At any box corner, the change in signed
 // distance to a plane is bounded by |Δd| + maxCoord * sum(|Δnormal|).
 // Keep an extra 10 cm beyond this bound to absorb rounding. A box can
 // change its support corner when the normal turns; the bound covers all
 // corners, not just the one that was furthest from the original plane.
 const maxCoord=Math.max(bounds.min.length(),bounds.max.length());
 function shortlist(){
  const anchor=new Frustum(),inside=new Frustum(),outside=new Frustum();
  const items=new Int32Array(total);
  let count=-1;
  function nearby(view:Frustum){
   for(let i=0;i<6;i++){
    const a=anchor.planes[i]!,b=view.planes[i]!,u=a.normal,v=b.normal;
    const turn=Math.abs(u.x-v.x)+Math.abs(u.y-v.y)+Math.abs(u.z-v.z);
    if(!(Math.abs(a.constant-b.constant)+maxCoord*turn<=.4))return false;
   }
   return true;
  }
  function select(view:Frustum|FrustumArray){
   if(!(view instanceof Frustum)||view.intersectsBox!==Frustum.prototype.intersectsBox||!(maxCoord<1e7))return -1;
   // A cut or continuous fast turn takes the original single-pass path.
   // Build a shortlist only when the same neighbourhood is visited again.
   if(!nearby(view)){anchor.copy(view);count=-1;return -1;}
   if(count>=0)return count;
   inside.copy(anchor);outside.copy(anchor);
   for(let i=0;i<6;i++){
    inside.planes[i]!.constant-=.5;
    outside.planes[i]!.constant+=.5;
   }
   count=0;
   for(const {start,end,box} of patches){
    if(!outside.intersectsBox(box))continue;
    for(let i=start;i<end;i++){
     const b=boxes[i]!;
     // Negative IDs mark the fringe for the original test on every view.
     if(outside.intersectsBox(b))items[count++]=inside.intersectsBox(b)?i:~i;
    }
   }
   return count;
  }
  return {items,select};
 }
 // Let the main view and other passes alternate without evicting each
 // other. Always look up the current eye mask and current window cover.
 const masked=shortlist(),plain=shortlist();
 let pending=0,count=0,visible=false,dirty=false;
 function keep(i:number){
  visible=true;
  if(kept[i])return;
  kept[i]=1;
  if(packed[count]!==i){
   packed[count]=i;dirty=true;
   for(let j=0;j<16;j++)stream.array[count*16+j]=source[i*16+j]!;
  }
  count++;
 }
 mesh.intersectsFrustum=frustum=>{
  // A mirror can render recursively before the main camera has consumed
  // its list. Append to that list instead of replacing its matrices.
  const hidden=sight?.readFrustum(frustum),cover=windowCover(frustum);
  if(!pending)kept.fill(0);
  count=pending?mesh.count:0;visible=dirty=false;
  const set=hidden?masked:plain,n=set.select(frustum);
  if(n<0){
   for(const {start,end,box} of patches){
    if(!frustum.intersectsBox(box)||cover?.hides(box))continue;
    for(let i=start;i<end;i++){
     if(!hidden?.[slots[i]!]&&frustum.intersectsBox(boxes[i]!)&&!cover?.hides(boxes[i]!))keep(i);
    }
   }
  }else{
   for(let j=0;j<n;j++){
    const id=set.items[j]!,i=id>=0?id:~id;
    if(hidden?.[slots[i]!]||id<0&&!frustum.intersectsBox(boxes[i]!)||cover?.hides(boxes[i]!))continue;
    keep(i);
   }
  }
  if(!visible)return false;
  if(dirty){
   stream.clearUpdateRanges();
   stream.addUpdateRange(0,count*16);
   stream.needsUpdate=true;
  }
  mesh.count=count;pending++;
  return true;
 };
 mesh.onAfterRender=()=>{if(pending)pending--;};
 return mesh;
}
