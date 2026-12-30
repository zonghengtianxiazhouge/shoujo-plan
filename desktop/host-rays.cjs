'use strict';
const {spawn}=require('node:child_process');
const {join}=require('node:path');

// One latest view at a time. The desktop host owns the executable path,
// area catalogue, frame dimensions and maximum read size. A closed or
// interrupted worker cannot finish a frame belonging to another visit.
function cameraRequest(area,camera){
  if((area!=='housing'&&area!=='campus'&&area!=='mill')||!Array.isArray(camera)||camera.length!==44)
    throw Error('无效的光照视角');
  // Array.every skips holes. Check all 44 fields before allocating a reply.
  for(let i=0;i<44;i++)if(!Number.isFinite(camera[i])||Math.abs(camera[i])>8192)
    throw Error('无效的光照视角');
  const [width,height]=camera;
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>9437184)
    throw Error('无效的光照尺寸');
  for(let i=8;i<24;i+=4){
    const length=Math.hypot(camera[i],camera[i+1],camera[i+2]);
    if(!(length>=.0001&&length<=64))throw Error('无效的光照方向');
  }
  const bytes=Buffer.alloc(176);
  for(let i=0;i<44;i++)bytes.writeFloatLE(camera[i],i*4);
  return {bytes,size:1+12*width*height};
}

// Readback is for the offline fixture in verify/rays.mjs only.
function createRayHost(directory){
  let child,zone,idle,job;
  function stop(){
    clearTimeout(idle);
    const old=child;
    child=undefined;
    if(old?.pid&&old.exitCode===null)old.kill();
    if(job){clearTimeout(job.timer);job.resolve(null);job=undefined;}
  }
  function launch(area){
    const process=spawn(join(directory,'TownLight.exe'),['--'+area],{
      stdio:['pipe','pipe','ignore'],windowsHide:true,cwd:directory
    });
    child=process;zone=area;
    const fail=()=>{if(child===process)stop();};
    process.on('error',fail).once('exit',fail);
    process.stdin.on('error',fail);
    process.stdout.on('error',fail).on('data',b=>{
      if(child!==process)return;
      if(!job||job.offset+b.length>job.reply.length)return stop();
      job.reply.set(b,job.offset);job.offset+=b.length;
      if(job.offset!==job.reply.length)return;
      if(!job.reply[0])return stop();
      clearTimeout(job.timer);
      job.resolve(job.reply);
      job=undefined;
      idle=setTimeout(stop,20000);idle.unref();
    });
  }
  function trace(area,camera){
    const {bytes,size}=cameraRequest(area,camera);
    if(child&&zone!==area)stop();
    if(job)return 'busy';
    clearTimeout(idle);
    if(!child)launch(area);
    const {promise,resolve}=Promise.withResolvers();
    job={reply:new Uint8Array(size),offset:0,resolve,timer:setTimeout(stop,30000)};
    child.stdin.write(bytes);
    return promise;
  }
  return {trace,stop};
}

