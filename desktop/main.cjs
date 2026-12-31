'use strict';
const path = require('node:path');
const fs = require('node:fs');
const {randomUUID} = require('node:crypto');
const {app,BrowserWindow,dialog,Menu,ipcMain,protocol,session,safeStorage,powerMonitor} = require('electron');
// The developer shell must never take the installed game's single-instance
// lock, saves or model credentials. QA can still supply its own test profile.
if(!app.isPackaged&&!app.commandLine.hasSwitch('user-data-dir')){
  const profile=path.resolve(__dirname,'../../.dev-profile');
  fs.mkdirSync(profile,{recursive:true});
  app.setPath('userData',profile);
  app.setPath('sessionData',profile);
}
const {startupJournal,startupNotice} = require('./host-startup.cjs');
const log = startupJournal(()=>app.getPath('userData'));
log.write('main-enter',app.isPackaged?'packaged':'dev');
let HOME, gameDocument, createAssetHandler, createModelHost, createModelProfiles, createFileHost;
let win, gameSession, models, files, traceHost, rayHost, lifecycle, startupFailed=false;
function isOurFrame(e) {
  try { return !!win && !win.isDestroyed() && e.sender===win.webContents &&
    !!e.senderFrame && e.senderFrame===win.webContents.mainFrame && gameDocument(e.senderFrame.url); }
  catch { return false; }
}
function handle(channel,fn,allowDuringClose=false) {
  ipcMain.handle(channel,(e,...args)=>{
    if (!isOurFrame(e) || !lifecycle?.allows(allowDuringClose)) throw Error('当前页面未获此权限');
    return fn(...args);
  });
}
function cleanupHost() {
  models?.reset();
  files?.cancelSelection();
  traceHost?.stop();
  rayHost?.stop();
}

function installSessions() {
  gameSession=session.fromPartition('persist:shoujo-player-v1');
  const providerSession=session.fromPartition('shoujo-runtime-models',{cache:false});
  for (const s of [gameSession,providerSession]) {
    s.setPermissionRequestHandler((_wc,_perm,cb)=>cb(false));
    s.setPermissionCheckHandler(()=>false);
    s.setDevicePermissionHandler(()=>false);
    s.setDisplayMediaRequestHandler((_r,cb)=>cb({}));
    s.setSpellCheckerEnabled(false);
    s.on('will-download',e=>e.preventDefault());
  }
  // CSP already forbids network; a second gate blocks explicit navigations/fetches
  // to any remote/file scheme. Provider traffic uses another unbound memory session.
  gameSession.webRequest.onBeforeRequest((d,cb)=>{
    const ok=d.url.startsWith('shoujo://game/') || d.url.startsWith('blob:shoujo://game/') || d.url.startsWith('data:');
    cb({cancel:!ok});
  });
  gameSession.protocol.handle('shoujo',createAssetHandler(path.join(__dirname,'renderer'),
    app.isPackaged?path.join(process.resourcesPath,'game-assets'):path.join(__dirname,'../game-assets'),
    app.isPackaged?undefined:path.resolve(__dirname,'../../../assets')));
  const profiles=createModelProfiles({directory:app.getPath('userData'),safeStorage,revokeLane:lane=>models.revokeLane(lane)});
  models=createModelHost({
    resolveSaved:profiles.resolve,
    fetcher:(url,init)=>providerSession.fetch(url,init)
  });
  files=createFileHost(dialog,()=>win);
  const {createTraceHost}=require('./host-trace.cjs');
  traceHost=createTraceHost(app.isPackaged?process.resourcesPath:path.resolve(__dirname,'..'));
  handle('shoujo:town-light',(x,y,z)=>traceHost.trace(x,y,z));
  const {createGpuRayHost}=require('./host-rays.cjs');
  rayHost=createGpuRayHost(app.isPackaged?process.resourcesPath:path.resolve(__dirname,'..'),
    require('electron').sharedTexture,()=>{
      // Recheck the requesting main document immediately before transfer.
      if(!lifecycle?.allows(false)||!win||win.isDestroyed())return;
      const frame=win.webContents.mainFrame;
      if(frame&&gameDocument(frame.url))return frame;
    });
  handle('shoujo:town-rays',rayHost.trace);
  handle('shoujo:select-models',(action,services)=>models.select(action,services));
  handle('shoujo:model',p=>models.run(p));
  handle('shoujo:model-profiles',()=>profiles.list());
  handle('shoujo:remember-model',(lane,profile)=>profiles.remember(lane,profile));
  handle('shoujo:forget-model',lane=>profiles.forget(lane));
  handle('shoujo:cancel-model',id=>models.cancel(id),true); // allow cancellation during checkpoint flush
  handle('shoujo:export-json',p=>files.exportJson(p));
  handle('shoujo:import-json',()=>files.importJson());
  ipcMain.on('shoujo:close-ready',(e,nonce,ok)=>{
    if (isOurFrame(e)) lifecycle?.ready(nonce,ok===true);
  });
}

