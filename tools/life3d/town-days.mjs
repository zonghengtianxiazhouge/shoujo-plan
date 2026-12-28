// Photographs of the normal simulation. Arguments select when and whom
// to observe; they cannot set an action, choose a location or edit a save.
import {pathToFileURL} from 'node:url';
import {writeTownPage} from './town-page.mjs';
import {buildInspection} from '../inspection-build.mjs';
import {chromium} from 'playwright-core';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {officialTown} from '../../src/app/town-session.ts';
import {observeWorld} from '../../src/observation/adapter.ts';
import {shotFor} from '../../src/life3d/catalog.ts';
import {readManualSave} from '../../src/storage/schemas.ts';
import {DAY_MS} from '../../src/core/clock.ts';

const [out='dist/life-evidence/days',size='1280',...which]=process.argv.slice(2);
const width=+size,height=Math.round(width*9/16);
const start=which[0]?.startsWith('--from=')?which.shift().slice(7):undefined;
const snapshots=which.length?which:['1.lead.074330','1.lead.120224','1.rina.120307','1.rina.120325','1.rina.120512',
 '1.lead.121043','1.rina.121213','1.chinatsu.123315','1.lead.124243','1.lead.125221','1.lead.133514','2.lead.164220'];

const town=officialTown(),life=town.config.life,initial=town.start(undefined,'aoniwa');
const game=start?town.restore(readManualSave(await readFile(start,'utf8'))):initial;
if(game.paused)game.setPaused(false);
const day=Math.floor(initial.nowMs/DAY_MS)*DAY_MS;
const plan=snapshots.map(key=>{
 const [n,actor,time]=key.split('.');
 assert.ok(/^\d+$/.test(n)&&Object.hasOwn(life.actors,actor)&&/^\d{6}$/.test(time),key);
 const stamp=day+n*DAY_MS+time.slice(0,2)*36e5+time.slice(2,4)*6e4+time.slice(4)*1000;
 return {actor,key,stamp};
}).sort((a,b)=>a.stamp-b.stamp);
await mkdir(out,{recursive:true});
const live=await buildInspection({stdin:{contents:`
 import {createStage} from './src/life3d/stage.ts';
 document.addEventListener('life-frame',e=>window.frame=e.detail,true);
 window.ready=createStage(document.querySelector("canvas")).then(s=>{
  window.stage=s;s.quality("high");
 });
`,resolveDir:process.cwd()},bundle:true,write:false,minify:true});
const browser=await chromium.launch({args:['--enable-gpu','--use-angle=d3d11']});
const page=await browser.newPage({viewport:{width,height},offline:true});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
try{
 const index=join('dist','life-evidence','simulated-days.html');
 await writeTownPage(index,'assets/life3d',live.outputFiles[0].text,{canvas:true,cast:true});
 await page.goto(pathToFileURL(index).href+'?meter',{timeout:90000});
 await page.evaluate(()=>window.ready);
 const list=[];
 for(const {actor,stamp,key} of plan){
  assert.ok(stamp>=game.nowMs,'取景时刻早于存档');
  game.advanceVirtual(stamp-game.nowMs);
  assert.equal(game.nowMs,stamp);
  const {town,time,weather,rate}=observeWorld(game,life,actor);
  assert.equal(actor,town.id);
  const shot=shotFor(town);
  assert.ok(!shot.private,"隐私时段不生成取景："+key);
  const {info,image}=await page.evaluate(async observed=>{
   stage.reset();
   await stage.update(observed);
   await Promise.all(stage.company.models.values());
   stage.frame(0);
   const {position,visible,camera,clip,action,castAssets,sceneModel,renderQuality,drawCalls,triangles}=frame;
   const others=stage.company.visibleCast.map(({actor,clip})=>[actor.id,clip,...actor.root.parent.position.toArray()]);
   return {info:{position,camera,clip,action,castAssets,others,visible,sceneModel,renderQuality,drawCalls,triangles},
    image:document.querySelector('canvas').toDataURL().split(',')[1]};
  },{town,time,weather,rate,shot,paused:true});
  assert.equal(info.sceneModel,'town');assert.equal(info.renderQuality,'high');
  assert.equal(info.action,town.action?.id);
  assert.ok(info.position.every(Number.isFinite));
  if(actor!=='lead')assert.ok(info.castAssets.includes(actor==='shiori'?'new_friend':actor),key);
  const address=town.journey?.nodes.join('>')??town.location;
  console.log(key,address,info.action,info.clip,info.position.map(x=>x.toFixed(2)).join(','));
  list.push({key,address,weather,time,...info});
  await writeFile(join(out,key+'.png'),Buffer.from(image,'base64'));
 }
 assert.deepEqual(errors,[]);
 await writeFile(join(out,'shots.json'),JSON.stringify(list,null,2));
}finally{await browser.close()}
