'use strict';
const {contextBridge,ipcRenderer,sharedTexture} = require('electron');
// This intentionally only uses Electron's built-in sandboxed preload API.
// Neither ipcRenderer, its events, Node nor callbacks with privileged arguments cross the bridge.
if (process.isMainFrame) {
  let prepare, resumed, clock, sleeping=false;
  // Electron can acknowledge a transfer before the receiver runs. Resolve
  // the view only after both channels agree on this one pending request.
  const held=new Set();
  let waiting,serial=Date.now()*1024,receiverReady=false,closing=false;
  function finish(request,result){
    if(waiting!==request)return;
    waiting=undefined;
    clearTimeout(request.timer);
    if(!result||result==='busy')request.release();
    request.resolve(result);
  }
  function deliver(request){
    const {frames,samples,release}=request;
    if(samples&&frames.every(Boolean))finish(request,{frames,samples,release});
  }
  async function receive({importedSharedTexture:texture},id,page){
    let frame;
    // The main world's VideoFrame may already have been closed. Always
    // return Electron's import too, including on stale and malformed views.
    function release(){
      if(!held.delete(release))return;
      try{if(frame?.codedWidth)frame.close();}catch{ /* Still return the import. */ }
      try{texture.release();}catch{ /* Renderer is being destroyed. */ }
    }
    held.add(release);
    const request=waiting;
    if(!request||request.id!==id)return release();
    if(!Number.isInteger(page)||page<0||page>=request.frames.length){
      release();
      return finish(request,null);
    }
    if(request.frames[page])return release();
    try{
      frame=texture.getVideoFrame();
      if(frame.codedWidth!==4096||frame.codedHeight!==request.heights[page]){
        release();
        return finish(request,null);
      }
      request.frames[page]=frame;
      request.releases.push(release);
      deliver(request);
    }catch{
      release();
      finish(request,null);
    }
  }
  if(sharedTexture?.setSharedTextureReceiver){
    try{sharedTexture.setSharedTextureReceiver(receive);receiverReady=true;}
    catch{ /* An unavailable optional GPU bridge must not break startup. */ }
    window.addEventListener('pagehide',()=>{
      if(waiting)finish(waiting,null);
      for(const release of held)release();
    });
  }
  async function townRays(area,camera,surround=false){
    if(!receiverReady||arguments.length>3||typeof surround!=='boolean'||
       !['housing','campus','mill'].includes(area)||!Array.isArray(camera)||camera.length!==44)return null;
    if(waiting||closing)return 'busy';
    // Copy only scalar camera fields, not arbitrary properties from the page.
    const view=Array.from({length:44},(_,i)=>camera[i]);
    if(!view.every(Number.isFinite))return null;
    const {promise,resolve}=Promise.withResolvers();
    // Validate every page independently of the sender. The payload is
    // tightly packed, so only its last page can have fewer than 4096 rows.
    const pixels=3*view[0]*view[1],capacity=4096*4096;
    const last=pixels>capacity?pixels-capacity:pixels;
    const heights=[2**Math.max(0,Math.ceil(Math.log2(last/4096)))];
    if(pixels>capacity)heights.unshift(4096);
    const releases=[];
    const request=waiting={id:++serial,heights,frames:heights.map(()=>null),resolve,releases,
      release:()=>{for(const free of releases)free();releases.length=0;}};
    request.timer=setTimeout(()=>finish(request,null),33000);
    function replied(samples){
      if(waiting!==request)return;
      if(samples==='busy')return finish(request,'busy');
      if(!Number.isInteger(samples)||samples<1||samples>255)return finish(request,null);
      request.samples=samples;
      clearTimeout(request.timer);
      request.timer=setTimeout(()=>finish(request,null),1500);
      deliver(request);
    }
    try{
      void ipcRenderer.invoke('shoujo:town-rays',area,view,surround,request.id)
        .then(replied,()=>finish(request,null));
    }catch{finish(request,null);}
    return promise;
  }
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
    // The host temporarily stops accepting views during the checkpoint.
    // If the player stays, the next draw can retry in this same area.
    closing=true;
    if(waiting)finish(waiting,'busy');
    // A title page has no simulation checkpoint. The main process also waits
    // for native exports, independently of this page and its lifetime.
    let ok=false;
    try { await prepare?.(); ok=true; } catch { /* main offers keep-playing/retry */ }
    ipcRenderer.send('shoujo:close-ready',nonce,ok);
  });
  ipcRenderer.on('shoujo:close-cancelled',()=>{closing=false;resumed?.();});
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
    townRays,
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
