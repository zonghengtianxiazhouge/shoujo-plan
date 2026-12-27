'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtemp,readFile,readdir,rm,writeFile}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {createCipheriv,createDecipheriv,randomBytes,randomUUID}=require('node:crypto');
const {createServer}=require('node:http');
const {createModelProfiles}=require('../host-model-profile.cjs');
const {createModelHost}=require('../host-model.cjs');

// An authenticated test cipher for cross-platform vault contract tests, not a
// substitute for the Windows packaged DPAPI/relaunch check.
function fixtureCipher(){
  const key=randomBytes(32);
  return {
    isAsyncEncryptionAvailable:async()=>true,
    encryptStringAsync:async text=>{
      const nonce=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,nonce);
      const bytes=Buffer.concat([cipher.update(text),cipher.final()]);
      return Buffer.concat([nonce,cipher.getAuthTag(),bytes]);
    },
    decryptStringAsync:async bytes=>{
      const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
      cipher.setAuthTag(bytes.subarray(12,28));
      return {result:Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString(),shouldReEncrypt:false};
    },
  };
}
async function room(t){
  const directory=await mkdtemp(join(tmpdir(),'shoujo-model-vault-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const safeStorage=fixtureCipher();
  return {directory,safeStorage,platform:'win32',files:join(directory,'model-settings-v1')};
}
function plain(baseURL,secret, tasks={},model='fixture-root'){
  return {root:{provider:{preset:'custom',protocol:'chat',baseURL},key:secret,model,effort:'default'},tasks};
}
function request(baseURL,ref,model='fixture-root',id='req') {
  return {id,protocol:'chat',baseURL,operation:'completion',savedCredential:ref,
    body:JSON.stringify({model,messages:[{role:'system',content:'system'},{role:'user',content:'hi'}],stream:false,max_tokens:64})};
}
function ref(lane,id,slot='root'){return {lane,profile:id,slot};}

test('rotation re-seals validated data with the same ID, failed replacement leaves the original readable',async t=>{
  const x=await room(t),base='https://example.com/v1',profile=plain(base,'profile-rotation-fixture');
  const vault=createModelProfiles(x),saved=await vault.remember('ordinary',profile);
  const file=join(x.files,'ordinary.bin'),before=await readFile(file);
  const rotation={...x.safeStorage,decryptStringAsync:async bytes=>({
    ...(await x.safeStorage.decryptStringAsync(bytes)),shouldReEncrypt:true
  })};
  const failed=createModelProfiles({...x,safeStorage:{...rotation,encryptStringAsync:async()=>{throw Error('unavailable');}}});
  assert.deepEqual((await failed.list()).unreadable,['ordinary']);
  assert.deepEqual(await readFile(file),before);
  assert.deepEqual((await createModelProfiles({...x,safeStorage:rotation}).list()).profiles.ordinary,saved);
  assert.notDeepEqual(await readFile(file),before);
  assert.equal(await vault.resolve(ref('ordinary',saved.id),{base,protocol:'chat',model:'fixture-root'}),profile.root.key);
  assert.deepEqual(await readdir(x.files),['ordinary.bin']);
});

test('forget removes attributable encrypted staging files only, including a partially written tagged file',async t=>{
  const x=await room(t),vault=createModelProfiles(x),profile=plain('https://example.com/v1','profile-discard-fixture');
  const file=name=>join(x.files,name);
  const previous=async lane=>{
    await vault.remember(lane,profile);
    const name=randomUUID()+'.tmp';
    await writeFile(file(name),await readFile(file(lane+'.bin')));
    return name;
  };
  await previous('ordinary');
  const wish=await previous('wish'),foreign=randomUUID()+'.tmp',stagedWish='wish.'+randomUUID()+'.tmp';
  for(const name of ['ordinary.'+randomUUID()+'.tmp',stagedWish,foreign,'keep.tmp'])await writeFile(file(name),'unfinished');
  await vault.forget('ordinary');
  assert.deepEqual((await readdir(x.files)).sort(),['wish.bin',wish,stagedWish,foreign,'keep.tmp'].sort());
});

test('replacing or forgetting a lane aborts its in-flight requests before disk I/O, not other lanes',async t=>{
  const x=await room(t),base='https://example.com/v1',profile=plain(base,'profile-revocation-fixture');
  let host, started;
  const vault=createModelProfiles({...x,revokeLane:lane=>host.revokeLane(lane)});
  host=createModelHost({resolveSaved:vault.resolve,fetcher:(_url,{signal})=>{
    started.resolve(signal);
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true}));
  }});
  host.select('connect',[{protocol:'chat',baseURL:base}]);
  const start=async(lane,saved)=>{
    started=Promise.withResolvers();
    const complete=host.run(request(base,ref(lane,saved.id),'fixture-root',lane));
    return {signal:await started.promise,complete};
  };
  const wish=await start('wish',await vault.remember('wish',profile));
  let saved=await vault.remember('ordinary',profile);
  for(const action of ['replace','forget']){
    const active=await start('ordinary',saved);
    const mutation=action==='replace'?vault.remember('ordinary',profile):vault.forget('ordinary');
    assert.equal(active.signal.aborted,true);
    assert.equal(wish.signal.aborted,false);
    await assert.rejects(active.complete,/取消/);
    await assert.rejects(vault.resolve(ref('ordinary',saved.id),{base,protocol:'chat'}));
    saved=await mutation;
  }
  host.reset();await assert.rejects(wish.complete,/取消/);
});