// A window has just one owner of close, recovery and navigation. Completion of
// a lost renderer's load or checkpoint must never affect its replacement.
function windowLifecycle(w) {
  const wc=w.webContents;
  let phase='starting', generation=0, showTimer, deadline, pending;
  const loading=()=>phase==='starting'||phase==='reloading';
  const live=()=>!startupFailed&&!w.isDestroyed();
  function stopTimers(){
    clearTimeout(showTimer);clearTimeout(deadline);
    clearTimeout(pending?.timer);pending=undefined;
  }
  function load(){
    const cycle=++generation;
    phase=cycle===1?'starting':'reloading';
    log.write('load-requested');
    showTimer=setTimeout(()=>reveal(w,'timeout'),1800);
    deadline=setTimeout(()=>{if(cycle===generation&&live())failStartup('deadline');},25000);
    w.loadURL(HOME).then(()=>{
      if(cycle!==generation||!live())return;
      clearTimeout(showTimer);clearTimeout(deadline);
      if(loading())phase='active';
      log.write('load-finished');
      reveal(w,'load');
    }).catch(()=>{if(cycle===generation&&live())failStartup('navigation');});
  }
  function exit(){
    phase='exiting';stopTimers();
    gameSession.flushStorageData();w.close();
  }
  async function recover(fileWarning){
    phase='recovering';
    const {response}=await dialog.showMessageBox(w,{type:'warning',title:'游戏画面已停止',
      message:'要重新打开小镇吗？',detail:fileWarning+'只会使用上一次成功写入的运行记录，不会自动读档。模型服务需重新连接。',
      buttons:['重新打开','退出'],defaultId:0,cancelId:1,noLink:true});
    if(!live())return;
    if(response!==0)return exit();
    log.write('recovery-reopen');load();
  }
  async function settle({checkpoint,lost,written}){
    const fileWarning=written===true?'':written===false?'文件导出失败，原文件未被替换。':'文件导出仍未完成，现在退出可能丢失这次导出。';
    if(lost)return recover(fileWarning);
    if(checkpoint&&!fileWarning)return exit();
    phase='warning';
    const {response}=await dialog.showMessageBox(w,{type:'warning',title:fileWarning?'文件导出尚未确认':'运行记录尚未确认',
      message:fileWarning||'尚未确认本次运行记录已写完。',
      detail:'可以留在游戏中等待或重试。'+(checkpoint?'':'仍然退出时，下次只能从上一次成功写入的运行记录继续。'),
      buttons:['留在游戏','仍然退出'],defaultId:0,cancelId:0,noLink:true});
    if(!live())return;
    if(response===1)return exit();
    if(phase==='warning-lost'){log.write('recovery-reopen');load();return;}
    phase='active';wc.send('shoujo:close-cancelled');
  }
  function finish(attempt,timeout=false){
    if(!live()||pending!==attempt)return;
    if(!timeout&&(attempt.checkpoint===undefined||attempt.written===undefined))return;
    clearTimeout(attempt.timer);pending=undefined;
    void settle(attempt).catch(()=>failStartup('recovery'));
  }
  function ready(nonce,ok){
    if(!pending||pending.nonce!==nonce||pending.checkpoint!==undefined)return;
    pending.checkpoint=ok;
    finish(pending);
  }
  function beginClose(lost){
    phase='checkpoint';
    const writing=files.pendingExport();
    files.cancelSelection();
    const nonce=randomUUID();
    const attempt=pending={nonce,lost,checkpoint:lost?false:undefined,written:writing?undefined:true};
    attempt.timer=setTimeout(()=>finish(attempt,true),8000);
    if(writing){
      const done=ok=>{attempt.written=ok;finish(attempt);};
      writing.then(()=>done(true),()=>done(false));
    }
    if(lost)return finish(attempt);
    try{wc.send('shoujo:prepare-close',nonce);}catch{ready(nonce,false);}
  }
  w.on('close',e=>{
    if(phase==='exiting'||startupFailed)return;
    e.preventDefault();
    if(phase!=='active'&&!loading())return;
    beginClose(false);
  });
  wc.on('render-process-gone',(_e,details)=>{
    log.write('renderer-gone',details?.reason,details?.exitCode);
    generation++;clearTimeout(showTimer);clearTimeout(deadline);cleanupHost();
    if(!live()||phase==='exiting'||phase==='recovering')return;
    if(phase==='starting')return failStartup('window');
    // The existing prompt already offers to leave. Do not stack a second one.
    if(phase==='warning'||phase==='warning-lost'){phase='warning-lost';return;}
    // A renderer failure invalidates the checkpoint, not a confirmed write
    // in the main process. Keep its deadline and any result already received.
    if(pending){pending.lost=true;pending.checkpoint=false;return finish(pending);}
    beginClose(true);
  });
  w.once('closed',()=>{
    phase='exiting';stopTimers();log.write('window-closed');cleanupHost();if(win===w)win=undefined;
  });
  return {
    load,ready,
    allows:cancel=>live()&&(loading()||phase==='active'||cancel&&phase==='checkpoint'),
    clock(event){
      // Sleep/wake still matters if a pending close is cancelled.
      if(live()&&!pending?.lost&&phase!=='warning-lost'&&phase!=='recovering'&&phase!=='exiting')wc.send('shoujo:clock',event);
    }
  };
}
function windowMenu() {
  const target=()=>win&&!win.isDestroyed()?win:null;
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'游戏',submenu:[{label:'退出',accelerator:'CommandOrControl+Q',click:()=>target()?.close()}]},
    {label:'窗口',submenu:[
      {label:'窗口模式',click:()=>{const w=target();if(w){w.setFullScreen(false);w.unmaximize();}}},
      {label:'最大化／还原',click:()=>{const w=target();if(w){w.setFullScreen(false);w.isMaximized()?w.unmaximize():w.maximize();}}},
      {label:'全屏／退出全屏',accelerator:'F11',click:()=>{const w=target();if(w)w.setFullScreen(!w.isFullScreen());}}
    ]}
  ]));
}
function reveal(w,reason) {
  if (w.isDestroyed() || startupFailed) return;
  try {
    if (!w.isVisible()) {
      log.write('window-show-requested',reason);
      w.show();
    }
  } catch { failStartup('visibility'); }
}

