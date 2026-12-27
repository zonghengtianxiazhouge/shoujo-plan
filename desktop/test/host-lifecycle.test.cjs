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
    getPath:()=>path.join(require('node:os').tmpdir(),'shoujo-test-no-persistence'),requestSingleInstanceLock:()=>lock,whenReady:()=>Promise.resolve(),isPackaged:true,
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
    protocol:{handle(){}},webRequest:{onBeforeRequest(fn){this.check=fn;}},
    flushStorageData(){this.flushed=true;}});sessions.push(s);return s;}};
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
  return {w:windows[0],powerMonitor,ipcMain,sessions,dialog:electron.dialog,dialogs,prompts,menu,scheme,app,events,errors,timers};
}
test('Windows separates UI raster from WebGL, without disabling GPU compositing',async()=>{
  assert.deepEqual((await setup()).app.switches,['disable-gpu-rasterization']);
  assert.deepEqual((await setup({platform:'linux'})).app.switches,[]);
});
test('minimizing keeps one heartbeat; only sleep parks the clock; disposal releases listeners',async()=>{
  const {w,powerMonitor,timers}=await setup();
  w.emit('minimize');w.emit('minimize');
  const beats=timers.filter(t=>t.ms===500);
  assert.equal(beats.length,1);
  beats[0].fn();powerMonitor.emit('suspend');powerMonitor.emit('resume');
  assert.deepEqual(w.messages.slice(-3),['pulse','sleep','wake'].map(event=>['shoujo:clock',event]));
  w.emit('restore');assert.ok(beats[0].cancelled);
  w.emit('closed');assert.equal(powerMonitor.listenerCount('resume'),0);assert.equal(powerMonitor.listenerCount('suspend'),0);
});
test('main window has stable scheme, sandbox, denied permission defaults and fixed commands',async()=>{
  const {w,ipcMain,sessions,menu,scheme}=await setup(),wc=w.webContents,p=w.options.webPreferences;
  assert.equal(w.url,HOME);assert.equal(scheme[0].privileges.secure,true);
  assert.equal(scheme[0].privileges.bypassCSP,undefined);assert.equal(p.nodeIntegration,false);
  assert.equal(p.contextIsolation,true);assert.equal(p.sandbox,true);assert.equal(p.webviewTag,false);
  assert.equal(w.popup().action,'deny');assert.notEqual(sessions[0],sessions[1]);assert.ok(!sessions[0].check());
  assert.equal(sessions[0].name,'persist:shoujo-player-v1');assert.ok(!sessions[1].name.startsWith('persist:'));
  const cancel=ipcMain.handlers.get('shoujo:cancel-model');
  assert.doesNotThrow(()=>cancel({sender:wc,senderFrame:wc.mainFrame},'absent'));
  assert.throws(()=>cancel({sender:wc,senderFrame:null},'absent'));
  assert.throws(()=>cancel({sender:null,senderFrame:wc.mainFrame},'absent'));
  const foreign = [{sender:wc,senderFrame:{url:HOME}}, {sender:null,senderFrame:wc.mainFrame}];
  for (const channel of ['model-profiles','remember-model','forget-model','select-models']) {
    const handler=ipcMain.handlers.get('shoujo:'+channel);
    for (const e of foreign) assert.throws(()=>handler(e),/权限/);
    wc.mainFrame.url='https://model.example/';
    assert.throws(()=>handler({sender:wc,senderFrame:wc.mainFrame}),/权限/);
    wc.mainFrame.url=HOME;
  }
  const buttons=menu[1].submenu;buttons[1].click();assert.equal(w.isMaximized(),true);
  buttons[2].click();assert.equal(w.isFullScreen(),true);buttons[0].click();assert.equal(w.isFullScreen(),false);assert.equal(w.isMaximized(),false);
});
test('close waits for renderer checkpoint; canceled close resumes, then retry flushes storage',async()=>{
  const {w,ipcMain,prompts}=await setup(),wc=w.webContents,e={sender:wc,senderFrame:wc.mainFrame};
  w.close();assert.equal(w.closed,false);assert.equal(w.messages[0][0],'shoujo:prepare-close');
  assert.doesNotThrow(()=>ipcMain.handlers.get('shoujo:cancel-model')(e,'offline-checkpoint'));
  assert.throws(()=>ipcMain.handlers.get('shoujo:model')(e,{}),/权限/);
  ipcMain.emit('shoujo:close-ready',e,'unrelated-nonce',true);await turn();
  assert.equal(w.closed,false);assert.equal(prompts.length,0);
  ipcMain.emit('shoujo:close-ready',e,w.messages[0][1],false);await turn();
  assert.equal(w.closed,false);assert.equal(prompts.length,1);
  assert.equal(w.messages.at(-1)[0],'shoujo:close-cancelled');
  w.close();ipcMain.emit('shoujo:close-ready',e,w.messages.at(-1)[1],true);await turn();
  assert.equal(w.closed,true);assert.equal(w.options.webPreferences.session.flushed,true);
});
test('renderer crash offers recovery; only reopens the same game document',async()=>{
  const {w,prompts}=await setup();w.url='';w.webContents.emit('render-process-gone',{}, {reason:'crashed'});
  await turn();assert.equal(prompts.length,1);assert.equal(w.url,HOME);
});

