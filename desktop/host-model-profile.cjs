'use strict';

const {constants} = require('node:fs');
const fs = require('node:fs/promises');
const {join} = require('node:path');
const {randomUUID} = require('node:crypto');
const {providerAddress} = require('./host-model.cjs');

const byLane = new Map([
  ['ordinary',['understand','express','daily','story','autonomy','social','growth','oracle']],
  ['wish',['plan','verify']],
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
    if(row.using!==undefined)expect(!root&&!provider&&lane==='ordinary'&&tasks.includes(row.using)&&row.using!=='story'&&row.model);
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
  // Existing encrypted profiles may predate the default model. Do not broaden a
  // missing binding to a different model, or strand an otherwise readable profile.
  for(const task of tasks)if(!['story','autonomy','social','growth','oracle'].includes(task))
    expect(root.model || normalized.tasks[task]?.model);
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

function createModelProfiles({directory,safeStorage,platform=process.platform}) {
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
  async function read(lane) {
    let handle;
    try {handle=await fs.open(location(lane),constants.O_RDONLY);}
    catch(error){if(error?.code==='ENOENT')return null;throw error;}
    try {
      const stat=await handle.stat();
      expect(stat.isFile() && stat.size>0 && stat.size<=maxFile);
      const bytes=Buffer.alloc(stat.size);
      const {bytesRead}=await handle.read(bytes,0,stat.size,0);
      expect(bytesRead===stat.size);
      const {result}=await safeStorage.decryptStringAsync(bytes);
      const doc=JSON.parse(result);
      expect(eachKey(doc,['version','lane','id','profile']) && doc.version===1 && doc.lane===lane &&
        typeof doc.id==='string' && profileID.test(doc.id));
      return {id:doc.id,profile:validated(doc.profile,lane)};
    } finally { await handle.close(); }
  }
  async function replace(lane,bytes) {
    expect(Buffer.isBuffer(bytes) && bytes.length>0 && bytes.length<=maxFile);
    await fs.mkdir(root,{recursive:true,mode:0o700});
    const file=location(lane), temporary=join(root,randomUUID()+'.tmp');
    try {
      const handle=await fs.open(temporary,'wx',0o600);
      try {await handle.writeFile(bytes);await handle.sync();}
      finally {await handle.close();}
      await fs.rename(temporary,file);
    } finally {await fs.rm(temporary,{force:true}).catch(()=>{});}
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
    remember:(lane,input)=>serial(async()=>{
      expect(await available());
      const profile=validated(input,lane), id=randomUUID();
      const plain=JSON.stringify({version:1,lane,id,profile});
      const stored=await safeStorage.encryptStringAsync(plain);
      expect(Buffer.isBuffer(stored) && !stored.equals(Buffer.from(plain)));
      await replace(lane,stored);
      return view({id,profile});
    }),
    forget:lane=>serial(async()=>{
      // Deleting an inaccessible lane is safe and never needs decryption.
      expect(platform==='win32');
      await fs.rm(location(lane),{force:true});
    }),
    resolve:(ref,provider)=>serial(async()=>{
      expect(eachKey(ref,['lane','profile','slot']) && byLane.has(ref.lane) &&
        typeof ref.profile==='string' && profileID.test(ref.profile) &&
        (ref.slot==='root'||byLane.get(ref.lane).includes(ref.slot)) && await available());
      const record=await read(ref.lane);
      expect(record && record.id===ref.profile);
      const {root,tasks}=record.profile;
      const row=ref.slot==='root'?root:tasks[ref.slot];
      if(['autonomy','social','growth','oracle'].includes(ref.slot))expect(row);
      if(ref.slot==='story')expect(row?.model); // opening the local-story default is never allowed from the vault
      const auth=row?.using?tasks[row.using]:row?.provider?row:root;
      expect(auth.provider.protocol===provider.protocol &&
        providerAddress(auth.provider.baseURL,auth.provider.protocol)===provider.base &&
        (provider.model===undefined||provider.model===(row?.model||root.model)));
      return auth.key;
    }),
  };
}

module.exports={createModelProfiles};
