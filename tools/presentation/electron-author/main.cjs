'use strict';
const {app,BrowserWindow,protocol,session,Menu}=require('electron');
const {existsSync}=require('node:fs');
const {ownPreviewProfile}=require('./cleanup.cjs');
const path=require('node:path');
const {ORIGIN,HOME,allLocal,authorHandler}=require('./author-host.cjs');
const scheme=ORIGIN.split(':',1)[0];
protocol.registerSchemesAsPrivileged([{scheme,privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}]);

// Disposable, independent profile, not the game application's userData.
app.enableSandbox();
const profile=ownPreviewProfile();
app.once('will-quit',profile.arm);
let isolated;
async function start(){
  for(const key of ['userData','sessionData']) app.setPath(key,profile.path);
  app.commandLine.appendSwitch('disable-background-networking');
  app.commandLine.appendSwitch('disable-component-update');
  app.once('window-all-closed',async()=>{
    try { if(isolated){await isolated.closeAllConnections();await isolated.clearStorageData();} }
    finally { app.quit(); }
  });
  await app.whenReady();
  isolated=session.fromPartition('g1-author-preview',{cache:false});
  isolated.setPermissionCheckHandler(()=>false);
  isolated.setPermissionRequestHandler((_contents,_permission,reply)=>reply(false));
  isolated.setDevicePermissionHandler(()=>false);
  isolated.setDisplayMediaRequestHandler((_request,reply)=>reply({}));
  isolated.setSpellCheckerEnabled(false);
  isolated.on('will-download',event=>event.preventDefault());
  isolated.webRequest.onBeforeRequest((details,reply)=>reply({cancel:!allLocal(details.url)}));
  const embedded=!existsSync(path.join(__dirname,'assets','manifest.json'));
  const fromArchive=path.basename(path.dirname(__dirname)).toLowerCase()==='app.asar';
  const assetRoot=embedded?(fromArchive?path.join(process.resourcesPath,'g1-author-assets'):path.join(__dirname,'..','..','g1-author-assets')):undefined;
  isolated.protocol.handle(scheme,authorHandler(__dirname,assetRoot));
  Menu.setApplicationMenu(null);
  const player=process.argv.includes('--g1-story-demo')||process.argv.includes('--g1-story-fixture-2');
  const win=new BrowserWindow({
    title:player?'少女计划 · 独立剧情':'少女计划 · G1 作者预览（独立）',width:1280,height:800,minWidth:640,minHeight:460,show:false,
    backgroundColor:'#10151f',autoHideMenuBar:true,
    webPreferences:{session:isolated,sandbox:true,contextIsolation:true,nodeIntegration:false,nodeIntegrationInWorker:false,
      nodeIntegrationInSubFrames:false,webviewTag:false,webSecurity:true,allowRunningInsecureContent:false,
      navigateOnDragDrop:false,spellcheck:false,devTools:false},
  });
  const contents=win.webContents;
  contents.setWindowOpenHandler(()=>({action:'deny'}));
  for(const evt of ['will-navigate','will-frame-navigate','will-redirect','will-attach-webview'])
    contents.on(evt,event=>event.preventDefault());
  await win.loadURL(player?ORIGIN+(process.argv.includes('--g1-story-fixture-2')?'/play-alternate.html':'/play.html'):HOME);
  if(!win.isDestroyed())win.show();
}
void start().catch(()=>{
  // app.exit() bypasses will-quit; this also handles failures before whenReady()
  // without exposing profile paths or changing the normal game's quit policy.
  console.error('G1 author preview could not start.');
  try { profile.arm(); } finally { app.exit(1); }
});
