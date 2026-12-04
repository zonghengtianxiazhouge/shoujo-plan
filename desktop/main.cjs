'use strict';
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {app,BrowserWindow,dialog,Menu,ipcMain,protocol,session} = require('electron');
const {HOME,gameDocument,createAssetHandler} = require('./host-assets.cjs');
const {createModelHost} = require('./host-model.cjs');
const {createFileHost} = require('./host-files.cjs');

// Register before ready. Standard+secure gives IndexedDB and localStorage one stable,
// version-independent origin. Never grant bypassCSP, service workers or extensions.
protocol.registerSchemesAsPrivileged([{scheme:'shoujo',privileges:{
  standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true
}}]);
app.enableSandbox();
app.setAppUserModelId('org.shoujoplan.desktop');
let win, gameSession, models, files, closeAttempt, canClose=false, closing=false;
function isOurFrame(e) {
  try { return !!win && !win.isDestroyed() && e.sender===win.webContents &&
    !!e.senderFrame && e.senderFrame===win.webContents.mainFrame && gameDocument(e.senderFrame.url); }
  catch { return false; }
}
function handle(channel,fn,allowDuringClose=false) {
  ipcMain.handle(channel,(e,...args)=>{
    if (!isOurFrame(e) || (closing && !allowDuringClose)) throw Error('当前页面未获此权限');
    return fn(...args);
  });
}
function message(options) { return dialog.showMessageBox(win,options); }
function cleanupHost() {
  models?.reset();
  if (closeAttempt) { closeAttempt.done(false); closeAttempt=undefined; }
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
    app.isPackaged?path.join(process.resourcesPath,'game-assets'):path.join(__dirname,'../game-assets')));
  models=createModelHost({
    consent:async(base,protocol)=>{
      const {response}=await message({type:'question',title:'模型服务授权',message:'允许连接这个模型服务吗？',
        detail:'地址：'+base+'\n协议：'+protocol+'\n\n允许后，游戏可向此服务查询模型或发送游戏上下文和你填写的密钥。服务商可能收费。更改地址或协议需重新授权；关闭游戏后授权失效。',
        buttons:['取消','允许本次运行'],defaultId:0,cancelId:0,noLink:true});
      return response===1;
    },
    fetcher:(url,init)=>providerSession.fetch(url,init)
  });
  files=createFileHost(dialog,()=>win);
  handle('shoujo:model',p=>models.run(p));
  handle('shoujo:cancel-model',id=>models.cancel(id),true); // suspend may abort an offline request during checkpoint flush
  handle('shoujo:export-json',p=>files.exportJson(p));
  handle('shoujo:import-json',()=>files.importJson());
  ipcMain.on('shoujo:close-ready',(e,nonce,ok)=>{
    if (isOurFrame(e) && closeAttempt && nonce===closeAttempt.nonce) closeAttempt.done(ok===true);
  });
}

// No automatic interaction with manual saves. The renderer owns the existing game
// checkpoint transaction; request it now and wait for its durable completion.
function settleRenderer(w) {
  return new Promise(resolve=>{
    const nonce=randomUUID();
    const done=ok=>{
      if (closeAttempt?.nonce!==nonce) return;
      clearTimeout(timer);closeAttempt=undefined;resolve(ok);
    };
    const timer=setTimeout(()=>done(false),8000);
    closeAttempt={nonce,done};
    try { w.webContents.send('shoujo:prepare-close',nonce); } catch { done(false); }
  });
}
async function requestClose(w) {
  if (closing) return;
  closing=true;
  try {
    const ok=await settleRenderer(w);
    if (!ok && !w.isDestroyed()) {
      const {response}=await dialog.showMessageBox(w,{type:'warning',title:'运行记录尚未确认',
        message:'尚未确认本次运行记录已写完。',detail:'可以留在游戏中重试。仍然退出时，下次只能从上一次成功写入的运行记录继续；手动存档不会改变。',
        buttons:['留在游戏','仍然退出'],defaultId:0,cancelId:0,noLink:true});
      if (response!==1) {w.webContents.send('shoujo:close-cancelled');return;}
    }
    if (!w.isDestroyed()) { gameSession.flushStorageData(); canClose=true; w.close(); }
  } finally {closing=false;}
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
function launch() {
  canClose=false;closing=false;
  const w=new BrowserWindow({title:'少女计划',width:1280,height:800,minWidth:720,minHeight:480,
    show:false,backgroundColor:'#f1f6f7',fullscreenable:true,autoHideMenuBar:false,webPreferences:{
      preload:path.join(__dirname,'preload.cjs'),session:gameSession,sandbox:true,contextIsolation:true,
      nodeIntegration:false,nodeIntegrationInWorker:false,nodeIntegrationInSubFrames:false,
      webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,spellcheck:false,
      navigateOnDragDrop:false,devTools:false
    }});
  win=w;
  const wc=w.webContents;
  wc.setWindowOpenHandler(()=>({action:'deny'}));
  for (const ev of ['will-navigate','will-frame-navigate','will-redirect','will-attach-webview'])
    wc.on(ev,e=>e.preventDefault());
  wc.on('did-start-navigation',d=>{
    // New top-level document/reload drops approvals; hash/history changes do not.
    if (d?.isMainFrame && !d.isSameDocument) models.reset();
  });
  wc.on('render-process-gone',async(_e,details)=>{
    cleanupHost();
    if(w.isDestroyed() || canClose || closing || details.reason==='clean-exit')return;
    const {response}=await dialog.showMessageBox(w,{type:'warning',title:'游戏画面已停止',
      message:'要重新打开小镇吗？',detail:'只会使用上一次成功写入的运行记录，不会读取或更改手动存档。模型服务需重新连接。',
      buttons:['重新打开','退出'],defaultId:0,cancelId:1,noLink:true});
    if (w.isDestroyed()) return;
    if (response===0) void w.loadURL(HOME).catch(()=>startupError(w));
    else {canClose=true;w.close();}
  });
  wc.on('before-input-event',(e,input)=>{
    if (input.type==='keyDown' && input.key==='Escape' && w.isFullScreen()) {e.preventDefault();w.setFullScreen(false);}
  });
  w.on('close',e=>{if (!canClose) {e.preventDefault();void requestClose(w);}});
  w.once('closed',()=>{cleanupHost();if(win===w)win=undefined;});
  w.once('ready-to-show',()=>w.show());
  void w.loadURL(HOME).catch(()=>startupError(w));
}
function startupError(w) {
  if (w.isDestroyed())return;
  dialog.showErrorBox('少女计划无法启动','游戏界面文件不可用，请重新解压或安装完整的桌面版。已有手动存档不会改变。');
  canClose=true;w.close();
}
// Two windows/launches must not race writes into the same runtime checkpoint.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.show();win.focus();}});
  app.whenReady().then(()=>{installSessions();windowMenu();launch();}).catch(()=>{
    dialog.showErrorBox('少女计划无法启动','桌面组件未能初始化，请检查安装文件后重试。');app.quit();
  });
  app.on('window-all-closed',()=>app.quit());
}
