// Compile the walker's surveyed collision field into a compact, bidirectional
// door-to-door timetable. Neither A*, the scene nor a renderer runs in a life wake.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {TownPath} from '../../src/life3d/walk/path.ts';
import {covered,local} from '../../src/life3d/walk/geography.ts';
import {pace} from '../../src/life3d/walk/stairs.ts';
import {places} from '../../src/content/town/map.ts';

const plan=JSON.parse(readFileSync((process.env.AONIWA_OUT??'assets/life3d')+'/plan.json','utf8'));
const nav=new TownPath(plan);
const ids=Object.keys(places);
const campus=ids.filter(k=>places[k].parent==='school');
const outer=ids.filter(k=>!campus.includes(k));
const clean=n=>Math.round(n*10000)/10000;
const leg=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const spot=k=>plan.sites[k].slice(0,3);
const cap=([x,y,z])=>covered(plan,x,y,z);
const times=[],traces=[],crossings=[];

// Measure the actual approach to the barrier in each direction. The
// surveyed footway may bend; a world-axis estimate is not a travel time.
function gate(points,from,to,duration){
 const passed=[];
 for(const [axis,...frame] of plan.railStops){
  const marks=points.map(([x,,z,t])=>[...local(frame,x,z),t]);
  function reaches(z){
   const times=[];
   for(let i=1;i<marks.length;i++){
    const [x,a,t]=marks[i-1],[u,b,s]=marks[i];
    if((a<z)===(b<z))continue;
    const r=(z-a)/(b-a);
    if(Math.abs(x+(u-x)*r)<5.51)times.push(t+(s-t)*r);
   }
   return times;
  }
  for(const time of reaches(0)){
   const arms=[...reaches(-5.24),...reaches(5.24)].sort((a,b)=>a-b);
   const out=arms.findLast(t=>t<time),end=arms.find(t=>t>time);
   assert.ok(out>=0&&end<=duration,from+' / '+to+' must pass both arms');
   // Include rain and the worst-case rounding of a sixteenth of a minute.
   assert.ok((end-out)*(1.12+1.875/duration)<9.7,from+' / '+to+' clearance');
   passed.push([from,to,axis,clean(out/duration),clean(1-end/duration)]);
  }
 }
 assert.ok(passed.length<=1,from+' / '+to+' needs multiple gates');
 crossings.push(...passed);
}
function trace(from,to){
 const origin=spot(from),dest=spot(to);
 const path=nav.route(origin,dest);
 assert.ok(path?.length,from+' → '+to);
 assert.deepEqual(path.at(-1),dest);
 let length=0,duration=0,wet=0,p=origin;
 const points=[[...origin,0]];
 for(const q of path){
  // Approximate a footstep on each tread and the same 1.31 m/s pavement
  // gait as free walking. Only the portion exposed to rain has a slow rate.
  const d=leg(p,q),mid=p.map((a,j)=>(a+q[j])/2);
  const seconds=d/pace(plan,...mid,false);
  duration+=seconds;
  wet+=cap(mid)?0:seconds;
  length+=d;
  if(d>.0001){
   const a=points.at(-2),b=points.at(-1),c=[...q,duration];
   if(a&&c.every((v,i)=>Math.abs((b[i]-a[i])*(duration-b[3])-(v-b[i])*(b[3]-a[3]))<1e-6))points.pop();
   points.push(c);
  }
  p=q;
 }
 // Sixteenths of a minute are integral in both virtual ms and binary
 // arithmetic. Freeze the actual leg budget on departure (including rain).
 const minutes=Math.max(1,Math.round(duration/3.75))/16;
 const rain=Math.round((duration+wet*.12)/3.75)/16;
 gate(points,from,to,duration);
 times.push([from,to,minutes,Math.max(minutes,rain),Math.round(length*10)/10]);
 traces.push('  '+JSON.stringify(from+'>'+to)+':'+JSON.stringify(points.map(([x,y,z,t])=>[x,y,z,clean(t)]))+',');
}
for(const zone of [outer,['school',...campus]]){
 for(const [i,a] of zone.entries())for(const b of zone.slice(i+1))trace(a,b);
}
const marker='// Generated from assets/life3d/plan.json by node tools/life3d/town-footways.mjs. Both directions.\n';
const files={
 'src/content/town/footways.ts':marker+'// from, to, dry minutes, wet minutes, metres along the ground\nexport const footways:[string,string,number,number,number][]=[\n'+times.map(t=>'  '+JSON.stringify(t)+',').join('\n')+'\n];\n'+
   '// from, to, rail chainage, fraction to near arm forward / backward\nexport const crossings:[string,string,number,number,number][]=[\n'+crossings.map(t=>'  '+JSON.stringify(t)+',').join('\n')+'\n];\n',
 'src/life3d/walk/lanes.ts':marker+'// x, floor, z, elapsed seconds on the surveyed path\nexport const lanes:Record<string,[number,number,number,number][]>= {\n'+traces.join('\n')+'\n};\n'
};
for(const [file,body] of Object.entries(files)){
 if(process.argv.includes('--check'))assert.ok(body===readFileSync(file,'utf8').replaceAll('\r',''),file+' needs a new survey');
 else writeFileSync(file,body);
}
console.log(ids.length+' sites · '+times.length+' paths · '+times.reduce((s,t)=>s+t[4],0).toFixed(1)+' m');
