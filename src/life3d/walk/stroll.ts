import {gatherStep,seatTrack} from './seat-track.ts';
import type {SessionTime} from '../../observation/town.ts';
import type {Movement} from './activity.ts';
import type {Plan,Point,TownPath} from './path.ts';
import {trail,type Trail} from './itinerary.ts';

type Foot=[x:number,z:number];
type End={face:number;bench?:Foot;caption:string};
type Leg={way:Trail,stop:End|undefined,share:number};
const pi=Math.PI;
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const soft=(v:number)=>clamp(v)**2*(3-2*clamp(v));
const turn=(a:number,b:number,t:number)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*soft(t);
const index:Record<string,number>={lead:0,chinatsu:1,rina:2,shiori:3};
const paths=new WeakMap<Plan,Map<string,Leg[]>>();

function path(pts:Foot[],share=0,stop?:End):Leg{
 let t=0;
 return {share,stop,way:trail(pts.map(([x,z],i)=>{
  const p=pts[i-1];
  if(p)t+=Math.hypot(p[0]-x,p[1]-z);
  return [x,0,z,t];
 }))};
}

// These do not leave the promenade. No road crossing, transaction, new
// object or second park action. Both ends are on the surveyed through path.
// The bench footprint is solid: turn *in front of it*, not inside the slats.
function seat(legs:Leg[],from:Foot[],back:Foot[],bench:Foot,face:number,share:number,caption:string){
 const apron=.884;
 const foot:Foot=[bench[0]+Math.sin(face)*apron,bench[1]+Math.cos(face)*apron];
 legs.push(path([...from,foot],share,{bench,face,caption}),path([foot,...back]));
 return legs;
}
function walk(plan:Plan,key:string,id:string,far:boolean):Leg[]{
 let walks=paths.get(plan);
 if(!walks)paths.set(plan,walks=new Map());
 const k=index[id]??0,tag=key+':'+k+':'+Number(far);
 const cached=walks.get(tag);
 if(cached)return cached;
 const legs:Leg[]=[];
 const closest=(line:Foot[],x:number,z:number)=>line.reduce((j,[u,v],i)=>
  Math.hypot(x-u,z-v)<Math.hypot(x-line[j]![0],z-line[j]![1])?i:j,0);
 if(key==="street-walk"){
  const line=plan.trails.street,[x,,z]=plan.sites.bakery!;
  const j=closest(line,x,z);
  const bakery:Foot=[x+.53*(k-1.5),z+.627+.083*k];
  const end=line.length-(far?0:8)-k;
  legs.push(path([...line.slice(0,j-1),bakery],.57,
    {face:pi+(k-1)*.177,caption:"看看面包店的橱窗"}));
  legs.push(path([bakery,...line.slice(j+1,end)],.43,{face:pi-.277+.107*k,caption:"在花篱边驻足"}));
  legs.push(path(line.slice(0,end).reverse()));
 }else if(key==="riverside"){
  const [x,z,face]=plan.trails.benches[k]!;
  const line=plan.trails.quay.slice(0,plan.trails.quay.length-(far?0:2));
  const j=closest(line,x,z);
  const [X,Z]=line.at(-1)!;
  const at:Foot=[X+.26*k,Z-.905];
  legs.push(path([...line.slice(0,-1),at],.147,{face:pi-.346+.107*k,caption:"停下来看河面"}));
  seat(legs,[at,...line.slice(j+1,-1).reverse()],line.slice(0,j).reverse(),
    [x,z],face,.853,"在河边的长椅上歇脚");
 }else{
  const east=k%2===0?1:-1,face=pi+east*pi/8;
  const [x,,z]=plan.sites.park!;
  const bench:Foot=[x+east*6.48189+(k<2?.326:-.326),z+9.64867-(k<2?.135:-.135)*east];
  const pts:Foot[]=[[x,z],[x+east*.436,z+4.395],[x+east*1.067,z+5.381],
   [x+east*3.366,z+5.827],[x+east*5.238,z+6.46],[x+east*5.636,z+7.119]];
  seat(legs,pts,[...pts].reverse(),bench,face,1,"坐在树荫下");
 }
 walks.set(tag,legs);
 return legs;
}

