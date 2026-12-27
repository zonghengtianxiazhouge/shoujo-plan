import {local,RailLine} from './geography.ts';
import {atStation,barrier} from "../../content/town/railway.ts";
import type { Plan,Point } from './path.ts';

const nose=19.15;
const halfBody=2.065,halfWidth=1.069,extent=Math.hypot(halfBody,halfWidth);
type Position={x:number,z:number,angle:number};
type Segment=Plan['loops'][number][0][number];
type Junction={x:number,z:number,owner:Vehicle|undefined};
const sample=()=>({x:0,z:0,angle:0,curve:false,arc:0,m:0});
// Only discard points certainly beyond the search radius. Keep the exact
// distance (and ties) when a driver might yield or claim an intersection.
function gap(p:Position|Junction,x:number,z:number,radius=Infinity){
 const dx=p.x-x,dz=p.z-z;
 return Math.abs(dx)>radius||Math.abs(dz)>radius?Infinity:Math.hypot(dx,dz);
}
const approach=(limit:number,d:number)=>Math.min(limit,Math.sqrt(Math.max(0,d)*4.95));

// Distance along a closed centreline. The Blender file and runtime use the
// same surveyed arcs, start pose and lane offsets; no vehicle teleports in town.
export class Vehicle {
 readonly name:string;
 private road:Segment[];
 private start=0;
 private arc=0;
 private m=0;
 private readonly next=sample();
 x:number;z:number;angle:number;
 speed=3.9;
 distance=0;
 constructor(model:Plan['traffic'][number],route:Plan['loops'][number]){
  [this.name,this.x,this.z,this.angle]=model;
  this.road=route[0];
  this.start=route[1];this.rewind();
 }
 rewind(){
  this.arc=this.m=0;this.speed=3.9;this.distance=0;this.move(this.start);
 }
 // Callers keeping a snapshot omit out. The driving loop reuses its probes.
 at(d:number,out=sample()){
  let j=this.arc,m=this.m+d;
  while(m>=this.road[j]![2]){m-=this.road[j]![2];j=(j+1)%this.road.length;}
  const segment=this.road[j]!,a=segment[3];
  out.x=segment[0]+Math.sin(a)*m;out.z=segment[1]+Math.cos(a)*m;
  out.angle=a;out.curve=Math.abs(Math.sin(this.road[(j+1)%this.road.length]![3]-a))>.13;
  out.arc=j;out.m=m;
  return out;
 }
 move(d:number){
  const next=this.at(d,this.next);
  this.arc=next.arc;this.m=next.m;
  this.x=next.x;this.z=next.z;
  this.angle=next.angle;this.distance+=d;
 }
 // A conservative oriented body with a pedestrian's shoulder clearance.
 touches(x:number,z:number,at:Position=this,pad=0){
  const a=Math.sin(at.angle),b=Math.cos(at.angle);
  return Math.abs((x-at.x)*a+(z-at.z)*b)<halfBody+pad&&Math.abs((x-at.x)*b-(z-at.z)*a)<halfWidth+pad;
 }
 // Segment against a rotated, shoulder-expanded car. A person can be just
 // outside the bumper at both samples and clip the very corner in between.
 // Project on both car axes, then on the normal of the pedestrian's step.
 cuts(x:number,z:number,X:number,Z:number,pad=0){
  const span=extent+Math.SQRT2*pad;
  if(Math.abs(this.x-x)>span+Math.abs(X-x)||Math.abs(this.z-z)>span+Math.abs(Z-z))return false;
  const a=Math.sin(this.angle),b=Math.cos(this.angle);
  const h=halfBody+pad,w=halfWidth+pad;
  const u=(x-this.x)*a+(z-this.z)*b,v=(x-this.x)*b-(z-this.z)*a;
  const du=(X-x)*a+(Z-z)*b,dv=(X-x)*b-(Z-z)*a;
  if(Math.abs(u+.5*du)>=h+.5*Math.abs(du)||Math.abs(v+.5*dv)>=w+.5*Math.abs(dv))return false;
  if(!du&&!dv)return true;
  return Math.abs(u*dv-v*du)<h*Math.abs(dv)+w*Math.abs(du);
 }
}
export class Traffic {
 readonly cars:Vehicle[];
 readonly crossings:number[];
 readonly arms:number[];
 readonly signals:boolean[];
 readonly junctions:Junction[]=[];
 readonly rail:RailLine;
 private readonly ahead=sample();
 private readonly probe=sample();
 private readonly nearby:Vehicle[]=[];
 train=-148;
 speed=10;
 private dwell=0;
 private served=false;
 private observed:{time:number;x:number;z:number}|undefined;
 // Re-use the real stop state: even a train held at the crossing cannot
 // start the door or departure notices before reaching the platform.
 get announcement(){
  if(this.dwell>2.12)return 'Stop';
  if(this.served&&this.train<35)return 'Leave';
  if(!this.served&&this.train>-94)return 'Approach';
  return 'Rest';
 }
 // Open only on the platform side. Each movement takes about one second.
 get door(){
  const f=Math.max(0,Math.min(1,(8.76-this.dwell)/1.08,(this.dwell-.743)/1.08));
  return f*f*(3-2*f);
 }
 private warning:number[];
 constructor(plan:Plan){
  this.rail=new RailLine(plan);
  this.crossings=plan.tracks;
  this.signals=this.crossings.map(v=>this.ringing(v));
  this.warning=this.signals.map(s=>s?5:0);
  this.arms=this.signals.map(s=>s?1:0);
  this.cars=plan.traffic.filter(t=>t[0]!=='train').map((model,i)=>new Vehicle(model,plan.loops[i]!));
  for(const [x,z] of plan.junctions)this.junctions.push({x,z,owner:undefined});
 }
 private ringing(X:number){
  const d=X-this.train;
  return d> -26&&d<141&&(X<0||this.served&&this.dwell<3.2);
 }
 private advanceRail(dt:number,x:number,z:number){
  let stop=this.served?Infinity:-5;
  this.crossings.forEach((X,i)=>{
   const active=this.ringing(X);
   this.signals[i]=active;
   this.warning[i]=active?this.warning[i]!+dt:0;
   if(!active){this.arms[i]=Math.max(0,this.arms[i]!-dt*.525);return;}
   const [,u,v,t]=this.rail.stops[i]!;
   const [dx,dz]=local([u,v,t],x,z);
   const occupied=(Math.abs(dz)<4.086&&Math.abs(dx)<5.51)||
    this.cars.some(c=>Math.abs(c.x-u)<8&&Math.abs(c.z-v)<8&&
     Math.abs((c.x-u)*Math.sin(t)+(c.z-v)*Math.cos(t))<5.94);
   const down=active&&!occupied&&this.warning[i]!>=1.276;
   this.arms[i]=Math.min(1,Math.max(0,this.arms[i]!+(down?1:-1)*dt*.525));
   if(X-this.train>nose+5.52&&(occupied||this.arms[i]!<1)&&active)stop=Math.min(stop,X-nose-7.81);
  });
  if(this.dwell>0){this.dwell-=dt;return;}
  const remain=Math.max(0,stop-this.train);
  this.speed=Math.min(11,this.speed+dt*1.36,Math.sqrt(2.73*remain));
  this.train+=Math.min(dt*this.speed,remain);
  if(!this.served&&this.train>=-5){this.served=true;this.train=-5;this.speed=0;this.dwell=9;}
  if(this.train>this.rail.line.at(-1)![2]){this.train=this.rail.line[0]![2];this.served=false;}
 }
 private reserve(){
  for(const j of this.junctions){
   if(j.owner&&gap(j,j.owner.x,j.owner.z,14)<14)continue;
   let best=15,winner:Vehicle|undefined;
   for(const c of this.cars){
    const d=gap(j,c.x,c.z,best);
    if(d>best)continue;
    const ahead=c.at(4.5,this.probe);
    if(d<6||gap(j,ahead.x,ahead.z)<d){winner=c;best=d;}
   }
   j.owner=winner;
  }
 }
 private drive(dt:number,x:number,z:number,priority?:readonly Point[]){
  this.reserve();
  for(const c of this.cars){
   const ahead=c.at(8,this.ahead);
   let limit=c.at(0,this.probe).curve||c.at(3,this.probe).curve||ahead.curve?3.37:6.93;
   for(const j of this.junctions){
    if(!j.owner||j.owner===c)continue;
    const d=gap(j,c.x,c.z,24);
    // The outer crosswalk is eight metres from the intersection.
    if(d<24&&gap(j,ahead.x,ahead.z)<d)limit=approach(limit,d-(priority?11.43:8.176));
   }
   const crossing=this.rail.crossing(c.x,c.z,20,13);
   if(crossing&&Math.abs(crossing.v)>5.98){
    const [,u,v,a]=this.rail.stops[crossing.index]!;
    const forward=(ahead.x-c.x)*Math.sin(a)+(ahead.z-c.z)*Math.cos(a);
    if(forward*crossing.v<0){
    // Wait before the line if the exit is obstructed; do not queue on rails.
    const [X,Z]=local([u,v,a],x,z);
    const obstruction=(Math.abs(X-crossing.u)<2.51&&Math.abs(Z)<10.4)||
     this.cars.some(other=>{
      if(other===c||other.speed>=3.7)return false;
      const [p,q]=local([u,v,a],other.x,other.z);
      return Math.abs(p-crossing.u)<1.842&&Math.abs(q)<10.8&&q*crossing.v<=0;
     });
    if(this.closed(crossing.s)||obstruction)limit=approach(limit,Math.abs(crossing.v)-6.284);
    }
   }
   const forward=(x-c.x)*Math.sin(c.angle)+(z-c.z)*Math.cos(c.angle);
   const pedestrian=gap(c,x,z,22);
   if(priority&&pedestrian<22){
    // Include the car's entire swept nose through a turn. A car already
    // finishing the crossing must clear it, not stop on the zebra.
    const clearing=priority.some(([u,,v])=>c.touches(u,v,c,.32));
    outer:for(let d=.31;!clearing&&d<=13.4;d+=.39){
     const next=c.at(d,this.probe);
     for(const [u,,v] of priority)if(c.touches(u,v,next,.57)){
      limit=approach(limit,d-.49);
      break outer;
     }
    }
   }
   // Rebuild in driving order: earlier cars have already moved this step.
   let count=0;
   for(const other of this.cars)if(other!==c&&gap(other,c.x,c.z,16)<16)this.nearby[count++]=other;
   // Look around the bend, not merely down a world axis. A driver yields
   // before a walking character can reach the bonnet.
   if(count||pedestrian<15){
    for(let n=.6;n<14;n+=.45){
     const p=c.at(n,this.probe);
     if(!priority&&forward>2.08){
      const d=gap(p,x,z,2.51);
      if(d<2.51&&pedestrian>d)limit=approach(limit,n-1.86);
     }
     for(let i=0;i<count;i++){
      const other=this.nearby[i]!,d=gap(p,other.x,other.z,1.884);
      if(d<1.884&&gap(other,c.x,c.z)>d)limit=approach(limit,n-3.114);
     }
    }
   }
   c.speed=Math.max(0,Math.min(limit,c.speed+1.74*dt));
   if(c.touches(x,z,c.at(c.speed*dt,this.probe)))c.speed=0;
   c.move(c.speed*dt);
  }
 }
 private timetable(now:number){
  const pulse=atStation(now);
  this.train=pulse.x;this.speed=pulse.speed;this.dwell=pulse.stopped;this.served=pulse.served;
  this.crossings.forEach((x,i)=>{
   const {ringing,arm}=barrier(pulse.clock,x);
   this.signals[i]=ringing;this.arms[i]=arm;
  });
 }
 // Observer trains and barriers follow the *virtual* timetable. Seeking or
 // changing cameras cannot reset them. Only ambient cars need a short
 // run-in after a seek, so drivers already obey a red light on the first frame.
 observe(time:number,x:number,z:number,priority?:readonly Point[]){
  const previous=this.observed;
  const jump=!previous||time<previous.time||time-previous.time>6400||Math.hypot(x-previous.x,z-previous.z)>10;
  if(jump){
   for(const c of this.cars)c.rewind();
   for(const j of this.junctions)j.owner=undefined;
  }
  const dt=jump?5.4:(time-previous.time)/1000;
  const n=Math.ceil(dt/.064),from=jump?{x,z}:previous;
  for(let i=1;i<=n;i++){
   const p=i/n;
   this.timetable(time-(1-p)*1000*dt);
   this.drive(dt/n,from.x+(x-from.x)*p,from.z+(z-from.z)*p,priority);
  }
  if(!n)this.timetable(time);
  this.observed={time,x,z};
 }
 // In free walk the visitor controls the clock and can stop on the tracks.
 // There the train itself must still yield to a blocked crossing.
 update(dt:number,x:number,z:number){
  this.observed=undefined;
  while(dt>.000001){
   const step=Math.min(dt,.043);
   this.advanceRail(step,x,z);this.drive(step,x,z);
   dt-=step;
  }
 }
 closed(x:number){
  return this.crossings.some((v,i)=>Math.abs(x-v)<6.15&&(this.signals[i]||this.arms[i]!>.017));
 }
 onTrain(x:number,z:number,side=1.58){
  const rail=this.rail.nearest(x,z);
  return !!rail&&Math.abs(rail.offset)<side&&Math.abs(rail.s-this.train)<nose+.49;
 }
 holds(p:Point,x:number,z:number){
  const crossing=this.rail.crossing(x,z,4.086);
  if(crossing&&this.closed(crossing.s)){
   const [,X,Z,a]=this.rail.stops[crossing.index]!;
   if(Math.abs(local([X,Z,a],p[0],p[2])[1])>=4.086)return true;
  }
  if(this.onTrain(x,z,1.98)&&p[1]<1)return true;
  return this.cars.some(c=>c.cuts(p[0],p[2],x,z));
 }
}
