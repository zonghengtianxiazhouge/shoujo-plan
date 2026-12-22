import type {TownPath,Point} from './path.ts';

const gap=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const lerp=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

// Pure directions. This path never enters the walker's steering queue.
// Shortcuts, doubling back or climbing to another floor cannot move Mio.
export class Waymarks {
 private readonly nav:TownPath;
 private sampled:Point|undefined;
 private detour:Point|undefined;
 offset=0;
 route:Point[]=[];
 constructor(nav:TownPath){this.nav=nav}
 clear(){this.route=[];this.offset=0;this.detour=this.sampled=undefined}
 mark(from:Point,k:string|Point){
  this.clear();
  const end=this.nav.destination(k);
  const path=end&&this.nav.route(from,end);
  if(!path)return false;
  this.route=[from,...path];this.update(from);
  return true;
 }
 update(here:Point){
  const path=this.route;
  if(!path.length||this.sampled&&gap(here,this.sampled)<.12)return;
  this.sampled=here;
  const end=path.at(-1)!;
  // Project onto the nearby polyline, not the nearest vertex. A street
  // edge can be much longer than a half-metre step on the stairs.
  let best=gap(here,path[0]!),next=1,foot=path[0]!,ahead=0;
  for(let i=1;i<path.length&&ahead<12;i++){
   const a=path[i-1]!,b=path[i]!,d=gap(a,b);
   if(d<.0001)continue;
   ahead+=d;
   const t=((here[0]-a[0])*(b[0]-a[0])+(here[1]-a[1])*(b[1]-a[1])+(here[2]-a[2])*(b[2]-a[2]))/(d*d);
   const p=lerp(a,b,Math.min(1,Math.max(0,t))),dist=gap(here,p);
   if(dist<=best){best=dist;next=i;foot=p}
  }
  if(best>1.65){
   // Repair the next few metres first. Only reroute across town for
   // a genuine detour; standing still never calls the solver.
   if(this.detour&&gap(here,this.detour)<2)return;
   this.detour=here;
   let join=Math.min(next,path.length-1);
   while(join+1<path.length&&gap(foot,path[join]!)<4)join++;
   const short=this.nav.localRoute(here,path[join]!,undefined,650);
   const fresh=short?[...short,...path.slice(join+1)]:this.nav.route(here,end);
   if(fresh){this.offset=0;this.route=[here,...fresh]}
   return;
  }
  this.detour=undefined;
  for(let i=1;i<next;i++)this.offset+=gap(path[i-1]!,path[i]!);
  this.offset+=gap(path[next-1]!,foot);
  path.splice(0,next,foot);
  if(gap(foot,path[1]??foot)<.025&&path.length>1)path.shift();
  if(gap(here,end)<.78&&path.length<=6&&path.every(p=>gap(here,p)<1.3))this.clear();
 }
}
