'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {HOME}=require('../host-assets.cjs');
const turn=()=>new Promise(r=>setImmediate(r));

// The mock exercises wiring without starting Chromium, displaying a dialog or
// touching a user's storage. Packaged UI smoke is a separate acceptance step.
async function setup() {
  const windows=[],sessions=[],dialogs=[],prompts=[];
  const app=Object.assign(new EventEmitter(),{enableSandbox(){},setAppUserModelId(){},
    requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve(),isPackaged:true,quit(){}});
  const ipcMain=Object.assign(new EventEmitter(),{handlers:new Map(),handle(key,fn){this.handlers.set(key,fn);}});
  class Win extends EventEmitter {
    constructor(options) { super();this.options=options;windows.push(this);
      this.messages=[];this.closed=false;
      this.webContents=Object.assign(new EventEmitter(),{mainFrame:{url:HOME},setWindowOpenHandler:fn=>this.popup=fn,
        send:(...args)=>this.messages.push(args)});
    }
    loadURL(url){this.url=url;return Promise.resolve();}
    close(){let block=false;this.emit('close',{preventDefault(){block=true;}});if(!block){this.closed=true;this.emit('closed');}}
    isDestroyed(){return this.closed;}
    isFullScreen(){return !!this.full;}setFullScreen(v){this.full=v;}
    isMaximized(){return !!this.max;}maximize(){this.max=true;}unmaximize(){this.max=false;}
    show(){} focus(){}
  }
  const session={fromPartition(name){const s=Object.assign(new EventEmitter(),{name,
    setPermissionRequestHandler(fn){this.permission=fn;},setPermissionCheckHandler(fn){this.check=fn;},
    setDevicePermissionHandler(){},setDisplayMediaRequestHandler(){},setSpellCheckerEnabled(){},
    protocol:{handle(){}},webRequest:{onBeforeRequest(fn){this.check=fn;}},
    flushStorageData(){this.flushed=true;}});sessions.push(s);return s;}};
  let menu,scheme;
  const electron={app,session,BrowserWindow:Win,Menu:{buildFromTemplate:x=>x,setApplicationMenu:x=>{menu=x;}},
    dialog:{showMessageBox:async(_win,o)=>{prompts.push(o);return {response:dialogs.shift()??0};},showErrorBox(){throw Error('unexpected startup error');}},
    ipcMain,protocol:{registerSchemesAsPrivileged(x){scheme=x;}}};
  const file=path.join(__dirname,'../main.cjs');
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{require:n=>n==='electron'?electron:
    n.startsWith('./')?require(path.resolve(path.dirname(file),n)):require(n),__dirname:path.dirname(file),
    process:{resourcesPath:'fixture'},setTimeout,clearTimeout},{filename:file});
  await turn();
  return {w:windows[0],ipcMain,sessions,dialogs,prompts,menu,scheme};
}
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
