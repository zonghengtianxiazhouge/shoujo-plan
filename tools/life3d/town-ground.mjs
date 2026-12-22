import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {TownPath} from '../../src/life3d/walk/path.ts';
import {makeGround} from '../../src/life3d/walk/ground.ts';
import {survey} from '../../src/life3d/walk/survey.ts';
import {passages} from '../../src/life3d/walk/commute.ts';
import {along} from '../../src/life3d/playback.ts';

const dir=process.argv[2]??'assets/life3d';
const plan=JSON.parse(readFileSync(dir+'/plan.json'));
const nav=new TownPath(plan);
const bytes=readFileSync(dir+'/town.glb');
const doc=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const prototypes=new Map(doc.scene.children.map(mesh=>[mesh.name,mesh.geometry]));
const material=new T.MeshBasicMaterial({side:T.DoubleSide});
const pavement=plan.items.map(([name,x,y,z,a])=>{
 const mesh=new T.Mesh(prototypes.get(name),material);
 mesh.name=name;
 mesh.position.set(x,y,z);mesh.rotation.y=a;mesh.updateMatrixWorld();
 return mesh;
});
const surface=makeGround(plan,prototypes);
const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0);
const boxes=pavement.map(o=>{
 if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
 return [o,o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)];
});
const nearby=new Map(),wide=[];
for(const entry of boxes){
 const {min,max}=entry[1];
 if((max.x-min.x)*(max.z-min.z)>20000){wide.push(entry);continue;}
 for(let x=Math.floor(min.x/12);x<=Math.floor(max.x/12);x++)for(let z=Math.floor(min.z/12);z<=Math.floor(max.z/12);z++){
  const key=x+1024*z;
  if(!nearby.has(key))nearby.set(key,[]);
  nearby.get(key).push(entry);
 }
}
// Independent downward rays into the actual, double-sided Blender meshes.
// No copy of the ground classification list. Keep the origin below fixtures.
const marks=[];
function test(name,x,y,z){
 const h=surface(x,z,y);
 const from=y+.191;
 const list=[];
 for(const [m,b] of [...wide,...(nearby.get(Math.floor(x/12)+1024*Math.floor(z/12))??[])]){
  if(x>=b.min.x&&x<=b.max.x&&z>=b.min.z&&z<=b.max.z&&b.max.y>=y-.12&&b.min.y<=from)list.push(m);
 }
 ray.set(new T.Vector3(x,from,z),down);ray.far=.312;
 const hit=ray.intersectObjects(list,false)[0];
 assert.ok(hit, name+' lacks a supporting face');
 let delta=h-hit.point.y;
 // The shrine pin is centred over a 7 mm joint between paving stones.
 // Verify both soles on the actual upstand, not the bottom of the joint.
 if(name==='inaho'){
  assert.ok(delta>0&&delta<.022);
  for(const side of [-1,1]){
   ray.set(new T.Vector3(x+.07*side,from,z),down);
   const support=ray.intersectObjects(list,false)[0];
   assert.equal(support.object.name,'inahoApron');
   assert.ok(Math.abs(h-support.point.y)<.001);
  }
  delta=0;
 }
 // A seam between classroom tiles or steel crossing plates can be deeper
 // than 7 mm. Require two real, opposed supports under a shoe, one at the
 // computed bearing height, not just a generous tolerance at the centre.
 if(delta>.007&&delta<.036&&(name==='classroom.window'||hit.object.name==='railwalk')){
  const supported=[[.069,0],[0,.069]].some(([u,v])=>{
   const heights=[-1,1].map(side=>{
    ray.set(new T.Vector3(x+side*u,from,z+side*v),down);
    const face=ray.intersectObjects(list,false)[0];
    return face&&['railwalk','homeroom'].includes(face.object.name)?face.point.y:-Infinity;
   });
   return Math.abs(Math.min(...heights)-h)<.001&&Math.max(...heights)-h<.021;
  });
  if(supported)delta=0;
 }
 marks.push({name,x,z,mesh:hit?.object.name,y,floor:h,ray:hit?.point.y,mm:Math.round(delta*1000),ok:Math.abs(delta)<=.007});
}
const places=survey(plan,JSON.parse(readFileSync('assets/life3d/places.json')).places);
for(const [id,p] of Object.entries(places)){
 if(plan.homes[id])continue;
 for(const [a,anchor] of Object.entries(p.anchors)){
  if(/^(desk|bed|table|vanity|living-room|bench|screen|screen-view|reading-chair)$/.test(a))continue;
  const [x,h,z]=anchor.position;
  test(id+'.'+a,x,Math.round(h/3.6)*3.6,z);
 }
}
for(const [key,[x,y,z]] of Object.entries({...plan.sites,...plan.visits}))test(key,x,y,z);
for(const [x,start,end,base,dir] of plan.steps){
 for(let i=0;i<20;i++)test('school-step-'+i,x,base+(i+.5)*.18,dir===1?start-(i+.5)*.4:end+(i+.5)*.4);
}
for(const [x,z,w,d,h] of plan.pads){
 if(h>.14&&h<3.28&&['station','inaho'].some(id=>Math.hypot(x-plan.visits[id][0],z-plan.visits[id][2])<33))test('steps',x,h,z);
}
for(const [title,,line] of plan.alleys){
 for(let j=1;j<line.length;j++){
  const [a,b]=line[j-1],[c,d]=line[j];
  const n=Math.ceil(Math.hypot(c-a,d-b)/2.5);
  for(let i=0;i<n;i++){
   const x=a+(c-a)*(i+.5)/n,z=b+(d-b)*(i+.5)/n;
   if(nav.domain.inside(x,z))test(title,x,0,z);
  }
 }
}
for(const [name,,points] of plan.bridges){
 if(name==='rail')continue;
 for(let k=1;k<points.length;k++){
  const [x,z]=points[k-1],[u,v]=points[k];
  test('bridge '+name,(x+u)/2,0,(z+v)/2);
 }
}
const seen=new Set();
for(const [from,to,,...list] of passages)for(const shot of list){
 if(seen.has(shot))continue;
 seen.add(shot);
 const n=Math.ceil(shot.length/4.5);
 for(let i=0;i<n;i++){
  const [x,h,z]=along(shot.anchor,shot.length*(i+.5)/n,false).position;
  test(from+'>'+to,x,Math.round(h/3.6)*3.6,z);
 }
}
for(const p of plan.promenades)for(const [x,y,z] of p.path)test(p.model,x,Math.round(y/3.6)*3.6,z);
assert.ok(marks.length>=500);
const bad=marks.filter(m=>!m.ok);
assert.equal(bad.length,0,JSON.stringify(bad.slice(0,8)));
console.log('OK:',marks.length,'support samples, max |gap| (mm)',Math.max(...marks.map(m=>Math.abs(m.mm))));

