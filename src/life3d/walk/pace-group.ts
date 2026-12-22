import type {Passer} from '../../observation/town.ts';
import type {Trail} from './itinerary.ts';
import type {Point,TownPath} from './path.ts';

export type Footprint={
 id:string; point:Point; yaw:number; distance:number; waiting:boolean;
};
const clamp=(v:number,max=1)=>Math.max(0,Math.min(max,v));
const ribbons=new WeakMap<TownPath,WeakMap<Trail,Float32Array>>();
const beat=.075;
// A pair needs more room than the centreline. Look a step ahead and
// taper in advance of a doorway. Cache the geometry, never the walkers.
function ribbon(nav:TownPath,line:Trail){
 let cache=ribbons.get(nav);
 if(!cache)ribbons.set(nav,cache=new WeakMap());
 const ready=cache.get(line);
 if(ready)return ready;
 const width=new Float32Array(Math.ceil(line.duration/beat)+2);
 for(let i=0;i<width.length;i++){
  const t=beat*i,[x,y,z]=line.place(t),angle=line.heading(t);
  const bend=line.heading(t+.57)-line.heading(t-.57);
  // Follow in file through a tight bend and at a road crossing.
  if(nav.rail.nearest(x,z)||Math.cos(bend)<.81)continue;
  for(const dir of [.12,.21,.29,.35,.403]){
   const dx=dir*Math.cos(angle),dz=-dir*Math.sin(angle);
   if(!Number.isFinite(nav.elevation(x+dx,z+dz,y,.297))||
      !Number.isFinite(nav.elevation(x-dx,z-dz,y,.297)))break;
   width[i]=dir;
  }
 }
 // Both walkers, not just their midpoint, must clear each jamb. A
 // small obstruction can fit between three independent width samples.
 const raw=width.slice(),reach=Math.ceil(.74/beat);
 for(let i=0;i<width.length;i++){
  for(let j=Math.max(0,i-reach);j<=Math.min(i+reach,raw.length-1);j++)
   width[i]=Math.min(width[i]!,raw[j]!);
 }
 // Smooth the envelope in both directions so the same pose is obtained
 // on a seek, a paused frame or switching focus to the other walker.
 const step=beat*.334;
 for(let i=1;i<width.length;i++)width[i]=Math.min(width[i]!,width[i-1]!+step);
 for(let i=width.length-2;i>=0;i--)width[i]=Math.min(width[i]!,width[i+1]!+step);
 cache.set(line,width);
 return width;
}
function clearance(width:Float32Array,t:number){
 const k=Math.floor(t/beat),p=t/beat-k;
 return width[k]!*(1-p)+width[k+1]!*p;
}

export function keepPace(nav:TownPath,line:Trail,t:number,id:string,waiting:boolean,others:readonly Passer[]){
 const group=[{id,waiting,offset:0},...others].map(p=>({
  id:p.id,waiting:p.waiting,wanted:clamp(t+p.offset*line.duration,line.duration),
 })).sort((a,b)=>a.wanted-b.wanted||Number(a.id>b.id)-Number(a.id<b.id));
 const duration=line.duration,mid=(group[0]!.wanted+group.at(-1)!.wanted)*.5;
 let side=0;
 if(group.length===2&&group[1]!.wanted-group[0]!.wanted<1.32){
  const width=ribbon(nav,line);
  side=clearance(width,mid);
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
