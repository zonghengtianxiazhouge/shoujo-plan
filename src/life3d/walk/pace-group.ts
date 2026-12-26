import type {Passer} from '../../observation/town.ts';
import type {Trail} from './itinerary.ts';
import type {Point,TownPath} from './path.ts';

export type Footprint={
 id:string; point:Point; yaw:number; distance:number; waiting:boolean;
};
const clamp=(v:number,max=1)=>Math.max(0,Math.min(max,v));
const ribbons=new WeakMap<TownPath,WeakMap<Trail,(t:number)=>number>>();
const beat=.075,reach=Math.ceil(.74/beat),step=beat*.334;
const widths=[.12,.21,.29,.35,.403];
// A zero-width doorway cannot lower any sample more than this many
// smoothing steps away. Include the full reach of the jamb check as well.
const fade=Math.ceil(widths.at(-1)!/step);
// A pair needs more room than the centreline. Look a step ahead and
// taper in advance of a doorway. Cache the geometry, never the walkers.
function ribbon(nav:TownPath,line:Trail){
 let cache=ribbons.get(nav);
 if(!cache)ribbons.set(nav,cache=new WeakMap());
 const ready=cache.get(line);
 if(ready)return ready;
 const width=new Float32Array(Math.ceil(line.duration/beat)+2).fill(-1);
 const raw=width.slice();
 function survey(i:number){
  const t=beat*i,[x,y,z]=line.place(t),angle=line.heading(t);
  const bend=line.heading(t+.57)-line.heading(t-.57);
  // Follow in file through a tight bend and at a road crossing.
  if(nav.rail.nearest(x,z)||Math.cos(bend)<.81)return 0;
  const c=Math.cos(angle),s=Math.sin(angle);
  let space=0;
  for(const dir of widths){
   const dx=dir*c,dz=-dir*s;
   if(!Number.isFinite(nav.elevation(x+dx,z+dz,y,.297))||
      !Number.isFinite(nav.elevation(x-dx,z-dz,y,.297)))break;
   space=dir;
  }
  return space;
 }
 function prepare(k:number){
  // Compute a short stretch around the current pair, not several minutes
  // of terrain on the first frame. Never publish the partial edge values.
  const start=Math.max(0,k-16),end=Math.min(width.length,k+32);
  const lo=Math.max(0,start-fade),hi=Math.min(width.length,end+fade);
  for(let i=Math.max(0,lo-reach);i<Math.min(hi+reach,raw.length);i++)
   if(raw[i]!<0)raw[i]=survey(i);
  const span=raw.slice(lo,hi);
  for(let i=lo;i<hi;i++){
   for(let j=Math.max(0,i-reach);j<=Math.min(i+reach,raw.length-1);j++)
    span[i-lo]=Math.min(span[i-lo]!,raw[j]!);
  }
  // Keep the same Float32 rounding in both directions on a seek or pause.
  for(let i=1;i<span.length;i++)span[i]=Math.min(span[i]!,span[i-1]!+step);
  for(let i=span.length-2;i>=0;i--)span[i]=Math.min(span[i]!,span[i+1]!+step);
  width.set(span.subarray(start-lo,end-lo),start);
 }
 function clearance(t:number){
  const k=Math.floor(t/beat),p=t/beat-k;
  if(width[k]!<0||width[k+1]!<0)prepare(k);
  return width[k]!*(1-p)+width[k+1]!*p;
 }
 cache.set(line,clearance);
 return clearance;
}

export function keepPace(nav:TownPath,line:Trail,t:number,id:string,waiting:boolean,others:readonly Passer[]){
 const group=[{id,waiting,offset:0},...others].map(p=>({
  id:p.id,waiting:p.waiting,wanted:clamp(t+p.offset*line.duration,line.duration),
 })).sort((a,b)=>a.wanted-b.wanted||Number(a.id>b.id)-Number(a.id<b.id));
 const duration=line.duration,mid=(group[0]!.wanted+group.at(-1)!.wanted)*.5;
 let side=0;
 if(group.length===2&&group[1]!.wanted-group[0]!.wanted<1.32){
  side=ribbon(nav,line)(mid);
  side*=clamp(1.32-(group[1]!.wanted-group[0]!.wanted));
 }
 // Keep simultaneous departures in a stable order. At red the first
 // student stands at the post and the rest queue behind, never on rails.
 const spacing=1.19-side*2.26;
 const rows=group.map(p=>p.wanted);
 for(let i=1;i<group.length;i++)rows[i]=Math.max(rows[i]!,rows[i-1]!+spacing);
 let drift=rows.reduce((s,a,i)=>s+a-group[i]!.wanted,0)/rows.length;
 drift=Math.min(rows[0]!,Math.max(drift,rows.at(-1)!-duration));
 for(let i=0;i<group.length;i++)if(group[i]!.waiting)drift=Math.max(drift,rows[i]!-group[i]!.wanted);
 return group.map(({id,waiting},i):Footprint=>{
  const at=clamp(rows[i]!-drift,duration);
  let [x,y,z]=line.place(at);
  const yaw=line.heading(at);
  if(side>0){
   const offset=i===0?-side:side;
   const u=x+offset*Math.cos(yaw),v=z-offset*Math.sin(yaw);
   const h=nav.elevation(u,v,y,.236);
   if(Number.isFinite(h)){x=u;z=v;y=h;}
  }
  return {id,point:[x,y,z],yaw,distance:line.distance(at),waiting};
 });
}