test('trusted local load reveals the game even if first paint notification never fires',async()=>{
  const {w,errors,events}=await setup();
  assert.equal(w.isVisible(),true);assert.equal(errors.length,0);
  assert.ok(events.some(([stage,why])=>stage==='window-show-requested'&&why==='load'));
  assert.ok(events.some(([stage])=>stage==='window-shown'));
  assert.ok(!events.some(([stage])=>stage==='paint-ready'));
});
test('stalled local load reveals an actual window and later exits with a native diagnostic',async()=>{
  const {w,app,events,errors,timers}=await setup({stalled:true});
  assert.equal(w.isVisible(),false);
  timers.find(t=>t.ms===1800).fn();assert.equal(w.isVisible(),true);
  timers.find(t=>t.ms===25000).fn();assert.equal(w.isDestroyed(),true);
  assert.equal(app.exitCode,1);assert.match(errors[0].message,/G0-S12/);
  assert.ok(events.some(([stage,why])=>stage==='startup-failed'&&why==='deadline'));
});
test('startup distinguishes missing shell, navigation failure, and another process owning the profile',async()=>{
  let x=await setup({shellMissing:true});
  assert.equal(x.w,undefined);assert.equal(x.app.exitCode,1);assert.match(x.errors[0].message,/G0-S07/);
  assert.ok(!x.errors[0].message.includes('private path'));
  x=await setup({badLoad:true});assert.equal(x.app.exitCode,1);assert.match(x.errors[0].message,/G0-S10/);
  assert.ok(!x.errors[0].message.includes('private URL'));
  x=await setup({lock:false});assert.equal(x.w,undefined);assert.equal(x.app.quitting,true);
  assert.match(x.errors[0].message,/G0-S03/);assert.ok(x.events.some(([stage])=>stage==='lock-not-acquired'));
});

