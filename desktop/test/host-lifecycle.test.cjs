'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {HOME}=require('../host-assets.cjs');
const turn=()=>new Promise(r=>setImmediate(r));

// The mock exercises wiring without starting Chromium, displaying a dialog or
// touching a user's storage. Packaged UI smoke is a separate acceptance step.
async function setup({lock=true,shellMissing=false,badLoad=false,stalled=false,platform="win32"}={}) {
  const windows=[],sessions=[],dialogs=[],prompts=[],events=[],errors=[],timers=[];
  const app=Object.assign(new EventEmitter(),{enableSandbox(){},setAppUserModelId(){},
    switches:[],commandLine:{appendSwitch(name){app.switches.push(name);}},
    getPath:()=>path.join(require("node:os").tmpdir(),require("node:crypto").randomUUID()),requestSingleInstanceLock:()=>lock,whenReady:()=>Promise.resolve(),isPackaged:true,
    quit(){app.quitting=true;},exit(code){app.exitCode=code;}});
  const ipcMain=Object.assign(new EventEmitter(),{handlers:new Map(),handle(key,fn){this.handlers.set(key,fn);}});
  class Win extends EventEmitter {
    constructor(options) { super();this.options=options;windows.push(this);
      this.messages=[];this.closed=false;
      this.webContents=Object.assign(new EventEmitter(),{mainFrame:{url:HOME},setWindowOpenHandler:fn=>this.popup=fn,
        send:(...args)=>this.messages.push(args)});
    }
    loadURL(url){this.url=url;return stalled?new Promise(()=>{}):badLoad?Promise.reject(Error('private URL')):Promise.resolve();}
    close(){let block=false;this.emit('close',{preventDefault(){block=true;}});if(!block){this.closed=true;this.emit('closed');}}
    isDestroyed(){return this.closed;}
    isFullScreen(){return !!this.full;}setFullScreen(v){this.full=v;}
    isMaximized(){return !!this.max;}maximize(){this.max=true;}unmaximize(){this.max=false;}
    isVisible(){return !!this.visible;}isMinimized(){return false;}
    show(){this.visible=true;this.emit('show');} focus(){this.focused=true;}
    destroy(){this.closed=true;this.emit('closed');}
  }
  const session={fromPartition(name){const s=Object.assign(new EventEmitter(),{name,
    setPermissionRequestHandler(fn){this.permission=fn;},setPermissionCheckHandler(fn){this.check=fn;},
    setDevicePermissionHandler(){},setDisplayMediaRequestHandler(){},setSpellCheckerEnabled(){},
    protocol:{handle(){}},webRequest:{onBeforeRequest(fn){this.filter=fn;}},
    flushStorageData(){this.flushes=(this.flushes??0)+1;}});sessions.push(s);return s;}};
  let menu,scheme;
  const powerMonitor=new EventEmitter();
  const electron={app,powerMonitor,session,BrowserWindow:Win,Menu:{buildFromTemplate:x=>x,setApplicationMenu:x=>{menu=x;}},
    dialog:{showMessageBox:async(_win,o)=>{prompts.push(o);return {response:dialogs.shift()??0};},showErrorBox(title,message){errors.push({title,message});}},
    ipcMain,protocol:{registerSchemesAsPrivileged(x){scheme=x;}}};
  const file=path.join(__dirname,'../main.cjs');
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{require:n=>n==='electron'?electron:
    n==='node:fs'?{statSync(name){if(shellMissing&&name.endsWith('index.html'))throw Error('fixture private path');return {isFile:()=>true,size:1};}}:
    n==='./host-startup.cjs'?{...require('../host-startup.cjs'),startupJournal:()=>({id:'fixture-id',name:'startup-fixture.jsonl',write(...a){events.push(a);}})}:
    n.startsWith('./')?require(path.resolve(path.dirname(file),n)):require(n),__dirname:path.dirname(file),
    process:{resourcesPath:'fixture',env:{},platform},
    setInterval(fn,ms){const entry={fn,ms};timers.push(entry);return entry;},
    clearInterval(id){if(id)id.cancelled=true;},
    setTimeout(fn,ms){if(ms===1800||ms===25000||ms===8000){const entry={fn,ms};timers.push(entry);return entry;}return setTimeout(fn,ms);},
    clearTimeout(id){if(id?.fn)id.cancelled=true;else clearTimeout(id);}
  },{filename:file});
  await turn();
  const w=windows[0],wc=w?.webContents;
  const frame=()=>({sender:wc,senderFrame:wc.mainFrame});
  const request=(name,...args)=>ipcMain.handlers.get("shoujo:"+name)(frame(),...args);
  const sent=name=>w.messages.filter(([key])=>key==="shoujo:"+name).map(([,arg])=>arg);
  const close=()=>{
    const count=sent("prepare-close").length;
    w.close();
    assert.equal(sent("prepare-close").length,count+1);
    assert.equal(w.closed,false);
    return sent("prepare-close").at(-1);
  };
  const reply=(id,ok,sender=frame())=>ipcMain.emit("shoujo:close-ready",sender,id,ok);
  const gone=(reason="crashed")=>wc.emit("render-process-gone",{},{reason});
  const timer=ms=>timers.findLast(t=>t.ms===ms&&!t.cancelled);
  return {w,wc,frame,request,sent,close,reply,gone,timer,powerMonitor,handlers:ipcMain.handlers,
    sessions,dialog:electron.dialog,dialogs,prompts,menu,scheme,app,events,errors,timers};
}

