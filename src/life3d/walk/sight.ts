import {ArrayCamera,Box3,Frustum,Matrix4,Vector3,type BufferGeometry,type Camera,type FrustumArray,type PerspectiveCamera} from 'three';
import {margin,maxEye,reachSlack,type Panel,type Point3,type SightMap,type SightReply} from './sight-cones.ts';
import type {Plan} from './path.ts';
import {streetLot,indoorLot} from './static-lots.ts';

type Placement={record:Plan['items'][number];near:number;max?:number};
type GeometryMap=ReadonlyMap<string,BufferGeometry>;

// Only two actual triangles covering an axis-aligned rectangle in the source
// model can form a panel. Never infer a solid surface from a box, collision
// map or outline: the windows and open doorways really are holes.
const opaque=new Set([0,1,2,3,5,6,9,11,12,13,14,15,35,36]);
export function solidPanels(g:BufferGeometry){
 const p=g.getAttribute('position'),tag=g.getAttribute('_surface'),index=g.index;
 const panels:Panel[]=[];
 if(!index||!p||!tag||Object.keys(g.morphAttributes).length)return panels;
 const a=new Vector3(),b=new Vector3(),c=new Vector3(),d=new Vector3();
 const axis=(v:Vector3)=>Number(v.x!==0)+Number(v.y!==0)+Number(v.z!==0)===1;
 for(let i=0;i+5<index.count;i+=3){
  const ia=index.getX(i),ib=index.getX(i+1),ic=index.getX(i+2),id=index.getX(i+5);
  if(index.getX(i+3)!==ia||index.getX(i+4)!==ic)continue;
  a.fromBufferAttribute(p,ia);b.fromBufferAttribute(p,ib).sub(a);d.fromBufferAttribute(p,id).sub(a);
  const w=b.length()*.5,h=d.length()*.5;
  if(w*h<.5||Math.min(w,h)<.125||!axis(b)||!axis(d)||b.dot(d)!==0)continue;
  c.fromBufferAttribute(p,ic);
  if(!c.clone().sub(a).equals(b.clone().add(d)))continue;
  if(![ia,ib,ic,id].every(j=>opaque.has(tag.getX(j))))continue;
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
function bounds(g:BufferGeometry,name:string){
 const tag=g.getAttribute('_surface');
 if(!tag||Object.keys(g.morphAttributes).length)return;
 const hill=name.startsWith('hillTree'),cloud=name.startsWith('cloud');
 for(let i=0;i<tag.count;i++){
  const t=tag.getX(i);
  if(hill||cloud){
   if(t!==(hill?73:0))return;
  }else if(!(opaque.has(t)||t===4||t===23||t===24||t===7||t===8||t===10||t===37))return;
 }
 if(!g.boundingBox)g.computeBoundingBox();
 const box=g.boundingBox!.clone().expandByScalar((hill||cloud) ? .1 : .06);
 // surface.ts moves cloud vertices along local X before placement yaw.
 if(cloud){box.min.x-=2.1;box.max.x+=2.1;}
 return box;
}

export function makeSightMap(plan:Plan,shapes:GeometryMap,groups:readonly Placement[][]){
 const cache=new Map<string,Panel[]>(),blocks:SightMap['blocks']=[];
 for(const [name,x,y,z,yaw] of plan.items){
  // These are the opaque shells, never the sliding panels or glass.
  if(!/^(house\w+|schoolWing|room|bookstore|cafe|station|supermarket|convenience|studio|cinema|flower|tea)$/.test(name))continue;
  if(!cache.has(name))cache.set(name,solidPanels(shapes.get(name)!));
  const panels=cache.get(name)!;
  if(panels.length)blocks.push({x,y,z,yaw,panels});
 }
 const boxes=new Float32Array(groups.reduce((s,g)=>s+g.length,0)*6);
 const ranges=new Float32Array(boxes.length/2);
 const volumes=new Map<string,Box3|undefined>();
 const center=new Vector3(),half=new Vector3();
 let i=0;
 for(const group of groups)for(const {record:[name,x,y,z,yaw],near,max} of group){
  if(!volumes.has(name)){
   let b=bounds(shapes.get(name)!,name);
   if(near&&b){
    const mid=bounds(shapes.get('mid_'+name)!,name);
    b=mid?b.union(mid):undefined;
   }
   volumes.set(name,b);
  }
  const box=volumes.get(name);
  if(box){
   const c=Math.cos(yaw),s=Math.sin(yaw);
   ranges[i/2]=x;ranges[i/2+1]=z;
   ranges[i/2+2]=max===undefined?Infinity:(max+reachSlack)**2;
   box.getCenter(center);box.getSize(half).multiplyScalar(.5);
   boxes[i]=x+c*center.x+s*center.z;
   boxes[i+1]=y+center.y;
   boxes[i+2]=z-s*center.x+c*center.z;
   boxes[i+3]=Math.abs(c)*half.x+Math.abs(s)*half.z;
   boxes[i+4]=half.y;
   boxes[i+5]=Math.abs(s)*half.x+Math.abs(c)*half.z;
  }
  i+=6;
 }
 return {blocks,boxes,ranges};
}

export function sightCache(plan:Plan,shapes:GeometryMap,groups:readonly Placement[][]){
 if(typeof Worker==='undefined'||location.protocol!=='shoujo:')return;
 let worker:Worker|undefined,result:SightReply|undefined,pending=false;
 let camera:Camera|undefined,mask:Uint8Array|undefined;
 const clip=new Matrix4(),frustum=new Frustum();
 const lots=plan.items.filter(([name])=>indoorLot.test(name)||streetLot.test(name)).map(record=>({record,near:0}));
 const offset=groups.reduce((n,g)=>n+g.length,0);
 const slots=new Map(lots.map(({record},i)=>[record,offset+i]));
 const glazing=plan.items.filter(([name])=>name.startsWith('Glass')).map(record=>({record,near:0}));
 const backdrop=plan.items.filter(([name])=>name.startsWith('hillTree')||name.startsWith('cloud')).map(record=>({record,near:0}));
 const windowStart=offset+lots.length,windowEnd=windowStart+glazing.length;
 backdrop.forEach(({record},i)=>slots.set(record,windowEnd+i));
 function dispose(){
  worker?.terminate();worker=undefined;result=mask=camera=undefined;
 }
 try{
  const {blocks,boxes,ranges}=makeSightMap(plan,shapes,[...groups,lots,glazing,backdrop]);
  if(!blocks.length)return;
  const size=boxes.length/6;
  worker=new Worker('./town-worker.js');
  worker.onerror=event=>{event.preventDefault();dispose();};
  worker.onmessageerror=dispose;
  worker.onmessage=({data}:MessageEvent<SightReply>)=>{
   if(data.hidden.length!==size){dispose();return;}
   result=data;pending=false;
  };
  worker.postMessage({blocks,boxes,ranges},[boxes.buffer,ranges.buffer]);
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
   const [a,b,c]=result.eye,dist=(p.x-a)**2+(p.y-b)**2+(p.z-c)**2;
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
   worker.postMessage({eye});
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
 return {view,read,readFrustum,slots,windows:(cam:Camera)=>read(cam)?.subarray(windowStart,windowEnd),dispose};
}
