// Exercise the public controls with a real town, real input and an isolated
// browser profile. No simulation commands, forced coordinates or model calls.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {browserRun,out,report} from './harness.mjs';
import {checkpoint,startTown} from '../frontend-browser.mjs';
import {readRuntimeCache} from '../../src/storage/schemas.ts';

const plan=JSON.parse(await readFile('assets/life3d/plan.json','utf8'));
const sites={...plan.sites,...plan.visits};
await browserRun(async(page,base,context)=>{
 const el=s=>page.locator(s),click=s=>el(s).click(),press=k=>page.keyboard.press(k);
 const shot=async name=>{await page.waitForTimeout(350);await page.screenshot({path:out+'/explore-'+name+'.png'})};
 const frame=()=>page.evaluate(()=>townFrame());
 const until=(fn,value)=>page.waitForFunction(fn,value,{timeout:8500});
 const hold=async(key,fn,value)=>{
  await page.keyboard.down(key);
  try{await until(fn,value)}finally{await page.keyboard.up(key)}
 };
 const paper=()=>el('#town-walk #leaf:not([data-flying]) #terrain[data-ready=true]').waitFor();
 const pick=async(zone,place,room)=>{
  await press('m');await paper();await click('[data-district="'+zone+'"]');await paper();
  await click('#town-walk [data-spot="'+place+'"]');
  if(room)await click('[data-room="'+room+'"]');
 };
 const position=({x,y,z})=>[x,y,z];
 const start=async id=>{
  await click('[data-do=start]');
  await until(([x,y,z])=>{const f=townFrame();return f.x===x&&f.y===y&&f.z===z&&!f.dest},sites[id]);
 };
 await context.route(/^https?:/,route=>route.request().url().startsWith(base)?route.continue():route.abort());
 await page.addInitScript(()=>{
  window.townFrame=()=>JSON.parse(document.querySelector('#town-walk > div').shadowRoot.querySelector('main canvas').dataset.frame);
 });
 page.setDefaultTimeout(14000);
 await page.goto(base+'life.html?meter');
 assert.equal(await el('.town-walk-link').innerText(),'自由探索');
 await startTown(page);await el('#life-canvas[data-life-ready]').waitFor({timeout:45000});
 await until(()=>current?.visible&&!current.paused);
 await click('#scene-talk-toggle');await el('#words').fill('G');await press('g');
 assert.equal(await el('#town-walk').count(),0);
 await press('Escape');await click('#explore-town');
 await el('#town-walk main canvas[data-frame]').waitFor({timeout:45000});
 const before=readRuntimeCache(await checkpoint(page));
 assert.equal(before.presentationBlocked,true);
 assert.equal(before.snapshot.clock.paused,false);
 assert.deepEqual(position(await frame()),sites.room.slice(0,3));
 await pick('campus','schoolhouse','classroom');await shot('classroom-map');await start('classroom');
 await pick('campus','schoolhouse','library');await click('[data-do=mark]');
 await until(()=>townFrame().marked);
 const marked=await frame();await page.waitForTimeout(720);
 assert.deepEqual(position(await frame()),position(marked),'a mark does not walk');
 await hold('w',()=>townFrame().travelled>.65);
 assert.equal((await frame()).marked,true);
 await press('m');await paper();await shot('route');
 await page.mouse.click(340,380,{button:'right'});
 await el('#town-walk #leaf').waitFor({state:'detached'});
 await press('Escape');await until(()=>!townFrame().dest);
 await pick('market','studio');await start('studio');
 // Walk through the studio door and along the actual storefront to the cat.
 // Steering after clicking a HUD button must return Space to the player.
 await click('#town-walk #pov');await until(()=>townFrame().first);await press('v');
 const [,cx,,cz,angle]=plan.cats[0];
 await hold('s',z=>townFrame().z<=z,cz+Math.cos(angle)*.83);
 await hold('d',x=>townFrame().x<=x,cx+.94);
 await el('#town-walk #rest').waitFor();await press('Space');
 await until(()=>townFrame().clip==='bench');await shot('bench');
 await press('v');await until(()=>townFrame().first);await shot('seated-view');
 await press('v');await press('f');await press('t');await until(()=>Math.floor(townFrame().hour)===15);
 await click('#town-walk #rest');await until(()=>townFrame().clip==='stand');
 await pick('park','river');await start('river');
 await pick('park','wisteria');await click('[data-do=mark]');
 await until(()=>townFrame().marked);await shot('river');
 await press('h');await shot('clean');await press('h');
 const river=await frame();
 // Two independent touch contacts, then interruption by the map. A stale
 // thumb must not keep walking when the map closes.
 const session=await context.newCDPSession(page);
 await session.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 await page.setViewportSize({width:844,height:390});
 const touch=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
 await touch('touchStart',[{id:1,x:119,y:243}]);
 await touch('touchMove',[{id:1,x:119,y:176}]);
 await until(t=>townFrame().run&&townFrame().travelled>t+.3,river.travelled);
 await touch('touchStart',[{id:1,x:119,y:176},{id:2,x:590,y:197}]);
 await touch('touchMove',[{id:1,x:119,y:176},{id:2,x:704,y:219}]);
 await until(yaw=>Math.abs(townFrame().yaw-yaw)>.4,river.yaw);await shot('touch');
 assert.equal((await frame()).marked,true);
 await press('m');await paper();await touch('touchEnd',[]);await press('m');
 await el('#town-walk #leaf').waitFor({state:'detached'});
 await until(()=>!townFrame().run);
 const stopped=await frame();await page.waitForTimeout(350);
 assert.deepEqual(position(stopped),position(await frame()));
 await page.setViewportSize({width:390,height:844});
 await press('Escape');await until(()=>!townFrame().marked);await shot('portrait');
 await pick('campus','schoolhouse','rooftop');await shot('small-map');await start('rooftop');
 await session.detach();await page.setViewportSize({width:1536,height:864});
 const after=readRuntimeCache(await checkpoint(page));
 assert.deepEqual(after.snapshot,before.snapshot,'life simulation remains unchanged');
 assert.deepEqual(after.sight,before.sight,'no new observations');
 await click('#town-walk #back');await el('#town-walk').waitFor({state:'detached'});
 await until(t=>!current.paused&&current.time>t,before.snapshot.world.nowMs);
 const resumed=readRuntimeCache(await checkpoint(page));
 assert.equal(resumed.presentationBlocked,undefined);
 assert.ok(resumed.snapshot.world.nowMs-before.snapshot.world.nowMs<2600,'no catch-up after exploring');
 assert.equal(await el('#words').inputValue(),'Gg');
 await press('g');await el('#town-walk').waitFor();await press('Escape');
 await el('#town-walk').waitFor({state:'detached'});
 await until(()=>!current.paused&&current.visible);
 await report('free-exploration',{time:before.snapshot.world.nowMs,resumed:resumed.snapshot.world.nowMs,
  walk:stopped.travelled,marked:marked.dest,touchTurn:stopped.yaw-river.yaw});
 console.log('Free exploration: clock, draft, marker, doors, seat, touch and early exit OK');
},{width:1536,height:864});
