import {ArrayCamera,BufferAttribute,Frustum,InstancedMesh,Matrix4,Mesh,Vector3,type BufferGeometry,type Camera,type FrustumArray,type PerspectiveCamera} from 'three';
import {margin,maxEye,reachSlack,type Panel,type Point3,type SightMap,type SightReply} from './sight-cones.ts';
import type {Plan} from './path.ts';
import {commuteSlot} from './commute-layout.ts';

type Placement={record:Plan['items'][number];near:number;max?:number};
type GeometryMap=ReadonlyMap<string,BufferGeometry>;

// Only two actual triangles covering an axis-aligned rectangle in the source
// model can form a panel. Never infer a solid surface from a box, collision
// map or outline: the windows and open doorways really are holes.
const opaque=new Set([0,1,2,3,5,6,9,11,12,13,14,15,35,36]);
const shell=/^(house\w+|schoolWing|room|bookstore|cafe|station|supermarket|convenience|studio|cinema|flower|tea)$/;
export function solidPanels(g:BufferGeometry){
 const p=g.getAttribute('position'),tag=g.getAttribute('_surface'),index=g.index;
 const panels:Panel[]=[];
 if(!index||!p||!tag||Object.keys(g.morphAttributes).length)return panels;
 const a=new Vector3(),b=new Vector3(),c=new Vector3(),d=new Vector3();
 const diagonal=new Vector3(),across=new Vector3();
 const axis=(v:Vector3)=>Number(v.x!==0)+Number(v.y!==0)+Number(v.z!==0)===1;
 for(let i=0;i+5<index.count;i+=3){
  const ia=index.getX(i),ib=index.getX(i+1),ic=index.getX(i+2),id=index.getX(i+5);
  if(index.getX(i+3)!==ia||index.getX(i+4)!==ic)continue;
  a.fromBufferAttribute(p,ia);b.fromBufferAttribute(p,ib).sub(a);d.fromBufferAttribute(p,id).sub(a);
  const w=b.length()*.5,h=d.length()*.5;
  if(w*h<.5||Math.min(w,h)<.125||!axis(b)||!axis(d)||b.dot(d)!==0)continue;
  c.fromBufferAttribute(p,ic);
  if(!diagonal.subVectors(c,a).equals(across.addVectors(b,d)))continue;
  if(!opaque.has(tag.getX(ia))||!opaque.has(tag.getX(ib))||!opaque.has(tag.getX(ic))||!opaque.has(tag.getX(id)))continue;
  const u=b.normalize(),v=d.normalize();
  // Inset each edge to absorb subpixel rasterisation and the float32 world
  // transform. Positions and axes here are in the building's local space.
  panels.push({center:a.lerp(c,.5).toArray(),u:u.toArray(),v:v.toArray(),
   normal:u.cross(v).toArray(),w:w-.04,h:h-.04});
  i+=3;
 }
 return panels;
}

// Include both LODs, all wind excursion and transform error in every box.
// The dense table keeps the once-per-vertex check cheap. Fractional or
// unknown tags have no entry and cannot supply a culling certificate.
const bounded=new Uint8Array(38);
for(const finish of [...opaque,4,7,8,10,23,24,37])bounded[finish]=1;
function bounds(g:BufferGeometry,name:string){
 const tag=g.getAttribute('_surface');
 if(!tag||Object.keys(g.morphAttributes).length)return;
 const hill=name.startsWith('hillTree'),cloud=name.startsWith('cloud');
 // A rigid pane never gets the wind offsets in surface.ts. Keep a
 // centimetre for float transforms in addition to the panel edge inset.
 let fixedPane=name.startsWith('Glass')&&tag.count===g.getAttribute('position')?.count;
 // Scan ordinary packed town finishes directly. Interleaved attributes,
 // converted values and special surfaces still need the full test.
 if(!hill&&!cloud&&!fixedPane&&tag instanceof BufferAttribute&&tag.array instanceof Float32Array&&tag.itemSize===1&&!tag.normalized){
  const array=tag.array;
  for(let i=0;i<array.length;i++)if(!bounded[array[i]!])return;
 }else for(let i=0;i<tag.count;i++){
  const t=tag.getX(i);
  if(t!==0)fixedPane=false;
  if(hill||cloud){
   if(t!==(hill?73:0))return;
  }else if(!bounded[t])return;
 }
 if(!g.boundingBox)g.computeBoundingBox();
 const box=g.boundingBox!.clone().expandByScalar(fixedPane ? .01 : hill||cloud ? .1 : .06);
 // surface.ts moves cloud vertices along local X before placement yaw.
 if(cloud){box.min.x-=2.1;box.max.x+=2.1;}
 return box;
}

