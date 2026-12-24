import {test} from "node:test";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import {tap} from "../verify/game.mjs";
import {frameMetrics} from "../verify/metrics.mjs";

// Execute the same self-contained listener that Playwright injects. The canvas
// and data-life-ready survive both mode changes, just as they do in view.ts.
function harness(){
  const callbacks=[],events={},window={},deleted=[];
  let now=0,visible=true,status=1;
  const gl={
    TIMEOUT_EXPIRED:1,CONDITION_SATISFIED:2,ALREADY_SIGNALED:3,WAIT_FAILED:4,
    fenceSync:()=>({}),flush(){},clientWaitSync:()=>status,
    deleteSync:sync=>deleted.push(sync),isContextLost:()=>false
  };
  const canvas={dataset:{},getContext:()=>gl,isConnected:true,hasAttribute:name=>name==="data-life-ready",checkVisibility:()=>visible};
  runInNewContext("("+tap.toString()+")()",{
    window,document:{hidden:false,addEventListener:(name,callback)=>{events[name]=callback;}},
    performance:{timeOrigin:1000,now:()=>now},requestAnimationFrame:cb=>callbacks.push(cb)
  });
  const state=window.g0Bench;
  return {state,deleted,gl,
    submit(time){now=time;events["life-frame"]({target:canvas,detail:{time,triangles:100,drawCalls:2,paused:true}});},
    poll(time,next){now=time;status=next;callbacks.shift()();},
    mode(mode){
      const button={dataset:{mode},closest:selector=>selector===".life-modes button[data-mode]"?button:null};
      events.click({target:button,isTrusted:true});visible=mode==="3d";
    }
  };
}

test("a hidden old fence cannot make the same canvas ready on return to 3D",()=>{
  const h=harness(),s=h.state;
  s.buffer={submissions:[],completions:[]};
  h.submit(1);
  h.mode("text");
  h.poll(2,h.gl.TIMEOUT_EXPIRED);
  const before=s.generation;
  h.mode("3d");
  assert.equal(s.generation,before+1);
  h.poll(3,h.gl.CONDITION_SATISFIED);
  assert.equal(s.last,null);assert.equal(s.firstReady,null);
  assert.deepEqual(s.buffer.completions,[]);
  assert.equal(h.deleted.length,1);
  h.submit(4);h.poll(5,h.gl.TIMEOUT_EXPIRED);
  assert.equal(s.last,null);
  h.poll(6,h.gl.ALREADY_SIGNALED);
  assert.equal(s.last.time,4);assert.equal(s.firstReady,1006);
  assert.equal(h.deleted.length,2);
  const result=frameMetrics(s.buffer,0,1000);
  assert.equal(result.submissions.averageFps,2);
  assert.equal(result.gpuCompletions.averageFps,1);
  assert.deepEqual(s.buffer.completions,[6]);
});

test("old observation windows and failed fences cannot inflate GPU completions",()=>{
  const h=harness(),s=h.state;
  h.submit(1);
  s.buffer={submissions:[],completions:[]};
  h.poll(2,h.gl.CONDITION_SATISFIED);
  h.submit(3);h.poll(4,h.gl.WAIT_FAILED);
  assert.equal(s.lost,true);
  assert.deepEqual(s.buffer,{submissions:[3],completions:[]});
  assert.equal(s.last.time,1);
});
