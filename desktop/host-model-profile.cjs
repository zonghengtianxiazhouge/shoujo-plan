'use strict';

const fs = require('node:fs/promises');
const {join} = require('node:path');
const {randomUUID} = require('node:crypto');
const {providerAddress} = require('./host-model.cjs');
const {readBoundedFile} = require('./host-read.cjs');

const byLane = new Map([
  ['ordinary',['understand','express','daily','autonomy','social','growth','oracle']],
  ['wish',[]],
]);
const formats = new Set(['chat','responses','anthropic']);
const efforts = new Set(['default','none','minimal','low','medium','high','xhigh','max']);
const modelID = /^[a-z\d][a-z\d._:/@+-]{0,191}$/i;
const profileID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/;
const maxFile = 128*1024;
const eachKey = (obj,allowed) => obj !== null && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).every(k=>allowed.includes(k));
const fail = () => Error('本机模型设置无法读取、保存或使用');
function expect(test) { if(!test) throw fail(); }

function validated(profile,lane) {
  const tasks=byLane.get(lane);
  expect(tasks && eachKey(profile,['root','tasks']) && eachKey(profile.tasks,tasks));

  function slot(row,root=false) {
    expect(eachKey(row,['provider','model','effort','key','using']) &&
      typeof row.model==='string' && (!row.model || modelID.test(row.model)) &&
      (row.effort===undefined ? !root : efforts.has(row.effort)));
    let provider, key;
    if(row.provider!==undefined){
      const p=row.provider;
      expect(eachKey(p,['preset','protocol','baseURL']) && typeof p.preset==='string' &&
        /^[a-z\d-]{1,32}$/.test(p.preset) && formats.has(p.protocol) && typeof p.baseURL==='string' &&
        p.baseURL.length<=384 && typeof row.key==='string' && /^[\x21-\x7e]{0,4096}$/.test(row.key));
      providerAddress(p.baseURL,p.protocol); // also excludes URL credentials, encoded credentials, query and fragments
      provider={preset:p.preset,protocol:p.protocol,baseURL:p.baseURL};
      key=row.key;
    } else expect(!root && row.key===undefined);
    if(row.using!==undefined)expect(!root&&!provider&&tasks.includes(row.using)&&row.model);
    return {...(provider?{provider,key}:{}),...(row.using?{using:row.using}:{}),model:row.model,...(row.effort!==undefined?{effort:row.effort}:{})};
  }
  const root=slot(profile.root,true), normalized={root,tasks:{}};
  for(const task of tasks){
    if(!Object.hasOwn(profile.tasks,task))continue;
    const row=slot(profile.tasks[task]);
    expect(!row.provider || row.model);
    normalized.tasks[task]=row;
  }
  // References point directly at a configured service. No chains or cross-lane grants.
  for(const row of Object.values(normalized.tasks))if(row.using)expect(normalized.tasks[row.using]?.provider);
  // In-game settings can bind the enabled tasks individually. A missing
  // default never grants a model to any slot, including the independent wish.
  expect(root.model || Object.values(normalized.tasks).some(row=>row.model));
  // Catch a key pasted into any displayed route text, even if it is the key of another slot.
  const rows=[root,...Object.values(normalized.tasks)], secrets=rows.map(row=>row.key).filter(Boolean);
  for(const row of rows)for(const secret of secrets){
    const address=row.provider&&new URL(row.provider.baseURL);
    const matches=secret.length>=12?
      row.model.includes(secret)||row.provider?.baseURL.includes(secret):
      row.model===secret||address&&[...address.pathname.split('/'),...address.hostname.split('.')].includes(secret);
    expect(!matches);
  }
  return normalized;
}

function view({id,profile}) {
  const row = record=> {
    const {key,...settings}=record;
    return {...settings,...(record.provider?{hasKey:Boolean(key)}:{})};
  };
  return {id,root:row(profile.root),tasks:Object.fromEntries(Object.entries(profile.tasks).map(([id,value])=>[id,row(value)]))};
}

