import {test} from "node:test";
import assert from "node:assert/strict";
import {PassThrough} from "node:stream";
import {EventEmitter} from "node:events";
import {windowModeHelper,boundedChild} from "../verify/process.mjs";
import {windowTransitions} from "../verify/native-ui.mjs";

function subprocess(){
  const child=Object.assign(new EventEmitter(),{
    pid:17,exitCode:null,signalCode:null,stops:[],stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),
    kill(){this.stops.push("kill");},unref(){this.stops.push("release");}
  });
  return child;
}
for(const state of ["running","inherited-pipe","closed","spawn-error"]){
  test("a helper always settles once, without killing an exited process: "+state,async()=>{
    const p=subprocess();
    const pending=boundedChild(p,30,"native");
    p.stdout.write("one");p.stderr.write("diagnostic");p.stdout.write("two");
    if(state==="inherited-pipe")p.exitCode=0;
    if(state==="closed"){
      p.emit("close",0,null);
      assert.deepEqual(await pending,{code:0,signal:null,out:"onetwo",err:"diagnostic"});
    }else if(state==="spawn-error"){
      p.emit("error",Error("spawn"));
      await assert.rejects(pending,/spawn/);
    }else await assert.rejects(pending,e=>e.timedOut===true&&e.message.includes("30ms"));
    p.emit("close",1,null);
    assert.deepEqual(p.stops,state==="running"?["kill","release"]:["release"]);
    assert.ok([p.stdin,p.stdout,p.stderr].every(stream=>stream.destroyed));
  });
}

const ownerPid=82;
function session(){
  const child=subprocess(),commands=[];
  let launches=0;
  const run=windowModeHelper((name,args)=>{
    assert.equal(name,"powershell.exe");assert.deepEqual(args.slice(-2),[String(ownerPid),"session"]);
    launches++;return child;
  });
  const send=(op,timeout=1000)=>run("window-modes.ps1",[ownerPid,op],timeout);
  function answer(op,changes={}){
    commands.push(child.stdin.read().toString().trim());
    const proof={ownerPid,hwnd:932,helperPid:child.pid,operation:op,matched:true,keyPosted:op.startsWith("key-"),...changes};
    child.stdout.write(JSON.stringify(proof)+"\r\n");
  }
  return {child,send,answer,commands,run,launches:()=>launches};
}
const windowApp=events=>({cp:{pid:ownerPid},page:{
  keyboard:{press:async key=>events.push(key)},bringToFront:async()=>events.push("focus")
}});
test("one owned HWND serves the complete maximize, F11 and Escape sequence including the key fallback",async()=>{
  for(const fallback of [false,true]){
    const s=session();
    const driver=async(file,args,timeout)=>{
      assert.equal(timeout,16000);
      const op=args[1],response=s.run(file,args,timeout);
      s.answer(op,{matched:!fallback||!op.startsWith("wait-")});return response;
    };
    driver.close=s.run.close;
    const result=await windowTransitions(windowApp(s.commands),driver);
    assert.deepEqual(s.commands,["window","max","window","focus","F11","wait-full",...(fallback?["key-full"]:[]),
      "Escape","wait-window",...(fallback?["key-exit"]:[])]);
    assert.deepEqual(Object.keys(result.checks),["normal","maximized","restored","fullscreen","exited"]);
    assert.ok(Object.values(result.checks).every(v=>v.matched&&v.hwnd===932));
    assert.equal(s.launches(),1);assert.equal(s.child.stdin.writableEnded,true);assert.deepEqual(s.child.stops,[]);
  }
});
test("replies with wrong ownership, stale operation, missing key or late delivery invalidate the session permanently",async()=>{
  for(const fault of [{ownerPid:1},{hwnd:1},{helperPid:1},{operation:"window"},{keyPosted:false},{matched:null},null]){
    const s=session();
    const ready=s.send("window");s.answer("window");await ready;
    const post=s.send("key-exit",fault?1000:30);
    if(fault)s.answer("key-exit",fault);
    await assert.rejects(post,fault?/Wrong window/:e=>e.timedOut);
    await assert.rejects(s.send("window"),fault?/Wrong window/:e=>e.timedOut);
    assert.equal(s.launches(),1);assert.deepEqual(s.child.stops,["kill","release"]);
    assert.ok(s.child.stdin.destroyed&&s.child.stdout.destroyed);
  }
});
test("a hung first observation is not repeated; an unconfirmed Escape retains both attempts despite cleanup",async()=>{
  for(const timeout of [true,false]){
    const log=[];
    const run=async(_file,[pid,operation])=>{
      assert.equal(pid,ownerPid);log.push(operation);
      if(timeout)throw Object.assign(Error("budget"),{timedOut:true});
      return JSON.stringify({matched:!["wait-window","key-exit"].includes(operation),keyPosted:operation==="key-exit"});
    };
    run.close=()=>log.push("close");
    await assert.rejects(windowTransitions(windowApp(log),run),e=>{
      const d=e.nativeDiagnostic;
      assert.equal(d.helperTimedOut,timeout);assert.ok(d.operationElapsedMs>=0);
      if(timeout){assert.equal(d.operation,"normalize:window");assert.deepEqual(d.checks,{});}
      else{
        assert.match(e.message,/Escape/);
        assert.deepEqual(d.attempts.slice(-2).map(({operation,state})=>[operation,state.matched,state.keyPosted]),
          [["exit-fullscreen:wait-window",false,false],["exit-key-fallback:key-exit",false,true]]);
      }
      return true;
    });
    assert.deepEqual(timeout?log:log.slice(-5),timeout?["window","close"]:["wait-window","key-exit","Escape","window","close"]);
  }
});