test("Windows startup reveals on load without waiting for paint; GPU compositing remains available",async()=>{
  for(const platform of ["win32","linux"]){
    const {app,w,events,errors}=await setup({platform});
    assert.deepEqual(app.switches,platform==="win32"?["disable-gpu-rasterization"]:[]);
    assert.equal(w.url,HOME);assert.ok(w.isVisible());
    assert.deepEqual(events.filter(([key])=>key==="window-show-requested"||key==="paint-ready"),
      [["window-show-requested","load"]]);
    assert.ok(events.some(([key])=>key==="window-shown"));
    assert.deepEqual(errors,[]);
  }
});

for(const [options,code] of [[{shellMissing:true},"G0-S07"],[{badLoad:true},"G0-S10"],[{lock:false},"G0-S03"]]){
  test("startup failure "+code+" never leaks sources or leaves an active game window",async()=>{
    const {w,app,errors,events}=await setup(options);
    assert.equal(errors.length,1);
    assert.match(errors[0].message,new RegExp(code));
    assert.doesNotMatch(errors[0].message,/private/);
    if(options.lock===false){
      assert.equal(app.quitting,true);
      assert.ok(events.some(([name])=>name==="lock-not-acquired"));
    }else assert.equal(app.exitCode,1);
    if(options.badLoad)assert.ok(w.isDestroyed());else assert.equal(w,undefined);
  });
}

test("startup timeout makes a visible window, then exits with the actual deadline diagnostic",async()=>{
  const {timer,w,events,errors,app}=await setup({stalled:true});
  assert.ok(!w.isVisible());timer(1800).fn();assert.ok(w.isVisible());
  assert.deepEqual(errors,[]);timer(25000).fn();
  assert.ok(w.isDestroyed());assert.equal(app.exitCode,1);
  assert.match(errors[0].message,/G0-S12/);
  assert.ok(events.some(([stage,why])=>stage==="startup-failed"&&why==="deadline"));
});

test("privileged calls require both renderer and frame identity; no renderer-side provider network",async()=>{
  const {w,scheme,sessions,handlers,frame,request}=await setup();
  const {privileges}=scheme[0],p=w.options.webPreferences;
  assert.equal(privileges.secure,true);assert.equal(privileges.bypassCSP,undefined);
  assert.deepEqual([p.sandbox,p.contextIsolation,p.nodeIntegration,p.webviewTag],[true,true,false,false]);
  assert.equal(w.popup().action,"deny");
  const [game,providers]=sessions;
  assert.notEqual(providers,game);assert.equal(game.name,"persist:shoujo-player-v1");
  assert.ok(!providers.name.startsWith("persist:"));
  for(const partition of sessions){
    assert.equal(partition.check(),false);
    let decision;
    partition.permission(w.webContents,"media",v=>{decision=v;});
    assert.equal(decision,false);
  }
  for(const [url,cancel] of [[HOME,false],["https://model.example/",true],["file:///tmp/input",true]]){
    let decision;game.webRequest.filter({url},d=>{decision=d;});
    assert.equal(decision.cancel,cancel);
  }
  assert.doesNotThrow(()=>request("cancel-model","not-running"));
  for(const handler of handlers.values()){
    for(const fields of [{sender:null},{senderFrame:null},{senderFrame:{url:HOME}}])
      assert.throws(()=>handler({...frame(),...fields}),/权限/);
    frame().senderFrame.url="https://untrusted.example";
    try{assert.throws(()=>handler(frame()),/权限/);}finally{frame().senderFrame.url=HOME;}
  }
});

