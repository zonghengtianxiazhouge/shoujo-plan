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
module.exports={createRayHost,cameraRequest};