// The batch transform is translation + yaw, so one horizontal radius per
// prototype works at every placement. Measure both LODs about the *same*
// centre as the union box, not about their individual origins.
function radialExtentSq(g:BufferGeometry,center:Vector3){
 const p=g.getAttribute('position'),tags=g.getAttribute('_surface');
 if(!(p instanceof BufferAttribute&&p.array instanceof Float32Array)||p.normalized||
    p.itemSize!==3||!p.count||tags?.itemSize!==1||p.count!==tags.count)return NaN;
 const xyz=p.array;
 let r2=0;
 for(let i=0;i<xyz.length;i+=3){
  const x=xyz[i]!-center.x,z=xyz[i+2]!-center.z;
  r2=Math.max(r2,x*x+z*z);
 }
 return r2;
}

type Volume={center:Vector3;half:Vector3;radius:number};
export function makeSightMap(plan:Plan,shapes:GeometryMap,groups:readonly Placement[][],batchSlots?:number){
 const cache=new Map<string,Panel[]>(),blocks:SightMap['blocks']=[];
 for(const [name,x,y,z,yaw] of plan.items){
  // These are the opaque shells, never the sliding panels or glass.
  // The optional street fronts have different openings. The worker can
  // outlive a quality change, so never use the old walls to hide scenery.
  if(!shell.test(name)||commuteSlot(name,x,z))continue;
  if(!cache.has(name))cache.set(name,solidPanels(shapes.get(name)!));
  const panels=cache.get(name)!;
  if(panels.length)blocks.push({x,y,z,yaw,panels});
 }
 const boxes=new Float32Array(groups.reduce((s,g)=>s+g.length,0)*6);
 const ranges=new Float32Array(boxes.length/2);
 const radii=new Float32Array(batchSlots??boxes.length/6);
 const single=new Map<string,Volume|undefined>(),lod=new Map<string,Volume|undefined>();
 let i=0;
 for(const group of groups)for(const {record:[name,x,y,z,yaw],near,max} of group){
  const volumes=near?lod:single;
  if(!volumes.has(name)){
   const fine=shapes.get(name)!,mid=near?shapes.get('mid_'+name):undefined;
   let b=bounds(fine,name);
   if(b&&near){
    const other=mid&&bounds(mid,name);
    b=other?b.union(other):undefined;
   }
   if(!b)volumes.set(name,undefined);
   else{
    const center=b.getCenter(new Vector3()),half=b.getSize(new Vector3()).multiplyScalar(.5);
    let radius=0;
    if(i/6<radii.length&&!/^(cloud|hillTree|Glass)/.test(name)){
     const r2=Math.max(radialExtentSq(fine,center),mid?radialExtentSq(mid,center):0);
     // Largest allowed XZ wind is < .036 m (finish 37); keep the same
     // .06 m allowance as the box for wind plus float transforms.
     if(Number.isFinite(r2))radius=Math.sqrt(r2)+.06;
    }
    volumes.set(name,{center,half,radius});
   }
  }
  const box=volumes.get(name);
  if(box){
   const c=Math.cos(yaw),s=Math.sin(yaw);
   ranges[i/2]=x;ranges[i/2+1]=z;
   ranges[i/2+2]=max===undefined?Infinity:(max+reachSlack)**2;
   if(i/6<radii.length)radii[i/6]=box.radius;
   const {center,half}=box;
   boxes[i]=x+c*center.x+s*center.z;
   boxes[i+1]=y+center.y;
   boxes[i+2]=z-s*center.x+c*center.z;
   boxes[i+3]=Math.abs(c)*half.x+Math.abs(s)*half.z;
   boxes[i+4]=half.y;
   boxes[i+5]=Math.abs(s)*half.x+Math.abs(c)*half.z;
  }
  i+=6;
 }
 return {blocks,boxes,ranges,radii};
}

function gap([a,b,c]:Point3,x:number,y:number,z:number){
 return (x-a)**2+(y-b)**2+(z-c)**2;
}