test('crash while checkpointing offers recovery instead of resuming a dead renderer',async()=>{
  for(const answer of [0,1]){
    const {w,prompts,dialogs}=await setup();dialogs.push(answer);
    w.close();w.url='';
    w.webContents.emit('render-process-gone',{}, {reason:'crashed'});
    await turn();
    assert.equal(prompts.length,1);assert.equal(prompts[0].title,'游戏画面已停止');
    assert.equal(w.closed,answer===1);
    assert.ok(!w.messages.some(([id])=>id==='shoujo:close-cancelled'));
    if(answer===0)assert.equal(w.url,HOME);
  }
});
test('crash during the unsaved warning reloads only when the user stays',async()=>{
  for(const response of [0,1]){
    const {w,dialog,prompts,ipcMain}=await setup(),wc=w.webContents;
    const question=Promise.withResolvers();
    dialog.showMessageBox=(_win,o)=>{prompts.push(o);return question.promise;};
    w.close();w.url='';
    ipcMain.emit('shoujo:close-ready',{sender:wc,senderFrame:wc.mainFrame},w.messages[0][1],false);
    await turn();assert.equal(prompts[0].title,'运行记录尚未确认');
    wc.emit('render-process-gone',{}, {reason:'crashed'});
    question.resolve({response});await turn();
    assert.equal(prompts.length,1);assert.equal(w.url,response===0?HOME:'');assert.equal(w.closed,response===1);
    assert.ok(!w.messages.some(([id])=>id==='shoujo:close-cancelled'));
  }
});

test('a fresh document can read its profile before load finishes and recover a second time',async()=>{
  const {w,ipcMain,prompts,events,errors}=await setup(),wc=w.webContents;
  const early=()=>ipcMain.handlers.get('shoujo:model-profiles')({sender:wc,senderFrame:wc.mainFrame});
  const interrupted=Promise.withResolvers(),replacement=Promise.withResolvers();
  const loads=[interrupted,replacement];
  w.loadURL=url=>{assert.equal(url,HOME);return loads.shift().promise;};
  w.close();
  const nonce=w.messages[0][1];
  assert.throws(early,/权限/);
  wc.emit('render-process-gone',{}, {reason:'crashed'});
  await turn();await early();
  ipcMain.emit('shoujo:close-ready',{sender:wc,senderFrame:wc.mainFrame},nonce,true);
  assert.equal(w.closed,false);
  wc.emit('render-process-gone',{}, {reason:'crashed'});
  interrupted.reject(Error('stale load'));await turn();
  assert.equal(prompts.length,2);assert.equal(loads.length,0);
  await early();replacement.resolve();await turn();
  assert.equal(events.filter(([stage])=>stage==='load-finished').length,2);
  assert.deepEqual(errors,[]);
  w.close();ipcMain.emit('shoujo:close-ready',{sender:wc,senderFrame:wc.mainFrame},w.messages.at(-1)[1],true);
  await turn();assert.equal(w.closed,true);
});

test('an unexpected clean renderer exit does not leave a dead window waiting for a checkpoint',async()=>{
  const {w,prompts,dialogs}=await setup();
  dialogs.push(1);w.webContents.emit('render-process-gone',{}, {reason:'clean-exit'});
  await turn();
  assert.equal(prompts.length,1);assert.equal(w.closed,true);
  assert.ok(!w.messages.some(([id])=>id==='shoujo:prepare-close'));
});

test('closing invalidates a pending native picker before the checkpoint handshake',async()=>{
  const {w,dialog,ipcMain}=await setup(),wc=w.webContents,e={sender:wc,senderFrame:wc.mainFrame};
  const native=Promise.withResolvers();
  dialog.showOpenDialog=()=>native.promise;
  const imports=ipcMain.handlers.get('shoujo:import-json');
  const picked=imports(e);
  w.close();await turn();
  assert.equal(await Promise.race([picked,Promise.resolve('stalled')]),null);
  ipcMain.emit('shoujo:close-ready',e,w.messages.at(-1)[1],false);
  await turn();assert.equal(w.messages.at(-1)[0],'shoujo:close-cancelled');
  await assert.rejects(imports(e),/当前文件选择/);
  native.resolve({canceled:false,filePaths:['not-a-game-file']});await turn();
  dialog.showOpenDialog=async()=>({canceled:true});
  assert.equal(await imports(e),null);
});

