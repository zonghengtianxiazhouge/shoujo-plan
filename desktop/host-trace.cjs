'use strict';
const {spawn}=require('node:child_process');
const {join}=require('node:path');

const size=1+64*64*16; // backend tag followed by one R8 volume
function createTraceHost(directory){
  let child,job,idle,last;
  function stop(){
    clearTimeout(idle);
    const old=child;
    child=undefined;
    if(old?.pid&&old.exitCode===null)old.kill();
    if(job){clearTimeout(job.timer);job.resolve(null);job=undefined;}
  }
  function start(){
    const proc=spawn(join(directory,'TownLight.exe'),[],{
      stdio:['pipe','pipe','ignore'],windowsHide:true,cwd:directory
    });
    child=proc;
    const failed=()=>{if(child===proc)stop();};
    proc.on('error',failed).once('exit',failed);
    proc.stdin.on('error',failed);
    proc.stdout.on('error',failed).on('data',chunk=>{
      if(child!==proc)return;
      if(!job||job.offset+chunk.length>size)return stop();
      job.bytes.set(chunk,job.offset);job.offset+=chunk.length;
      if(job.offset!==size)return;
      const tag=job.bytes[0];
      if(tag!==1&&tag!==2)return stop();
      clearTimeout(job.timer);
      last={key:job.key,result:{backend:tag===2?'CUDA':'CPU',values:job.bytes.subarray(1)}};
      job.resolve(last.result);
      job=undefined;
      idle=setTimeout(stop,30000);
      idle.unref();
    });
  }
  function trace(x,y,z){
    if(![x,y,z].every(Number.isSafeInteger)||Math.abs(x)>2048||Math.abs(z)>2048||y< -32||y>64)
      throw Error('无效的光照区域');
    const key=x+':'+y+':'+z;
    if(last?.key===key)return last.result;
    if(job)return job.key===key?job.promise:{backend:'busy'};
    clearTimeout(idle);
    if(!child)start();
    const bytes=Buffer.alloc(12);
    bytes.writeInt32LE(x,0);bytes.writeInt32LE(y,4);bytes.writeInt32LE(z,8);
    const {promise,resolve}=Promise.withResolvers();
    job={key,promise,resolve,timer:setTimeout(stop,5000),bytes:new Uint8Array(size),offset:0};
    child.stdin.write(bytes);
    return promise;
  }
  return {trace,stop};
}
module.exports={createTraceHost};
