// QA views use the production GLB loader, shaders, camera collisions and actor.
import {writeTownPage} from './town-page.mjs';
import {buildInspection} from '../inspection-build.mjs';
import {chromium} from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {shift,fromPaper} from '../../src/life3d/walk/geography.ts';
import {postcardIds,postcardColumns,postcardFile} from '../../src/player/atlas-files.ts';
import {TownPath} from '../../src/life3d/walk/path.ts';
const [output='dist/shots',width='1280',...keys]=process.argv.slice(2);
const dir=path.resolve(output);fs.mkdirSync(dir,{recursive:true});
const input=process.env.AONIWA_OUT??'assets/life3d';
const plan=JSON.parse(fs.readFileSync(path.join(input,'plan.json'),'utf8'));
const nav=new TownPath(plan);
function at(id,u,v,angle,...args){
 const [x,y,z,t]=nav.goals[id];
 const [X,Z]=shift([x,z,-t],u,v);
 return [X,y,Z,angle+t,...args];
}
const paper=(x,z,a,...args)=>{const [X,Z]=fromPaper(plan.frame,x,z);return [X,0,Z,a,...args]};
const [x,z,t]=plan.departure;
const views={
 home:[x,0,z,-.928-t,.095,3.44],morning:[x,0,z,1.62,.08,3.83,1,0,8.3],
 room:at('room',.18,.526,-.18,.103,1.98),
 studio:at('studio',0,5.9,0,.062,3.45),news:at('studio',-1.2,7.89,-1.5,.088,3.436,1),
 shop:at('cafe',-.46,7.35,1.68,.065,3.73),tea:at('tea',0,6.56,0,.043,3.52),
 night:at('studio',-.51,8.023,1.36,.041,3.423,0,0,19.51,true),
 bread:at('bakery',1,-2.39,Math.PI,.034,3.86),market:at('convenience',1,6.27,0,.032,3.66),
 station:at('station',-.66,0,1.81,.076,2.36,0,17),
 ticket:paper(553,401,-.05,.061,3.71),bridge:paper(571,575,-.356,.08,3.71),
 river:at('river',-.6,1,.77,.048,3.28),park:at('park',.6,0,-.512,.082,3.284),
 school:[56,0,-32.1,0,.107,3.84],classroom:[48,3.6,-90,-.36,.127,2.629],
 library:[28,3.6,-89,.485,.073,2.21],gym:[137,0,-135,1.842,.112,3.36],
 torii:at('inaho',0,0,.031,.096,3.52),mill:at('mill',-.86,.22,.148,.093,4.28),wheel:paper(167.1,436,-1.06,.102,3.64),
 rice:at('paddies',0,0,-.392,.105,3.63),harvest:paper(208.45,193.38,-1.568,.207,4.38,1,0,17.2),wisteria:at('wisteria',0,0,-2.55,.058,2.24),
 crossing:paper(498,378,3.039,.051,3.27,0,7),path:paper(730,392,1.447,.054,3.48),
};
// These are place illustrations for the scrapbook, not records of a visit.
// Shoot with the in-game first-person camera, without a player or UI in frame.
const stamps={
 school:at('school',1,5,-.05,-.036),field:at('field',0,0,.76,.019),
 classroom:at('classroom',-2,1,.47,.119),library:at('library',1,1,-.53,.113),
 canteen:at('canteen',-1,.2,.41,.142),rooftop:at('rooftop',0,0,4.1,.073),
 art:at('art',2,.5,-.52,.107),photoClub:at('photoClub',1,1,-.53,.079),
 gymnasium:at('gymnasium',0,3,-.24,-.04),pool:at('pool',0,1,.88,.053),
 room:at('room',-.11,.66,-.58,.148),station:at('station',0,0,3.15,.026),
 'chinatsu-home':at('chinatsu-home',1,13,-.16,-.125),
 'rina-home':at('rina-home',1,13,-.16,-.125),
 'shiori-home':at('shiori-home',1,13,-.16,-.125),
 residential:[x,0,z,-.928-t,.022],street:at('street',0,0,1.5,.043),
 commerce:at('commerce',0,0,-.785,.023),cinema:at('cinema',1,7,-.08,-.119),
 park:at('park',.6,0,-.512,.055),river:at('river',0,0,-1.31,.029),
 inaho:at('inaho',0,2,.031,-.05),paddies:paper(208.45,193.38,-1.568,.141),
 wisteria:at('wisteria',0,0,1.571,-.056),mill:paper(167.1,436,-1.06,.022),
 ajisai:at('ajisai',0,0,Math.PI,-.026),lumber:at('lumber',0,5,-.294,.013),
 bakery:at('bakery',0,-5,2.787,-.134),railpath:at('railpath',0,0,1.571,.028),
 leisure:at('leisure',0,0,2.41,.024)
};
for(const k of ['studio','bookstore','cafe','convenience','supermarket','tea','flower'])
 stamps[k]=at(k,-1,9,.205,-.14);
