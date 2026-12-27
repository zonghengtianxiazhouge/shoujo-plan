import type {Box3} from "three";

// A certificate for a *ball* of camera positions, not the previous frame's
// depth buffer. The direction of the view need not stay fixed. Only original
// opaque triangles can certify an occluder. A miss means "draw as usual".
export type Point3=[number,number,number];
export type Panel={center:Point3;u:Point3;v:Point3;normal:Point3;w:number;h:number};
export type Block={x:number;y:number;z:number;yaw:number;panels:Panel[]};
// Optional triples of (placement x, z, squared reach); never use the mesh
// centre for a distance decision made relative to the authored anchor.
// Radii cover only the fixed batch prefix. Zero or absent means box only.
export type SightMap={blocks:Block[];boxes:Float32Array;ranges?:Float32Array;radii?:Float32Array};
export type SightTask={eye:Point3;moving?:boolean};
export type SightReply=SightTask&{hidden:Uint8Array;walls?:Float64Array};
export const margin=.24;
// The focus can trail its sampled position by sqrt(.043) m and the eye
// can move inside its certificate. Keep a full metre for these two errors.
export const fullFrontage=121,maxEye=40,reachSlack=maxEye+1;
const blockerReach=fullFrontage-reachSlack;

const dot=(a:Point3,b:Point3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const delta=(a:Point3,b:Point3):Point3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const scale=(a:Point3,n:number):Point3=>[a[0]*n,a[1]*n,a[2]*n];

type Plane={x:number;y:number;z:number;ax:number;ay:number;az:number;horiz:number;d:number};
export type Cone=Plane[];
function plane(target:Cone,i:number,x:number,y:number,z:number,p:Point3,inset=0){
 const a=target[i]??={x:0,y:0,z:0,ax:0,ay:0,az:0,horiz:0,d:0};
 a.x=x;a.y=y;a.z=z;
 a.ax=Math.abs(x);a.ay=Math.abs(y);a.az=Math.abs(z);
 a.horiz=Math.hypot(x,z);
 a.d=x*p[0]+y*p[1]+z*p[2]+inset;
}

// The first plane puts the entire box strictly behind the wall. For each
// edge take the shallowest slope over the same ball of possible eyes.
// A plane of slope s contains the ball on the inner side exactly when
// edge - s*d >= radius*sqrt(1+s*s) (the axes are orthonormal). The lower
// root gives the tangent even for a negative slope, outside the panel.
// Persistent callers own their planes. A caller that consumes the result
// immediately can provide scratch storage for the next five planes.
export function cone({center,u,v,normal,w,h}:Panel,eye:Point3,radius=margin,target?:Cone){
 const p=delta(center,eye),signed=dot(p,normal),d=Math.abs(signed);
 if(d<=radius+.5)return;
 const n=signed>0?normal:scale(normal,-1);
 const planes=target??[];
 plane(planes,0,-n[0],-n[1],-n[2],center);
 const dd=d*d-radius*radius;
 let i=1;
 for(let side=0;side<2;side++){
  const axis=side?v:u,half=side?h:w,offset=dot(p,axis);
  for(let sign=-1;sign<=1;sign+=2){
   const edge=half+sign*offset;
   const slope=radius===0?edge/d:(edge*d-radius*Math.sqrt(dd+edge*edge))/dd;
   plane(planes,i++,axis[0]*sign-n[0]*slope,axis[1]*sign-n[1]*slope,axis[2]*sign-n[2]*slope,center,half);
  }
 }
 planes.length=i;
 return planes;
}

function outside(a:Plane,x:number,y:number,z:number,rx:number,ry:number,rz:number,radius:number){
 const center=x*a.x+y*a.y+z*a.z,top=center+ry*a.ay;
 // Both volumes include the full vertical extent. Short-circuit their
 // minimum support: only test the cylinder if the box crossed this plane.
 if(top>=a.d)return true;
 return center+rx*a.ax+ry*a.ay+rz*a.az>=a.d&&(!(radius>0)||top+radius*a.horiz>=a.d);
}

// For distant, mostly horizontal rays, divide the eye-to-centre offset by
// D = max(|dx|, |dz|). Its horizontal components are ±1 and ±t, 0 <= t <= 1.
// Group by their signs, dominant axis and elevation band. Steep or nearby
// rays use all cones. Only the exact five box/plane tests can hide a box.
const near=12,width=8,rise=.1;
const bands=[[-1,-rise],[-rise,0],[0,rise],[rise,1]] as const;
const slot=(t:number)=>Math.min(width-1,Math.floor(t*width));
function directions(planes:Plane[],eye:Point3){
 const bins:Plane[][]=Array.from({length:8*bands.length*width},()=>[]);
 // A hidden box's centre must satisfy n·direction < (d - n·eye) / D.
 // Bound the RHS from above for D >= near and the vertical term from
 // below over this band. Each plane then clips an interval of possible t.
 const limit=planes.map(a=>Math.max(0,(a.d+1e-8-(eye[0]*a.x+eye[1]*a.y+eye[2]*a.z))/near)+1e-10);
 for(let i=0;i<8*bands.length;i++){
  const [bottom,top]=bands[i>>3]!;
  cones:for(let j=0;j<planes.length;j+=5){
   let lo=0,hi=1;
   for(let k=j;k<j+5;k++){
    const a=planes[k]!,x=i&1?-a.x:a.x,z=i&2?-a.z:a.z;
    const base=(i&4?z:x)+a.y*(a.y>0?bottom:top),slope=i&4?x:z;
    const rhs=limit[k]!-base;
    if(slope>0)hi=Math.min(hi,rhs/slope);
    else if(slope<0)lo=Math.max(lo,rhs/slope);
    else if(rhs<0)continue cones;
    if(lo>hi)continue cones;
   }
   const end=i*width+slot(hi);
   for(let b=i*width+slot(lo);b<=end;b++){
    bins[b]!.push(planes[j]!,planes[j+1]!,planes[j+2]!,planes[j+3]!,planes[j+4]!);
   }
  }
 }
 return bins;
}

// Keep just the largest angular blockers. The bound on work only discards
// culling opportunities, never geometry. Boxes are world centre/half extents.
export function sceneSight({blocks,boxes,ranges,radii}:SightMap,eye:Point3,moving=true){
 const panels:{weight:number;panel:Panel}[]=[];
 for(const block of blocks){
  if((block.x-eye[0])**2+(block.z-eye[2])**2>blockerReach**2)continue;
  const c=Math.cos(block.yaw),s=Math.sin(block.yaw);
  const rotate=([x,y,z]:Point3):Point3=>[c*x+s*z,y,c*z-s*x];
  for(const local of block.panels){
   const center=rotate(local.center);
   center[0]+=block.x;center[1]+=block.y;center[2]+=block.z;
   const normal=rotate(local.normal),p=delta(center,eye),r2=dot(p,p);
   const weight=local.w*local.h*Math.abs(dot(p,normal))/(r2*Math.sqrt(r2));
   if(weight>.00015)panels.push({weight,panel:{center,normal,u:rotate(local.u),v:rotate(local.v),w:local.w,h:local.h}});
  }
 }
 panels.sort((a,b)=>b.weight-a.weight);
 const planes:Plane[]=[];
 let live=0;
 for(const {panel,weight} of panels){
  const p=cone(panel,eye);
  if(!p)continue;
  planes.push(...p);
  // Extra small blockers are for the worker's static mask only.
  if(weight>.001)live=planes.length;
  if(planes.length>=280*5)break;
 }
 // A moving object cannot use a worker's old position. Send the largest
 // cones themselves for a bounded live test against the object's new box.
 // Preserve full precision; omitting smaller cones only misses culling.
 // One transferable per reply. Put doubles at offset zero; the trailing
 // byte mask needs no alignment, even for an odd number of placements.
 const count=moving?Math.min(24*5,live):0;
 const reply=new ArrayBuffer(count*4*8+boxes.length/6);
 const walls=new Float64Array(reply,0,count*4);
 for(let i=0;i<count;i++){
  const p=planes[i]!;
  walls[4*i]=p.x;walls[4*i+1]=p.y;walls[4*i+2]=p.z;walls[4*i+3]=p.d;
 }
 const hidden=new Uint8Array(reply,walls.byteLength);
 if(planes.length===0)return {hidden,walls};
 const bins=directions(planes,eye);
 for(let i=0;i<boxes.length;i+=6){
  if(ranges&&(ranges[i/2]!-eye[0])**2+(ranges[i/2+1]!-eye[2])**2>ranges[i/2+2]!)continue;
  const x=boxes[i]!,y=boxes[i+1]!,z=boxes[i+2]!,rx=boxes[i+3]!,ry=boxes[i+4]!,rz=boxes[i+5]!;
  if(!rx)continue;
  const radius=radii&&i/6<radii.length?radii[i/6]!:0;
  const u=x-eye[0],v=y-eye[1],w=z-eye[2],mx=Math.abs(u),my=Math.abs(v),mz=Math.abs(w);
  const major=Math.max(mx,mz);
  const row=(u<0?1:0)+(w<0?2:0)+(mx<mz?4:0)+(v< -rise*major?0:v<0?8:v<=rise*major?16:24);
  const candidates=major<near||my>major?planes:bins[row*width+slot(Math.min(mx,mz)/major)]!;
  // In this direction most distant boxes are already behind the wall;
  // test its four edges first, then the wall plane.
  for(let j=0;j<candidates.length;j+=5){
   if(outside(candidates[j+1]!,x,y,z,rx,ry,rz,radius)||outside(candidates[j+2]!,x,y,z,rx,ry,rz,radius)||
      outside(candidates[j+3]!,x,y,z,rx,ry,rz,radius)||outside(candidates[j+4]!,x,y,z,rx,ry,rz,radius)||
      outside(candidates[j]!,x,y,z,rx,ry,rz,radius))continue;
   hidden[i/6]=1;
   break;
  }
 }
 return {hidden,walls};
}

export function hiddenFrom(map:SightMap,eye:Point3){
 return sceneSight(map,eye,false).hidden;
}

// A box is hidden only if its most exposed corner lies strictly behind
// every plane of one complete cone. Never mix edges from different walls.
export function behindWall(walls:Float64Array,{min,max}:Box3){
 next:for(let i=0;i+20<=walls.length;i+=20){
  for(let k=i;k<i+20;k+=4){
   const x=walls[k]!,y=walls[k+1]!,z=walls[k+2]!;
   if(!(x*(x>0?max.x:min.x)+y*(y>0?max.y:min.y)+z*(z>0?max.z:min.z)<walls[k+3]!-.01))continue next;
  }
  return true;
 }
 return false;
}
