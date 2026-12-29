import {RailLine, Shore, local, type Frame} from './geography.ts';
import {Footnet} from './footnet.ts';
// Physical coordinates, not accelerated life-simulation minutes. Same solver
// for manual input, map guidance, camera clipping and the route acceptance run.
export type Obstruction=(x:number,z:number,margin:number,fromX?:number,fromZ?:number)=>boolean;
export type Point=[x:number,y:number,z:number];
type Box=[number,number,number,number,number,number,number];
export type NodeXZ=[x:number,z:number];
type Waymark=[...Point,seconds:number,yaw:number];
export type Promenade={
 model:string;scale:number;speed:number;start:number;hours:number[];path:Waymark[];sheltered:boolean;
};
export type Plan={
 oval:{x:number,z:number,inside:number,lane:number,straight:number,
       members:[model:string,scale:number,lane:number,start:number,speed:number][]};
 cats:[name:string,x:number,y:number,z:number,yaw:number][];
 brook:NodeXZ[];
 flights:[x:number,y:number,z:number,dx:number,dz:number,half:number,run:number,rise:number,count:number][];
 work:[id:string,place:string,model:string,x:number,y:number,z:number,yaw:number,scale:number][];
 schoolSeats:[model:string,x:number,y:number,z:number,yaw:number][];
 promenades:Promenade[];
 sparrows:[x:number,y:number,z:number,yaw:number,perchX:number,perchY:number,perchZ:number][];
 alleys:[name:string,width:number,points:NodeXZ[]][];
 homes:Record<string,Point>;
 sites:Record<string,[...Point,number]>;
 visits:Record<string,[...Point,number]>;
 blocks:[string,number,number,number,number,number][];
 items:[string,number,number,number,number][];
 lamps:[x:number,y:number,z:number,range:number,intensity:number,tone:number,sourceRadius:number][];
 doors:[string,number,number,number,number,number][];
 pads:[number,number,number,number,number,number][];
 shelter:Box[];walls:Box[];steps:[number,number,number,number,number][];
 floors:[number,number,number,number][];
 departure:Frame;
 frames:Record<string,Frame>;
 trails:{loop:NodeXZ[];entry:NodeXZ[];quay:NodeXZ[];benches:Frame[];
  street:NodeXZ[];residential:NodeXZ[];leisure:NodeXZ[];commerce:NodeXZ[]};
 frame:{origin:NodeXZ;anchor:NodeXZ;angle:number};
 domain:NodeXZ[];exclusion:NodeXZ[][];banks:NodeXZ[][];ponds:[number,NodeXZ[]][];
 tracks:number[];rail:[number,number,number][];
 railStops:[number,...Frame][];
 kinds:string[];bridges:[string,number,NodeXZ[]][];
 guide:NodeXZ[][];junctions:NodeXZ[];
 loops:[[number,number,number,number][],number][];
 consist:[string,number,number,number,number,number][];
 traffic:[string,number,number,number,number][];
};
const grid=(x:number,z:number)=>Math.round(2*x)+Math.round(2*z)*4096;
function footprint(x:number,z:number,w:number,d:number,t:number){
 const c=Math.abs(Math.cos(t)),s=Math.abs(Math.sin(t));
 return [x-(w*c+d*s)/2,x+(w*c+d*s)/2,z-(w*s+d*c)/2,z+(w*s+d*c)/2] as const;
}
function inside(x:number,z:number,X:number,Z:number,w:number,d:number,t:number){
 const dx=x-X,dz=z-Z;
 if(!t)return Math.abs(dx)<=w/2&&Math.abs(dz)<=d/2;
 return Math.abs(dx*Math.cos(t)-dz*Math.sin(t))<=w/2&&Math.abs(dx*Math.sin(t)+dz*Math.cos(t))<=d/2;
}
const key=(x:number,z:number)=>Math.floor(x/4)+1024*Math.floor(z/4);
// Surveyed centre lines are also used by the printed map and street-name HUD.
export function offset(x:number,z:number,[a,b]:NodeXZ,[c,d]:NodeXZ){
 const u=c-a,v=d-b;
 const t=Math.max(0,Math.min(1,((x-a)*u+(z-b)*v)/(u*u+v*v)));
 return Math.hypot(x-a-t*u,z-b-t*v);
}
export class TownPath {
 readonly plan:Plan;
 readonly goals:Plan['sites'];
 readonly rail:RailLine;
 private water:Shore;
 private domain:Shore;
 private footnet?:Footnet;
 private terraces=new Map<number,Plan['pads']>();
 private pavement=new Map<number,number>();
 private bins=new Map<number,Box[]>();
 constructor(plan:Plan){
  this.plan=plan;
  this.rail=new RailLine(plan);
  this.water=new Shore(plan.exclusion);
  this.domain=new Shore([plan.domain]);
  this.goals={...plan.sites,...plan.visits};
  // Pavement lips below 12 cm affect foot contact only; landings and
  // station steps affect the traveller, head clearance and the A* lattice.
  for(const pad of plan.pads){
   const [X,Z,w,d,H,t]=pad;if(H<=.12)continue;
   const [l,r,n,s]=footprint(X,Z,w,d,t);
   for(let i=Math.floor(l/4);i<=Math.floor(r/4);i++)
    for(let j=Math.floor(n/4);j<=Math.floor(s/4);j++){
     const k=i+j*1024;
     if(!this.terraces.has(k))this.terraces.set(k,[]);
     this.terraces.get(k)!.push(pad);
    }
  }
  // Preserve the original fine survey in the stairwell and main arcade.
  // The exterior is a sparse pavement graph, not a town-wide 0.5 m grid.
  const line=grid;
  for(let u=53;u<=59;u+=.5)for(let v=-84;v<=-36;v+=.5)this.pavement.set(line(u,v),.004+.024*Math.abs(56-u));
  for(const [l,h,n,s] of plan.floors)
   for(let u=l;u<=h;u+=.5)for(let v=n;v<=s;v+=.5)this.pavement.set(line(u,v),v>=-87?.017+.166*Math.abs(v+86):.026);
  for(const [cx,s,e] of plan.steps){
   for(let u=cx-1;u<=cx+1;u+=.5)for(let v=e;v<=s;v+=.5)
    this.pavement.set(line(u,v),.012+.128*Math.abs(u-cx));
  }
  this.addWalls(plan.walls);
 }
 // A visit can borrow its observer's TownPath. The same wall must not be
 // inserted twice. Invalidate only the lazy footpath lookup, never a trip.
 private courts=false;
 placeCourts(walls:Plan['walls']){
  if(this.courts)return;
  this.courts=true;
  this.addWalls(walls);
  delete this.footnet;
 }
 private addWalls(walls:Plan['walls']){
  for(const b of walls){
   const [x,z,w,d,,,t]=b;
   const [l,r,n,s]=footprint(x,z,w,d,t);
   for(let i=Math.floor((l-.61)/4);i<=Math.floor((r+.61)/4);i++)
    for(let j=Math.floor((n-.61)/4);j<=Math.floor((s+.61)/4);j++){
     const k=i+j*1024;
     if(!this.bins.has(k))this.bins.set(k,[]);
     this.bins.get(k)!.push(b);
    }
  }
 }
 // Minimum camera elevation to see over a foreground handrail. Measure
 // height above the actual walking surface (including bridge planks), not
 // absolute Y. Ignore wide solids, tall walls and the roof of the next floor.
 railPitch(x:number,y:number,z:number,yaw:number,reach:number){
  const u=-Math.sin(yaw),v=Math.cos(yaw);
  let pitch=-1;
  for(let r=.324;r<reach+.387;r+=.123){
   const X=x+u*r,Z=z+v*r,set=this.bins.get(key(X,Z));
   if(!set)continue;
   for(const [cx,cz,w,d,f,t,a] of set){
    const h=t-y;
    if(h<.734||h>1.264||f>y+.64||Math.max(w,d)<.909||Math.min(w,d)>.45)continue;
    const [px,pz]=local([cx,cz,a],X,Z);
    const side=Math.hypot(Math.max(0,Math.abs(px)-w*.5),Math.max(0,Math.abs(pz)-d*.5));
    if(side>.292)continue;
    const desired=Math.atan((h-.504)/Math.max(.893,r)-.566/reach);
    const near=Math.max(0,side-.085)*1.531+Math.max(0,r-reach)*1.07;
    pitch=Math.max(pitch,Math.min(.358,desired)-near);
   }
  }
  return pitch;
 }
 blocked(x:number,z:number,y:number,head:number,r:number){
  const set=this.bins.get(key(x,z));
  if(set)for(const [cx,cz,w,d,f,t,a] of set){
   if(y>=t-.025||head<=f+.015)continue;
   const u=x-cx,v=z-cz,c=Math.cos(a),s=Math.sin(a);
   const dx=Math.max(0,Math.abs(u*c-v*s)-w/2),dz=Math.max(0,Math.abs(u*s+v*c)-d/2);
   if(dx*dx+dz*dz<r*r)return true;
  }
  return false;
 }
 elevation(x:number,z:number,old:number,r=.247){
  if(!this.domain.inside(x,z)||this.water.inside(x,z))return NaN;
  const track=this.rail.nearest(x,z);
  if(track&&Math.abs(track.offset)<2.99){
   const platform=Math.abs(track.s+5)<19.81&&track.offset>1.67;
   if(!platform&&!this.rail.crossing(x,z,4.1,5.04))return NaN;
  }
  let y=0;
  const [l,h,n,s]=this.plan.floors[0]!;
  if(x>l&&x<h&&z>n&&z<s){
   y=3.6*Math.round(old/3.6);
   for(const [cx,start,end,f,dir] of this.plan.steps){
    if(Math.abs(x-cx)<1.51&&z<=start&&z>=end){
     const rise=(dir==1?start-z:z-end)*.45;
     if(old>=f-.3&&old<=f+3.9)y=f+rise;
    }
   }
  }
  const landings=this.terraces.get(key(x,z));
  if(landings&&y===0)for(const [X,Z,w,d,H,t] of landings){
   if(inside(x,z,X,Z,w,d,t))y=Math.max(y,H);
  }
  if(Math.abs(old-y)>.411||this.blocked(x,z,y+.14,y+1.53,r))return NaN;
  return y;
 }
 // Ground pin on the paper map. Select a nearby clear half-metre cell
 // (never the interior of an unbuilt house, a rail, a pond or an upper floor).
 pick(x:number,z:number):Point|undefined{
  let best=2.037,choice:Point|undefined;
  for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
   const X=(Math.round(x*2)+i)/2,Z=(Math.round(z*2)+j)/2;
   const d=Math.hypot(x-X,z-Z);
   if(d>=best)continue;
   let floor=0;
   for(const [cx,cz,w,b,h,t] of this.terraces.get(key(X,Z))??[]){
    if(inside(X,Z,cx,cz,w,b,t))floor=Math.max(floor,h);
   }
   const Y=this.elevation(X,Z,floor,.319);
   if(Number.isFinite(Y)){choice=[X,Y,Z];best=d;}
  }
  return choice;
 }
 destination(k:string|Point):Point|undefined{
  if(typeof k!=='string')return this.pick(k[0],k[2]);
  const goal=this.goals[k];
  return goal&&[goal[0],goal[1],goal[2]];
 }
 route(start:Point,end:Point,occupied?:Obstruction):Point[]|null{
  const campus=([x,,z]:Point)=>x>=6&&x<=233&&z<=-36.35&&z>=-219;
  const inSchool=campus(start),outSchool=campus(end);
  const gate=this.plan.sites.school!.slice(0,3) as Point;
  const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
  const close=distance(start,end)<27;
  if((inSchool&&outSchool)||close||inSchool&&distance(gate,end)<.1||outSchool&&distance(gate,start)<.1){
   const direct=this.localRoute(start,end,occupied,close?12000:170000);
   if(direct||inSchool&&outSchool)return direct;
  }
  if(inSchool!==outSchool&&distance(gate,start)>=.1&&distance(gate,end)>=.1){
   const first=inSchool?this.localRoute(start,gate,occupied):this.route(start,gate,occupied);
   const last=outSchool?this.localRoute(gate,end):this.route(gate,end);
   return first&&last?[...first,...last]:null;
  }
  this.footnet??=new Footnet(this);
  return this.footnet.route(start,end,occupied);
 }
 // A half-metre lattice, with separate keys for stacked floors. Validate
 // diagonal corners against the same continuous cylinder as the controller.
 localRoute(start:Point,end:Point,occupied?:Obstruction,limit=160000):Point[]|null{
  // Buildings can be rotated by any angle. A 25 cm grid at entrances
  // keeps the original shoulder radius and reaches a narrow sliding door.
  const fine=Object.values(this.plan.homes).some(([x,,z])=>Math.hypot(x-start[0],z-start[2])<10||Math.hypot(x-end[0],z-end[2])<10);
  const step=fine?.25:.5;
  if(fine)limit*=4;
  const id=(x:number,y:number,z:number)=>Math.round(x/step)+8192*Math.round(z/step)+67108864*Math.round(y*2);
  type Vertex={p:Point,parent?:Vertex,score:number,g:number};
  const heap:Vertex[]=[],known=new Map<number,number>();
  function push(v:Vertex){
   let i=heap.length;
   while(i>0){const j=(i-1)>>1;if(heap[j]!.score<=v.score)break;heap[i]=heap[j]!;i=j;}
   heap[i]=v;
  }
  function pop(){
   const first=heap[0]!,v=heap.pop()!;
   if(heap.length){
    let i=0;
    while(i*2+1<heap.length){
     let j=i*2+1;if(j+1<heap.length&&heap[j+1]!.score<heap[j]!.score)j++;
     if(heap[j]!.score>=v.score)break;
     heap[i]=heap[j]!;i=j;
    }
    heap[i]=v;
   }
   return first;
  }
  const [ex,ey,ez]=end;
  // The station platform and outdoor hillside are single-valued terrain,
  // not storeys. Only route via the indoor stairwell if the endpoint or
  // the traveller is actually upstairs in the teaching block.
  const [west,east,north,south]=this.plan.floors[0]!;
  const blockLevel=(x:number,y:number,z:number)=>x>west&&x<east&&z>north&&z<south?y:0;
  const floorY=blockLevel(ex,ey,ez);
  const octile=(x:number,z:number)=>Math.max(Math.abs(x),Math.abs(z))+.41421356*Math.min(Math.abs(x),Math.abs(z));
  if(Math.hypot(ex-start[0],ey-start[1],ez-start[2])<.009)return [];
  // Anchor the grid in the world, not at the player's arbitrary subpixel
  // start. In particular a 1.1 m doorway must be reachable from both sides.
  const origin={p:start,g:0,score:0};
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
   const [x,y,z]=start;
   const X=(Math.round(x/step)+i)*step,Z=(Math.round(z/step)+j)*step;
   if(occupied?.(X,Z,.116)||occupied?.(X,Z,0,x,z))continue;
   const Y=this.elevation(X,Z,y,.266);
   if(!Number.isFinite(Y))continue;
   let clear=true;
   for(let q=1;q<8;q++)if(!Number.isFinite(this.elevation(x+(X-x)*q/8,z+(Z-z)*q/8,y+(Y-y)*q/8))){
    clear=false;break;
   }
   if(!clear)continue;
   const g=Math.hypot(X-x,Z-z);
   known.set(id(X,Y,Z),g);
   push({p:[X,Y,Z],parent:origin,g,score:g});
  }
  while(heap.length&&limit-->0){
   const v=pop(),[x,y,z]=v.p;
   if((known.get(id(x,y,z))??0)<v.g)continue;
   if(Math.hypot(ex-x,ez-z)<step*1.18&&Math.abs(ey-y)<.31){
    const result:Point[]=[];
    // Take the exact last step when the surveyed marker has room for it.
    if(Math.hypot(ex-x,ez-z)>.009){
     let clear=!occupied?.(ex,ez,.106,x,z);
     for(let j=1;clear&&j<=8;j++){
      const X=x+(ex-x)*j/8,Z=z+(ez-z)*j/8;
      if(!Number.isFinite(this.elevation(X,Z,y+(ey-y)*j/8,.266))){clear=false;break;}
     }
     if(!clear)continue;
     result.push(end);
    }
    let a:Vertex|undefined=v;
    while(a?.parent){result.push(a.p);a=a.parent;}
    if(result.length&&Math.hypot(...result.at(-1)!.map((x,i)=>x-start[i]!))<.01)result.pop();
    return result.reverse();
   }
   for(const dx of [-step,0,step])for(const dz of [-step,0,step]){
    if(!dx&&!dz)continue;
    const X=x+dx,Z=z+dz;
    if(occupied?.(X,Z,.116)||occupied?.(X,Z,.113,x,z))continue;
    const Y=this.elevation(X,Z,y,.301);
    if(!Number.isFinite(Y))continue;
    const k=id(X,Y,Z);
    const terrain=this.pavement.get(grid(X,Z))??.32;
    // Leave shoulder and camera space beside a wall. Thin doors remain
    // passable; on a wide aisle the guide naturally chooses its centre.
    const squeeze=this.blocked(X,Z,Y+.21,Y+1.57,.581)?.518:0;
    const cost=v.g+step*(dx&&dz?Math.SQRT2:1)*(1+terrain+squeeze);
    if(cost>=(known.get(k)??Infinity)-.00001)continue;
    if(!Number.isFinite(this.elevation(x+dx/2,z+dz/2,y,.299)))continue;
    known.set(k,cost);
    let guide=octile(ex-X,ez-Z);
    const level=blockLevel(X,Y,Z);
    if(Math.abs(floorY-level)>.42){
     const up=floorY>level,idx=Math.max(0,Math.min(1,up?Math.floor((level+.01)/3.6):Math.ceil((level-.01)/3.6)-1));
     const [sx,s0,s1,,dir]=this.plan.steps[idx]!;
     const north=up===(dir===1);
     const entrance=north?s0:s1,exit=north?s1:s0;
     const onStair=Math.abs(X-sx)<1.51&&Z>=s1&&Z<=s0;
     guide=(onStair?Math.abs(exit-Z):octile(sx-X,entrance-Z)+(s0-s1))+octile(ex-sx,ez-exit);
    }
    push({p:[X,Y,Z],parent:v,g:cost,score:cost+1.029*guide});
   }
  }
  return null;
 }
}
