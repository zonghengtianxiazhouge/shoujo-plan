import type {Box3} from "three";

// A certificate for a *ball* of camera positions, not the previous frame's
// depth buffer. The direction of the view need not stay fixed. Only original
// opaque triangles can certify an occluder. A miss means "draw as usual".
export type Point3=[number,number,number];
export type Panel={center:Point3;u:Point3;v:Point3;normal:Point3;w:number;h:number};
export type Block={x:number;y:number;z:number;yaw:number;panels:Panel[]};
// Optional triples of (placement x, z, squared reach); never use the mesh
// centre for a distance decision made relative to the authored anchor.
export type SightMap={blocks:Block[];boxes:Float32Array;ranges?:Float32Array};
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

type Plane={x:number;y:number;z:number;ax:number;ay:number;az:number;d:number};
function plane([x,y,z]:Point3,p:Point3,inset=0):Plane{
 return {x,y,z,ax:Math.abs(x),ay:Math.abs(y),az:Math.abs(z),d:x*p[0]+y*p[1]+z*p[2]+inset};
}

// The first plane puts the entire box strictly behind the wall. For each
// edge, a ray from the eye has slope (edge - eyeU) / (wall - eyeN).
// Take the smallest slope over an enclosing square of possible eye offsets.
// A box inside all four half-spaces projects wholly inside the inset panel.
export function cone({center,u,v,normal,w,h}:Panel,eye:Point3,radius=margin){
 const p=delta(center,eye),signed=dot(p,normal),d=Math.abs(signed);
 if(d<=radius+.5)return;
 const n=signed>0?normal:scale(normal,-1);
 const planes=[plane(scale(n,-1),center)];
 for(const [axis,half] of [[u,w],[v,h]] as const){
  for(const sign of [-1,1]){
   const edge=half+sign*dot(p,axis)-radius;
   const slope=edge/(edge>=0?d+radius:d-radius);
   planes.push(plane(delta(scale(axis,sign),scale(n,slope)),center,half));
  }
 }
 return planes;
}

function outside(a:Plane,x:number,y:number,z:number,rx:number,ry:number,rz:number){
 return x*a.x+y*a.y+z*a.z+rx*a.ax+ry*a.ay+rz*a.az>=a.d;
}

// Bin centres by dominant axis and octant. Each offset is D times a
// vector with dominant component ±1; the other two magnitudes lie in [0,1].
// If even its minimum dot product is positive and puts the nearest possible
// centre outside one plane, this whole cone is impossible for the bin.
// Keep all ambiguous cases for the original five exact box/plane tests.
const near=12;
function directions(planes:Plane[],eye:Point3){
 const bins:Plane[][]=Array.from({length:24},()=>[]);
 for(let i=0;i<24;i++){
  const bin=bins[i]!;
  cones:for(let j=0;j<planes.length;j+=5){
   for(let k=j;k<j+5;k++){
    const a=planes[k]!,x=i&1?-a.x:a.x,y=i&2?-a.y:a.y,z=i&4?-a.z:a.z;
    const min=(i<8?x:Math.min(x,0))+(i>=8&&i<16?y:Math.min(y,0))+(i>=16?z:Math.min(z,0));
    if(min>1e-10&&eye[0]*a.x+eye[1]*a.y+eye[2]*a.z+near*min>a.d+1e-8)continue cones;
   }
   for(let k=j;k<j+5;k++)bin.push(planes[k]!);
  }
 }
 return bins;
}

// Keep just the largest angular blockers. The bound on work only discards
// culling opportunities, never geometry. Boxes are world centre/half extents.
export function sceneSight({blocks,boxes,ranges}:SightMap,eye:Point3,moving=true){
 const panels:{weight:number;panel:Panel}[]=[];
 for(const block of blocks){
  if((block.x-eye[0])**2+(block.z-eye[2])**2>blockerReach**2)continue;
  const c=Math.cos(block.yaw),s=Math.sin(block.yaw);
  const rotate=([x,y,z]:Point3):Point3=>[c*x+s*z,y,c*z-s*x];
  for(const local of block.panels){
   const center=rotate(local.center);
   center[0]+=block.x;center[1]+=block.y;center[2]+=block.z;
   const panel={center,normal:rotate(local.normal),u:rotate(local.u),v:rotate(local.v),w:local.w,h:local.h};
   const p=delta(center,eye),r2=dot(p,p);
   const weight=panel.w*panel.h*Math.abs(dot(p,panel.normal))/(r2*Math.sqrt(r2));
   if(weight>.001)panels.push({weight,panel});
  }
 }
 panels.sort((a,b)=>b.weight-a.weight);
 const planes:Plane[]=[];
 for(const {panel} of panels){
  const p=cone(panel,eye);
  if(p)planes.push(...p);
  if(planes.length>=160*5)break;
 }
 // A moving object cannot use a worker's old position. Send the largest
 // cones themselves for a bounded live test against the object's new box.
 // Preserve full precision; omitting smaller cones only misses culling.
 // One transferable per reply. Put doubles at offset zero; the trailing
 // byte mask needs no alignment, even for an odd number of placements.
 const count=moving?Math.min(24*5,planes.length):0;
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
  const u=x-eye[0],v=y-eye[1],w=z-eye[2],mx=Math.abs(u),my=Math.abs(v),mz=Math.abs(w);
  const axis=mx>=my&&mx>=mz?0:my>=mz?8:16;
  const candidates=Math.max(mx,my,mz)<near?planes:bins[axis+(u<0?1:0)+(v<0?2:0)+(w<0?4:0)]!;
  // In this direction most distant boxes are already behind the wall;
  // test its four edges first, then the wall plane.
  for(let j=0;j<candidates.length;j+=5){
   if(outside(candidates[j+1]!,x,y,z,rx,ry,rz)||outside(candidates[j+2]!,x,y,z,rx,ry,rz)||
      outside(candidates[j+3]!,x,y,z,rx,ry,rz)||outside(candidates[j+4]!,x,y,z,rx,ry,rz)||
      outside(candidates[j]!,x,y,z,rx,ry,rz))continue;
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
