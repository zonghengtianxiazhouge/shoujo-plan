// Compare decoration to actual floors, contact surfaces and reserved marks.
// The serving line uses the shared noon wave; no invented pupils enter life.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {TownPath} from '../../src/life3d/walk/path.ts';
import {makeGround} from '../../src/life3d/walk/ground.ts';
import {bell,classmates} from '../../src/life3d/walk/classmates.ts';
import {survey} from '../../src/life3d/walk/survey.ts';
import {indoorAnchor,indoorFrame} from '../../src/life3d/indoor-route.ts';

const dir=process.argv[2]??'assets/life3d';
const plan=JSON.parse(readFileSync(dir+'/plan.json'));
const locations=JSON.parse(readFileSync('assets/life3d/places.json')).places;
locations.room.anchors[indoorAnchor]=indoorFrame;
const {classroom,canteen}=survey(plan,locations);
const bytes=readFileSync(dir+'/town.glb');
const doc=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const prototypes=new Map(doc.scene.children.map(mesh=>[mesh.name,mesh.geometry]));
const material=new T.MeshBasicMaterial({side:T.DoubleSide});
function meshes(names){
 return plan.items.filter(([name])=>names.includes(name)).map(([name,x,y,z,a])=>{
  const mesh=new T.Mesh(prototypes.get(name),material);
  mesh.name=name;mesh.position.set(x,y,z);mesh.rotation.y=a;mesh.updateMatrixWorld();
  return mesh;
 });
}
const furniture=meshes(['homeroom','classDesk','classChair','canteenTable','chairA','messHall']);
const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0);
function hit(x,y,z,target){
 ray.set(new T.Vector3(x,y+.025,z),down);ray.far=.075;
 const surface=ray.intersectObjects(furniture,false)[0];
 assert.equal(surface?.object.name,target,[x,y,z,target].join(','));
 return y-surface.point.y;
}
const marks=new Set();
let footGap=0,deskGap=0,seatGap=0;
for(const [name,x,y,z,a] of plan.schoolSeats){
 const lunch=name.startsWith('diner');
 const place=lunch?canteen:classroom;
 const used=[...place.peers,...place.peerSeats.map(v=>v.position)];
 for(const anchor of Object.values(place.anchors))used.push(anchor.position,...(anchor.peer?[anchor.peer]:[]));
 for(const [X,,Z] of used)assert.ok(Math.hypot(X-x,Z-z)>.51,'occupied cast mark: '+[name,x,z]);
 const key=x+':'+z;
 assert.ok(!marks.has(key));marks.add(key);
 const under=hit(x,y,z,lunch?'chairA':'classChair');
 seatGap=Math.max(seatGap,Math.abs(under));
 const p=prototypes.get(name).attributes.position;
 let foot=Infinity,book=Infinity,tip=Infinity;
 const tags=prototypes.get(name).attributes._surface;
 const px=new T.Vector3();
 for(let i=0;i<p.count;i++){
  px.fromBufferAttribute(p,i);
  foot=Math.min(foot,px.y);
  if(tags.getX(i)===43)tip=Math.min(tip,px.distanceTo(new T.Vector3(-.042,.313,.513)));
  if(px.z>.48&&px.y>.19)book=Math.min(book,px.y);
  if(!lunch&&px.z>.336&&px.y<.196)assert.ok(px.y<.101,'knee vs shelf '+name);
 }
 if(!lunch)assert.ok(tip<.002,'pencil tip missing');
 const d=lunch?.552:.513;
 const table=hit(x+d*Math.sin(a),y+book,z+d*Math.cos(a),lunch?'canteenTable':'classDesk');
 deskGap=Math.max(deskGap,Math.abs(table));
 for(const s of [-1,1]){
  const f=hit(x+.342*Math.sin(a)+s*.083*Math.cos(a),y+foot,z+.342*Math.cos(a)-s*.083*Math.sin(a),lunch?'messHall':'homeroom');
  footGap=Math.max(footGap,Math.abs(f));
 }
}
assert.ok(seatGap<.002&&deskGap<.003&&footGap<.003,JSON.stringify({seatGap,deskGap,footGap}));
// Canopies used to poke through the walls behind the classroom curtains.
const leaf=new T.Vector3();
for(const m of meshes([...prototypes.keys()].filter(name=>name.startsWith('leafCrown')))){
 const {x,z}=m.position;
 if(x<11||x>101||z< -104||z> -78)continue;
 const p=m.geometry.attributes.position;
 for(let i=0;i<p.count;i++){
  leaf.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);
  assert.ok(leaf.x<16||leaf.x>96||leaf.y>7.2||leaf.z> -84||leaf.z< -98,'indoor canopy '+leaf.toArray());
 }
}
assert.deepEqual([7.8,8,10.02,12,13.48,13.5,16,18].map(h=>bell(1,h,false)),['empty','class','class','lunch','lunch','class','empty','empty']);
assert.equal(bell(6,12.3,false),'empty');
assert.equal(bell(2,11.25,false),'empty');
assert.equal(bell(2,11.25,true),'class');
assert.equal(bell(2,11.25,false,true),'class');
assert.equal(bell(1,10.21,false,false),'empty');
const scene=new T.Scene();
const school=classmates(scene,new TownPath(plan),prototypes,material,makeGround(plan,prototypes));
for(const [place,period,count] of [['classroom','class',20],['canteen','lunch',15]]){
 const origin=plan.sites[place],hour=period==='class'?9:12.24;
 const update=(point,elapsed,mode)=>school.update(point,elapsed,1/30,1,mode==='empty'?20:hour+elapsed/3600,false,mode,[],elapsed===0);
 update(origin,0,period);
 const visible=scene.children.filter(m=>m.visible&&m.name!=='lunchClerk');
 const here=visible.filter(m=>place==='canteen'||m.position.x<50.6667);
 assert.equal(here.length,count);
 const bones=visible.map(m=>{
  // Read each pupil's own joints inside the shared texture.
  const start=m.skeleton.bones.findIndex(b=>b.parent===m);
  assert.ok(start>=0,m.name);
  return m.skeleton.bones.slice(start,start+4);
 });
 const rest=bones.map(b=>[b[1].rotation.x,b[3].rotation.y]);
 let eyes=false;
 for(let i=1;i<=180;i++){
  update(origin,i/30,period);
  if(bones.some(b=>b[2].scale.y<.2))eyes=true;
 }
 assert.ok(eyes);
 for(const [i,b] of bones.entries()){
  assert.ok(Math.abs(b[1].rotation.x-rest[i][0])>1e-5);
  assert.ok(Math.abs(b[3].rotation.y-rest[i][1])>1e-5);
 }
 update(origin,7,'empty');assert.equal(scene.children.some(m=>m.visible),false);
}
const count=prefix=>scene.children.filter(m=>m.visible&&m.name.startsWith(prefix)).length;
const at=(where,time,day=1)=>school.update(plan.sites[where],0,0,day,time/60,false,bell(day,time/60,false),[],true);
at('classroom',720);assert.equal(count('pupil')>16,true);
at('classroom',736);assert.ok(count('packed')>=13);
at('canteen',721);assert.equal(count('diner'),0);
at('canteen',726);assert.ok(count('diner')>0&&count('diner')<15&&count('hall')>=3);
at('canteen',763);assert.equal(count('diner'),0);
at('classroom',810);assert.ok(count('pupil')>=20);
at('classroom',810,6);assert.equal(count('pupil'),0);
const mm=n=>+(n*1000).toFixed(2);
console.log({seats:marks.size,seatGapMM:mm(seatGap),deskGapMM:mm(deskGap),footGapMM:mm(footGap)});
