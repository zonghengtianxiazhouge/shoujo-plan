'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
test('model selection uses pinned controls and one real, synchronous activation',()=>{
  let click,bridge;
  const calls=[],make=()=>({isConnected:true,closest(x){return x==='button'?this:null;},getClientRects(){return [{}];}});
  const list=make(),connect=make(),other=make(),root={isConnected:true,contains:()=>true,
    querySelector:s=>({'#ordinary-connect':connect,'#ordinary-fetch-models':list})[s]};
  let current=root;
  const electron={contextBridge:{exposeInMainWorld:(_,b)=>{bridge=b;}},
    ipcRenderer:{on(){},invoke:(...args)=>calls.push(args)}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../preload.cjs'),'utf8'),{process:{isMainFrame:true},
    require:()=>electron,document:{querySelector:()=>current},window:{addEventListener:(_,fn)=>{click=fn;}}});
  bridge.bindModelControls();
  const authorize=()=>bridge.selectModelServices([]);
  const press=(target,isTrusted=true,eventPhase=2)=>click({target,isTrusted,eventPhase});
  for(const button of [list,other])button.dataset={modelAction:'connect'};
  other.id='ordinary-connect';
  current={...root,querySelector:()=>other};bridge.bindModelControls();
  press(other);assert.throws(authorize);
  press(connect,false);assert.throws(authorize);
  press(connect,true,0);assert.throws(authorize);
  press(list);authorize();assert.throws(authorize);
  press(connect);authorize();
  assert.deepEqual(calls.map(c=>c[1]),['list','connect']);
});
