// Run in the repository root: node tools/life3d/town-aerial.mjs <destination>.
import {writeTownPage} from './town-page.mjs';
import {buildInspection} from '../inspection-build.mjs';
import {chromium} from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const [out='dist/青庭町',dim='3200',...keys]=process.argv.slice(2);
const dir=path.resolve(out);fs.mkdirSync(dir,{recursive:true});

const views={
 '青庭町鸟瞰':{target:[605,390],pitch:64,span:1220,aspect:1.697},
 '站前与双岸':{target:[565,478],pitch:43,span:392,aspect:1.778,turn:-.34},
 '青庭校园':{target:[911,249],pitch:47,span:330,aspect:1.72,turn:.386},
 '水车与田园':{target:[221,327],pitch:52,span:408,aspect:1.54,turn:.17},
 '从家到学校':{target:[713,272],pitch:58,span:516,aspect:1.83},
};
const live=await buildInspection({entryPoints:['tools/life3d/town-overview.mjs'],bundle:true,write:false,minify:true});
const file=path.resolve('dist/town-aerial.html');
await writeTownPage(file,process.env.AONIWA_OUT??'assets/life3d',live.outputFiles[0].text,{canvas:true,geometryOnly:true});
const browser=await chromium.launch({args:['--enable-gpu','--use-angle=d3d11']});
try{
 const p=await browser.newPage({offline:true,viewport:{width:1312,height:982}});
 p.on('console',m=>{if(!m.text().includes('GPU stall'))console.log(m.type(),m.text().slice(-1000))});
 p.on('pageerror',err=>console.error(err.stack));
 p.on('crash',()=>console.error('CRASH'));
 await p.goto(pathToFileURL(file).href,{timeout:90000});
 for(const name of keys.length?keys:['青庭町鸟瞰']){
 const metrics=await p.evaluate(([d,c])=>window.townView(+d,c),[dim,views[name]]);
 if(name==='青庭町鸟瞰')fs.writeFileSync('dist/town-projection.json',JSON.stringify(metrics));
 const img=await p.evaluate(()=>document.querySelector('canvas').toDataURL('image/png').split(',')[1]);
 fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(img,'base64'));
 console.log(metrics.count,metrics.tris,metrics.routes.map(r=>Math.round(r.length)),metrics.width,metrics.height);
 }
}finally{await browser.close()}
