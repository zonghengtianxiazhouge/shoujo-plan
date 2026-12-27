import type {Plan, Point, NodeXZ} from './path.ts';

export type Frame=[x:number,z:number,yaw:number];
// Blender +Y up. A positive yaw rotates +Z toward +X. The paper-only
// canvas uses +Y south, so its angles are of the opposite sign.
export function shift([u,v,a]:Frame,x:number,z:number):NodeXZ {
 return [u+x*Math.cos(a)+z*Math.sin(a),v-x*Math.sin(a)+z*Math.cos(a)];
}
export function local([u,v,a]:Frame,x:number,z:number):NodeXZ {
 return [(x-u)*Math.cos(a)-(z-v)*Math.sin(a),(x-u)*Math.sin(a)+(z-v)*Math.cos(a)];
}
export function move(frame:Frame,[x,y,z]:Point):Point {
 const [u,v]=shift(frame,x,z);return [u,y,v];
}
type SurveyFrame={anchor:readonly [number,number];origin:readonly [number,number];angle:number};
export function toPaper({anchor:[x,z],origin:[a,b],angle}:SurveyFrame,u:number,v:number) {
 return shift([a,b,-angle],u-x,v-z);
}
export function fromPaper({anchor:[x,z],origin:[a,b],angle}:SurveyFrame,u:number,v:number) {
 return shift([x,z,angle],u-a,v-b);
}
export function covered(plan:Plan,x:number,y:number,z:number){
 return plan.shelter.some(([u,v,w,d,lo,hi,a])=>{
  if(y<lo-.015||y>=hi||Math.abs(x-u)>w+d||Math.abs(z-v)>w+d)return false;
  const [X,Z]=local([u,v,a],x,z);
  return Math.abs(X)<w/2&&Math.abs(Z)<d/2;
 });
}

const bucket=(x:number,z:number)=>Math.floor(x/8)+Math.floor(z/8)*1024;
export function alongRail(rail:Plan['rail'],s:number):Frame{
 let low=0,high=rail.length-1;
 while(high-low>1){
  const mid=(low+high)>>1;
  if(rail[mid]![2]<=s)low=mid;else high=mid;
 }
 const a=rail[low]!,b=rail[high]!,dx=b[0]-a[0],dz=b[1]-a[1];
 const t=(s-a[2])/(b[2]-a[2]);
 return [a[0]+dx*t,a[1]+dz*t,-Math.atan2(dz,dx)];
}
export class RailLine {
 private bins=new Map<number,number[]>();
 readonly stops:Plan['railStops'];
 readonly line:Plan['rail'];
 constructor(plan:Plan){
  this.stops=plan.railStops;this.line=plan.rail;
  for(let k=1;k<this.line.length;k++){
   const [x,z]=this.line[k-1]!,[u,v]=this.line[k]!;
   for(let i=Math.floor((Math.min(x,u)-9)/8);i<=Math.floor((Math.max(x,u)+9)/8);i++)
    for(let j=Math.floor((Math.min(z,v)-9)/8);j<=Math.floor((Math.max(z,v)+9)/8);j++){
     const id=i+j*1024;
     if(!this.bins.has(id))this.bins.set(id,[]);
     this.bins.get(id)!.push(k);
    }
  }
 }
 nearest(x:number,z:number){
  const list=this.bins.get(bucket(x,z));
  if(!list)return;
  let best=81,s=0,offset=0;
  for(const k of list){
   const [u,v,start]=this.line[k-1]!,[X,Z,end]=this.line[k]!;
   const dx=X-u,dz=Z-v,t=Math.min(1,Math.max(0,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz)));
   const d=(x-u-dx*t)**2+(z-v-dz*t)**2;
   if(d<best){best=d;s=start+(end-start)*t;offset=((z-v)*dx-(x-u)*dz)/(end-start);}
  }
  return best<81?{s,offset}:undefined;
 }
 // The normal coordinate is measured perpendicular to the moving rails,
 // not along the world's former Z axis.
 crossing(x:number,z:number,depth=8,width=5.24) {
  for(let i=0;i<this.stops.length;i++){
   // Every vehicle checks all crossings. Unpack only a nearby frame.
   const stop=this.stops[i]!,u=stop[1],v=stop[2];
   if(Math.abs(x-u)>depth+width||Math.abs(z-v)>depth+width)continue;
   const [l,h]=local([u,v,stop[3]],x,z);
   if(Math.abs(l)<width&&Math.abs(h)<depth)return {index:i,s:stop[0],u:l,v:h};
  }
 }
}
type Segment=[number,number,number,number];
// A horizontal sweep index: examining the far bank of the whole river for
// every half-step is prohibitively costly. No raster rounding at bridge mouths.
export class Shore {
 private rows=new Map<number,Segment[]>();
 constructor(polys:NodeXZ[][]){
  for(const ring of polys)for(let i=1;i<ring.length;i++){
   const [x,z]=ring[i-1]!,[u,v]=ring[i]!;
   if(z===v)continue;
   for(let k=Math.floor(Math.min(z,v)/3);k<=Math.floor(Math.max(z,v)/3);k++){
    if(!this.rows.has(k))this.rows.set(k,[]);
    this.rows.get(k)!.push([x,z,u,v]);
   }
  }
 }
 inside(x:number,z:number){
  let inWater=false;
  const row=this.rows.get(Math.floor(z/3));
  if(row)for(const [u,v,X,Z] of row){
   if((v>z)!==(Z>z)&&u+(X-u)*(z-v)/(Z-v)>x)inWater=!inWater;
  }
  return inWater;
 }
}
