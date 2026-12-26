import {test} from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {PassThrough} from "node:stream";
import {boundedChild,windowModeHelper} from "../verify/process.mjs";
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
function windowWorker(){
 const p=own();p.pid=51;p.stdin=new PassThrough();p.starts=0;
 const run=windowModeHelper((_bin,args)=>{p.starts++;assert.deepEqual(args.slice(-2),["123","session"]);return p;});
 const probe=(op,ms=1000)=>run("window-modes.ps1",[123,op],ms);
 const reply=(operation,changes={})=>p.stdout.write(JSON.stringify({operation,ownerPid:123,hwnd:85,helperPid:p.pid,
   matched:true,keyPosted:operation.startsWith("key-"),...changes})+"\r\n");
 return {p,probe,reply,close:run.close};
}
test("one session keeps one HWND and closes stdin after the walk",async()=>{
 const {p,probe,reply,close}=windowWorker();
 for(const op of ["window","max","window","wait-full","key-full","wait-window","key-exit"]){
   const wait=probe(op);assert.equal(p.stdin.read().toString(),op+"\n");reply(op);assert.equal(JSON.parse(await wait).hwnd,85);
 }
 close();assert.ok(p.stdin.writableEnded);assert.equal(p.starts,1);assert.equal(p.kills,0);
});
test("a hung key helper cannot spawn a replacement or reuse a late result",async()=>{
 const {p,probe,reply}=windowWorker();
 const first=probe("wait-window");reply("wait-window",{matched:false});await first;
 await assert.rejects(probe("key-exit",35),e=>e.timedOut===true);
 assert.ok(p.stdout.destroyed&&p.stdin.destroyed);assert.equal(p.kills,1);
 await assert.rejects(probe("window"),e=>e.timedOut===true);assert.equal(p.starts,1);
});
test("reject changed HWND, PID, stale reply or missing OS key post",async()=>{
 for(const changes of [{hwnd:86},{ownerPid:124},{helperPid:52},{operation:"wait-window"},{keyPosted:false}]){
   const {p,probe,reply}=windowWorker();
   const first=probe("window");reply("window");await first;
   const next=probe("key-exit");reply("key-exit",changes);
   await assert.rejects(next,/Wrong window helper response/);assert.equal(p.kills,1);
 }
});