test('read after recreation, independent lanes, task binding, only encrypted data on disk',async t=>{
  const fixture=await room(t), vault=createModelProfiles(fixture);
  const base='http://127.0.0.1:49152/v1',secret='ordinary-secret+/fixture',express='express-secret+/fixture',wish='wish-secret+/fixture';
  const p=await vault.remember('ordinary',plain(base,secret,{
    express:{provider:{preset:'custom',protocol:'chat',baseURL:base+'/second'},key:express,model:'fixture-secondary',effort:'low'},
    daily:{model:'fixture-daily',effort:'high'},
    growth:{model:'fixture-growth',effort:'high',using:'express'},
    oracle:{model:'fixture-oracle',effort:'medium'},
  }));
  const q=await vault.remember('wish',plain(base,wish));
  assert.deepEqual(await readdir(fixture.files),['ordinary.bin','wish.bin']);
  const next=createModelProfiles(fixture);
  const list=await next.list(), exported=JSON.stringify(list);
  assert.ok(list.available); assert.deepEqual(list.unreadable,[]);
  assert.deepEqual(list.profiles.ordinary,p); assert.deepEqual(list.profiles.wish,q);
  assert.equal(p.tasks.express.hasKey,true);assert.equal(p.tasks.daily.hasKey,undefined);
  for(const key of [secret,express,wish]){
    assert.ok(!exported.includes(key));
    for(const lane of ['ordinary','wish']){
      const file=await readFile(join(fixture.files,lane+'.bin'));
      assert.ok(!file.includes(Buffer.from(key)) && !file.includes(Buffer.from(key,'utf16le')));
    }
  }
  const binding={base,protocol:'chat',model:'fixture-root'};
  assert.equal(await next.resolve(ref('ordinary',p.id,'understand'),binding),secret);
  assert.equal(await next.resolve(ref('ordinary',p.id,'express'),{...binding,base:base+'/second',model:'fixture-secondary'}),express);
  assert.equal(await next.resolve(ref('ordinary',p.id,'daily'),{...binding,model:'fixture-daily'}),secret);
  assert.equal(await next.resolve(ref('wish',q.id,'plan'),binding),wish);
  assert.equal(await next.resolve(ref('ordinary',p.id,'growth'),{...binding,base:base+'/second',model:'fixture-growth'}),express);
  assert.equal(await next.resolve(ref('ordinary',p.id,'oracle'),{...binding,model:'fixture-oracle'}),secret);
  for(const using of ['daily','oracle','plan','growth','missing'])
    await assert.rejects(next.remember('ordinary',plain(base,secret,{growth:{model:'new',using}})),/本机模型设置/);
  for(const [pointer,target] of [
    [ref('ordinary',p.id,'growth'),{...binding,model:'fixture-growth'}],
    [ref('ordinary',p.id,'growth'),{...binding,base:base+'/second',model:'fixture-secondary'}],
    [ref('ordinary',p.id,'social'),binding],
    [ref('wish',p.id,'plan'),binding],[ref('ordinary',p.id,'plan'),binding],[ref('ordinary',p.id,'story'),binding],
    [ref('ordinary',p.id),{...binding,protocol:'responses'}],[ref('ordinary',p.id),{...binding,model:'different-model'}],
    ...['https://127.0.0.1:49152/v1','http://127.0.0.1:49153/v1','http://localhost:49152/v1',base+'/different'].map(other=>[ref('ordinary',p.id),{...binding,base:other}]),
  ])await assert.rejects(next.resolve(pointer,target),/本机模型设置/);
  await next.forget('ordinary');
  await assert.rejects(vault.resolve(ref('ordinary',p.id),binding),/本机模型设置/);
  assert.equal(await vault.resolve(ref('wish',q.id),binding),wish);
});