// A valid route can still miss a seat without collision. Query the actual
// player's radius at knee-to-head vertices of furnished, walk-in shells.
// Keep this independent of the exported collision boxes being tested:
// cloth trim, tree crowns, roof tiles and the opening doors are not solids.
const furnished=new Set([
 'room','chinatsu-home','rina-home','shiori-home','interior0','interior1','interior2','interior3',
 'schoolWing','homeroom','libraryRoom','messHall','medRoom','staffRoom','broadcastRoom',
 'artRoom','photoClub','schoolMeals','schoolClubs','gymHall','kitchenBay','classChair','classDesk',
 'chairA','shoeLockers','returnCart','shoppingCart','tableForTwo','roundCoffee','bookcart',
 'flower','supermarket','convenience','bookstore','cafe','studio','cinema','cinemaStaff',
 'fishingShop','prizeTrout','tackleBins','tea','sawHall','station','teaBucket','sandlot',
 'cycle','cycleInk','cycleSky','rainTank','watering','airCabinet'
]);
const point=new T.Vector3();
let probes=0;
for(const mesh of pavement){
 if(!furnished.has(mesh.name))continue;
 const pos=mesh.geometry.getAttribute('position');
 for(let i=0;i<pos.count;i++){
  const {x,y,z}=point.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
  const level=Math.floor(y/3.6)*3.6;
  if(level<0||level>7.2||y-level<.29||y-level>1.51)continue;
  probes++;
  const h=nav.elevation(x,z,level);
  if(Number.isFinite(h)&&y-h>.28)assert.fail('Walkable inside '+mesh.name+': '+point.toArray());
 }
}
assert.ok(probes>0);
console.log('OK:',probes,'player-centre probes into furnished locations');