function launch() {
  const w=new BrowserWindow({title:'少女计划',width:1280,height:800,minWidth:720,minHeight:480,
    show:false,backgroundColor:'#f1f6f7',fullscreenable:true,autoHideMenuBar:false,webPreferences:{
      preload:path.join(__dirname,'preload.cjs'),session:gameSession,sandbox:true,contextIsolation:true,
      nodeIntegration:false,nodeIntegrationInWorker:false,nodeIntegrationInSubFrames:false,
      webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,spellcheck:false,
      navigateOnDragDrop:false,devTools:false
    }});
  win=w;
  log.write('window-created');
  const wc=w.webContents;
  // A minimized Chromium document may throttle its own timers. Send a wakeup,
  // never a delta: the same monotonic session counts an interval only once.
  let pulse;
  const clock=event=>lifecycle.clock(event);
  const sleep=()=>clock('sleep'),wake=()=>clock('wake');
  const stop=()=>{clearInterval(pulse);pulse=undefined;};
  w.on('minimize',()=>{if(!pulse)pulse=setInterval(()=>clock('pulse'),500);});
  w.on('restore',stop);
  powerMonitor.on('suspend',sleep);
  powerMonitor.on('resume',wake);
  w.once('closed',()=>{
    stop();
    powerMonitor.off('suspend',sleep);
    powerMonitor.off('resume',wake);
  });
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  for (const ev of ['will-navigate','will-frame-navigate','will-redirect','will-attach-webview'])
    wc.on(ev,e=>e.preventDefault());
  wc.on('did-start-navigation',d=>{
    if (d?.isMainFrame && !d.isSameDocument) {models.reset();files.cancelSelection();rayHost.stop();}
  });
  wc.on('preload-error',()=>{
    log.write('preload-error','preload');failStartup('preload');
  });
  wc.on('did-fail-load',(_e,code,_description,_url,isMainFrame)=>{
    if(isMainFrame)log.write('main-frame-load-failed','navigation',code);
  });
  wc.on('unresponsive',()=>log.write('renderer-unresponsive'));
  wc.on('before-input-event',(e,input)=>{
    if (input.type==='keyDown' && input.key==='Escape' && w.isFullScreen()) {e.preventDefault();w.setFullScreen(false);}
  });
  w.on('show',()=>log.write('window-shown'));
  w.once('ready-to-show',()=>{log.write('paint-ready');reveal(w,'paint');});
  lifecycle=windowLifecycle(w);
  lifecycle.load();
}

