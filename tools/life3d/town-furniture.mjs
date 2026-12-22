import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const dir=process.argv[2]??'assets/life3d';
const plan=JSON.parse(readFileSync(dir+'/plan.json'));

// At street height: frames and tires, seat planks, pot bodies, trunks
// and lamp posts. Not full bounding boxes of foliage, spokes or eaves.
const widths={
 bench:[1.92,.531],lamp:[.22,.22],gardenPathLight:[.185,.185],wirepole:[.247,.247],
 cycle:[1.776,.46],car:[1.568,3.418],pot:[.324,.324],mail:[.4,.31],rainTank:[.442,.429],
 tree:[.32,.32],treeWood:[.416,.416],crosswalkSign:[.134,.134],poleMirror:[.13,.13],sugi:[.426,.426],citrus:[.237,.237],willow:[.324,.324],pathScreen:[3.061,.176]
};
const fixtures=[];
for(const [name,x,y,z,angle] of plan.items){
 const kind=name.replace(/\d+$/,'').replace(/^cycle(Sky|Ink)$/,'cycle');
 const size=widths[kind];
 if(!size)continue;
 const offset=kind==='bench'?-.078:0;
 fixtures.push({name,kind,u:x,v:z,x:x+offset*Math.sin(angle),y,z:z+offset*Math.cos(angle),angle,w:size[0],d:size[1]});
}
// Project onto both local axes of each rectangle. These are broad
// envelopes; allow bevels, flared bases and the thickness of a fence.
assert.ok(fixtures.length>0);
const radius=(p,t)=>(Math.abs(Math.cos(t-p.angle))*p.w+Math.abs(Math.sin(t-p.angle))*p.d)/2;
function clear(a,b,margin){
 if(Math.abs(a.x-b.x)>(a.w+a.d+b.w+b.d)/2||Math.abs(a.z-b.z)>(a.w+a.d+b.w+b.d)/2)return true;
 return [a.angle,b.angle,a.angle+Math.PI/2,b.angle+Math.PI/2].some(t=>{
  const gap=Math.abs((a.x-b.x)*Math.cos(t)-(a.z-b.z)*Math.sin(t));
  return gap+margin>=radius(a,t)+radius(b,t);
 });
}
// Check the same separating axes for every overlapping box. A grid avoids
// comparing each of the woodland trunks against every town wall.
const index=new Map();
function *cells(x,z,w,d){
 const r=Math.hypot(w,d)*.5;
 for(let a=Math.floor((x-r)/8);a<=Math.floor((x+r)/8);a++)
  for(let b=Math.floor((z-r)/8);b<=Math.floor((z+r)/8);b++){
   const id=a*1024+b;
   if(!index.has(id))index.set(id,{fixtures:[],walls:[]});
   yield index.get(id);
  }
}
for(const wall of plan.walls)for(const cell of cells(...wall.slice(0,4)))cell.walls.push(wall);
for(let i=0;i<fixtures.length;i++){
 const a=fixtures[i];
 const bins=[...cells(a.x,a.z,a.w,a.d)];
 const peers=new Set(bins.flatMap(bin=>bin.fixtures));
 for(const bin of bins)bin.fixtures.push(a);
 for(const b of peers){
  if(Math.abs(a.y-b.y)>.3||clear(a,b,.038))continue;
  assert.fail('Occupied space: '+JSON.stringify([a,b]));
 }
 // Street trees and lights must not run through house walls or fences.
 if(!['tree','treeWood','poleMirror','crosswalkSign','gardenPathLight','lamp','bench'].includes(a.kind))continue;
 for(const [x,z,w,d,lo,hi,angle] of new Set(bins.flatMap(bin=>bin.walls))){
  if(lo>a.y+(a.kind==='bench' ? .86 : 2.29)||hi<a.y+.91)continue;
  if(Math.hypot(a.u-x,a.v-z)<.001)continue; // own collider origin
  if(!clear(a,{x,z,w,d,angle},.071))assert.fail('Wall: '+JSON.stringify([a,[x,z,w,d,lo,hi,angle]]));
 }
}
const bytes=readFileSync(dir+'/town.glb');
const doc=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const cars=doc.scene.children.filter(m=>/^car\d+$/.test(m.name));
assert.equal(cars.length,8);
for(const m of cars){
 m.geometry.computeBoundingBox();
 assert.ok(Math.abs(m.geometry.boundingBox.min.y+.011)<.001,m.name+' wheel clearance');
}
console.log('OK:',fixtures.length,'street fixtures and',cars.length,'car bodies');
