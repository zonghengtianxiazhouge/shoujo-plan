import type {SessionTime} from '../../observation/town.ts';
import type { Movement } from './activity.ts';
import type {Plan,Point} from './path.ts';
import {trail} from './itinerary.ts';
import {course} from './track-club.ts';

const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const smooth=(t:number)=>clamp(t)**2*(3-2*clamp(t));
const tau=Math.PI*2;
const lanes:Record<string,number>={lead:1,shiori:2,chinatsu:4,rina:5};

type Circuit=ReturnType<typeof parkCircuit>;
const courses=new WeakMap<Plan,Circuit>();
function parkCircuit(plan:Plan){
 const measured=(nodes:[number,number][])=>{
  let d=0;
  return trail(nodes.map(([x,z],i)=>{
   if(i)d+=Math.hypot(x-nodes[i-1]![0],z-nodes[i-1]![1]);
   return [x,0,z,d];
  }));
 };
 const loop=measured(plan.trails.loop),ramp=measured(plan.trails.entry);
 const length=loop.length;
 const xy=(s:number)=>loop.place((s%length+length)%length);
 function run(s:number,file:number){
  const d=s+file*.74,[x,,z]=xy(d),[u,,v]=xy(d-1.69),[X,,Z]=xy(d+1.69);
  const yaw=Math.atan2(X-u,Z-v);
  return {x:x+file*.697*Math.cos(yaw),z:z-file*.697*Math.sin(yaw),yaw};
 }
 function enter(t:number,file:number):Point{
  const [x,,z]=ramp.place(ramp.length*t);
  const q=run(0,file),p=xy(0);
  const r=smooth(t);
  return [x+(q.x-p[0])*r-file*.717*(1-r),0,z+(q.z-p[2])*r];
 }
 return {run,enter,length,seconds:ramp.length/1.12};
}

// This samples the committed session, not a second clock. The inner and
// outer pairs have different paces. Lanes 3 and 6 are the club's through
// lanes. Distance here drives shoes only, never a credit or a lap record.
export function exercise(plan:Plan,venue:string,id:string,key:string,session:SessionTime,now:number):Movement|undefined{
 const lane=lanes[id];
 if(!lane||!["warm-up","cool-down","track","field-stroll","park-run"].includes(key))return;
 const park=venue==="park";
 if(!park&&venue!=="field")return;
 const walking=key==="field-stroll",rest=key==="warm-up"||key==="cool-down";
 let circuit=park?courses.get(plan):undefined;
 if(park&&!circuit){circuit=parkCircuit(plan);courses.set(plan,circuit);}
 const {oval}=plan;
 const file=(lane>3?lane-1:lane)-2.5;
 const radius=oval.inside+(lane-.5)*oval.lane;
 const side=lane>2?1:-1;
 const length=circuit?.length??tau*radius+2*oval.straight;
 const t=Math.max(0,(now-session.started)/1000),duration=(session.due-session.started)/1000;
 const z0=-129.64+(lane-3)*.435;
 const start:Point=circuit?circuit.enter(0,file):[132.37,0,-129.1+(lane-3)*.867];
 const join:Point=circuit?circuit.enter(1,file):[oval.x-radius,0,z0];
 const entry=circuit?.seconds??6.55;
 const span=Math.max(.001,duration-2*entry);
 const before=t<entry;
 if(rest||before||t>duration-entry){
  const inbound=before||key==="warm-up";
  const a=rest?0:clamp((before?t:duration-t)/entry);
  // Fan out from the entrance and meet at the same gate after the run.
  const [x,,z]=circuit?circuit.enter(a,file):[start[0]+(join[0]-start[0])*a,0,start[2]+(join[2]-start[2])*a];
  const turn=circuit?circuit.run(0,file).yaw:Math.PI;
  const heading=Math.atan2(join[0]-start[0],join[2]-start[2])+(inbound?0:Math.PI);
  const yaw=heading+Math.atan2(Math.sin(turn-heading),Math.cos(turn-heading))*smooth((a-.81)/.19);
  return {point:[x,0,z],yaw:rest?(park?2.21:1.267):yaw,clip:rest?"breathe":"walk",
    distance:Math.hypot(x-start[0],z-start[2])*(before?1:-1)+8,training:!walking};
 }
 const base=park?1.932:walking?1.079:side>0?2.02:1.707;
 const standard=circuit?.length??2*oval.straight+tau*(oval.inside+(side>0?4:1)*oval.lane);
 const laps=Math.round(span*base/standard);
 const u=clamp((t-entry)/span);
 const phase=tau*u;
 // Hold the group's mean pace, not a rigid formation. The small change
 // in lead dies away at the finish; even an abbreviated period stays finite.
 const distance=laps>0?u*laps*length+(lane%2?1:-1)*.97*Math.sin(phase*(laps+1))+1.3*Math.sin(phase*laps*2)
   :(t-entry)*base;
 if(circuit){
  const {x,z,yaw}=circuit.run(distance,file);
  return {point:[x,0,z],yaw,distance,clip:"jog",training:true};
 }
 const p=course(oval,radius,distance-oval.straight/2+oval.z-z0);
 return {point:[p.x,0,p.z],yaw:Math.atan2(p.dx,p.dz),distance,clip:walking?"walk":"jog",training:!walking};
}
