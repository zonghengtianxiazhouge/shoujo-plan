// Check the observer's full cue sheet against the very same furniture and
// street obstacles as the walk. Seats and beds intentionally occupy a solid.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {survey,homePoint,inApartment} from '../../src/life3d/walk/survey.ts';
import {TownPath} from '../../src/life3d/walk/path.ts';
import {indoorAnchor,indoorFrame} from '../../src/life3d/indoor-route.ts';

const folder=process.argv[2]??'assets/life3d';
const plan=JSON.parse(readFileSync(folder+'/plan.json','utf8'));
const places=JSON.parse(readFileSync('assets/life3d/places.json','utf8')).places;
places.room.anchors[indoorAnchor]=indoorFrame;
const nav=new TownPath(plan);
const fixed=survey(plan,places);
const entries=Object.entries(places);
const sorted=o=>Object.keys(o).sort();
assert.deepEqual(sorted(fixed),sorted(places));
assert.deepEqual(sorted(fixed),sorted(plan.sites));
const seats=new Set(['desk','bed','table','vanity','living-room','bench','screen','screen-view','reading-chair']);
let count=0,paths=0;
function clear([x,y,z],label,r=.125) {
 assert.ok(!nav.blocked(x,z,y+.181,y+1.49,r),label+' at '+[x,y,z]);
}
for(const [id,place] of entries){
 const set=fixed[id];
 assert.equal(set.file,'town.glb');
 assert.equal(set.indoors,place.indoors);
 // The unified classroom has its own window shot. The library also
 // supplies a separate shelf position for each reader.
 const additions=id==='classroom'?['window']:id==='library'?['lead','rina','shiori','chinatsu'].map(who=>'shelves:'+who):[];
 assert.deepEqual(sorted(set.anchors),[...sorted(place.anchors),...additions].sort());
 for(const key of sorted(set.anchors)){
  const anchor=place.anchors[key]??{};
  const a=set.anchors[key],label=id+'.'+key;
  for(const k of ['peer','peerYaw','path'])assert.equal(a[k]===undefined,anchor[k]===undefined,label+' '+k);
  for(const f of [...a.camera,...a.target,...a.position,a.fov,a.yaw])assert.ok(Number.isFinite(f),label);
  const [x,y,z]=a.camera;
  assert.ok(!nav.blocked(x,z,y-.056,y+.056,.049),label+' camera');
  if(!seats.has(key))clear(a.position,label);
  if(id==='room'){
   // No public actor inside a bathroom. The washbasin cue is outside;
   // actual wash/shower use the separate, closed privacy shot.
   const pose=key==='bath'?place.anchors.sink.position:anchor.position;
   assert.deepEqual(a.position,homePoint(plan,pose),label);
   const local=inApartment(plan,a.position);
   assert.ok(local.every((v,i)=>Math.abs(v-pose[i])<1e-7),label);
  }
  if(a.path){
   assert.ok(a.path.length>=2);
   assert.deepEqual(a.position,a.path[0]);
   for(let j=1;j<a.path.length;j++){
    const start=a.path[j-1],end=a.path[j];
    const n=Math.ceil(Math.hypot(end[0]-start[0],end[2]-start[2])/.12);
    for(let i=1;i<=n;i++)clear(start.map((v,k)=>v+(end[k]-v)*i/n),label,.238);
   }
   paths++;
  }
  count++;
 }
 set.peers?.forEach((point,i)=>clear(point,id+' peer '+i));
 if(set.attendant)clear(set.attendant,id+' staff');
}
console.log('OK:',entries.length,'places,',count,'anchors including transitions,',paths,'continuous paths');