test("window commands preserve the main clock: one minimized pulse, suspend/resume, no orphan listeners",async()=>{
  const {w,powerMonitor,menu,timers,sent}=await setup();
  const [normal,max,full]=menu[1].submenu;
  max.click();assert.ok(w.isMaximized());full.click();assert.ok(w.isFullScreen());
  normal.click();assert.ok(!w.isFullScreen()&&!w.isMaximized());
  for(let i=0;i<2;i++){
    w.emit("minimize");w.emit("minimize");
    const beats=timers.filter(t=>t.ms===500&&!t.cancelled);
    assert.equal(beats.length,1);
    beats[0].fn();powerMonitor.emit("suspend");powerMonitor.emit("resume");
    w.emit("restore");assert.ok(beats[0].cancelled);
  }
  assert.deepEqual(sent("clock"),["pulse","sleep","wake","pulse","sleep","wake"]);
  w.destroy();
  for(const event of ["resume","suspend"])assert.equal(powerMonitor.listenerCount(event),0);
});

for(const failed of ["refused","timeout"]){
  test("checkpoint "+failed+": forged and stale acknowledgements do not close the retry",async()=>{
    const {close,reply,w,sessions,request,frame,prompts,sent,timer}=await setup();
    const first=close();w.close();
    assert.equal(sent("prepare-close").length,1);
    assert.doesNotThrow(()=>request("cancel-model","running"));
    assert.throws(()=>request("model",{}),/权限/);
    reply(first,true,{...frame(),senderFrame:{url:HOME}});
    reply("unrelated",true);
    await turn();assert.ok(!w.closed);assert.equal(prompts.length,0);
    if(failed==="refused")reply(first,false);else timer(8000).fn();
    await turn();assert.equal(prompts.length,1);
    assert.equal(sent("close-cancelled").length,1);
    const retry=close();assert.notEqual(retry,first);
    reply(first,true);await turn();assert.ok(!w.closed);
    reply(retry,true);await turn();
    assert.equal(sessions[0].flushes,1);assert.ok(w.closed);
  });
}

for(const stage of ["playing","checkpoint","warning"])for(const response of [0,1]){
  test("renderer lost while "+stage+": "+(response?"exit":"reopen")+" uses one prompt",async()=>{
    const {w,dialog,gone,close,reply,prompts,sent}=await setup();
    const decision=Promise.withResolvers();
    dialog.showMessageBox=(_,options)=>{prompts.push(options);return decision.promise;};
    w.url="";
    if(stage!=="playing"){
      const nonce=close();
      if(stage==="warning")reply(nonce,false);
    }
    await turn();
    gone(stage==="playing"?"clean-exit":"crashed");await turn();
    assert.equal(prompts.length,1);
    assert.equal(prompts[0].title,stage==="warning"?"运行记录尚未确认":"游戏画面已停止");
    decision.resolve({response});await turn();
    assert.equal(w.closed,response===1);
    assert.equal(w.url,response?"":HOME);
    assert.equal(sent("close-cancelled").length,0);
    assert.equal(sent("prepare-close").length,stage==="playing"?0:1);
  });
}