test('no write or resolution without Windows encryption; corrupt lane isolated; invalid or failed replacement preserves prior data',async t=>{
  const x=await room(t), profile=plain('https://example.com/v1','top-secret-fixture-abc');
  for(const options of [{...x,platform:'linux'},{...x,platform:'darwin'},{...x,safeStorage:{...x.safeStorage,isAsyncEncryptionAvailable:async()=>false}},
    {...x,safeStorage:{...x.safeStorage,isAsyncEncryptionAvailable:async()=>{throw Error('private denied');}}}]){
    const unavailable=createModelProfiles(options);
    assert.deepEqual(await unavailable.list(),{available:false,profiles:{},unreadable:[]});
    await assert.rejects(unavailable.remember('ordinary',profile),/本机模型设置/);
    await assert.rejects(readdir(x.files),{code:'ENOENT'});
  }
  const vault=createModelProfiles(x), q=await vault.remember('ordinary',profile);
  await vault.remember('wish',profile);
  for(const invalid of ['https://user:secret@example.com/v1','https://example.com/v1?key=foo',
    'https://example.com/top-secret-fixture-abc/v1','https://example.com/%70']){
    await assert.rejects(vault.remember('ordinary',plain(invalid,profile.root.key)),/本机模型设置/);
  }
  const brokenCipher=createModelProfiles({...x,safeStorage:{...x.safeStorage,encryptStringAsync:async raw=>Buffer.from(raw)}});
  await assert.rejects(brokenCipher.remember('ordinary',profile),/本机模型设置/);
  assert.equal((await vault.list()).profiles.ordinary.id,q.id);
  await writeFile(join(x.files,'ordinary.bin'),Buffer.from('invalid'));
  assert.deepEqual((await vault.list()).unreadable,['ordinary']);
  assert.ok((await vault.list()).profiles.wish);
  const inaccessible=createModelProfiles({...x,safeStorage:{...x.safeStorage,isAsyncEncryptionAvailable:async()=>false}});
  assert.deepEqual(await inaccessible.list(),{available:false,profiles:{},unreadable:['ordinary','wish']});
  await inaccessible.forget('ordinary');
  assert.deepEqual(await readdir(x.files),['wish.bin']);
});

