import {Traffic} from '../../src/life3d/walk/traffic.ts';
import {TownPath} from '../../src/life3d/walk/path.ts';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const plan=JSON.parse(fs.readFileSync((process.argv[2]??'assets/life3d')+'/plan.json','utf8'));
const simulation=new Traffic(plan);
const {cars,crossings}=simulation;
const units=c=>[[Math.sin(c.angle),Math.cos(c.angle)],[Math.cos(c.angle),-Math.sin(c.angle)]];
function overlap(a,b){
 const A=units(a),B=units(b);
 const width=([i,j],x,z)=>Math.abs(i*x+j*z);
 return [...A,...B].every(([x,z])=>{
  const along=axes=>1.76*width(axes[0],x,z)+.85*width(axes[1],x,z);
  return Math.abs((b.x-a.x)*x+(b.z-a.z)*z)<along(A)+along(B);
 });
}
const crossed=new Set(),road=new Set();
const events=[];
assert.equal(plan.items.filter(t=>t[0]==='railNoteApproach').length,6);
const starts=cars.map(c=>c.distance);
const [homeX,,homeZ]=plan.sites.room;
let doorTime=0,station=0,closest=99;
for(let n=0;n<720*20;n++){
 simulation.update(.05,homeX,homeZ);
 if(events.at(-1)!==simulation.announcement)events.push(simulation.announcement);
 if(simulation.announcement==='Stop')assert.equal(simulation.train,-5);
 if(simulation.train===-5)station++;
 if(simulation.door>0){
  assert.equal(simulation.train,-5,'doors opened off the platform');
  assert.equal(simulation.speed,0,'doors opened while moving');
  if(simulation.door>=.999)doorTime++;
 }
 for(const [i,X] of crossings.entries())if(Math.abs(simulation.train-X)<24){
  crossed.add(i);
  assert(simulation.arms[i]>.997,'gate open '+X+' '+n+' '+simulation.train);
 }
 cars.forEach((c,i)=>{
  const here=simulation.rail.nearest(c.x,c.z);
  if(here&&Math.abs(here.offset)<2)road.add(i);
  assert(!here||Math.abs(here.offset)>3.24||Math.abs(here.s-simulation.train)>20.2,'train-car conflict '+i);
  cars.slice(i+1).forEach((v,k)=>{
   const d=Math.hypot(c.x-v.x,c.z-v.z);
   closest=Math.min(closest,d);
   if(d<4.2)assert(!overlap(c,v),'car conflict '+n+' '+i+' '+(i+k+1)+' at '+[c.x,c.z,c.angle,v.x,v.z,v.angle]);
  });
 });
}
assert.equal(events[0],'Rest');
assert.deepEqual(events.slice(1,6),['Approach','Stop','Leave','Rest','Approach']);
const travelled=cars.map((c,i)=>c.distance-starts[i]);
console.log('12 min distances (m)',travelled.map(Math.round), 'closest m',closest.toFixed(2),'train passed',crossed.size,'car crossings',road.size,'dwell samples',station);
assert.equal(crossed.size,crossings.length);
assert(station>160&&doorTime>100,'no boarding interval');
assert.ok(travelled.every((d,i)=>d>2*plan.loops[i][0].reduce((l,q)=>l+q[2],0)),'each car must complete two laps');
assert.equal(road.size,6,'both directions of the north circuit cross the railway');
const nav=new TownPath(plan);
for(const [segments] of plan.loops.filter((_,i)=>i%3===0))for(const [x,z,d,t] of segments)for(let s=0;s<d;s+=.21){
 const u=x+Math.sin(t)*s,v=z+Math.cos(t)*s;
 assert.ok(!nav.blocked(u,v,.15,1.57,.89)&&!nav.water.inside(u,v),'lane obstacle or river: '+[u,v]);
}
// An occupied level crossing prevents descent; no hard-coded elapsed time can
// send the train through a person. It must subsequently reopen when cleared.
for(const [i,[s,x,z]] of plan.railStops.entries()){
 const rail=new Traffic(plan);
 // Probe both sides of the platform, including the west approach that
 // the initial train has already passed by the time play starts.
 rail.train=s-109;rail.served=s>0;
 for(let n=0;n<35*20;n++){
  rail.update(.05,x,z);
  assert(rail.train<s-24.5,'pedestrian interlock at '+s);
 }
 assert(rail.train>s-27.5&&rail.speed<.1&&rail.arms[i]===0,'approach occupied crossing '+s);
 for(let n=0;n<21*20;n++)rail.update(.05,homeX,homeZ);
 assert(rail.train>s+31&&rail.arms[i]===0,'release crossing '+s);
}
const test=new Traffic(plan),c=test.cars[0],base=c.distance,p=c.at(14);
for(let n=0;n<180;n++){
 test.update(.05,p.x,p.z);
 assert(!c.touches(p.x,p.z),'car did not yield');
}
assert(c.speed<.05&&c.distance-base>6,'no braking');
for(let n=0;n<180;n++)test.update(.05,homeX,homeZ);
assert(c.distance-base>20,'car did not restart');
// A car yielded at the crossing south of the apartment. The first
// 8.7 cm of the new path cut the bumper; all 8 old probe points missed.
const car=new Traffic(plan).cars[0];
const [A,B]=plan.departure;
const start=[A,0,B],end=[A+.97924432,0,B+.11990173];
Object.assign(car,{x:A-.98263657,z:B+2.0651418,angle:3.14159,speed:0});
const [x,,z]=start;
for(let i=0;i<=8;i++)assert(!car.touches(x+(end[0]-x)*i/8,z+(end[2]-z)*i/8));
assert(car.cuts(x,z,end[0],end[2]));
assert(car.cuts(end[0],end[2],x,z));
assert(!car.cuts(x,z,x+1,z-.5));
const path=nav.route(start,plan.sites.cafe.slice(0,3),(X,Z,pad,u=X,v=Z)=>car.cuts(u,v,X,Z,pad));
assert(path?.length);
let step=start;
for(const dest of path){
 assert(!car.cuts(step[0],step[2],dest[0],dest[2]),'routed through bumper');
 step=dest;
}
assert(Math.hypot(step[0]-plan.sites.cafe[0],step[2]-plan.sites.cafe[2])<.61);
console.log('OK: bumper corner, interlocks, station dwell, occupied track, release, pedestrian priority');
