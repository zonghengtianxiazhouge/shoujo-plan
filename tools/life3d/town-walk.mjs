import {Walker} from '../../src/life3d/walk/walker.ts';
import {shift,local,fromPaper,Shore} from '../../src/life3d/walk/geography.ts';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const plan=JSON.parse(fs.readFileSync((process.argv[2]??'assets/life3d')+'/plan.json','utf8'));
const ids=["room","residential","chinatsu-home","rina-home","shiori-home","street","school","canteen","classroom","library","rooftop","field","river","park","leisure","cinema","cafe","bookstore","commerce","convenience","supermarket","bakery"];
function journey(destinations,run=false){
 const w=new Walker(plan);
 let ticks=0,waits=0,levels=0,planning=0,worst=0;
 const stop=()=>w.person.map(v=>v.toFixed(2)).join(',');
 for(const id of destinations){
  const [a,b,c]=w.nav.goals[id];
  const started=performance.now();
  assert(w.guide(id),'no route from '+stop()+' to '+id);
  const ms=performance.now()-started;
  worst=Math.max(ms,worst);planning+=ms;
  let idle=0,lastY=w.person[1];
  while(w.route.length){
   const [x,y,z]=w.person;
   const dt=(ticks%5===0?.076:.038);
   w.frame(dt,0,0,run);ticks++;
   const [X,Y,Z]=w.person;
   if(w.held)waits++;
   if(Y!==lastY)levels++;
   lastY=Y;
   assert(Math.hypot(X-x,Z-z)<dt*(run?3.68:1.32),'unexpected speed');
   assert(Math.abs(Y-y)<.219,'floor jump '+id+' '+[x,y,z]+' -> '+stop());
   assert(Number.isFinite(w.nav.elevation(X,Z,Y)),'collision '+id+' '+stop());
   if(w.traffic.cars.some(v=>v.touches(X,Z)))throw Error('traffic intrusion '+id+' '+stop());
   if(!w.walking)idle+=dt;else idle=0;
   if(idle>45||ticks>400000)throw Error('stuck '+id+' '+stop()+' next '+w.route[0]+' cars '+JSON.stringify(w.traffic.cars.filter(q=>Math.hypot(q.x-X,q.z-Z)<9).map(q=>[q.x,q.z,q.angle,q.speed]))+' train '+w.traffic.train);
  }
  assert(Math.hypot(a-w.person[0],b-w.person[1],c-w.person[2])<.65,'missed '+id+' '+stop());
 }
 console.log(run?'jog':'walk',destinations.length,'destinations, metres',w.travelled.toFixed(1),'frames',ticks,'waiting',waits,'stairs',levels,'planning ms total/peak',Math.round(planning),Math.round(worst));
 return w;
}
assert.deepEqual(Object.keys(plan.sites).sort(),[...ids].sort());
journey(['room','school','classroom','library','canteen','station','studio','park','river','room']);
const there=journey([...ids,'room']);
assert(there.travelled>1000);
journey(['school','classroom','rooftop','library','canteen','room','cafe','room','supermarket','school','river','bookstore','room'],true);
journey([...ids].reverse(),true);
const detour=['farmstand','ajisai','school','art','gymnasium','pool','tennis','greenhouse','inaho','paddies','photoClub','station','flower','studio','tea','room'];
// A point-to-point detour could hide a blocked lane. Walk its centre line
// separately with 41 cm of clearance, including the bends by the well.
const domain=new Shore([plan.domain]);
let metres=0;
for(const [name,,points] of plan.alleys){
 for(let i=1;i<points.length;i++){
  const [a,b]=points[i-1],[c,d]=points[i];
  const n=Math.ceil(Math.hypot(c-a,d-b)/.1);
  for(let j=0;j<=n;j++){
   const x=a+(c-a)*j/n,z=b+(d-b)*j/n;
   if(!domain.inside(x,z))continue;
   if(j)metres+=Math.hypot(c-a,d-b)/n;
   assert.ok(Number.isFinite(there.nav.elevation(x,z,0,.41)),name+' obstruction: '+[x,z]);
  }
 }
}
// A person must actually cross the named deck, not take a detour to a
// neighbouring bridge. The railway viaduct is never a pedestrian shortcut.
const dry=plan.bridges.filter(([kind])=>kind!=='rail');
assert.equal(dry.filter(([kind])=>kind!=='plank').length,3);
assert.equal(dry.filter(([kind])=>kind==='plank').length,5);
const w=new Walker(plan);
function cross(name,[x,z],[X,Z],width){
 const d=Math.hypot(X-x,Z-z);
 for(const reverse of [false,true]){
  const start=reverse?[X,0,Z]:[x,0,z],end=reverse?[x,0,z]:[X,0,Z];
  w.person=start;
  assert.ok(w.guide(end),name+' has no route');
  let cut=false;
  const before=w.travelled;
  for(let i=0;i<Math.ceil((d+80)*30)&&w.route.length;i++){
   w.frame(.04,0,0,false);
   const [u,y,v]=w.person;
   const lateral=((u-x)*(Z-z)-(v-z)*(X-x))/d;
   const along=((u-x)*(X-x)+(v-z)*(Z-z))/d;
   if(Math.abs(along-d/2)<.07){assert.ok(Math.abs(lateral)<width,name+' missed the threshold');cut=true;}
   assert.ok(Number.isFinite(w.nav.elevation(u,v,y)),name+' out of bounds');
   assert(!w.traffic.onTrain(u,v)&&!w.traffic.cars.some(c=>c.touches(u,v)),name+' traffic');
  }
  assert.ok(cut&&!w.route.length&&w.travelled-before<d+13,name+' detour or obstruction: '+w.person);
 }
}
for(const [kind,width,path] of dry)cross(kind,path[0],path.at(-1),width/2);
// Trace *each* posted entrance in both directions, across the fence line.
for(const gate of [-77,-117,-165])cross('west '+gate,[1,gate],[11,gate],1.49);
cross('athletics',[128,-42],[128,-31],1.49);
cross('front',[56,-42],[56,-31],2.6);
// A wet bank can only have an opening opposite an actual bridge.
const opening=(x,z)=>dry.some(([,width,line])=>line.slice(1).some(([u,v],i)=>{
 const [a,b]=line[i],dx=u-a,dz=v-b;
 const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
 return Math.hypot(x-a-t*dx,z-b-t*dz)<=width/2;
}));
let controls=0;
for(const bank of [...plan.banks,...plan.ponds.map(([,ring])=>ring)]){
 const channel=new Shore([bank]);
 for(let i=1;i<bank.length;i++){
  const [a,b]=bank[i-1],[u,v]=bank[i],d=Math.hypot(u-a,v-b),n=Math.ceil(d/.095);
  for(let j=0;j<n;j++)for(const side of [-.35,.35]){
   const x=a+(u-a)*j/n+(v-b)*side/d,z=b+(v-b)*j/n-(u-a)*side/d;
   if(!domain.inside(x,z)||!channel.inside(x,z)||opening(x,z))continue;
   controls++;assert(!Number.isFinite(w.nav.elevation(x,z,0)), 'water walk: '+[x,z]);
  }
 }
}
assert(controls>15000);
const hub=plan.items.find(item=>item[0]==='millWheel');
assert.ok(plan.ponds.some(([h,ring])=>new Shore([ring]).inside(hub[1],hub[3])&&hub[2]-1.5<h));
const south=['station','mill','wisteria','cinema','room'];
const sidings=['lumber','station','railpath','field','room'];
assert.deepEqual(Object.keys(plan.visits).sort(),[...new Set([...detour,...south,...sidings].filter(id=>!plan.sites[id]))].sort());
journey(detour,true);
journey(south);
journey(sidings,true);
const [,u,,v,a]=plan.doors.find(([part,x,,z])=>part==='homeSlider'&&Math.hypot(x-plan.homes.room[0],z-plan.homes.room[2])<4);
const door=[u,v,a],[x,z]=shift(door,0,1.51);
w.person=[x,0,z];w.face=Math.PI+a;w.yaw=-a;
for(let i=0;i<123;i++)w.frame(1/60,1,0);
assert(local(door,w.person[0],w.person[2])[1]<-1,'manual entrance');
assert(w.guide('cafe'));
w.frame(.04,0,1);
assert(!w.route.length,'keyboard override');
const pin=(u,v)=>{const [x,z]=fromPaper(plan.frame,u,v);return w.guide([x,0,z]);};
for(const [u,v] of [[569,532],[688,667],[179,421]])assert(!pin(u,v),'cannot pin water');
assert(pin(625,650),'free map pin');
console.log('OK: seven journeys,',Math.round(metres),'m of lane centreline,',dry.length,'decks + five gates both ways,',controls,'bank samples and keyboard takeover');