test('local HTTP receives bound auth only after selection; no implicit startup call, cross-targets or echo leaks',async t=>{
  const x=await room(t), vault=createModelProfiles(x);
  const special='fixture-+/key"quoted',seen=[];
  let output={ok:true};
  const server=createServer((req,res)=>{
    seen.push({path:req.url,auth:req.headers.authorization});
    req.resume();res.setHeader('Content-Type','application/json');res.end(JSON.stringify(output));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port+'/v1';
  const p=await vault.remember('ordinary',plain(base,special)), pointer=ref('ordinary',p.id,'express');
  const service={baseURL:base,protocol:'chat'};
  const host=async()=>{const reopened=createModelProfiles(x);await reopened.list();return createModelHost({
    fetcher:fetch,resolveSaved:reopened.resolve,
  });};
  let broker=await host();assert.deepEqual(seen,[]);
  await assert.rejects(broker.run(request(base,pointer)),/先在模型设置/);
  broker.select('connect',[service]);
  for(const altered of [base+'/wrong',base.replace('127.0.0.1','localhost'),base.replace('http:', 'https:'),
    base.replace('127.0.0.1:','127.0.0.1:1'),base.replace('127.0.0.1:','user:bad@127.0.0.1:')]){
    await assert.rejects(broker.run(request(altered,pointer)));assert.equal(seen.length,0);
  }
  await assert.rejects(broker.run({...request(base,pointer),apiKey:'alternate'}));
  assert.equal(JSON.parse((await broker.run(request(base,pointer))).text).ok,true);
  assert.deepEqual(seen,[{path:'/v1/chat/completions',auth:'Bearer '+special}]);
  broker.reset();broker=await host();assert.equal(seen.length,1);
  await assert.rejects(broker.run(request(base,pointer)),/先在模型设置/);
  broker.select('connect',[service]);
  assert.equal(JSON.parse((await broker.run(request(base,pointer))).text).ok,true);
  for(const echo of [special,encodeURIComponent(encodeURIComponent(special)),encodeURIComponent(special).replace(/%[0-9A-F]{2}/g,p=>p.toLowerCase()),Buffer.from(special).toString('base64'),
    Buffer.from(special).toString('base64url'),[...special].map(c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')).join('')]){
    for(const value of [{message:{content:echo}},{[echo]:'echoed key'}]){
      output=value;
      await assert.rejects(broker.run(request(base,pointer)),error=>error.message&&!error.message.includes(special));
    }
  }
  const split=special.length>>1, parts=[special.slice(0,split),special.slice(split)];
  for(const envelope of [
    {content:parts.map(text=>({type:'text',text}))},
    {output:parts.map(text=>({type:'message',role:'assistant',content:[{type:'output_text',text}]}))},
  ]){
    output=envelope;
    await assert.rejects(broker.run(request(base,pointer)),error=>error.message&&!error.message.includes(special));
  }
  output={result:'manual fixture unchanged'};
  const normal=request(base,pointer);delete normal.savedCredential;
  const manual=await broker.run({...normal,apiKey:special});
  assert.equal(manual.status,200);assert.deepEqual(JSON.parse(manual.text),output);
  await vault.forget('ordinary');
  const calls=seen.length;await assert.rejects(broker.run(request(base,pointer)));assert.equal(seen.length,calls);
});

test('short saved auth survives legitimate response words and JSON field names but blocks exact/labelled and split echoes',async t=>{
  const x=await room(t), base="http://127.0.0.1:49154/v1", secret="ok";
  const vault=createModelProfiles(x);
  const saved=await vault.remember("ordinary",plain(base,secret,{},"mock-model"));
  const pointer=ref("ordinary",saved.id,"express");
  let output;
  const host=createModelHost({resolveSaved:vault.resolve,fetcher:async(_url,init)=>{
    assert.equal(init.headers.Authorization,"Bearer "+secret);
    return Response.json(output);
  }});
  host.select('connect',[{baseURL:base,protocol:'chat'}]);
  const chat=(content,refusal)=>({choices:[{finish_reason:"stop",message:{...(content===undefined?{}:{content}),...(refusal===undefined?{}:{refusal})}}]});
  const anthropic=(...blocks)=>({stop_reason:"end_turn",content:blocks});
  const responses=(...blocks)=>({status:"completed",output:[{type:"message",role:"assistant",content:blocks}]});
  const text=(value)=>({type:"output_text",text:value});
  const refusal=(value)=>({type:"refusal",refusal:value});
  for(const safe of [chat('{"ok":true}'),chat('{"say":"The book looks good, okay.","refs":[]}'),
    chat('{"say":"Nothing to disclose.","refs":[]}'),chat("That sounds okay."),{data:[{id:"mock-model"}],ok:true},
    chat(undefined,"I won't answer that."),responses(refusal("I won't answer that.")),
    responses(text('{"ok":true}'),{type:"reasoning",text:secret,refusal:secret}),
    anthropic({type:"thinking",thinking:secret},{type:"text",text:"That sounds okay."})]){
    output=safe;
    assert.deepEqual(JSON.parse((await host.run(request(base,pointer,"mock-model"))).text),safe);
  }
  for(const bad of [chat("ok"),chat('{"say":"ok","refs":[]}'),chat("Server echoed Authorization: Bearer ok."),
    {choices:[{message:{content:"greeting"}},{message:{content:secret}}]},
    {data:[{id:secret}]},chat([{type:"text",text:"o"},{type:"text",text:"k"}]),
    {secretDetails:{"x-api-key":"ok"}},chat("api_key: b2s="),
    anthropic({type:"text",text:"o"},{type:"text",text:"k"}),
    anthropic({type:"text",text:secret},{type:"text",text:"Second public part"}),
    responses(text("o"),text("k")),responses(text(secret),text("Second public part")),
    chat(undefined,secret),responses(refusal(secret)),responses(refusal(secret),text("Second public part")),
    responses(refusal("o"),refusal("k"))]){
    output=bad;
    await assert.rejects(host.run(request(base,pointer,"mock-model")),/无法连接模型服务/);
  }
});