test('an unconfirmed export cannot stall close or write a late choice',async()=>{
  const {w,dialog,ipcMain,prompts}=await setup(),wc=w.webContents;
  const event={sender:wc,senderFrame:wc.mainFrame},native=Promise.withResolvers();
  dialog.showSaveDialog=()=>native.promise;
  const pending=ipcMain.handlers.get('shoujo:export-json')(event,{name:'备份.json',text:'{}'});
  w.close();ipcMain.emit('shoujo:close-ready',event,w.messages.at(-1)[1],true);
  await turn();assert.equal(w.closed,true);assert.equal(prompts.length,0);
  native.resolve({canceled:false,filePath:'late.json'});
  assert.equal(await pending,false);
});

// Simulate a confirmed export stalled at the final atomic replace. This uses
// the real IPC and file host; no renderer checkpoint is tracking this write.
async function closingExport(t,name){
  const {w,dialog,ipcMain,prompts,dialogs,timers}=await setup(),wc=w.webContents;
  const event={sender:wc,senderFrame:wc.mainFrame};
  const io=require('node:fs/promises'),replace=Promise.withResolvers(),started=Promise.withResolvers();
  const filePath=path.resolve(name),removed=[];
  dialog.showSaveDialog=async()=>({canceled:false,filePath});
  t.mock.method(io,'open',async()=>({async writeFile(){},async sync(){},async close(){}}));
  t.mock.method(io,'rename',(tmp,file)=>{started.resolve({tmp,file});return replace.promise;});
  t.mock.method(io,'unlink',async tmp=>removed.push(tmp));
  const exporting=ipcMain.handlers.get('shoujo:export-json');
  const written=exporting(event,{name,text:'{}'});
  const {tmp,file}=await started.promise;
  assert.equal(file,filePath);assert.notEqual(tmp,file);
  await assert.rejects(exporting(event,{name,text:'{}'}),/当前文件选择/);
  const close=()=>{w.close();ipcMain.emit('shoujo:close-ready',event,w.messages.at(-1)[1],true);};
  close();await turn();assert.equal(w.closed,false);assert.equal(prompts.length,0);
  return {w,wc,prompts,dialogs,written,replace,removed,tmp,close,timeout:timers.find(t=>t.ms===8000)};
}
test('an empty title checkpoint waits for the confirmed local backup',async t=>{
  const {w,replace,written,timeout}=await closingExport(t,'本机进度.json');
  replace.resolve();assert.equal(await written,true);await turn();
  assert.equal(w.closed,true);assert.equal(timeout.cancelled,true);
});
test('failed archive replace warns before exit, cleans only its temporary and allows another close',async t=>{
  const {w,prompts,replace,written,removed,tmp,close}=await closingExport(t,'人生档案.json');
  replace.reject(Error('private disk error'));await assert.rejects(written,/未能写入/);await turn();
  assert.deepEqual(removed,[tmp]);assert.equal(w.closed,false);assert.match(prompts[0].message,/文件导出失败/);
  assert.equal(w.messages.at(-1)[0],'shoujo:close-cancelled');
  close();await turn();assert.equal(w.closed,true);
});
test('export deadline offers to stay and a second close still waits for the same write',async t=>{
  const {w,prompts,replace,written,timeout,close}=await closingExport(t,'档案.json');
  timeout.fn();await turn();assert.match(prompts[0].message,/导出仍未完成/);assert.equal(w.closed,false);
  close();await turn();assert.equal(w.closed,false);
  replace.resolve();await written;await turn();assert.equal(w.closed,true);assert.equal(prompts.length,1);
});
test('renderer loss does not bypass a confirmed export or reuse the old page checkpoint',async t=>{
  const {w,wc,prompts,dialogs,replace,written}=await closingExport(t,'备份.json');
  dialogs.push(1);
  wc.emit('render-process-gone',{}, {reason:'crashed'});await turn();
  assert.equal(w.closed,false);assert.equal(prompts.length,0);
  replace.resolve();await written;await turn();
  assert.equal(prompts[0].title,'游戏画面已停止');assert.equal(w.closed,true);
});
