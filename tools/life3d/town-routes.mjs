import {TownPath} from '../../src/life3d/walk/path.ts';
import {places} from '../../src/content/town/map.ts';
import fs from 'node:fs';
const plan=JSON.parse(fs.readFileSync(process.argv[2]+'/plan.json','utf8'));
const mesh=new TownPath(plan),s=plan.sites;
const glb=fs.readFileSync(process.argv[2]+'/town.glb');
const data=JSON.parse(glb.toString("utf8",20,20+glb.readUInt32LE(12)));
if(data.images?.length||data.textures?.length||glb.length!==glb.readUInt32LE(8))throw Error('模型含图片或截断');
const names=new Set(data.nodes.map(n=>n.name));
for(const [k] of [...plan.items,...plan.traffic,...plan.consist,...plan.doors])if(!names.has(k))throw Error('missing '+k);
let current=s.room.slice(0,3),visited=new Set(),failed=false;
for(const k of ['room','residential','chinatsu-home','rina-home','shiori-home','street','bakery','school','canteen','classroom','library','rooftop','field','river','park','leisure','cinema','cafe','bookstore','commerce','convenience','supermarket']){
 const [x,y,z]=s[k],goal=[x,y,z],height=mesh.elevation(x,z,y);
 if(!Number.isFinite(height)){console.log('blocked site',k);failed=true;}
 const path=mesh.route(current,goal);
 if(path===null){console.log('NO ROUTE',k);failed=true;continue;}
 let dist=0;
 for(const [X,Y,Z] of path){
  const [a,b,c]=current;
  for(let i=1;i<=8;i++){
   const f=i/8;
   if(!Number.isFinite(mesh.elevation(a+f*(X-a),c+f*(Z-c),current[1])))throw Error('collision '+k+' '+current);
   current=[a+f*(X-a),b+f*(Y-b),c+f*(Z-c)];
  }
  dist+=Math.hypot(a-X,b-Y,c-Z);
 }
 console.log(k,dist.toFixed(1),current.map(x=>x.toFixed(2)).join(','));
 visited.add(k);
}
if(failed||Object.keys(places).some(k=>!visited.has(k)))throw Error('missing place');
console.log('OK',visited.size,'locations',plan.items.length,'placements',plan.traffic.length,'vehicles');
