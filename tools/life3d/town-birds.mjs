import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {sparrows} from '../../src/life3d/walk/sparrows.ts';

const dir=process.argv[2]??'assets/life3d';
// Compare feet with the real pleats of the porch, the sloped bench
// back or the steel rail, not with a terrain-height approximation.
const plan=JSON.parse(readFileSync(dir+'/plan.json'));
assert.ok(plan.sparrows.length>0);
const bytes=readFileSync(dir+'/town.glb');
const doc=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const prototypes=new Map(doc.scene.children.map(mesh=>[mesh.name,mesh.geometry]));
for(const name of ['sparrow','sparrowFan'])assert.ok(prototypes.has(name),name);
const material=new T.MeshBasicMaterial({side:T.DoubleSide});
const pavement=plan.items.map(([name,x,y,z,a])=>{
 const mesh=new T.Mesh(prototypes.get(name),material);
 mesh.name=name;
 mesh.position.set(x,y,z);mesh.rotation.y=a;mesh.updateMatrixWorld();
 return mesh;
});
const scene=new T.Scene();
const flock=sparrows(scene,plan.sparrows,prototypes.get('sparrow'),prototypes.get('sparrowFan'),material);
const ray=new T.Raycaster();
// Road-rail collision boxes are deliberately taller than the rail to keep
// people off the water. For birds, sweep a segment against the actual GLB.
let time=0;
const bounds=pavement.map(mesh=>new T.Box3().setFromObject(mesh));
const chest=new T.Vector3(0,.061,0);
for(const [id,[x,y,z,yaw,X,Y,Z]] of plan.sparrows.entries()){
 const actor=scene.children[id];
 const here=new T.Vector3(x,y,z),there=new T.Vector3(X,Y,Z);
 const area=new T.Box3().setFromPoints([here,there]).expandByScalar(.25);area.max.y+=2.3;
 const nearby=pavement.filter((_,i)=>area.intersectsBox(bounds[i]));
 for(const foot of [here,there]){
  ray.ray.origin.copy(foot);ray.ray.origin.y+=.152;
  ray.ray.direction.set(0,-1,0);ray.far=.297;
  const hit=ray.intersectObjects(nearby,false)[0];
  const delta=hit?(hit.distance-.152)*1000:Infinity;
  assert.ok(Math.abs(delta)<=5,[id,foot.toArray(),hit?.object.name,Math.round(delta)+' mm'].join(' '));
 }
 const tick=(p,t=1/60,weather=false)=>flock(p,t,time+=t,11,weather);
 tick([500,0,500]);tick([x+10,y,z]);
 let wing=false;
 const previous=here.clone().add(chest);
 for(let i=0;i<94;i++){
  tick([x,y,z]);
  const point=actor.position.clone().add(chest);
  const distance=previous.distanceTo(point);
  if(distance>.0001){
   ray.ray.origin.copy(previous);
   ray.ray.direction.subVectors(point,previous).normalize();
   ray.far=distance;
   const clip=ray.intersectObjects(nearby,false)[0];
   assert.ok(!clip,'blocked flight '+id+' on '+clip?.object.name);
  }
  previous.copy(point);
  if(actor.children[0].visible)wing=true;
 }
 assert.ok(wing&&actor.position.distanceTo(there)<.002,id+' takeoff');
 for(let i=0;i<90;i++)tick([x,y,z],.08);
 assert.ok(actor.position.distanceTo(there)<.002,id+' must stay up when approached');
 for(let i=0;i<99;i++)tick([x,y,z+12],.08);
 assert.ok(actor.position.distanceTo(here)<.046,id+' return');
 tick([x,y,z],1/60,true);
 assert.ok(!actor.visible);
 flock([x,y,z],1/60,time,22,false);
 assert.ok(!actor.visible);
}
console.log('Checked',plan.sparrows.length,'birds');
