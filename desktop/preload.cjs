'use strict';
const {contextBridge,ipcRenderer} = require('electron');
// This intentionally only uses Electron's built-in sandboxed preload API.
// Neither ipcRenderer, its events, Node nor callbacks with privileged arguments cross the bridge.
if (process.isMainFrame) {
  let prepare, resumed, clock, sleeping=false;
  // A provider action must run synchronously inside a real button click.
  // Unlike transient userActivation, this cannot be reused by a timer, an
  // unrelated button or a synthetic event. Keyboard button activation works.
  let selection;
  // Pin the actual controls once at mount. Later DOM attributes, clones and
  // similarly named buttons cannot create or promote a model permission.
  const controls=new WeakMap(),mounted=new Set();
  function bindModelControls(quick) {
    const entry=typeof quick==='function';
    const root=document.querySelector(entry?'#player .entry-sheet':'#player #settings-models');
    if(!root||mounted.has(entry))return;
    mounted.add(entry);
    function bind(button,action,ready){
      if(button)controls.set(button,{root,action,ready});
    }
    for(const lane of ['ordinary','wish']){
      bind(root.querySelector('#'+lane+'-connect'),'connect');
      bind(root.querySelector('#'+lane+'-fetch-models'),'list');
    }
    for(const id of ['express','understand','autonomy','social','daily','growth','oracle'])
      bind(root.querySelector('#task-'+id+'-fetch-models'),'list');
    if(entry)bind(document.querySelector('#player .town-opening-card > #town-start'),'connect',quick);
  }
  window.addEventListener('click',event=>{
    selection=undefined;
    const button=event.target?.closest?.('button'),control=controls.get(button);
    if(!event.isTrusted||!control||!control.root.isConnected||!button.isConnected||button.disabled||
        button.closest('[hidden],[inert]')||!button.getClientRects().length)return;
    if(control.ready?control.ready()!==true:!control.root.contains(button))return;
    selection={event,action:control.action};
  },true);
  ipcRenderer.on('shoujo:prepare-close',async (_event,nonce)=>{
    // A title page has no simulation checkpoint. The main process also waits
    // for native exports, independently of this page and its lifetime.
    let ok=false;
    try { await prepare?.(); ok=true; } catch { /* main offers keep-playing/retry */ }
    ipcRenderer.send('shoujo:close-ready',nonce,ok);
  });
  ipcRenderer.on('shoujo:close-cancelled',()=>{resumed?.();});
  ipcRenderer.on('shoujo:clock',(_event,state)=>{
    if(state==='sleep')sleeping=true;
    else if(state==='wake')sleeping=false;
    else if(state!=='pulse'||sleeping)return;
    clock?.(state);
  });
  contextBridge.exposeInMainWorld('shoujoDesktop',Object.freeze({
    onClock:fn=>{
      if(typeof fn!=='function')throw Error('需要时钟回调');
      clock=fn;
      if(sleeping)fn('sleep');
      return ()=>{if(clock===fn)clock=undefined;};
    },
    version:1,bindModelControls,
    townLight:(x,y,z)=>ipcRenderer.invoke('shoujo:town-light',x,y,z),
    townRays:(area,camera)=>ipcRenderer.invoke('shoujo:town-rays',area,camera),
    modelProfiles: () => ipcRenderer.invoke('shoujo:model-profiles'),
    rememberModel: (lane,profile) => ipcRenderer.invoke('shoujo:remember-model',lane,profile),
    forgetModel: lane => ipcRenderer.invoke('shoujo:forget-model',lane),
    selectModelServices: services => {
      const click=selection;
      selection=undefined;
      if(!click?.event.eventPhase)throw Error('请点击模型连接按钮');
      return ipcRenderer.invoke('shoujo:select-models',click.action,services);
    },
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
