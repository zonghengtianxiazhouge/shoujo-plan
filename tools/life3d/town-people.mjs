import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {TownPath} from '../../src/life3d/walk/path.ts';
import {makeGround} from '../../src/life3d/walk/ground.ts';
import {footTraffic} from '../../src/life3d/walk/neighbors.ts';

const dir=process.argv[2]??'assets/life3d';
const plan=JSON.parse(readFileSync(dir+'/plan.json'));
assert.ok(plan.promenades.length>0);
const bytes=readFileSync(dir+'/town.glb');
const doc=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const prototypes=new Map(doc.scene.children.map(mesh=>[mesh.name,mesh.geometry]));
const material=new T.MeshBasicMaterial({side:T.DoubleSide});

const nav=new TownPath(plan),surface=makeGround(plan,prototypes);
const dt=1/30,afternoon=15.33,ankle=new T.Vector3(),vec=new T.Vector3();
// Test the swept lanes, not a grid-axis rectangle spanning two bends.
const traffic=plan.loops.flatMap(([legs])=>legs.map(([x,z,len,t])=>[x,z,len,Math.sin(t),Math.cos(t)]));
let total=0;
console.log('model | support foot min/max mm | runner clearance m | peak m/s');
for(const trip of plan.promenades){
 const {model,path}=trip;
 // Keep the whole path inside the pedestrian space. Check more than
 // the endpoints: a shortcut through another house is not a valid path.
 assert.ok(prototypes.has(model));
 const scene=new T.Scene();
 const tick=footTraffic(scene,nav,prototypes,material,surface,[]);
 const local=scene.getObjectByName(model);
 const radius=.356;
 for(let i=1;i<path.length;i++){
  const [x,y,z]=path[i-1],[X,,Z]=path[i];
  const L=Math.hypot(x-X,z-Z);
  total+=L;assert.ok(L>.1);
  const n=Math.ceil(L/.071);
  for(let j=0;j<=n;j++){
   const a=x+(X-x)*j/n,b=z+(Z-z)*j/n;
   assert.equal(nav.blocked(a,b,y,y+1.731,radius),false,model);
   assert.ok(Number.isFinite(nav.elevation(a,b,y,radius)),model+' off the pavement');
   for(const [u,v,L,s,c] of traffic){
    if(Math.abs(a-u)>L+1.4||Math.abs(b-v)>L+1.4)continue;
    const d=Math.max(0,Math.min(L,(a-u)*s+(b-v)*c));
    assert.ok(Math.hypot(a-u-d*s,b-v-d*c)>1+radius,model+' in traffic');
   }
  }
 }
 const [a,h,b]=path[0],[A,,B]=path[1],d=Math.hypot(A-a,B-b);
 const dx=(A-a)/d,dz=(B-b)/d;
 const mid=[a+(A-a)*trip.start,h,b+(B-b)*trip.start];
 const where=[mid[0]+dz*5,h,mid[2]-dx*5];
 tick(where,dt,0,afternoon,true,true,[]);
 assert.equal(local.visible,trip.sheltered);
 tick(where,dt,0,3,false,true,[]);
 assert.equal(local.visible,false);
 const rest=prototypes.get(model),legs=[];
 for(let i=0;i<rest.attributes.position.count;i++){
  const tag=rest.attributes._surface.getX(i);
  if((tag===47||tag===48)&&rest.attributes.position.getY(i)<.008)legs.push(i);
 }
 assert.ok(legs.length>8,model);
 let floorMin=1,floorMax=-1;
 for(let j=0;j<44;j++){
  tick(where,dt,j*dt,afternoon,false,j===0,[]);
  assert.ok(local.visible);
  local.updateMatrixWorld();local.skeleton.update();
  let low=1;
  const board=surface(local.position.x,local.position.z,Math.round(h/3.6)*3.6);
  for(const i of legs){
   local.getVertexPosition(i,ankle);ankle.applyMatrix4(local.matrixWorld);
   low=Math.min(low,ankle.y-board);
  }
  floorMin=Math.min(floorMin,low);floorMax=Math.max(floorMax,low);
 }
 const metrics=[model,(1000*floorMin).toFixed(1),(1000*floorMax).toFixed(1)];
 // A human walking head-on, including a runner coming up the footpath.
 let shortest=99,fastest=0;
 for(let i=0;i<85;i++){
  const scale=5-i*dt*3.67;
  vec.copy(local.position);
  const p=[mid[0]+dx*scale,h,mid[2]+dz*scale];
  tick(p,dt,(44+i)*dt,afternoon,false,false,[]);
  const motion=local.position.distanceTo(vec)/dt;
  fastest=Math.max(fastest,motion);
  const gap=Math.hypot(p[0]-local.position.x,p[2]-local.position.z);
  shortest=Math.min(shortest,gap);
 }
 assert.ok(floorMin>-.004&&floorMax<.004,metrics.join(' '));
 assert.ok(shortest>.594,model+' clipped the oncoming runner at '+shortest);
 assert.ok(fastest<2.491,model+' jumped sideways at '+fastest);
 console.log(...metrics,shortest.toFixed(2),fastest.toFixed(2));
}
console.log('coverage metres:',total.toFixed(1));
