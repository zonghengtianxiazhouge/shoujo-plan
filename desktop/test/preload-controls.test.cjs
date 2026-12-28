'use strict';
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {runInNewContext}=require("node:vm");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const script=readFileSync(join(__dirname,"../preload.cjs"),"utf8");

// Use the actual sandbox preload. A click object stays alive after dispatch but
// its eventPhase becomes zero, as in the browser.
function mount(main=true){
  let api,dispatch;
  const ipc=new Map(),calls=[],exposures=[];
  const button=()=>({
    isConnected:true,disabled:false,masked:false,visible:true,
    closest(selector){return selector==="button"?this:this.masked?{}:null;},
    getClientRects(){return this.visible?[{}]:[];}
  });
  const sheet=()=>{
    const buttons=new Map();
    for(const id of ["ordinary-connect","ordinary-fetch-models","wish-connect","task-daily-fetch-models"])
      buttons.set("#"+id,button());
    return {buttons,isConnected:true,contains:b=>[...buttons.values()].includes(b),querySelector:id=>buttons.get(id)};
  };
  const entry=sheet(),settings=sheet(),start=button();
  const roots=new Map([["#player .entry-sheet",entry],["#player #settings-models",settings],
    ["#player .town-opening-card > #town-start",start]]);
  const electron={
    contextBridge:{exposeInMainWorld(name,value){exposures.push(name);api=value;}},
    ipcRenderer:{on:(topic,fn)=>ipc.set(topic,fn),invoke:(...args)=>calls.push(args),send:(...args)=>calls.push(args)}
  };
  runInNewContext(script,{
    require:name=>{assert.equal(name,"electron");return electron;},process:{isMainFrame:main},
    document:{querySelector:s=>roots.get(s)},
    window:{addEventListener(type,fn,capture){assert.equal(type,"click");assert.equal(capture,true);dispatch=fn;}}
  });
  const click=(target,trusted=true)=>{
    const event={target,isTrusted:trusted,eventPhase:1};
    dispatch(event);return ()=>{event.eventPhase=0;};
  };
  const emit=(name,...args)=>ipc.get("shoujo:"+name)({privileged:true},...args);
  return {api,exposures,ipc,roots,calls,entry,settings,start,button,click,emit};
}

test("only the main frame gets a frozen, purpose-specific bridge",()=>{
  const embedded=mount(false);
  assert.deepEqual(embedded.exposures,[]);assert.equal(embedded.ipc.size,0);
  const {api,exposures}=mount();
  assert.deepEqual(exposures,["shoujoDesktop"]);assert.equal(Object.isFrozen(api),true);
  for(const name of ["send","invoke","ipcRenderer","require","fetch"])assert.equal(api[name],undefined);
});

test("service grants follow the original mounted element, not attributes or replacements",()=>{
  const {api,settings,calls,click,button,roots}=mount();
  api.bindModelControls();
  const authorize=()=>api.selectModelServices([]);
  const list=settings.querySelector("#ordinary-fetch-models");
  const connect=settings.querySelector("#ordinary-connect");
  const foreign=button();
  for(const target of [list,foreign])Object.assign(target,{id:"ordinary-connect",dataset:{modelAction:"connect"}});
  for(const key of ["#ordinary-fetch-models","#task-daily-fetch-models","#wish-connect"]){
    click(settings.querySelector(key));authorize();assert.throws(authorize);
  }
  assert.deepEqual(calls.map(([channel,kind])=>[channel,kind]),[
    ["shoujo:select-models","list"],["shoujo:select-models","list"],["shoujo:select-models","connect"]]);
  settings.buttons.set("#ordinary-connect",foreign);
  roots.set("#player #settings-models",{...settings,querySelector:()=>foreign});
  api.bindModelControls();
  for(const b of [connect,foreign]){click(b);assert.throws(authorize);}
  assert.equal(calls.length,3);
});

test("real click authority expires at dispatch end or any intervening click",()=>{
  const {api,click,settings,button,calls}=mount();
  api.bindModelControls();
  const target=settings.querySelector("#ordinary-connect"),request=()=>api.selectModelServices([]);
  click(target,false);assert.throws(request);
  click(target)();assert.throws(request);
  click(target);click(button());assert.throws(request);
  for(const [field,value] of [["isConnected",false],["disabled",true],["masked",true],["visible",false]]){
    target[field]=value;click(target);assert.throws(request);target[field]=!value;
  }
  click(target);request();assert.equal(calls.length,1);
});

test("one-click start also requires current title readiness",()=>{
  const {api,start,entry,click,calls}=mount();
  let ready=false;
  api.bindModelControls(()=>ready);
  const attempt=()=>{click(start);api.selectModelServices([]);};
  assert.throws(attempt);
  ready=true;attempt();
  entry.isConnected=false;assert.throws(attempt);
  assert.deepEqual(calls.map(c=>c[1]),["connect"]);
});

test("sleep is replayed at mount; stale unsubscriptions cannot disconnect the resumed page",()=>{
  const {api,emit}=mount(),before=[],now=[];
  emit("clock","sleep");
  const old=api.onClock((...args)=>before.push(args));
  const current=api.onClock((...args)=>now.push(args));old();
  for(const state of ["pulse","other","wake","pulse"])emit("clock",state);
  current();emit("clock","pulse");
  assert.deepEqual(before,[["sleep"]]);assert.deepEqual(now,[["sleep"],["wake"],["pulse"]]);
});

test("title, failed checkpoint and retry each acknowledge only their own close nonce",async()=>{
  const {api,emit,calls}=mount();
  await emit("prepare-close","title");
  api.onPrepareClose(async()=>{throw Error("test failure");});
  await emit("prepare-close","game");
  let resumed=0;
  api.onCloseCancelled((...args)=>{assert.equal(args.length,0);resumed++;});
  emit("close-cancelled");
  api.onPrepareClose(async()=>{assert.equal(resumed,1);});
  await emit("prepare-close","retry");
  assert.deepEqual(calls,[["shoujo:close-ready","title",true],["shoujo:close-ready","game",false],
    ["shoujo:close-ready","retry",true]]);
});
