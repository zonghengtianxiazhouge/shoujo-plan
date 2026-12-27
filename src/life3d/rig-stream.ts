import {binaryOffset,embeddedBinary} from "./embedded-scene.ts";
import type {RigIndex} from "./rig-layout.ts";

function prepare(header:Uint8Array,bytes:number){
  let cancel!:()=>void;
  const ready=new Promise<RigIndex|undefined>(resolve=>{
    let worker:Worker|undefined,done=false;
    function finish(result?:RigIndex){
      if(done)return;
      done=true;
      clearTimeout(timer);
      worker?.terminate();
      resolve(result);
    }
    function failed(){
      if(done)return;
      console.warn("并行整理动作未完成，改用原模型读取。");
      finish();
    }
    cancel=()=>finish();
    const timer=setTimeout(failed,8000);
    try{
      worker=new Worker("./town-worker.js");
      worker.onerror=event=>{event.preventDefault();failed();};
      worker.onmessageerror=failed;
      worker.onmessage=({data}:MessageEvent<RigIndex|undefined>)=>finish(data);
      // Keep the original header until the worker succeeds: neither a
      // failed worker nor an unsupported layout needs a second request.
      const rig=header.slice(20,-8).buffer;
      worker.postMessage({rig,bytes},[rig]);
    }catch{failed();}
  });
  return {ready,cancel};
}

// Parse a large animation index in parallel with the remaining download.
// Consume one verified response, even if a chunk splits a GLB header.
export async function readRig(response:Response,signal?:AbortSignal){
  const minimum=4*1024*1024;
  if(typeof Worker==="undefined"||location.protocol!=="shoujo:"||!response.body?.getReader)
    return response.arrayBuffer();
  const size=Number(response.headers.get("content-length"));
  if(!Number.isSafeInteger(size)||size<minimum||size>0xffffffff)return response.arrayBuffer();

  signal?.throwIfAborted();
  const reader=response.body.getReader();
  let chunk:Uint8Array=new Uint8Array(),task:ReturnType<typeof prepare>|undefined;
  async function more(){
    while(!chunk.length){
      const next=await reader.read();
      signal?.throwIfAborted();
      if(next.done)return false;
      chunk=next.value;
    }
    return true;
  }
  async function read(length:number,prefix?:Uint8Array){
    const target=new Uint8Array(length);
    if(prefix)target.set(prefix);
    let at=prefix?.length??0;
    while(at<length){
      if(!chunk.length&&!await more())throw Error("模型读取不完整");
      const n=Math.min(length-at,chunk.length);
      target.set(chunk.subarray(0,n),at);
      chunk=chunk.subarray(n);at+=n;
    }
    return target;
  }
  let cancelled=false;
  function cancel(){
    if(cancelled)return;
    cancelled=true;
    task?.cancel();
    // A failed response may reject cancellation too. Keep its first error.
    void reader.cancel().catch(()=>{});
  }
  signal?.addEventListener("abort",cancel,{once:true});
  try{
    const start=await read(20),offset=binaryOffset(start.buffer,size);
    const header=offset&&offset>=minimum?await read(offset,start):start;
    if(offset&&header.length===offset&&embeddedBinary(header.buffer,offset,size))
      task=prepare(header,size-offset);
    const body=task?await read(size-header.length):await read(size,header);
    if(await more())throw Error("模型长度与文件不符");
    if(!task)return body.buffer;
    const index=await task.ready;
    signal?.throwIfAborted();
    if(index)return {index,binary:body.buffer};
    const original=new Uint8Array(size);
    original.set(header);original.set(body,header.length);
    return original.buffer;
  }catch(error){
    cancel();
    throw error;
  }finally{
    signal?.removeEventListener("abort",cancel);
    reader.releaseLock();
  }
}
