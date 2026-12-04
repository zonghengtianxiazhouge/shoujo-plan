import {test} from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {PassThrough} from "node:stream";
import {boundedChild} from "../verify/process.mjs";
function own(){const p=new EventEmitter();p.stdout=new PassThrough();p.stderr=new PassThrough();p.exitCode=null;p.signalCode=null;p.kills=0;p.unrefs=0;
 p.kill=()=>{p.kills++;return true;};p.unref=()=>p.unrefs++;return p;}
test("hung QA helper settles on its own deadline without Windows close event",async()=>{
 const p=own(),start=performance.now();await assert.rejects(boundedChild(p,35,"helper"),e=>e.timedOut===true&&e.message.includes("35ms"));
 assert.ok(performance.now()-start<1300);assert.equal(p.kills,1);assert.equal(p.unrefs,1);assert.ok(p.stdout.destroyed&&p.stderr.destroyed);
 p.emit("close",1,null);assert.equal(p.kills,1);
});
test("inherited pipe cannot block forever after child exited; original is never killed",async()=>{
 const p=own();p.exitCode=0;await assert.rejects(boundedChild(p,25,"pipe"),e=>e.timedOut===true);assert.equal(p.kills,0);assert.ok(p.stdout.destroyed);
});
test("successful child keeps buffered proof and does not invoke kill",async()=>{
 const p=own(),wait=boundedChild(p,1000,"probe");p.stdout.write("proof");p.stderr.write("detail");p.emit("close",0,null);
 assert.deepEqual(await wait,{code:0,signal:null,out:"proof",err:"detail"});assert.equal(p.kills,0);
});
