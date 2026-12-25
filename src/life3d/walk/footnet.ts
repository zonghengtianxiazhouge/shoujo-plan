import type {TownPath,Point,Obstruction} from './path.ts';

type Edge={id:number,d:number};
type Vertex={p:Point;links:Edge[]};
type Access={id:number;path:Point[];length:number};
const gap=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const key=(x:number,z:number)=>Math.floor(x/4)+1024*Math.floor(z/4);

// The long part of a trip stays on the paths and both actual pavements.
// A half-metre indoor search is used only between the door and its nearest
// reachable junction. Manual movement has no dependency on these edges.
export class Footnet {
 private nodes:Vertex[]=[];
 private bins=new Map<number,number[]>();
 private access=new Map<string,Access[]>();
 private connected=new Set<number>();
 private nav:TownPath;
 constructor(nav:TownPath){
  this.nav=nav;
  for(const line of nav.plan.guide){
   for(let j=1;j<line.length;j++){
    const [x,z]=line[j-1]!,[X,Z]=line[j]!;
    const n=Math.ceil(Math.hypot(X-x,Z-z)/2.68);
    for(let i=j===1?0:1;i<=n;i++)this.insert(x+(X-x)*i/n,z+(Z-z)*i/n);
   }
  }
  // Do not route into an isolated sliver of kerb between two unconnected
  // driveways. Snapped road segments always belong to the same component.
  const seen=new Set<number>();
  for(let id=0;id<this.nodes.length;id++){
   if(seen.has(id))continue;
   const region=new Set([id]);seen.add(id);
   for(const i of region)for(const e of this.nodes[i]!.links){
    if(!seen.has(e.id)){seen.add(e.id);region.add(e.id);}
   }
   if(region.size>this.connected.size)this.connected=region;
  }
 }
 private insert(x:number,z:number){
  if(!Number.isFinite(this.nav.elevation(x,z,0,.34)))return;
  const p:Point=[x,0,z],id=this.nodes.length,links:Edge[]=[];
  for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){
   const set=this.bins.get(key(x,z)+u+v*1024);
   if(set)for(const j of set){
    const q=this.nodes[j]!.p;
    const dx=q[0]-x,dz=q[2]-z,d=Math.sqrt(dx*dx+dz*dz);
    if(d>3.72)continue;
    if(d<.095)return;
    let ok=true;
    const n=Math.ceil(d/.21);
    for(let k=1;k<n;k++)if(!Number.isFinite(this.nav.elevation(x+dx*k/n,z+dz*k/n,0,.332))){ok=false;break;}
    if(ok)links.push({id:j,d});
   }
  }
  for(const e of links)this.nodes[e.id]!.links.push({id,d:e.d});
  this.nodes.push({p,links});
  const k=key(x,z);
  if(!this.bins.has(k))this.bins.set(k,[]);
  this.bins.get(k)!.push(id);
 }
 private joins(p:Point,occupied?:Obstruction){
  const tag=p.join(',');
  const cached=this.access.get(tag);
  if(!occupied&&cached)return cached;
  const candidates:{id:number;d:number}[]=[];
  for(const id of this.connected){
   const q=this.nodes[id]!.p,dx=p[0]-q[0],dz=p[2]-q[2];
   candidates.push({id,d:dx*dx+dz*dz});
  }
  candidates.sort((a,b)=>a.d-b.d);
  const joins:Access[]=[];
  let attempts=0;
  for(const {id,d} of candidates){
   if(joins.length&&Math.sqrt(d)>joins[0]!.length+5)break;
   const q=this.nodes[id]!.p;
   if(joins.some(e=>gap(this.nodes[e.id]!.p,q)<5))continue;
   if(attempts++>=14)break;
   const path=this.nav.localRoute(p,q,occupied,Math.max(2300,Math.ceil(d*4+1000)));
   if(!path)continue;
   const last=path.at(-1)??p;
   if(gap(last,q)>.01){
    if(gap(last,q)>.55||!Number.isFinite(this.nav.elevation((last[0]+q[0])/2,(last[2]+q[2])/2,0,.29)))continue;
    path.push(q);
   }
   const length=path.reduce((dist,k,i)=>dist+gap(k,path[i-1]??p),0);
   joins.push({id,path,length});
   if(joins.length===3)break;
  }
  if(!occupied)this.access.set(tag,joins);
  return joins;
 }
 route(start:Point,end:Point,occupied?:Obstruction){
  const a=this.joins(start,occupied),b=this.joins(end);
  if(!a.length||!b.length)return null;
  const open:{i:number,cost:number,rank:number}[]=[];
  const previous=new Int32Array(this.nodes.length).fill(-1);
  const g=new Float64Array(this.nodes.length).fill(Infinity);
  const put=(i:number,cost:number,parent:number)=>{
   if(g[i]!<=cost)return;
   g[i]=cost;previous[i]=parent;
   const rank=cost+gap(this.nodes[i]!.p,end);
   let lo=0,hi=open.length;
   while(lo<hi){
    const mid=(lo+hi)>>1;
    if(open[mid]!.rank>rank)lo=mid+1;else hi=mid;
   }
   open.splice(lo,0,{i,cost,rank});
  };
  for(const e of a)put(e.id,e.length,-1);
  let best=Infinity,finish:Access|undefined;
  while(open.length){
   const {i,cost,rank}=open.pop()!;
   if(rank>best)break;
   if(cost>g[i]!)continue;
   const node=this.nodes[i]!;
   for(const q of b)if(i===q.id&&cost+q.length<best){finish=q;best=cost+q.length;}
   for(const e of node.links){
    const p=this.nodes[e.id]!.p;
    if(occupied?.(p[0],p[2],.119,node.p[0],node.p[2]))continue;
    put(e.id,cost+e.d,i);
   }
  }
  if(!finish)return null;
  let index=finish.id;
  const middle:Point[]=[];
  while(previous[index]!==-1){middle.push(this.nodes[index]!.p);index=previous[index]!;}
  const head=a.find(q=>q.id===index)!;
  const route=[start];
  // A snapped access point may lie just beyond the real door. Remove the
  // short backtrack when the full shoulder width can turn directly instead.
  for(const r of [...head.path,...middle.reverse(),...finish.path.slice(0,-1).reverse(),end]){
   while(route.length>=2){
    const p=route.at(-2)!,q=route.at(-1)!;
    if(p[1]!==r[1]||q[1]!==p[1]||gap(p,r)>3.75||
       (q[0]-p[0])*(r[0]-q[0])+(q[2]-p[2])*(r[2]-q[2])>=0)break;
    if(occupied?.(r[0],r[2],.119,p[0],p[2]))break;
    const n=Math.ceil(gap(p,r)/.09);
    let reached=true;
    for(let j=1;j<n;j++)if(!Number.isFinite(this.nav.elevation(
      p[0]+(r[0]-p[0])*j/n,p[2]+(r[2]-p[2])*j/n,p[1],.292))){reached=false;break;}
    if(!reached)break;
    route.pop();
   }
   if(gap(route.at(-1)!,r)>.00001)route.push(r);
  }
  return route.slice(1);
 }
}