function failStartup(stage) {
  if(startupFailed)return;
  startupFailed=true;
  log.write('startup-failed',stage);
  const notice=startupNotice(stage,log);
  // showErrorBox is available before app ready; on Windows it is a native box
  // independent of whether Chromium ever created or painted a window.
  try { dialog.showErrorBox(notice.title,notice.text); } catch {}
  try { if(win&&!win.isDestroyed())win.destroy(); } finally { app.exit(1); }
}

function verifyShell() {
  for (const file of ['preload.cjs','renderer/index.html','renderer/game.js','renderer/game.css']) {
    const info=fs.statSync(path.join(__dirname,file));
    if(!info.isFile()||info.size<1)throw Error('G0 shell file missing');
  }
}
function boot() {
  let stage='pre-ready';
  try {
    // Standard+secure provides a stable IndexedDB origin. No bypassCSP or service workers.
    protocol.registerSchemesAsPrivileged([{scheme:'shoujo',privileges:{
      standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true
    }}]);
    app.enableSandbox();
    // On Windows a first Skia raster of the folio can hold the D3D queue
    // for the whole slide. Raster UI tiles on workers; leave the compositor,
    // WebGL scene and its full-resolution render targets on the GPU.
    if(process.platform==='win32')app.commandLine.appendSwitch('disable-gpu-rasterization');
    app.setAppUserModelId(app.isPackaged?'org.shoujoplan.desktop':'org.shoujoplan.desktop.dev');
    log.write('pre-ready-registered');
    stage='bootstrap';
    ({HOME,gameDocument,createAssetHandler}=require('./host-assets.cjs'));
    ({createModelHost}=require('./host-model.cjs'));
    ({createModelProfiles}=require('./host-model-profile.cjs'));
    ({createFileHost}=require('./host-files.cjs'));
    log.write('host-modules-loaded');
    stage='lock';
    // One writer per runtime profile. A second process must not replace the
    // lock or switch profiles to conceal a running/incomplete first instance.
    if (!app.requestSingleInstanceLock()) {
      log.write('lock-not-acquired','lock');
      try { dialog.showErrorBox('少女计划已在运行','未能取得此运行记录的单实例锁。若游戏已经打开，会尝试切换到已有窗口；若仍看不到，请先检查任务管理器中是否有少女计划进程。请勿删除存档。\n\n诊断代码：G0-S03\n会话：'+log.id); } catch {}
      app.quit();return;
    }
    log.write('lock-acquired');
    app.on('second-instance',()=>{
      log.write('second-instance');
      if(win&&!win.isDestroyed()) {
        if(win.isMinimized())win.restore();
        reveal(win,'activate');win.focus();
      }
    });
    app.on('before-quit',()=>log.write('before-quit'));
    app.on('quit',(_e,status)=>log.write('quit',undefined,status));
    app.on('window-all-closed',()=>{if(!startupFailed)app.quit();});
    stage='ready';
    app.whenReady().then(()=>{
      log.write('app-ready');
      stage='shell';verifyShell();log.write('shell-present');
      stage='sessions';installSessions();log.write('sessions-ready');
      stage='menu';windowMenu();
      stage='window';launch();
    }).catch(()=>failStartup(stage));
  } catch { failStartup(stage); }
}
boot();
