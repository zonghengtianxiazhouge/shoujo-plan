// From the clean game checkout, with TEST_PACK pointing to the extracted ZIP.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
const from=p=>import(pathToFileURL(process.cwd()+'/tools/'+p));
const {samplesAt}=await from('life3d/samples.mjs');
const {browserRun,wait}=await from('life3d/harness.mjs');
const {go,loadFile}=await from('frontend-browser.mjs');
assert.ok(process.env.TEST_PACK);
const dir='dist/default';
await mkdir(dir,{recursive:true});
const {samples}=samplesAt([810.1,1096.16,1019,1278]);
const records=[];
await browserRun(async(page,base)=>{
  await page.goto(base+'life.html?meter');
  async function check(key,m,predicate,times){
    if(m!==null){
      await loadFile(page,samples.get(m));
      await page.evaluate(()=>window.current=null);
      await go(page,'observe');
    }
    const initial=await wait(page,{...predicate,rate:1,frame:'life'});
    const start=Date.now(),frames=[];
    for(const offset of times){
      await page.waitForTimeout(Math.max(0,start+offset*1000-Date.now()));
      const frame=await page.evaluate(()=>window.current);
      const file=key+'-'+frames.length+'.jpg';
      await page.screenshot({path:dir+'/'+file,quality:92});
      assert.ok(frame.visible&&!frame.paused&&frame.frame==='life'&&frame.rate===1);
      assert.equal(frame.action,initial.action);
      assert.equal(frame.place,initial.place);
      assert.equal(frame.serial,initial.serial);
      frames.push({file,...frame});
    }
    assert.ok(frames.at(-1).time>frames[0].time);
    console.log(key,initial.action,frames.map(f=>f.clip+'@'+f.at.toFixed(2)));
    records.push({key,minutes:m||0,frames});
    return frames;
  }
  const prep=await check('prepare',null,{action:'prepare',place:'room',clip:'write'},[.6,4.2,8.1]);
  assert.ok(prep.every(f=>f.props.includes('prop_pen')));
  const walk=await check('street',810.1,{place:'street',family:'walk'},[.6,4.5,8.3]);
  assert.ok(Math.hypot(...walk[1].position.map((n,i)=>n-walk[0].position[i]))>1);
  const pay=await check('counter',1096.16,{place:'supermarket',action:'staples',clip:'buy'},[.6,2.3,3.4,6.0]);
  assert.ok(pay.some(f=>f.props.includes('prop_phone')));
  for(const [name,minute,clip] of [['right',1019,'lesson__prop'],['left',1278,'lesson__prop_left']]){
    const poses=await check(name,minute,{place:'classroom',clip},[.55,4.7,10.0,17.45]);
    assert.ok(poses.slice(0,3).every(f=>f.clip===clip));
  }
  await writeFile(dir+'/default.json',JSON.stringify(records,null,2)+'\n');
},{width:1600,height:900});