// The renderer chooses a view, never a slot, process, frame or NT handle.
// A worker owns four surfaces. A successful send only acknowledges transfer,
// not consumption. A slot is writable again only after Electron signals it.
function createGpuRayHost(directory,textures,currentFrame,run=spawn){
  let worker;
  function cancel(w){
    clearTimeout(w.idle);
    const task=w.task;
    if(task){
      w.task=undefined;
      clearTimeout(task.timer);
      task.resolve(null);
    }
  }
  function retire(w){
    if(w.stopping)return;
    w.stopping=true;
    cancel(w);
    // EOF lets TownLight dispose its surfaces and the handles it duplicated
    // into this process. Never kill a replacement from an old timeout.
    const child=w.child;
    const kill=()=>{
      if(child.pid&&child.exitCode===null&&!child.killed)child.kill();
    };
    w.kill=setTimeout(kill,3000);
    w.kill.unref();
    try{child.stdin.end();}catch{kill();}
  }
  function stop(){if(worker)retire(worker);}
  async function send(w,task){
    const samples=task.reply[0];
    if(!samples||currentFrame()!==task.frame)return retire(w);
    // These handles are unique within this ticket only. Electron duplicates
    // each on import. Our next write permits TownLight to close the exports
    // and Windows may reuse their numeric values even for different slots.
    const handles=new Set();
    for(let i=1;i<task.reply.length;i+=8){
      const h=task.reply.readBigUInt64LE(i);
      if(!h||h===0xffffffffffffffffn||handles.has(h))return retire(w);
      handles.add(h);
    }
    const pending=new Set(task.pages.keys());
    const transfers=await Promise.allSettled(Array.from(handles,async(h,page)=>{
      // Electron reads uintptr_t directly. Use an aligned native buffer.
      const ntHandle=Buffer.alloc(8);
      ntHandle.writeBigUInt64LE(h);
      const importedSharedTexture=textures.importSharedTexture({
        textureInfo:{handle:{ntHandle},pixelFormat:'rgba',codedSize:task.pages[page]},
        allReferencesReleased(){
          if(pending.delete(page)&&!pending.size&&w.slots[task.slot]===task)w.slots[task.slot]=null;
        }
      });
      try{
        await textures.sendSharedTexture({frame:task.frame,importedSharedTexture},task.id,page);
      }finally{
        importedSharedTexture.release();
      }
    }));
    if(w.task!==task)return;
    if(transfers.some(t=>t.status==='rejected')||currentFrame()!==task.frame)return retire(w);
    clearTimeout(task.timer);
    w.task=undefined;
    task.resolve(samples);
    w.idle=setTimeout(()=>retire(w),20000);
    w.idle.unref();
  }
  function launch(area){
    const child=run(join(directory,'TownLight.exe'),['--gpu-'+area],{
      stdio:['pipe','pipe','ignore'],windowsHide:true,cwd:directory
    });
    const w=worker={area,child,slots:[null,null,null,null],next:[0,2]};
    const fail=()=>retire(w);
    const gone=()=>{
      w.stopping=true;
      clearTimeout(w.kill);
      cancel(w);
      if(worker===w)worker=undefined;
    };
    child.on('error',fail).once('exit',gone).once('close',gone);
    child.stdin.on('error',fail);
    child.stdout.on('error',fail).once('end',fail).on('data',bytes=>{
      if(w.stopping)return;
      const task=w.task;
      if(!task||task.offset===task.reply.length||task.offset+bytes.length>task.reply.length)return fail();
      task.reply.set(bytes,task.offset);
      task.offset+=bytes.length;
      if(task.offset===task.reply.length)void send(w,task).catch(fail);
    });
    return w;
  }
  function trace(area,camera,surround,id){
    if(arguments.length!==4||typeof surround!=='boolean'||!Number.isSafeInteger(id)||id<1)
      throw Error('无效的光照请求');
    const {bytes}=cameraRequest(area,camera);
    const [width,height]=camera;
    if(height*3>16384||surround&&(width!==3072||height!==2048))throw Error('无效的光照尺寸');
    const frame=currentFrame();
    if(!frame||!textures?.importSharedTexture||!textures.sendSharedTexture)return null;
    if(worker&&worker.area!==area)retire(worker);
    if(worker?.stopping||worker?.task)return 'busy';
    let w=worker;
    if(!w){
      try{w=launch(area);}catch{return null;}
    }
    const bank=surround?1:0,first=w.next[bank];
    const slot=w.slots[first]?first^1:first;
    if(w.slots[slot])return 'busy';
    w.next[bank]=slot^1;
    clearTimeout(w.idle);
    const packet=Buffer.alloc(180);
    packet.writeUInt32LE(slot);
    bytes.copy(packet,4);
    const {promise,resolve}=Promise.withResolvers();
    // Chromium can round a depth byte on non-power-of-two or >4096
    // surfaces. Pack the three planes into at most two pages per slot.
    const pages=[];
    for(let pixels=3*width*height;pixels>0;pixels-=4096*4096){
      const rows=Math.min(4096,pixels/4096);
      pages.push({width:4096,height:2**Math.max(0,Math.ceil(Math.log2(rows)))});
    }
    w.slots[slot]=w.task={slot,id,frame,resolve,pages,
      reply:Buffer.alloc(1+8*pages.length),offset:0,timer:setTimeout(()=>retire(w),30000)};
    try{w.child.stdin.write(packet);}catch{retire(w);}
    return promise;
  }
  return {trace,stop};
}
module.exports={createRayHost,createGpuRayHost,cameraRequest};
