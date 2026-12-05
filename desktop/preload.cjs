'use strict';
const {contextBridge,ipcRenderer} = require('electron');
// This intentionally only uses Electron's built-in sandboxed preload API.
// Neither ipcRenderer, its events, Node nor callbacks with privileged arguments cross the bridge.
if (process.isMainFrame) {
  let prepare, resumed;
  ipcRenderer.on('shoujo:prepare-close',async (_event,nonce)=>{
    let ok=false;
    try { await prepare?.(); ok=true; } catch { /* main offers keep-playing/retry */ }
    ipcRenderer.send('shoujo:close-ready',nonce,ok);
  });
  ipcRenderer.on('shoujo:close-cancelled',()=>{resumed?.();});
  contextBridge.exposeInMainWorld('shoujoDesktop',Object.freeze({
    version:1,
    modelProfiles: () => ipcRenderer.invoke('shoujo:model-profiles'),
    rememberModel: (lane,profile) => ipcRenderer.invoke('shoujo:remember-model',lane,profile),
    forgetModel: lane => ipcRenderer.invoke('shoujo:forget-model',lane),
    modelRequest: p => ipcRenderer.invoke('shoujo:model',p),
    cancelModel: id => ipcRenderer.invoke('shoujo:cancel-model',id),
    exportJson: data => ipcRenderer.invoke('shoujo:export-json',data),
    importJson: () => ipcRenderer.invoke('shoujo:import-json'),
    onPrepareClose: fn => {
      if (typeof fn!=='function') throw Error('需要退出回调');
      prepare=fn; return ()=>{if(prepare===fn)prepare=undefined;};
    },
    onCloseCancelled: fn => {
      if (typeof fn!=='function') throw Error('需要恢复回调');
      resumed=fn; return ()=>{if(resumed===fn)resumed=undefined;};
    }
  }));
}
