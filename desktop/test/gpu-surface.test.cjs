'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {EventEmitter}=require('node:events');
const {join}=require('node:path');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {createGpuRayHost,cameraRequest}=require('../host-rays.cjs');

const preload=readFileSync(join(__dirname,'../preload.cjs'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function camera(w=3199,h=1000){
  const result=Array(44).fill(0);
  result[0]=w;result[1]=h;
  result[8]=result[13]=result[18]=result[21]=1;
  return result;
}
function ticket(handle=5001n,samples=1,tail){
  const b=Buffer.alloc(tail===undefined?9:17);
  b[0]=samples;
  b.writeBigUInt64LE(handle,1);
  if(tail!==undefined)b.writeBigUInt64LE(tail,9);
  return b;
}

// No executable or GPU. Keep acknowledgement of transfer independent from
// the final GPU release callback, just as Electron does.
function producer(t){
  t.mock.timers.enable({apis:['setTimeout']});
  const children=[],surfaces=[],sent=[],page={frame:{}};
  function spawn(file,args,options){
    const stdin=new EventEmitter(),stdout=new EventEmitter();
    const p=Object.assign(new EventEmitter(),{
      file,args,options,stdin,stdout,exitCode:null,pid:81,packets:[],
      ended:0,killed:false,kill(){this.killed=true;}
    });
    stdin.write=packet=>p.packets.push(packet);
    stdin.end=()=>p.ended++;
    children.push(p);
    return p;
  }
  const textures={
    importSharedTexture(options){
      const obj={...options,releases:0,release(){this.releases++;}};
      surfaces.push(obj);
      return obj;
    },
    async sendSharedTexture({frame,importedSharedTexture},id,index){
      sent.push({frame,surface:importedSharedTexture,id,index});
    }
  };
  const host=createGpuRayHost('fixture',textures,()=>page.frame,spawn);
  t.after(()=>{host.stop();for(const child of children)child.emit('close');});
  return {host,children,page,surfaces,sent,textures};
}

test('camera and fixed-size surround requests cannot choose a process, handle, slot or arbitrary shape',t=>{
  const {host,children}=producer(t);
  const view=camera();
  for(const args of [
    ['../mill',view,false,1],['--gpu-housing',view,false,1],['campus',view,false,1,{}],
    ['mill',view,'0',1],['campus',view,true,1],['mill',camera(3072,2047),true,1],
    ['campus',camera(100,5462),false,1],['mill',view,false,0],['mill',view,false,1.02],
    ['housing',view.with(6,NaN),false,1],['housing',view.with(0,8194),false,1],
    ['campus',view,false,{ntHandle:Buffer.alloc(8)}]
  ])assert.throws(()=>host.trace(...args),/光照/);
  assert.equal(children.length,0);
  assert.equal(createGpuRayHost('fixture',undefined,()=>({})).trace('mill',view,false,1),null);
});

test('four GPU slots stay locked until all their references are released, independent of send order',async t=>{
  const {host,children,page,surfaces,sent}=producer(t);
  async function submit(slot,id,handle){
    const surround=slot>=2,view=surround?camera(3072,2048):camera();
    const task=host.trace('campus',view,surround,id);
    const child=children[0];
    assert.equal(child.file,join('fixture','TownLight.exe'));
    assert.deepEqual(child.args,['--gpu-campus']);
    assert.equal(child.options.windowsHide,true);
    const data=child.packets.at(-1);
    assert.equal(data.length,180);
    assert.equal(data.readUInt32LE(),slot);
    assert.deepEqual(data.subarray(4),cameraRequest('campus',view).bytes);
    const reply=ticket(handle,id,surround?handle+1000n:undefined);
    const offset=surfaces.length;
    child.stdout.emit('data',reply.subarray(0,-3));
    assert.equal(surfaces.length,offset);
    assert.equal(host.trace('campus',view,surround,id+10),'busy');
    child.stdout.emit('data',reply.subarray(-3));
    assert.equal(await task,id);
    assert.equal(surfaces.length-offset,surround?2:1);
    surfaces.slice(offset).forEach((surface,index)=>{
      assert.equal(surface.textureInfo.handle.ntHandle.byteOffset%8,0);
      assert.deepEqual(surface.textureInfo,{
        handle:{ntHandle:reply.subarray(1+8*index,9+8*index)},
        codedSize:{width:4096,height:index===0?4096:512},pixelFormat:'rgba'
      });
      assert.equal(surface.releases,1);
      assert.deepEqual(sent[offset+index],{frame:page.frame,surface,id,index});
    });
  }
  await submit(0,1,0x8123456789abcdefn);
  await submit(1,2,8000000000000002n);
  assert.equal(host.trace('campus',camera(),false,3),'busy');
  await submit(2,3,610n);
  await submit(3,4,611n);
  assert.equal(host.trace('campus',camera(3072,2048),true,5),'busy');
  assert.equal(children[0].packets.length,4);
  surfaces[1].allReferencesReleased();
  await submit(1,5,8000000000000002n);
  // A stale release for the same slot may not unlock the current frame.
  surfaces[1].allReferencesReleased();
  assert.equal(host.trace('campus',camera(),false,6),'busy');
  surfaces[3].allReferencesReleased();
  surfaces[3].allReferencesReleased();
  assert.equal(host.trace('campus',camera(3072,2048),true,6),'busy');
  surfaces[2].allReferencesReleased();
  await submit(2,6,610n);
  assert.equal(children.length,1);
});

test('only complete valid tickets from the current worker and main frame may be imported',async t=>{
  const {host,children,page,surfaces,textures}=producer(t);
  for(const data of [ticket(0n),ticket(0xffffffffffffffffn),ticket(3n,0),Buffer.alloc(10),ticket().subarray(0,8)]){
    const p=host.trace('housing',camera(),false,1),child=children.at(-1);
    child.stdout.emit('data',data);
    child.stdout.emit('end');
    assert.equal(await p,null);
    assert.equal(child.ended,1);
    child.emit('exit');
  }
  const cancelled=host.trace('housing',camera(),false,2);
  page.frame={};
  children.at(-1).stdout.emit('data',ticket());
  assert.equal(await cancelled,null);
  assert.equal(surfaces.length,0);
  children.at(-1).emit('exit');
  textures.sendSharedTexture=async()=>{throw Error('lost frame');};
  const lost=host.trace('mill',camera(),false,3);
  children.at(-1).stdout.emit('data',ticket());
  assert.equal(await lost,null);
  assert.equal(surfaces[0].releases,1);
  children.at(-1).emit('exit');
  textures.importSharedTexture=()=>{throw Error('GPU unavailable');};
  const unavailable=host.trace('mill',camera(),false,4);
  children.at(-1).stdout.emit('data',ticket());
  assert.equal(await unavailable,null);
});

test('two-page tickets reject a missing, null or aliased tail before importing, and release failed sends',async t=>{
  const {host,children,surfaces,textures}=producer(t);
  const cube=camera(3072,2048);
  for(const bytes of [ticket(4n),ticket(4n,1,0n),ticket(4n,1,4n),Buffer.alloc(18)]){
    const p=host.trace('campus',cube,true,1);
    const child=children.at(-1);
    child.stdout.emit('data',bytes);
    child.stdout.emit('end');
    assert.equal(await p,null);
    assert.equal(surfaces.length,0);
    child.emit('exit');
  }
  textures.sendSharedTexture=async(_options,_id,index)=>{
    if(index===1)throw Error('Page lost');
  };
  const sent=host.trace('campus',cube,true,2);
  children.at(-1).stdout.emit('data',ticket(4n,1,5n));
  assert.equal(await sent,null);
  assert.deepEqual(surfaces.map(v=>v.releases),[1,1]);
  assert.equal(children.at(-1).ended,1);
});

test('stop and area changes retire by EOF first, stale callbacks cannot unlock another visit',async t=>{
  const {host,children,surfaces,textures}=producer(t);
  const send=Promise.withResolvers();
  textures.sendSharedTexture=()=>send.promise;
  const visit=host.trace('housing',camera(),false,1);
  const old=children[0];
  old.stdout.emit('data',ticket());
  assert.equal(host.trace('mill',camera(),false,2),'busy');
  assert.equal(await visit,null);
  assert.equal(old.ended,1);
  assert.equal(old.killed,false);
  old.emit('exit');
  const task=host.trace('mill',camera(),false,3);
  const now=children.at(-1);
  assert.deepEqual(now.args,['--gpu-mill']);
  old.stdout.emit('data',ticket());
  send.resolve();
  await tick();
  assert.equal(surfaces[0].releases,1);
  now.stdout.emit('data',ticket());
  assert.equal(await task,1);
  assert.equal(now.ended,0);
  surfaces[0].allReferencesReleased();
  t.mock.timers.tick(20000);
  assert.equal(now.ended,1);
  host.stop();
  assert.equal(now.ended,1);
  t.mock.timers.tick(3000);
  assert.equal(now.killed,true);
  assert.equal(old.killed,false);
});

test('a stalled pipe expires; recycled handle values in the next ticket do not unlock prior slots',async t=>{
  const {host,children,surfaces}=producer(t);
  const late=host.trace('mill',camera(),false,1);
  t.mock.timers.tick(30000);
  assert.equal(await late,null);
  children[0].emit('exit');
  const view=host.trace('mill',camera(),false,2);
  children[1].stdout.emit('data',ticket());
  assert.equal(await view,1);
  const recycled=host.trace('mill',camera(),false,3);
  children[1].stdout.emit('data',ticket());
  assert.equal(await recycled,1);
  assert.equal(surfaces.length,2);
  assert.equal(host.trace('mill',camera(),false,4),'busy');
  surfaces[0].allReferencesReleased();
  const replacement=host.trace('mill',camera(),false,5);
  assert.equal(children[1].packets.at(-1).readUInt32LE(),0);
  children[1].stdout.emit('data',ticket());
  assert.equal(await replacement,1);
  surfaces[0].allReferencesReleased();
  assert.equal(host.trace('mill',camera(),false,6),'busy');
});

test('the next write waits for both transfers, and leases follow their page and slot across handle reuse',async t=>{
  const {host,children,surfaces,textures}=producer(t);
  const cube=camera(3072,2048);
  const tail=Promise.withResolvers();
  textures.sendSharedTexture=async(_target,id,page)=>{
    if(id===1&&page===1)await tail.promise;
  };
  const first=host.trace('housing',cube,true,1);
  const child=children[0];
  child.stdout.emit('data',ticket(50n,1,60n));
  await tick();
  assert.deepEqual(surfaces.map(s=>s.releases),[1,0]);
  assert.equal(host.trace('housing',camera(),false,2),'busy');
  assert.equal(child.packets.length,1);
  tail.resolve();
  assert.equal(await first,1);
  const second=host.trace('housing',cube,true,3);
  child.stdout.emit('data',ticket(60n,2,50n));
  assert.equal(await second,2);
  assert.deepEqual(surfaces.map(s=>s.releases),[1,1,1,1]);
  surfaces[2].allReferencesReleased();
  surfaces[0].allReferencesReleased();
  assert.equal(host.trace('housing',cube,true,4),'busy');
  surfaces[3].allReferencesReleased();
  const third=host.trace('housing',cube,true,5);
  assert.equal(child.packets.at(-1).readUInt32LE(),3);
  child.stdout.emit('data',ticket(50n,3,60n));
  assert.equal(await third,3);
  assert.equal(host.trace('housing',cube,true,6),'busy');
  surfaces[1].allReferencesReleased();
  const fourth=host.trace('housing',cube,true,7);
  assert.equal(child.packets.at(-1).readUInt32LE(),2);
  child.stdout.emit('data',ticket(60n,4,50n));
  assert.equal(await fourth,4);
});

function bridge(t,host){
  if(!host)t.mock.timers.enable({apis:['setTimeout']});
  const calls=[],events=new Map();
  let api,receiver;
  const electron={
    contextBridge:{exposeInMainWorld(name,value){assert.equal(name,'shoujoDesktop');api=value;}},
    ipcRenderer:{on(name,fn){events.set(name,fn);},send(){},invoke(channel,area,view,surround,id){
      assert(receiver);assert.equal(channel,'shoujo:town-rays');
      assert.deepEqual(Object.keys(view),Object.keys(camera()));
      if(host)return Promise.resolve(host.trace(area,view,surround,id));
      const reply=Promise.withResolvers();
      calls.push({area,view,surround,id,reply});
      return reply.promise;
    }},
    sharedTexture:{setSharedTextureReceiver(fn){receiver=fn;}}
  };
  runInNewContext(preload,{require:n=>{assert.equal(n,'electron');return electron;},
    process:{isMainFrame:true},setTimeout,clearTimeout,
    window:{addEventListener:(name,fn)=>events.set(name,fn)}});
  async function deliver(id,w=4096,h=4096,page=0){
    const frame={codedWidth:w,codedHeight:h,closed:0,close(){this.closed++;this.codedWidth=0;}};
    const texture={releases:0,getVideoFrame(){return frame;},release(){this.releases++;}};
    await receiver({importedSharedTexture:texture},id,page);
    return {frame,texture};
  }
  return {api,deliver,calls,receiver,hide:()=>events.get('pagehide')(),
    notify:name=>events.get('shoujo:'+name)({},'nonce')};
}

test('cancelling a close during transfer does not permanently mark the current area unavailable',async t=>{
  const {api,deliver,calls,notify}=bridge(t);
  const pending=api.townRays('mill',camera(3072,2048),true);
  const stale=calls[0],first=await deliver(stale.id);
  await notify('prepare-close');
  // The main frame is no longer allowed to import during a checkpoint.
  stale.reply.resolve(null);
  assert.equal(await pending,'busy');
  assert.equal(first.texture.releases,1);
  const paused=api.townRays('mill',camera());
  assert.equal(calls.length,1);
  assert.equal(await paused,'busy');
  notify('close-cancelled');
  const resumed=api.townRays('mill',camera());
  const next=calls[1];
  assert.equal((await deliver(stale.id,4096,512,1)).texture.releases,1);
  const image=await deliver(next.id);
  next.reply.resolve(5);
  const view=await resumed;
  assert.equal(view.frames[0],image.frame);
  view.release();
  assert.equal(image.texture.releases,1);
});

test('preload waits for matching metadata and texture in either order, exposing no import to the page',async t=>{
  const {api,deliver,calls}=bridge(t);
  assert.equal(await api.townRays('mill',camera(),false,'override'),null);
  for(const first of [true,false]){
    const pending=api.townRays('mill',camera());
    const {id,surround,reply}=calls.at(-1);
    assert.equal(surround,false);
    assert.equal(await api.townRays('mill',camera()),'busy');
    const stale=await deliver(id-1);
    assert.equal(stale.texture.releases,1);
    if(!first){reply.resolve(31);await tick();}
    const {frame,texture}=await deliver(id);
    if(first){
      assert.equal((await deliver(id)).texture.releases,1);
      reply.resolve(31);
    }
    const result=await pending;
    assert.deepEqual(Object.keys(result).sort(),['frames','release','samples']);
    assert.equal(result.samples,31);
    assert.equal(result.frames.length,1);
    assert.equal(result.frames[0],frame);
    assert.equal(frame.closed,0);assert.equal(texture.releases,0);
    result.frames[0].close();result.release();result.release();
    assert.equal(frame.closed,1);
    assert.equal(texture.releases,1);
  }
});

test('malformed, orphaned and timed-out views are disposed, late replies cannot settle a newer frame',async t=>{
  const {api,deliver,calls,hide}=bridge(t);
  for(const samples of ['busy',null,0,256,1.25]){
    const p=api.townRays('mill',camera()),{reply,id}=calls.at(-1);
    const {texture,frame}=await deliver(id);
    reply.resolve(samples);
    assert.equal(await p,samples==='busy'?'busy':null);
    assert.equal(frame.closed,1);assert.equal(texture.releases,1);
  }
  // Old vertical stack, wrong stride, insufficient rows, oversized backing.
  for(const [w,h] of [[3164,4428],[3164,4096],[4096,2048],[4096,8192]]){
    const bad=api.townRays('mill',camera(3164,1476));
    const {id,reply}=calls.at(-1);
    const wrong=await deliver(id,w,h);
    reply.resolve(1);
    assert.equal(await bad,null);assert.equal(wrong.texture.releases,1);
    assert.equal(wrong.frame.closed,1);
  }
  const lost=api.townRays('mill',camera());
  const abandoned=calls.at(-1);
  abandoned.reply.resolve(1);
  await tick();
  t.mock.timers.tick(1500);
  assert.equal(await lost,null);
  const stall=api.townRays('mill',camera());
  const stalled=calls.at(-1),early=await deliver(stalled.id);
  t.mock.timers.tick(33000);
  assert.equal(await stall,null);
  assert.equal(early.texture.releases,1);
  const ok=api.townRays('campus',camera(3072,2048),true);
  const surround=calls.at(-1);
  assert.equal(surround.surround,true);
  stalled.reply.resolve(21);
  assert.equal((await deliver(abandoned.id)).texture.releases,1);
  const tail=await deliver(surround.id,4096,512,1);
  surround.reply.resolve(4);
  await tick();
  assert.equal(await api.townRays('campus',camera()),'busy');
  const image=await deliver(surround.id);
  const active=await ok;
  assert.equal(active.samples,4);
  assert.equal(active.frames[0],image.frame);
  assert.equal(active.frames[1],tail.frame);
  assert.equal(image.texture.releases,0);
  const pending=api.townRays('campus',camera());
  const inFlight=await deliver(calls.at(-1).id);
  hide();
  assert.equal(await pending,null);
  active.release();
  assert.equal(image.frame.closed,1);assert.equal(image.texture.releases,1);
  assert.equal(tail.frame.closed,1);assert.equal(tail.texture.releases,1);
  assert.equal(inFlight.texture.releases,1);
});

test('a corrupt or missing second page drops the whole view and releases every received frame',async t=>{
  const {api,deliver,calls}=bridge(t);
  for(const mode of ['missing','wrong height','wrong index','bad ack']){
    const p=api.townRays('mill',camera(3072,2048),true);
    const {id,reply}=calls.at(-1);
    const front=await deliver(id);
    assert.equal((await deliver(id)).texture.releases,1);
    reply.resolve(mode==='bad ack'?null:1);
    if(mode==='missing'){
      await tick();
      t.mock.timers.tick(1500);
    }else{
      const tail=await deliver(id,4096,mode==='wrong height'?1024:512,mode==='wrong index'?2:1);
      assert.equal(tail.texture.releases,1);
    }
    assert.equal(await p,null);
    assert.equal(front.frame.closed,1);assert.equal(front.texture.releases,1);
    assert.equal((await deliver(id,4096,512,1)).texture.releases,1);
  }
});

test('the isolated page and native protocol exchange a view with no handle or pixel readback on IPC',async t=>{
  const {host,children,textures,surfaces}=producer(t);
  const {api,receiver}=bridge(t,host);
  const requests=[];
  textures.sendSharedTexture=async({importedSharedTexture:surface},id,index)=>{
    const {width,height}=surface.textureInfo.codedSize;
    const frame={codedWidth:width,codedHeight:height,close(){this.codedWidth=0;}};
    const importedSharedTexture={
      getVideoFrame(){return frame;},
      release(){surface.allReferencesReleased();}
    };
    requests.push(frame);
    await receiver({importedSharedTexture},id,index);
  };
  const view=Object.assign(camera(317,181),{slot:3,handle:512});
  assert.equal(await api.townRays('mill',view.with(1,10n)),null);
  const task=api.townRays('mill',view);
  const child=children[0];
  assert.equal(child.packets[0].readUInt32LE(),0);
  child.stdout.emit('data',ticket(512n,53));
  const accepted=await task;
  assert.equal(accepted.samples,53);
  assert.equal(accepted.frames[0],requests[0]);
  assert.equal(surfaces[0].releases,1);
  assert.equal(accepted.frames[0].codedWidth,4096);
  assert.equal(accepted.frames[0].codedHeight,64);
  accepted.frames[0].close();accepted.release();
  const cube=api.townRays('mill',camera(3072,2048),true);
  assert.equal(child.packets[1].readUInt32LE(),2);
  child.stdout.emit('data',ticket(514n,2,515n));
  const environment=await cube;
  assert.deepEqual(Array.from(environment.frames,f=>f.codedHeight),[4096,512]);
  environment.frames.forEach(f=>f.close());environment.release();
  for(const [width,height,rows] of [[1,1,[1]],[1365,1,[1]],[1366,1,[2]],[3164,1476,[4096]],
    [4096,1365,[4096]],[4096,1366,[4096,2]],[4096,2304,[4096,4096]]]){
    const p=api.townRays('mill',camera(width,height));
    const packet=child.packets.at(-1);
    assert.equal(packet.readFloatLE(4),width);
    assert.equal(packet.readFloatLE(8),height);
    child.stdout.emit('data',ticket(5001n,1,rows.length===2?5002n:undefined));
    const result=await p;
    assert.deepEqual(Array.from(result.frames,f=>f.codedHeight),rows);
    result.frames.forEach(f=>{assert.equal(f.codedWidth,4096);f.close();});
    result.release();
  }
});
