import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {TownPath} from '../../src/life3d/walk/path.ts';
import {makeGround} from '../../src/life3d/walk/ground.ts';
import {trackClub,course,practiceTime} from '../../src/life3d/walk/track-club.ts';

const dir=process.argv[2]??'assets/life3d';
const plan=JSON.parse(readFileSync(dir+'/plan.json'));
const {oval}=plan;
const bytes=readFileSync(dir+'/town.glb');
const doc=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const prototypes=new Map(doc.scene.children.map(mesh=>[mesh.name,mesh.geometry]));
const material=new T.MeshBasicMaterial({side:T.DoubleSide});

const surface=makeGround(plan,prototypes);
const nav=new TownPath(plan);
const {inside,lane,straight}=oval;
assert.ok(oval.members.length>0);
assert.ok(Math.abs(2*(straight+Math.PI*(inside+.3))-400)<1e-4);
assert.deepEqual([[1,7.12,false],[2,11.45,false],[3,11.45,false],[2,11.45,true],
 [4,16.5,false],[3,17,true],[0,7.1,false],[5,19,false]].map(a=>practiceTime(...a)),
 [true,true,false,false,true,false,false,false]);
const dt=1/60,shoes=new T.Vector3();
const meters=(r)=>2*(Math.PI*r+straight);
for(let i=1;i<=8;i++){
 const r=inside+(i-.5)*lane;
 const d=meters(r),n=Math.ceil(d/.28);
 let length=0;
 let old=course(oval,r,0);
 for(let j=1;j<=n;j++){
  const p=course(oval,r,d*j/n);
  assert.ok(!nav.blocked(p.x,p.z,0,1.71,.468),'lane '+i+' blocked at '+p.x+','+p.z);
  assert.ok(surface(p.x,p.z,0)>.023,'lane '+i+' gap at '+p.x+','+p.z);
  length+=Math.hypot(p.x-old.x,p.z-old.z);
  old=p;
 }
 assert.ok(Math.abs(length-d)<.002,'lane '+i+' error '+(d-length));
}
let minGap=1,lift=0,support=0,flight=0,closest=99,peak=0;
for(const [name,scale,laneIndex,start,speed] of oval.members){
 const r=inside+(laneIndex-.5)*lane;
 const scene=new T.Scene(),club=trackClub(scene,oval,prototypes,material,surface,[]);
 const runner=scene.getObjectByName(name),geo=runner.geometry;
 const soles=[];
 for(let i=0;i<geo.attributes.position.count;i++){
  const patch=geo.attributes._surface.getX(i);
  if((patch===47||patch===48)&&geo.attributes.position.getY(i)<.034)soles.push(i);
 }
 assert.ok(soles.length>26);
 const side=course(oval,r,start);
 const eye=[side.x+side.dz*6,0,side.z-side.dx*6];
 club(eye,0,0,false,true,[]);
 assert.equal(runner.visible,false);
 let last;
 for(let frame=0;frame<110;frame++){
  const time=frame*dt;
  club(eye,frame===0?0:dt,time,true,!frame,[]);
  assert.ok(runner.visible);
  runner.updateMatrixWorld();runner.skeleton.update();
  let low=1;
  const board=surface(runner.position.x,runner.position.z,0);
  for(const k of soles){
   runner.getVertexPosition(k,shoes);shoes.applyMatrix4(runner.matrixWorld);
   low=Math.min(low,shoes.y-board);
  }
  minGap=Math.min(minGap,low);lift=Math.max(lift,low);
  if(low<.004)support++;
  if(low>.015)flight++;
  last=runner.position.clone();
 }
 const point=new T.Vector3();
 for(let i=0;i<115;i++){
  const p=course(oval,r,start+109*dt*speed+6.42-i*dt*3.67);
  point.set(p.x,0,p.z);
  club(point.toArray(),dt,(110+i)*dt,true,false,[]);
  peak=Math.max(peak,last.distanceTo(runner.position)/dt);
  closest=Math.min(closest,point.distanceTo(runner.position));
  last.copy(runner.position);
 }
}
console.log({runners:oval.members.length,support,flight,minGap,lift,closest,peak});
assert.ok(support>0&&flight>0&&minGap>-.003&&lift>.032);
assert.ok(closest>.61&&peak<3.91);
