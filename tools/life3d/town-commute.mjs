import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {TownPath} from '../../src/life3d/walk/path.ts';
import {makeGround} from '../../src/life3d/walk/ground.ts';
import {edges} from '../../src/content/town/map.ts';
import {passages,travelCamera} from '../../src/life3d/walk/commute.ts';
import {along} from '../../src/life3d/playback.ts';

const dir=process.argv[2]??'assets/life3d';
const plan=JSON.parse(readFileSync(dir+'/plan.json'));
const bytes=readFileSync(dir+'/town.glb');
const doc=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const prototypes=new Map(doc.scene.children.map(mesh=>[mesh.name,mesh.geometry]));

const nav=new TownPath(plan),surface=makeGround(plan,prototypes);
const shots=new Map();
for(const [a,b,m,...ss] of passages)ss.forEach((q,i)=>{if(!shots.has(q))shots.set(q,a+'>'+b+':'+i)});
const {clips}=JSON.parse(readFileSync('assets/life3d/motions.json'));
const stride=clips.walk.stride/clips.walk.seconds;
assert.equal(edges.length,2*passages.length);
for(const {from,to,minutes} of edges){
 const [a,,main,...ss]=passages.find(([a,b])=>(from===a&&to===b)||(from===b&&to===a));
 const leg={nodes:[from,to],leg:0,legMs:minutes*60000};
 for(const rate of [1,120]){
  const trip=travelCamera(),windows=new Set();
  for(let i=0;i<=31;i++){
   const j={...leg,legProgress:i/31};
   const seconds=j.legProgress*minutes*60/rate;
   const shot=trip(j,0,rate,seconds,stride);
   const still=trip(j,0,rate===120?1:120,seconds,stride);
   assert.deepEqual(still,shot,'a paused clock moved the camera');
   const next=trip(j,0,rate,seconds+.02,stride);
   assert.ok(Math.abs(next.distance-shot.distance-.02*stride)<1e-6,'metres must follow real seconds');
   assert.equal(shot.reverse,from!==a);
   windows.add(shot.anchor);
  }
  const expected=ss.map(s=>s.anchor);
  if(from!==a)expected.reverse();
  const budget=minutes*60/rate;
  assert.deepEqual([...windows],budget<7?[ss[main].anchor]:budget<11&&ss.length>2?[expected[0],expected.at(-1)]:expected);
 }
}
// Sweep both the walker and the observer lens down the whole strip.
// The car check includes empty stretches of a live lane, not just the
// moving objects that happen to be in shot in one captured frame.
const curves=plan.loops.flatMap(([t])=>t);
const car=(x,z,r)=>curves.some(([u,v,l,a])=>{
 if(Math.abs(x-u)>l+2.1||Math.abs(z-v)>l+2.1)return false;
 const c=Math.cos(a),s=Math.sin(a),d=(x-u)*s+(z-v)*c;
 return d>-1.77-r&&d<l+1.77+r&&Math.abs((x-u)*c-(z-v)*s)<.852+r;
});
let points=0;
for(const [{anchor,length},name] of shots){
 const [x,y,z]=anchor.position,[dx,h,dz]=anchor.camera.map((s,i)=>s-[x,y,z][i]);
 const level=Math.round(y/3.6)*3.6;
 const n=Math.ceil(length/.103);
 for(let k=0;k<=n;k++){
  const [u,,v]=along(anchor,Math.min(length-1e-4,length*k/n),false).position;
  const floor=surface(u,v,level);
  assert.ok(Number.isFinite(nav.elevation(u,v,level,.275)),name+' foot '+k);
  assert.ok(!car(u,v,.33)&&!(floor+h<2.03&&car(u+dx,v+dz,.183)),name+' lane '+k);
  for(let j=1;j<=32;j++){
   const t=j/32,X=u+dx*t,Z=v+dz*t,H=floor+1.03+(h-1.03)*t;
   assert.ok(!nav.blocked(X,Z,H-.11,H+.11,.173),name+' lens '+k+' at '+j);
   if(t>.095&&t<.95&&j%4===0&&floor<1)
    assert.ok(!car(X,Z,.14)&&Math.abs(nav.rail.nearest(X,Z)?.offset??Infinity)>=2.06,name+' traffic '+k);
  }
  points++;
 }
}
console.log('OK:',edges.length,'directed edges,',shots.size,'tracks,',points,'samples at 103 mm or less');