test("two renderer replacements disregard previous load results and close tokens",async()=>{
  const {w,gone,close,reply,request,events,errors,prompts}=await setup();
  const profiles=()=>request("model-profiles"),pages=[Promise.withResolvers(),Promise.withResolvers()];
  let i=0;
  w.loadURL=url=>{assert.equal(url,HOME);return pages[i++].promise;};
  const nonce=close();assert.throws(profiles,/权限/);
  for(const page of pages){
    gone();await turn();await profiles();
    reply(nonce,true);assert.ok(!w.closed);
    if(page===pages[1]){pages[0].reject(Error("abandoned"));page.resolve();}
  }
  await turn();
  assert.equal(i,2);assert.equal(prompts.length,2);
  assert.equal(events.filter(([event])=>event==="load-finished").length,2);
  assert.deepEqual(errors,[]);
  reply(close(),true);await turn();assert.ok(w.closed);
});

for(const direction of ["import","export"]){
  test("unconfirmed "+direction+" picker cannot stall close or apply a late choice",async()=>{
    const {request,dialog,close,reply,sent,w,prompts}=await setup();
    const native=Promise.withResolvers(),reading=direction==="import";
    dialog.showOpenDialog=dialog.showSaveDialog=()=>native.promise;
    const operation=()=>request(direction+"-json",{name:"备份.json",text:"{}"});
    const pending=operation();
    reply(close(),!reading);await turn();
    assert.equal(await Promise.race([pending,Promise.resolve("stalled")]),reading?null:false);
    assert.equal(w.closed,!reading);
    if(reading){
      assert.equal(sent("close-cancelled").length,1);
      await assert.rejects(operation(),/当前文件选择/);
    }else assert.equal(prompts.length,0);
    native.resolve({canceled:false,filePath:"late.json",filePaths:["late.json"]});await turn();
    if(reading){
      dialog.showOpenDialog=async()=>({canceled:true});assert.equal(await operation(),null);
    }
  });
}

// Hold the atomic rename, not an artificial renderer promise: a native export
// may already be committed when the page's checkpoint or crash reaches main.
for(const outcome of ["commit","disk failure","deadline","renderer loss"]){
  test("confirmed native export through shutdown: "+outcome,async t=>{
    const {request,w,dialog,dialogs,close,reply,timer,prompts,gone,sent}=await setup();
    const io=require("node:fs/promises");
    const started=Promise.withResolvers(),disk=Promise.withResolvers(),removed=[],ops=[];
    const filePath=path.resolve("本机备份.json");
    dialog.showSaveDialog=async()=>({canceled:false,filePath});
    t.mock.method(io,"open",async()=>({
      async writeFile(){ops.push("write");},async sync(){ops.push("sync");},async close(){ops.push("close");}
    }));
    t.mock.method(io,"rename",(tmp,to)=>{started.resolve({tmp,to});return disk.promise;});
    t.mock.method(io,"unlink",async tmp=>removed.push(tmp));
    const save=()=>request("export-json",{name:"备份.json",text:"{}"});
    const attempt=save(),{tmp,to}=await started.promise;
    assert.deepEqual(ops,["write","sync","close"]);assert.equal(to,filePath);assert.notEqual(tmp,to);
    await assert.rejects(save(),/当前文件选择/);
    reply(close(),true);await turn();assert.ok(!w.closed);assert.equal(prompts.length,0);
    const limit=timer(8000);
    if(outcome==="disk failure"){
      disk.reject(Error("private disk error"));await assert.rejects(attempt,/未能写入/);await turn();
      assert.deepEqual(removed,[tmp]);assert.match(prompts[0].message,/文件导出失败/);
      assert.equal(sent("close-cancelled").length,1);assert.ok(!w.closed);
      reply(close(),true);
    }else{
      if(outcome==="deadline"){
        limit.fn();await turn();assert.match(prompts[0].message,/导出仍未完成/);
        reply(close(),true);await turn();assert.ok(!w.closed);
      }
      if(outcome==="renderer loss"){
        dialogs.push(1);gone();await turn();assert.ok(!w.closed);assert.equal(prompts.length,0);
      }
      disk.resolve();assert.equal(await attempt,true);await turn();
      assert.deepEqual(removed,[]);
      if(outcome==="renderer loss")assert.equal(prompts[0].title,"游戏画面已停止");
      if(outcome==="commit")assert.equal(limit.cancelled,true);
    }
    await turn();assert.ok(w.closed);assert.equal(prompts.length,outcome==="commit"?0:1);
  });
}
