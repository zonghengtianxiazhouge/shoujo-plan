import {BufferAttribute,Matrix4,Vector3,type BatchedMesh,type Plane,type Sphere} from 'three';

type Placement={id:number;level:number;bounds:Sphere};
type Profile={level:number;normal:Vector3;axis:Vector3;offset:number;next:number;end:number;high:number};

// A rotated crown can be wholly outside the oblique near plane even
// though its sphere reaches into the room. Survey only dense, ambiguous
// instances, in small slices of real mirror draws. While incomplete draw
// normally. Grove placements are rigid; each LOD has its own vertices.
export function windowProfiles(mesh:BatchedMesh){
 const position=mesh.geometry.getAttribute('position'),finish=mesh.geometry.getAttribute('_surface');
 if(!(position instanceof BufferAttribute&&finish instanceof BufferAttribute)||
    !(position.array instanceof Float32Array&&finish.array instanceof Float32Array)||
    position.itemSize!==3||finish.itemSize!==1||position.count!==finish.count)return;
 const xyz=position.array,tags=finish.array;
 const surveyed=new WeakMap<Sphere,Profile>(),matrix=new Matrix4();
 let range:ReturnType<BatchedMesh['getGeometryRangeAt']>|undefined;
 let budget=0,slice=64;
 let idle:number|undefined;
 function scan(record:Profile,limit:number){
  const stop=Math.min(record.end,record.next+limit),{x,y,z}=record.axis;
  const count=stop-record.next;
  // Only the coats certified by grove.ts: 29/32 move up to .317 m,
  // the rest under .02 m. Include room for float transforms.
  let high=record.high;
  for(let i=record.next;i<stop;i++){
   const tag=tags[i],guard=tag===29||tag===32 ? .4 : .1;
   const h=x*xyz[3*i]!+y*xyz[3*i+1]!+z*xyz[3*i+2]!;
   high=Math.max(high,h+guard);
  }
  record.high=high;record.next=stop;
  return count;
 }
 // A paused camera may refresh at only 5 Hz. Finish the survey in
 // available idle time rather than charging the next 40 walking frames.
 // Just one pending strip per batch; no polling when the browser is busy.
 function spare(record:Profile){
  if(idle!==undefined||typeof requestIdleCallback==="undefined")return;
  idle=requestIdleCallback(deadline=>{
   idle=undefined;
   const until=performance.now()+1;
   while(record.next<record.end&&deadline.timeRemaining()>2&&performance.now()<until)scan(record,4096);
  });
 }
 mesh.addEventListener("dispose",()=>{
  if(idle!==undefined)cancelIdleCallback(idle);
  idle=undefined;
 });
 function outside({id,level,bounds}:Placement,near:Plane){
  const {center,radius}=bounds,distance=near.distanceToPoint(center);
  if(distance>=-radius*.5)return false;
  let record=surveyed.get(bounds);
  if(!record||record.level!==level||record.normal.distanceToSquared(near.normal)>.01){
   if(!budget)return false;
   range=mesh.getGeometryRangeAt(level,range);
   if(range.vertexCount<4096)return false;
   const e=mesh.getMatrixAt(id,matrix).elements,{x,y,z}=near.normal;
   const axis=new Vector3(e[0]*x+e[1]*y+e[2]*z,e[4]*x+e[5]*y+e[6]*z,e[8]*x+e[9]*y+e[10]*z);
   const offset=(e[12]-center.x)*x+(e[13]-center.y)*y+(e[14]-center.z)*z;
   record={level,normal:near.normal.clone(),axis,offset,
    next:range.vertexStart,end:range.vertexStart+range.vertexCount,high:-Infinity};
   surveyed.set(bounds,record);
  }
  if(record.next<record.end){
   budget-=scan(record,budget);
   if(record.next<record.end){spare(record);return false;}
  }
  // Measure from the sphere centre. For every vertex the support can
  // grow by at most radius * |new normal - old normal|. Always apply
  // this frame's actual plane offset, including the reflector's bias.
  return distance+record.offset+record.high+radius*near.normal.distanceTo(record.normal)<0;
 }
 // Keep even the first (unoptimised) loop short on entry to a new shot.
 function begin(){
  if(!budget)slice=Math.min(2048,slice*2);
  budget=slice;
 }
 return {begin,outside};
}
