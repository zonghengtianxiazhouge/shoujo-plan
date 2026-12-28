// Render only detached, fixed studio frames. This is an art review, not a
// claim that a particular activity happened in a naturally simulated day.
import {pathToFileURL} from 'node:url';
import {writeTownPage} from './town-page.mjs';
import {buildInspection} from '../inspection-build.mjs';
import {chromium} from 'playwright-core';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const [models,output,resolution='1280',...which]=process.argv.slice(2);
const width=+resolution,height=Math.round(width*9/16);
await mkdir(output,{recursive:true});
const locations=JSON.parse(await readFile('assets/life3d/places.json','utf8')).places;
const names={desk:'write',bed:'sleep',kitchen:'cook',sink:'dishes',bath:'wash',privacy:'',table:'eat',
 water:'drink',balcony:'stand',laundry:'laundry',cabinet:'take',window:'window',tidy:'tidy',
 'living-room':'sit',prep:'cook_prep',bedding:'make_bed',vanity:'sit',default:'stand',walkway:'walk',
 track:'jog',lookout:'gaze',bench:'bench','notice-board':'stand',shelves:'browse',counter:'buy',
 'reading-chair':'read',screen:'movie','screen-view':'movie',drinks:'choose',produce:'choose',sundries:'choose'};
const specific={'classroom.desk':'lesson','library.table':'read','library.desk':'read','cafe.table':'sip'};
const arrival=which[0]==='--arrival',passes=which[0]==='--passes';
const seats=which[0]==='--seats',linen=which[0]==='--linen';
const keys=Object.keys(locations).flatMap(k=>Object.keys(locations[k].anchors).map(a=>k+'.'+a));
const set=arrival||passes?[]:linen?keys.filter(k=>k.endsWith('.bedding')).flatMap(k=>{
 const id=k.split('.')[0];
 return [k+'.12.make_bed.dry.life.raise',k+'.12.make_bed.dry.life.smooth',k+'.12.make_bed.dry.life.rest',id+'.laundry.13.laundry.dry.life.peg'];
}):seats?keys.filter(k=>/\.(desk|table|living-room|vanity|reading-chair|bench|screen|screen-view)$/.test(k)):which.length?which.flatMap(s=>s.endsWith('.*')?keys.filter(t=>t.startsWith(s.slice(0,-1))):s):keys;
const live=await buildInspection({stdin:{contents:`import {createStage} from './src/life3d/stage.ts';
import {Vector3,Raycaster} from 'three';
// The seated rig's shin starts at 176 mm forward and the sitting bones
// land at 419 mm. Probe the rendered upholstery, not the navigation box.
// Probe the actual animated mesh. Each house has its own bed and hanger
// rail, both in metres. Mounting height must agree with the hand-held prop.
window.linenContact=(stage,place,anchor)=>{
 const actor=stage.mio.root;
 const list=[];
 stage.district.scene.traverse(m=>{if(m.isMesh&&m.name.startsWith('linen')&&m.material.colorWrite!==false)list.push(m);});
 if(anchor==='laundry'){
  const hook=actor.getObjectByName('prop_shirt').getWorldPosition(new Vector3());
  const mounted=list.filter(m=>m.name==='linenRail'&&m.visible).map(m=>m.worldToLocal(hook.clone()))
   .find(v=>Math.abs(v.x)<.452&&Math.abs(v.z)<.45&&Math.abs(v.y)<.55);
  return {hook:mounted?.toArray().map(v=>Math.round(v*1000))??null};
 }
 const cloth=list.find(m=>m.name==='linen'+place);
 const ray=new Raycaster(actor.localToWorld(new Vector3(0,1,.52)),new Vector3(0,-1,0),0,.81);
 const point=ray.intersectObject(cloth,false)[0];
 return {surface:point?Math.round((1-point.distance)*1000):null};
};
window.seatContact=stage=>{
 const root=stage.mio.root.matrixWorld;
 // Fixed fittings can live under the rigid sunlight group. Test their
 // original colour meshes, not a depth-only duplicate.
 const furniture=[];
 stage.district.scene.traverseVisible(n=>{
  if(n.isMesh&&n.material.colorWrite!==false&&/^(softChair|velvetSeat|classChair|teaSeat|bench|chairA|interior[123])$/.test(n.name))furniture.push(n);
 });
 function cast(x,y,z,dir,max){
  const ray=new Raycaster(new Vector3(x,y,z).applyMatrix4(root),new Vector3(...dir).transformDirection(root),0,max);
  return ray.intersectObjects(furniture,false)[0];
 }
 const point=cast(.033,.61,.033,[0,-1,0],.42);
 let front=-Infinity;
 for(const y of [.185,.246,.315,.368,.398,.407,.418])for(const x of [-.049,.049]){
  const face=cast(x,y,.44,[0,0,-1],.6);
  if(face)front=Math.max(front,.44-face.distance);
 }
 return {seat:point?.object.name,height:point&&Math.round(1000*(.61-point.distance)),front:Math.round(1000*front)};
};
document.addEventListener('life-frame',e=>window.frame=e.detail,true);
window.ready=createStage(document.querySelector("canvas")).then(s=>{window.stage=s;s.quality("high");});`,resolveDir:process.cwd()},bundle:true,write:false,minify:true});
const browser=await chromium.launch({args:['--enable-gpu','--use-angle=d3d11']});
const page=await browser.newPage({viewport:{width,height},offline:true});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(-600))}});
const info=[];
try{
 const index=join('dist','life-evidence','town-shots.html');
 await writeTownPage(index,models,live.outputFiles[0].text,{canvas:true,cast:true});
 await page.goto(pathToFileURL(index).href+'?meter',{timeout:90000});
 await page.evaluate(()=>window.ready);
 if(arrival)await checkArrival();
 if(passes)await checkPassages();
 for(const key of set){
  const [place,anchor,hour='10',take='',mood='dry',lens='life',time='',peer='']=key.split('.');
  assert.ok(locations[place]?.anchors[anchor],key);
  const clip=take||specific[place+'.'+anchor]||names[anchor];
  const {meta,image}=await page.evaluate(async row=>{
   const {place,anchor,clip,hour,mood,lens,time,peer}=row;
   stage.reset();stage.lens.framing=lens;
   const privacy=anchor==='privacy';
   const present=peer?[{id:peer,name:peer,action:'idle'}]:[];
   stage.castView=!!peer;
   const action=peer?{id:place==='library'?'shared-reading':place==='classroom'?'compare-roles':'lunch-seat',serial:1,started:0,segmentStart:0,due:86400000,progress:0,partners:[peer],facility:null}:null;
   await stage.update({
    town:{id:'lead',location:place,action,concurrent:[],present,expression:'Calm',journey:null},
    shot:{place,anchor,sequence:privacy?[]:[clip],reverse:false,leg:-1,private:privacy,layered:false},
    time:+hour*36e5,rate:1,paused:true,weather:mood,
   });
   if(row.linen)stage.seek(({raise:.40,smooth:.65,rest:.99,peg:.562}[time])*stage.clips[clip].seconds);
   else if(!privacy)stage.seek(time?+time:stage.clips[clip].seconds*.376);
   stage.frame(.016);
   if(peer){
    const expected=peer==='shiori'?'new_friend':peer;
    for(let i=0;i<120&&!frame.castAssets?.includes(expected);i++){
     await new Promise(r=>requestAnimationFrame(r));stage.frame(.05);
    }
    if(!frame.castAssets.includes(expected))throw Error('missing cast '+peer);
    for(let i=0;i<10;i++)stage.frame(.081);
   }
   const {position,yaw,visible,camera,clip:current,sceneModel,renderQuality,drawCalls,triangles,castAssets,umbrella}=frame;
   return {meta:{...(row.linen?{cloth:window.linenContact(stage,place,anchor)}:{}),...(row.seats?{contact:window.seatContact(stage)}:{}),place,anchor,clip:current,hour,mood,lens,sceneModel,renderQuality,position,yaw,visible,camera,drawCalls,triangles,castAssets,umbrella},
     image:document.querySelector('canvas').toDataURL().split(',')[1]};
  },{place,anchor,hour,clip,mood,lens,time,peer,seats,linen});
  if(linen){
   const {hook,surface}=meta.cloth;
   if(time==='peg')assert.ok(hook&&hook.every(v=>Math.abs(v)<=3),key+' hanger gap (mm) '+hook);
   else{
    assert.ok(Number.isFinite(surface),key+' missing bedding');
    if(time==='rest')assert.ok(surface>441&&surface<540,key+' loft: '+surface+' mm');
    else{
     const target=time==='raise'?524:430;
     assert.ok(Math.abs(surface-target)<=5,key+' hand height '+target+', cover '+surface+' mm');
    }
   }
  }
  if(seats){
   const {seat,height,front}=meta.contact;
   assert.ok(seat&&height>=410&&height<=449,key+' support height: '+height+' mm');
   assert.ok(Number.isFinite(front)&&front<176,key+' shin clearance: '+(176-front)+' mm');
  }
  assert.equal(meta.sceneModel,'town');assert.equal(meta.renderQuality,'high');
  assert.equal(meta.visible,anchor!=='privacy');
  if(peer)assert.ok(meta.castAssets.includes(peer==='shiori'?'new_friend':peer));
  assert.ok(meta.camera.eye.every(Number.isFinite));
  if(anchor==='privacy')assert.equal(meta.position,null);
  if(mood!=='rain'||anchor==='privacy'||['room','cafe','classroom'].includes(place))assert.equal(meta.umbrella,false,key);
  if(mood==='rain'&&!peer&&place==='commerce'&&anchor==='default'&&clip==='stand')assert.equal(meta.umbrella,true,key);
  if(errors.length)throw Error(errors[0]);
  await writeFile(join(output,key+'.png'),Buffer.from(image,'base64'));
  info.push(meta);
  if(linen)console.log(key,meta.cloth);
  else if(set.length<=30)console.log(key,meta.clip,meta.triangles,meta.drawCalls,peer?meta.castAssets:'');
 }
 if(errors.length)throw Error(errors[0]);
 if(!arrival)await writeFile(join(output,'review.json'),JSON.stringify(info,null,2));
 if(!arrival)console.log('OK',info.length,'frames,',new Set(info.map(x=>x.place)).size,'places');
}finally{await browser.close()}


