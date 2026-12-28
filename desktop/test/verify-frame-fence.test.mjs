import {test} from "node:test";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import {tap} from "../verify/game.mjs";
import {frameMetrics} from "../verify/metrics.mjs";
import {beginFolio,endFolio} from "../verify/folio-meter.mjs";

// Run the injected callbacks in one realm. Frame time is deliberately
// different from both the sampled wall clock and the completion time.
function surface(){
  let now=0,next=0,status=0;
  const listeners=new Map(),raf=new Map(),deleted=[];
  const gl={TIMEOUT_EXPIRED:1,ALREADY_SIGNALED:2,CONDITION_SATISFIED:3,WAIT_FAILED:4,
    fenceSync:()=>({}),flush(){},clientWaitSync:()=>status,deleteSync:x=>deleted.push(x),isContextLost:()=>false};
  const canvas={getContext:()=>gl,dataset:{},isConnected:true,hasAttribute:key=>key==="data-life-ready",checkVisibility:()=>true};
  const document={hidden:false,addEventListener:(name,fn)=>listeners.set(name,fn),querySelector:()=>({dataset:{page:"observe"}})};
  const ctx={window:{},document,performance:{timeOrigin:2000,now:()=>now},
    requestAnimationFrame(fn){raf.set(++next,fn);return next;},cancelAnimationFrame:id=>raf.delete(id)};
  const inject=fn=>runInNewContext("("+fn.toString()+")()",ctx);
  inject(tap);
  const emit=(name,data)=>listeners.get(name)(data);
  function submit(at){now=at;emit("life-frame",{target:canvas,detail:{paused:true,time:at*120,triangles:99}});}
  function poll(at,reply){
    now=at;status=gl[reply];
    const callbacks=[...raf.values()];raf.clear();
    for(const f of callbacks)f();
  }
  return {state:ctx.window.g0Bench,document,canvas,deleted,gl,emit,submit,poll,inject};
}
for(const event of ["scene-sheet","panel","visibilitychange","webglcontextlost"]){
  test("a pending fence never survives "+event+" even when the canvas object is reused",()=>{
    const {state:s,document,submit,poll,emit,deleted}=surface();
    s.buffer={submissions:[],completions:[]};
    submit(5);poll(7,"TIMEOUT_EXPIRED");
    if(event==="visibilitychange"){
      document.hidden=true;emit(event);document.hidden=false;emit(event);
      assert.ok(s.hidden);
    }else if(event==="webglcontextlost"){emit(event);assert.ok(s.lost);}
    else for(let i=0;i<2;i++)emit("beforetoggle",{target:{id:event}});
    poll(12,"CONDITION_SATISFIED");
    assert.equal(s.firstReady,null);assert.equal(s.last,null);
    submit(25);poll(26,"TIMEOUT_EXPIRED");poll(40,"ALREADY_SIGNALED");
    assert.equal(s.last.time,3000);assert.equal(s.firstReady,2040);
    assert.equal(new Set(deleted).size,2);
    assert.deepEqual(s.buffer,{submissions:[5,25],completions:[40]});
    const frames=frameMetrics(s.buffer,0,1000);
    assert.equal(frames.submissions.averageFps,2);assert.equal(frames.gpuCompletions.averageFps,1);
  });
}
test("old, disconnected, invisible and failed submissions cannot inflate a new sampling interval",()=>{
  const {state:s,submit,poll,canvas}=surface();
  submit(1);s.buffer={submissions:[],completions:[]};poll(2,"ALREADY_SIGNALED");
  canvas.isConnected=false;submit(3);poll(4,"ALREADY_SIGNALED");
  canvas.isConnected=true;canvas.checkVisibility=()=>false;submit(5);poll(6,"ALREADY_SIGNALED");
  submit(7);poll(8,"WAIT_FAILED");
  assert.equal(s.last.time,120);assert.equal(s.lost,true);
  assert.deepEqual(s.buffer,{submissions:[3,5,7],completions:[]});
});
test("folio turnaround keeps trusted clicks, RAF ticks and frame submissions separate from GPU completions",()=>{
  const {inject,emit,submit,poll,state}=surface();
  inject(beginFolio);
  emit("click",{isTrusted:false,timeStamp:2});emit("click",{isTrusted:true,timeStamp:8});
  submit(10);poll(40,"CONDITION_SATISFIED");
  submit(70);poll(80,"TIMEOUT_EXPIRED");
  assert.deepEqual([...state.buffer.completions],[40]);
  const result=inject(endFolio);
  assert.equal(state.buffer,null);
  poll(100,"ALREADY_SIGNALED");submit(110);
  assert.deepEqual([...result.draws],[10,70]);assert.deepEqual([...result.ticks],[40,80]);
  assert.deepEqual([...result.clicks],[8]);assert.equal(result.until,80);
});
