// One speculative CPU job. Give control back between pieces, stop asking
// for idle time while the clock is running, and finish immediately on input.
// The caller owns the result after take(); no shared frame or timer loop.
export function idleBuild<T extends {dispose():void}>(build:(next:()=>Promise<void>)=>Promise<T>){
 let state:"pending"|"claimed"|"discarded"="pending";
 let enabled=true,request:number|undefined,deadline:IdleDeadline|undefined;
 let resume:(()=>void)|undefined,start=0,value:T|undefined;
 // Let the first visible frame (including returning from a visit) reach
 // the screen before spending a single slice on the next interaction.
 let grace:ReturnType<typeof setTimeout>|undefined=setTimeout(()=>{grace=undefined;schedule();},200);
 function cancel(){
  if(request!==undefined)cancelIdleCallback(request);
  request=undefined;
 }
 function wake(){
  const fn=resume;resume=undefined;fn?.();
 }
 function schedule(){
  if(!enabled||!resume||request!==undefined||grace!==undefined)return;
  request=requestIdleCallback(time=>{
   request=undefined;
   if(time.timeRemaining()<2){schedule();return;}
   deadline=time;start=performance.now();
   wake();
  });
 }
 async function next(){
  if(state==="pending"&&(!enabled||!deadline||deadline.timeRemaining()<2||performance.now()-start>=3)){
   await new Promise<void>(done=>{resume=done;schedule();});
  }
  if(state==="discarded")throw new DOMException("Discarded idle build","AbortError");
 }
 const ready=next().then(()=>build(next)).then(result=>{
  if(state==="discarded")result.dispose();
  else value=result;
  return result;
 });
 // A speculative failure is reported if the visit is claimed.
 void ready.catch(()=>{});
 return {
  enable(on:boolean){
   if(state!=="pending"||on===enabled)return;
   enabled=on;
   if(on)schedule();else cancel();
  },
  take(){
   if(state!=="pending")throw Error("Preload already closed");
   state="claimed";clearTimeout(grace);cancel();wake();
   return ready;
  },
  dispose(){
   if(state!=="pending")return;
   state="discarded";clearTimeout(grace);cancel();wake();
   value?.dispose();
  },
 };
}