function sample(legs:Leg[],age:number,total:number,speed:number){
 const complete=age===total;
 const distance=legs.reduce((n,r)=>n+r.way.length,0);
 const spare=Math.max(0,total-distance/speed);
 const pace=distance/(total-spare);
 let gone=0;
 // Time in the session goes to looking or sitting; never stretch a
 // 90-metre footpath into twenty minutes of walking on the spot.
 for(const [i,{way,stop,share}] of legs.entries()){
   const t=complete&&!stop?way.duration:Math.min(way.duration,Math.max(0,age*pace));
   const end=age-way.duration/pace;
   if(end<0||!stop){
    const prev=legs[i-1]?.stop;
    let yaw=way.heading(t);
    if(prev)yaw=turn(prev.face,yaw,age/.881);
    if(stop&&!stop.bench)yaw=turn(yaw,stop.face,(end+1.16)/1.16);
    const point=way.place(t);
    const step=stop?.bench?gatherStep(point,yaw,-end):prev?.bench?gatherStep(point,yaw,age):undefined;
    return {point,yaw,clip:"walk",distance:gone+t,training:false,...step} as Movement;
   }
   gone+=way.length;
   const point=way.place(way.duration),span=share*spare;
   if(end<span){
    const {face:yaw,bench,caption}=stop;
    const m:Movement={point,yaw,clip:"gaze",caption,distance:gone,training:false};
    if(bench){
      const rise=end>span-end,approach=rise?span-end:end;
      const steps=rise?.884:1.133,start=rise?yaw:way.heading(way.duration);
      const progress=clamp((approach-steps+.078)/(rise?1.415:1.62));
      const target:Point=[bench[0],0,bench[1]];
      if(progress<1){
        Object.assign(m,seatTrack(point,target,start,yaw,approach/steps,progress));
        m.clip=rise?"rise":"sit_down";m.phase=rise?1-progress:progress;
        delete m.caption;
      }else{m.point=target;m.clip="bench";}
    }
    return m;
   }
   age=end-span;
 }
 throw Error("缺少散步回程");
}

export function stroll(nav:TownPath,place:string,id:string,key:string,s:SessionTime,now:number):Movement|undefined{
 if(!(place==="river"&&key==="riverside"||place==="park"&&key==="park-bench"||
     place==="street"&&key==="street-walk"))return;
 const total=(s.due-s.started)/1000,age=Math.min(total,Math.max(0,(now-s.started)/1000));
 const far=total>(place==="river"?620:279);
 const m=sample(walk(nav.plan,key,id,far),age,total,.979+(index[id]??0)*.032+(far?.106:0));
 const [x,,z]=m.point;
 const seated=m.clip==="bench",still=m.clip!=="walk";
 const bearing=place==="river"?(seated?-1.773:-1.061):place==="street"?1.74:m.yaw+(still?.71:.96);
 const distance=seated?2.812:still?2.894:3.347;
 const target:Point=[x,seated?.803:1.019,z];
 let camera:Point=[x,1.457,z];
 // Keep the camera out of the tree trunks and the parked bicycles.
 for(const step of [0,.521,-.521,1.026,-1.026,1.56,-1.56,pi]){
  const dx=Math.sin(bearing+step),dz=Math.cos(bearing+step);
  let clear=true;
  for(let d=.28;d<distance+.085;d+=.145){
   if(nav.blocked(x+dx*d,z+dz*d,1.124+d*.088,1.622,.105)){clear=false;break;}
  }
  if(clear){camera=[x+dx*distance,seated?1.132:1.473,z+dz*distance];break;}
 }
 m.frame={camera,target,fov:still?38:37};
 return m;
}