const live=await buildInspection({stdin:{contents:`import {loadWorld} from './src/life3d/walk/world.ts';
import {fetchGameAsset} from './src/adapters/game-assets.ts';
window.ready=fetchGameAsset('life3d/plan.json').then(r=>r.json()).then(p=>loadWorld(document.querySelector('canvas'),p)).then(x=>window.w=x);`,resolveDir:process.cwd()},bundle:true,write:false,minify:true});
const browser=await chromium.launch({args:['--enable-gpu','--use-angle=d3d11']});
try{
 const page=await browser.newPage({offline:true,viewport:{width:+width,height:Math.round(+width*9/16)}});
 page.on('console',m=>{if(!m.text().includes('GPU stall'))console.log(m.type(),m.text().slice(-620))});
 page.on('pageerror',err=>console.error(err.stack));
 const index=path.resolve('dist/town-survey.html');
 await writeTownPage(index,input,live.outputFiles[0].text,{canvas:true});
 await page.goto(pathToFileURL(index).href,{timeout:90000});
 await page.evaluate(()=>window.ready.then(()=>true));
 if(keys[0]==='--postcards'){
  const rows=Math.ceil(postcardIds.length/postcardColumns);
  const shots=postcardIds.map(id=>stamps[id]??at(id,0,0,0,.044));
  const raw=await page.evaluate(({shots,rows,cols})=>{
   const w=window.w,frame=document.querySelector('canvas');
   const sheet=document.createElement('canvas');
   const width=512,height=288;
   sheet.width=width*cols;sheet.height=height*rows;
   const g=sheet.getContext('2d');g.imageSmoothingQuality='high';
   w.pov();
   shots.forEach(([x,y,z,a,b,d,front,seconds],i)=>{
    w.weather(14.95,false);w.reset([x,y,z],a,b,1);
    if(seconds)w.traffic.update(seconds,x,z);
    w.frame(.02);
    g.drawImage(frame,(i%cols)*width,Math.floor(i/cols)*height,width,height);
   });
   return sheet.toDataURL('image/webp',.867).split(',')[1];
  },{shots,rows,cols:postcardColumns});
  const file=path.join(dir,path.basename(postcardFile));
  fs.writeFileSync(file,Buffer.from(raw,'base64'));
  console.log('Scrapbook places',postcardIds.length,file,fs.statSync(file).size);
 }else for(const name of (keys.length?keys:Object.keys(views))){
  const row=views[name]??at(name,0,0,0,.09,3.18);
  if(!Number.isFinite(nav.elevation(row[0],row[2],row[1])))console.warn('View outside footway:',name);
  const {n,raw}=await page.evaluate(([x,y,z,a,b,d,front,seconds,hour=15.21,wet=false])=>{
   const w=window.w;
   w.weather(hour,wet);w.reset([x,y,z],front?a+Math.PI:a,b,d);
   if(front){w.reverse();w.rotate(0,(b-.061)/.0032)}
   if(seconds)w.traffic.update(seconds,x,z);
   w.frame(.02);
   return {n:[w.state.faces,w.state.calls],raw:document.querySelector('canvas').toDataURL().split(',')[1]};
  },row);
  console.log(name,n);
  fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(raw,'base64'));
 }
}finally{await browser.close()}