function createModelProfiles({directory,safeStorage,platform=process.platform,revokeLane}) {
  // Windows desktop uses DPAPI. No browser, Linux profile or plaintext fallback.
  const root=join(directory,'model-settings-v1');
  const location=lane=>{
    expect(byLane.has(lane));
    return join(root,lane+'.bin');
  };
  const available=async()=>{
    try {
      return platform==='win32' && typeof safeStorage?.encryptStringAsync==='function' &&
        typeof safeStorage?.decryptStringAsync==='function' && await safeStorage.isAsyncEncryptionAvailable()===true;
    } catch {return false;}
  };
  let tail=Promise.resolve();
  const serial=fn=>{
    const result=tail.then(fn).catch(()=>{throw fail();});
    tail=result.catch(()=>{});
    return result;
  };
  function change(lane,fn) {
    if(platform!=='win32'||!byLane.has(lane))return Promise.reject(fail());
    // Abort even requests still waiting for resolve(). Future lookups queue
    // behind this change, then have to match the committed profile ID.
    revokeLane?.(lane);
    return serial(fn);
  }
  async function decode(lane,file) {
    const bytes=await readBoundedFile(file,maxFile);
    const {result,shouldReEncrypt}=await safeStorage.decryptStringAsync(bytes);
    const doc=JSON.parse(result);
    expect(eachKey(doc,['version','lane','id','profile']) && doc.version===1 && doc.lane===lane &&
      typeof doc.id==='string' && profileID.test(doc.id));
    return {record:{id:doc.id,profile:validated(doc.profile,lane)},shouldReEncrypt};
  }
  async function read(lane) {
    let current;
    try {current=await decode(lane,location(lane));}
    catch(error){if(error?.code==='ENOENT')return null;throw error;}
    // Rotate only the encryption, never the player's model binding.
    if(current.shouldReEncrypt===true)await replace(lane,current.record);
    return current.record;
  }
  async function replace(lane,record) {
    const plain=JSON.stringify({version:1,lane,...record});
    const bytes=await safeStorage.encryptStringAsync(plain);
    expect(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=maxFile&&!bytes.equals(Buffer.from(plain)));
    await fs.mkdir(root,{recursive:true,mode:0o700});
    const file=location(lane), temporary=join(root,lane+'.'+randomUUID()+'.tmp');
    const handle=await fs.open(temporary,'wx',0o600);
    let committed=false;
    try {
      try {await handle.writeFile(bytes);await handle.sync();}
      finally {await handle.close();}
      await fs.rename(temporary,file);committed=true;
    } finally {if(!committed)await fs.rm(temporary,{force:true}).catch(()=>{});}
  }
  async function forget(lane) {
    // Deletion of the selected lane and its staged files needs no decryption.
    await fs.rm(location(lane),{force:true});
    const entries=await fs.readdir(root,{withFileTypes:true}).catch(error=>{
      if(error?.code==='ENOENT')return [];
      throw error;
    });
    for(const entry of entries) {
      if(!entry.isFile()||!entry.name.endsWith('.tmp'))continue;
      const tag=entry.name.slice(0,-4);
      if(!tag.startsWith(lane+'.')||!profileID.test(tag.slice(lane.length+1)))continue;
      await fs.unlink(join(root,entry.name));
    }
  }
  return {
    list:()=>serial(async()=>{
      const enabled=await available();
      const profiles={}, unreadable=[];
      if(platform==='win32')for(const lane of byLane.keys()){
        try {
          if(enabled){const record=await read(lane);if(record)profiles[lane]=view(record);}
          else {
            // Expose only existence so an inaccessible encrypted file can still be forgotten.
            await fs.access(location(lane));unreadable.push(lane);
          }
        } catch(error) {if(enabled || error?.code!=='ENOENT')unreadable.push(lane);}
      }
      return {available:enabled,profiles,unreadable};
    }),
    remember:(lane,input)=>change(lane,async()=>{
      expect(await available());
      if(input?.reuse!==undefined){
        const {reuse,...fields}=input;
        const prior=await read(lane);
        expect(prior&&prior.id===reuse);
        const next=validated(fields,lane);
        const carried=new Set();
        function carry(row,old){
          if(!row.provider||row.key||!old?.key||row.provider.baseURL!==old.provider.baseURL)return;
          expect(row.provider.protocol===old.provider.protocol&&row.model===old.model);
          row.key=old.key;
          carried.add(row);
        }
        carry(next.root,prior.profile.root);
        for(const [task,row] of Object.entries(next.tasks))carry(row,prior.profile.tasks[task]);
        // Reusing a key must not create a grant for a new task model.
        for(const [task,row] of Object.entries(next.tasks)){
          const owner=row.using?next.tasks[row.using]:row.provider?row:next.root;
          if(!carried.has(owner)||row.provider||(!row.using&&!row.model))continue;
          const old=prior.profile.tasks[task];
          expect(old&&!old.provider&&row.using===old.using&&row.model===old.model);
        }
        input=next;
      }
      const record={profile:validated(input,lane),id:randomUUID()};
      await replace(lane,record);
      return view(record);
    }),
    forget:lane=>change(lane,()=>forget(lane)),
    resolve:(ref,provider)=>serial(async()=>{
      expect(eachKey(ref,['lane','profile','slot']) && byLane.has(ref.lane) &&
        typeof ref.profile==='string' && profileID.test(ref.profile) &&
        (ref.slot==='root'||byLane.get(ref.lane).includes(ref.slot)) && await available());
      const record=await read(ref.lane);
      expect(record && record.id===ref.profile);
      const {root,tasks}=record.profile;
      const row=ref.slot==='root'?root:tasks[ref.slot];
      expect(row);
      const auth=row.using?tasks[row.using]:row.provider?row:root;
      expect(auth.provider.protocol===provider.protocol &&
        providerAddress(auth.provider.baseURL,auth.provider.protocol)===provider.base &&
        (provider.model===undefined||provider.model===(row.model||root.model)));
      return auth.key;
    }),
  };
}

module.exports={createModelProfiles};
