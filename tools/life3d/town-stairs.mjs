// Exercise both directions of every real stair flight. Sample the animated
// skin, not the nominal ankle height or the navigation capsule.
import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {makeGround} from '../../src/life3d/walk/ground.ts';
import {Walker} from '../../src/life3d/walk/walker.ts';
import {flightAt} from '../../src/life3d/walk/stairs.ts';
import {StairPose} from '../../src/life3d/walk/stair-pose.ts';

const dir=process.argv[2]??'assets/life3d';
const plan=JSON.parse(readFileSync(dir+'/plan.json'));
const load=async file=>{
 const b=readFileSync(file);
 // Geometry and the original animation tracks stay untouched. There
 // is no DOM texture decoder in this test, so skip only the materials.
 const loader=new GLTFLoader().register(parser=>({name:'geometryOnly',beforeRoot(){
  parser.json.materials=parser.json.materials.map(()=>({}));
 }}));
 return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
};
const town=await load(dir+'/town.glb');
const surface=makeGround(plan,new Map(town.scene.children.map(m=>[m.name,m.geometry])));
const {scene:root,animations}=await load('assets/life3d/mio.glb');
const motion=new T.AnimationMixer(root);
const clip=animations.find(c=>c.name==='walk');
const walk=motion.clipAction(clip).play();
walk.paused=true;
const pose=new StairPose(root,surface);
const ankles=['footL','footR'].map(k=>root.getObjectByName(k));
let shoe;
root.traverse(o=>{
 if(!shoe&&o.isSkinnedMesh&&o.name.includes('Original'))shoe=o;
});
const tags=shoe.geometry.getAttribute('skinIndex');
const samples=ankles.map((bone,j)=>{
 const ids=[bone,root.getObjectByName(j?'toeR':'toeL')].map(b=>shoe.skeleton.bones.indexOf(b));
 const vs=[];
 for(let i=0;i<tags.count;i++)if(ids.includes(tags.getX(i)))vs.push(i);
 assert.ok(vs.length>40);
 return vs;
});
const v=new T.Vector3(),ankle=new T.Vector3();
const dt=1/48;
let worst=0,low=0,slide=0,frames=0,treads=0;
assert.equal(plan.flights.length,7);
for(const flight of plan.flights)for(const sign of [1,-1]){
 const [x,y,z,dx,dz,,run,rise,n]=flight;
 const w=new Walker(plan);
 // There is a physical IC reader in the middle of the station gate.
 const gate=n===6?.932:0;
 const start=sign>0?-.47:n*run+.47;
 w.person=[x+gate+start*dx,y+(sign>0?0:n*rise),z+start*dz];
 w.yaw=Math.atan2(sign*dx,-sign*dz);
 w.face=Math.PI-w.yaw;
 let previous=-1,position=0;
 const crossed=new Set();
 pose.clear();
 for(let frame=0;frame<(n+3)/2.364/dt;frame++){
  w.frame(dt,1);
  const [X,Y,Z]=w.person;
  const d=(X-x)*dx+(Z-z)*dz;
  const q=sign>0?d/run:n-d/run;
  if(q>n+.25)break;
  const c=flightAt(plan,X,Y,Z);
  assert.equal(c?.flight,flight);
  pose.restore();
  root.position.set(X,surface(X,Z,Y),Z);root.rotation.y=w.face;
  walk.time=pose.phase(c,w.face)*clip.duration;motion.update(0);
  pose.fit(c,true,dt);
  if(q<0||q>=n)continue;
  const k=Math.floor(q);
  crossed.add(k);
  root.updateMatrixWorld(true);shoe.skeleton.update();
  const support=k%2;
  ankles[support].getWorldPosition(ankle);
  const centre=ankle.x*dx+ankle.z*dz;
  if(k===previous)slide=Math.max(slide,Math.abs(centre-position));
  previous=k;position=centre;
  for(const foot of [0,1]){
   let gap=Infinity;
   const ids=samples[foot];
   for(let i=0;i<ids.length;i+=7){
    shoe.getVertexPosition(ids[i],v).applyMatrix4(shoe.matrixWorld);
    const a=(v.x-x)*dx+(v.z-z)*dz;
    const expected=y+Math.min(n,Math.max(0,Math.floor(a/run)+1))*rise;
    gap=Math.min(gap,v.y-surface(v.x,v.z,expected));
   }
   if(foot===support)worst=Math.max(worst,Math.abs(gap));
   else low=Math.min(low,gap);
  }
  frames++;
 }
 assert.equal(crossed.size,n);
 treads+=n;
}
console.log('Treads',treads,'frames',frames,'worst support gap / swing penetration / longitudinal drift (mm)',
 [worst,-low,slide].map(val=>+(val*1000).toFixed(2)));
assert.ok(worst<.004&&low>-.004&&slide<.002);