// Reuse the two actual simulation intervals from indoor-arrival-proof, but
// measure the transformed actor, pose and closed-door view after rendering.
async function checkArrival(){
 const {officialTown}=await import('../../src/app/town-session.ts');
 const {observeWorld}=await import('../../src/observation/adapter.ts');
 const {shotFor}=await import('../../src/life3d/catalog.ts');
 const {doorOutside}=await import('../../src/life3d/indoor-route.ts');
 const {TownPath}=await import('../../src/life3d/walk/path.ts');
 const {homePoint}=await import('../../src/life3d/walk/survey.ts');
 const plan=JSON.parse(await readFile(join(models,'plan.json'),'utf8'));
 const nav=new TownPath(plan),town=officialTown();
 for(const [id,from,to] of [
  ['bedding',Date.UTC(2026,11,6,19,56,18),Date.UTC(2026,11,6,19,56,25)],
  ['privacy',Date.UTC(2026,11,6,20,5,57),Date.UTC(2026,11,6,20,6,6)]
 ]){
  const world=town.start();
  const log=[];
  await page.evaluate(()=>{stage.reset();window.visitor={}});
  for(let t=from;t<=to;t+=125){
   world.advanceVirtual(t-world.nowMs);
   const {town:who,weather,time,paused}=observeWorld(world,town.config.life);
   const index=log.length;
   const {meta,image}=await page.evaluate(async ({v,capture})=>{
    await stage.update({...v,memory:window.visitor});
    const label=stage.frame(.125);
    const {position,arrival,anchor,clip,visible,camera,props,ink,time,sceneModel,renderQuality}=window.frame;
    const meta={time,anchor,clip,position,arrival,visible,mode:camera.mode,props,ink,sceneModel,renderQuality,label};
    return {meta,image:capture?document.querySelector('canvas').toDataURL().split(',')[1]:null};
   },{v:{time,rate:1,paused,town:who,weather,shot:shotFor(who)},capture:index%5===0||t===to});
   if(image)await writeFile(join(output,id+'-'+index+'.png'),Buffer.from(image,'base64'));
   assert.equal(meta.sceneModel,'town');assert.equal(meta.renderQuality,'high');
   if(meta.mode==='privacy'){
    assert.equal(meta.visible,false);assert.equal(meta.position,null);
    assert.deepEqual(meta.props,[]);assert.deepEqual(meta.ink,[]);
   }
   if(meta.arrival){
    assert.equal(meta.arrival.target,id);assert.ok(meta.visible);
    const [x,y,z]=meta.position;
    assert.ok(!nav.blocked(x,z,y+.181,y+1.28,.102),'collision '+JSON.stringify(meta));
   }
   log.push(meta);
  }
  await writeFile(join(output,id+'.json'),JSON.stringify(log,null,2));
  const moved=log.filter(a=>a.arrival);
  assert.ok(moved.length>13);
  assert.ok(moved.every((a,i)=>!i||a.arrival.metres>=moved[i-1].arrival.metres));
  const stop=homePoint(plan,id==='privacy'?doorOutside:locations.room.anchors.bedding.position);
  assert.ok(moved.at(-1).position.every((v,i)=>Math.abs(v-stop[i])<1e-6));
  assert.equal(log.at(-1).anchor,id);
  if(id==='privacy')assert.equal(log.at(-1).mode,'privacy');
  else assert.match(log.at(-1).clip,/^make_bed/);
  console.log('OK:',id,moved.length,'arrival frames,',moved.at(-1).arrival.metres,'metres');
 }
}

