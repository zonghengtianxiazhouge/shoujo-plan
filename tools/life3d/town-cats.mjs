import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {benchCats} from '../../src/life3d/walk/cats.ts';

const dir=process.argv[2]??'assets/life3d';
const plan=JSON.parse(readFileSync(dir+'/plan.json'));
assert.ok(plan.cats.length===3);
const bytes=readFileSync(dir+'/town.glb');
const doc=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const prototypes=new Map(doc.scene.children.map(mesh=>[mesh.name,mesh.geometry]));
const mat=new T.MeshBasicMaterial({side:T.DoubleSide});
const scene=new T.Scene(),update=benchCats(scene,plan.cats,prototypes,mat);
const ray=new T.Raycaster();
let worst=0,contacts=0,low=Infinity;
for(const [name,x,y,z,a] of plan.cats){
 const cat=scene.getObjectByName(name);
 const bench=plan.items.find(([key,u,h,v])=>key==='bench'&&Math.hypot(u-x,h+.4385-y,v-z)<.712);
 assert.ok(bench);
 const seat=new T.Mesh(prototypes.get('bench'),mat);
 seat.position.set(...bench.slice(1,4));seat.rotation.y=bench[4];seat.updateMatrixWorld();
 const c=Math.cos(a),s=Math.sin(a);
 function probe(side,dz,dt=0,t=0){
  update([x+side*c+dz*s,y-.4385,z+dz*c-side*s],t,dt,!dt,11,false);
  cat.updateMatrixWorld();
 }
 probe(-1,1);
 assert.ok(cat.visible&&cat.skeleton.bones[1].rotation.y<-.52,name);
 for(let i=0;i<240;i++){
  probe(1,1,1/60,i/60);
  const tags=cat.geometry.getAttribute('_surface'),vert=new T.Vector3();
  // Include each tail ring; watch the paw end as it curls over the seat.
  for(let j=0;j<tags.count;j++){
   if(tags.getX(j)<45)continue;
   cat.getVertexPosition(j,vert);
   low=Math.min(low,vert.y);
  }
 }
 assert.ok(cat.skeleton.bones[1].rotation.y>.52);
 for(const side of [-1,1]){
  const foot=new T.Vector3();
  const v=new T.Vector3();let height=Infinity;
  for(let j=0;j<cat.geometry.getAttribute('position').count;j++){
   cat.getVertexPosition(j,v);
   if(v.x*side>.02&&v.z>.094&&v.y<height){height=v.y;foot.copy(v);}
  }
  cat.localToWorld(foot);
  ray.set(foot.clone().add(new T.Vector3(0,.033,0)),new T.Vector3(0,-1,0));
  const hit=ray.intersectObject(seat)[0];assert.ok(hit,name);
  worst=Math.max(worst,Math.abs(foot.y-hit.point.y));contacts++;
 }
 update([x,0,z],5,.03,false,3.25,false);assert.equal(cat.visible,false);
 update([x,0,z],5,.03,false,8.17,true);assert.equal(cat.visible,name==='rojiCat2');
}
assert.ok(worst<.002&&low>-.001);
console.log({cats:plan.cats.length,contacts,seatErrorMm:Math.round(worst*1000),tailMm:+(low*1000).toFixed(1)});