export function sightCache(plan:Plan,shapes:GeometryMap,groups:readonly Placement[][],rest=plan.items){
 if(typeof Worker==='undefined'||location.protocol!=='shoujo:')return;
 let worker:Worker|undefined,result:SightReply|undefined,pending=false;
 let camera:Camera|undefined,mask:Uint8Array|undefined;
 // Keep two interrupted shots, not the trail of every small walking step.
 // A certificate describes a ball of eye positions, never a saved frame.
 const cuts:SightReply[]=[];
 const clip=new Matrix4(),frustum=new Frustum();
 // The street batches have their own slots already. Register every other
 // fixed placement together, including groups too small to justify batching.
 // Never cull the very shells certifying the view; ribbons and moving signs
 // have independent draw ranges or interchangeable geometry.
 const lots:Placement[]=[],glazing:Placement[]=[],backdrop:Placement[]=[];
 for(const record of rest){
  const name=record[0];
  if(name.startsWith('Glass'))glazing.push({record,near:0});
  else if(name.startsWith('hillTree')||name.startsWith('cloud'))backdrop.push({record,near:0});
  else if(!shell.test(name)&&!/^(hill|linen|roadBank|roadQuay|railNoteApproach|riverWater)/.test(name))
   lots.push({record,near:0});
 }
 const offset=groups.reduce((n,g)=>n+g.length,0);
 const slots=new Map(lots.map(({record},i)=>[record,offset+i]));
 const windowStart=offset+lots.length,windowEnd=windowStart+glazing.length;
 backdrop.forEach(({record},i)=>slots.set(record,windowEnd+i));
 function dispose(){
  worker?.terminate();worker=undefined;result=mask=camera=undefined;cuts.length=0;
 }
 try{
  const {blocks,boxes,ranges,radii}=makeSightMap(plan,shapes,[...groups,lots,glazing,backdrop],offset);
  if(!blocks.length)return;
  const size=boxes.length/6;
  worker=new Worker('./town-worker.js');
  worker.onerror=event=>{event.preventDefault();dispose();};
  worker.onmessageerror=dispose;
  worker.onmessage=({data}:MessageEvent<SightReply>)=>{
   if(data.hidden.length!==size){dispose();return;}
   if(result&&gap(result.eye,...data.eye)>margin**2){
    cuts.unshift(result);
    if(cuts.length>2)cuts.pop();
   }
   result=data;pending=false;
  };
  worker.postMessage({blocks,boxes,ranges,radii},[boxes.buffer,ranges.buffer,radii.buffer]);
 }catch{dispose();return;}
 function view(cam:PerspectiveCamera,x:number,z:number){
  mask=undefined;camera=cam;
  const p=cam.position;
  // All blockers are within 80 m of the certificate centre. Even including
  // the eye allowance and LOD hysteresis this stays inside the 121 m full
  // house range. At an unusual near plane or a camera cut, just draw.
  if(!worker||cam.parent||cam instanceof ArrayCamera||!cam.layers.isEnabled(0)||(p.x-x)**2+(p.z-z)**2>maxEye**2)return;
  const projection=cam.projectionMatrix.elements;
  if(cam.near*Math.hypot(1,1/projection[0],1/projection[5])>=.45||cam.view?.enabled||cam.filmOffset!==0)return;
  if(result){
   let dist=gap(result.eye,p.x,p.y,p.z);
   if(dist>margin**2)for(let i=0;i<cuts.length;i++){
    const previous=cuts[i]!,d=gap(previous.eye,p.x,p.y,p.z);
    if(d>margin**2)continue;
    // Swap the whole reply, including its live-object cones. A different
    // request can still be in flight; only its own answer clears pending.
    cuts.splice(i,1);cuts.unshift(result);
    result=previous;dist=d;
    break;
   }
   if(dist<=margin**2){
    if(cam.matrixWorldAutoUpdate)cam.updateWorldMatrix(false,false);
    clip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip,cam.coordinateSystem,cam.reversedDepth);
    mask=result.hidden;
   }
   if(dist<(.55*margin)**2)return;
  }
  if(!pending){
   pending=true;
   const eye:Point3=p.toArray();
   worker.postMessage({eye,moving:true});
  }
 }
 // Never hide an offscreen shadow caster or the view through a mirror.
 function read(cam:Camera){return cam===camera?mask:undefined;}
 function readFrustum(view:Frustum|FrustumArray){
  // Three reuses the same Frustum object between camera passes.
  if(!mask||!(view instanceof Frustum)||view.planes.length!==6)return;
  for(let i=0;i<6;i++)if(!frustum.planes[i]!.equals(view.planes[i]!))return;
  return mask;
 }
 function moving(view:Frustum|FrustumArray){
  return result&&result.hidden===readFrustum(view)?result.walls:undefined;
 }
 return {view,read,readFrustum,moving,slots,windows:(cam:Camera)=>read(cam)?.subarray(windowStart,windowEnd),dispose};
}

// Only the district's unbatched, immutable placements with the town
// architecture shader. Keep their transforms, order and original frustum
// tests. The entire group must be hidden, including any outlying instance.
export function watchFixed(mesh:Mesh,records:Plan["items"],sight:ReturnType<typeof sightCache>){
 if(!sight||mesh.matrixAutoUpdate||mesh.matrixWorldAutoUpdate||!mesh.frustumCulled||
    records.length!==(mesh instanceof InstancedMesh?mesh.count:1))return;
 const ids=records.map(record=>sight.slots.get(record)??-1);
 if(ids.includes(-1))return;
 const {geometry}=mesh,world=mesh.matrixWorld.clone();
 const transforms=mesh instanceof InstancedMesh?mesh.instanceMatrix:undefined;
 const version=transforms?.version;
 const {readFrustum}=sight;
 function guard(part:Mesh){
  const original=part.intersectsFrustum;
  part.intersectsFrustum=view=>{
   if(!original.call(part,view))return false;
   const hidden=readFrustum(view);
   if(!hidden||part.geometry!==geometry||!part.matrixWorld.equals(world))return true;
   if(mesh instanceof InstancedMesh&&(mesh.count!==ids.length||mesh.instanceMatrix!==transforms||
      mesh.instanceMatrix.version!==version))return true;
   for(const id of ids)if(!hidden[id])return true;
   return false;
  };
 }
 guard(mesh);
 // Three still visits the children of a frustum-rejected mesh.
 for(const child of mesh.children)if(child instanceof Mesh&&child.geometry===geometry&&child.renderOrder===-1)guard(child);
}