// Exercise the public routing, not a substitute speed or a scripted camera.
// These are controlled journey frames so that every section can be inspected.
async function checkPassages(){
 const {passages}=await import('../../src/life3d/walk/commute.ts');
 const {shotFor}=await import('../../src/life3d/catalog.ts');
 const {edges}=await import('../../src/content/town/map.ts');
 const seen=new Set();
 const reverse=which.includes('--back'),rain=which.includes('--wet');
 const {clips}=JSON.parse(await readFile('assets/life3d/motions.json','utf8'));
 const speed=clips.walk.stride/clips.walk.seconds;
 for(const [a,b,,...list] of passages){
  const [from,to]=reverse?[b,a]:[a,b];
  const order=reverse?[...list].reverse():list;
  const legMs=edges.find(t=>t.from===from&&t.to===to).minutes*60000;
  for(let i=0;i<order.length;i++){
   const take=order[i],k=from+'-'+to+'-'+i;
   if(which.some(t=>!t.startsWith('--'))&&!which.includes(k))continue;
   if(seen.has(take))continue;
   seen.add(take);
   const progress=i/order.length+take.length*.46/(speed*legMs*.001);
   const time=9*36e5+legMs*progress;
   const journey={nodes:[from,to],labels:[from,to],leg:0,legMs,legProgress:progress,progress};
   const action={id:'walk',serial:seen.size,started:9*36e5,segmentStart:9*36e5,due:9*36e5+legMs,progress,partners:[],facility:null};
   const town={id:'lead',location:null,action,journey,concurrent:[],present:[],expression:'Calm'};
   const {meta,image}=await page.evaluate(async v=>{
    stage.reset();await stage.update(v);stage.frame(.016);
    const {position,place,anchor,yaw,visible,family,camera,umbrella}=frame;
    return {meta:{position,place,anchor,yaw,visible,family,camera,umbrella,origin:stage.walkOrigin},image:document.querySelector('canvas').toDataURL().split(',')[1]};
   },{time,town,shot:shotFor(town),paused:true,rate:1,weather:rain?'rain':'clear'});
   assert.equal(meta.family,'walk',k);
   assert.equal(meta.visible,true,k);
   assert.equal(meta.umbrella,rain&&!take.indoors,k);
   assert.equal(meta.origin.point[0],meta.position[0],k);
   assert.equal(meta.origin.point[2],meta.position[2],k);
   await writeFile(join(output,k+'.png'),Buffer.from(image,'base64'));
   info.push({key:k,...meta});
  }
 }
}
