'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFile,readdir,writeFile}=require('node:fs/promises');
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
function plain(baseURL,secret, tasks={},model='fixture-root'){
  return {root:{provider:{preset:'custom',protocol:'chat',baseURL},key:secret,model,effort:'default'},tasks};
}
function request(baseURL,ref,model='fixture-root',id='req') {
  return {id,protocol:'chat',baseURL,operation:'completion',savedCredential:ref,
    body:JSON.stringify({model,messages:[{role:'system',content:'system'},{role:'user',content:'hi'}],stream:false,max_tokens:64})};
}
function ref(lane,id,slot='root'){return {lane,profile:id,slot};}


const base="http://127.0.0.1:49152/v1";
const binding={base,protocol:"chat",model:"fixture-root"};
async function setup(t){
  const {temporary}=await import("../storage.mjs");
  const tmp=await temporary("vault-check-");
  t.after(()=>tmp[Symbol.asyncDispose]());
  const safeStorage=fixtureCipher(),options={safeStorage,directory:tmp.path,platform:"win32"};
  const open=(overrides={})=>createModelProfiles({...options,...overrides});
  const file=name=>join(tmp.path,"model-settings-v1",name);
  const entries=async()=> (await readdir(file(""))).sort();
  return {open,safeStorage,file,entries,vault:open()};
}
const ordinary="ordinary-secret+/fixture",secondary="express-secret+/fixture",wish="wish-secret+/fixture";
const configured=()=>plain(base,ordinary,{
  express:{provider:{preset:"custom",protocol:"chat",baseURL:base+"/second"},key:secondary,model:"fixture-secondary",effort:"low"},
  daily:{model:"fixture-daily",effort:"high"},growth:{model:"fixture-growth",effort:"high",using:"express"},
  oracle:{model:"fixture-oracle",effort:"medium"}
});

test("profile reload: on-disk records are opaque and exported metadata contains no credentials",async t=>{
  const {open,vault,file,entries}=await setup(t);
  const [a,b]=await Promise.all([vault.remember("ordinary",configured()),vault.remember("wish",plain(base,wish))]);
  const listed=await open().list();
  assert.deepEqual(listed,{available:true,unreadable:[],profiles:{ordinary:a,wish:b}});
  assert.deepEqual(await entries(),["ordinary.bin","wish.bin"]);
  assert.equal(a.tasks.express.hasKey,true);assert.equal(a.tasks.daily.hasKey,undefined);
  const contents=await Promise.all((await entries()).map(name=>readFile(file(name))));
  for(const secret of [ordinary,secondary,wish]){
    assert.ok(!JSON.stringify(listed).includes(secret));
    for(const bytes of contents)for(const encoding of ["utf8","utf16le"])
      assert.equal(bytes.includes(Buffer.from(secret,encoding)),false);
  }
});

test("capabilities follow lane, task, exact origin and task model after restart; forget is immediately visible",async t=>{
  const {vault,open}=await setup(t);
  const a=await vault.remember("ordinary",configured()),b=await vault.remember("wish",plain(base,wish));
  const reader=open(),slot=name=>ref("ordinary",a.id,name);
  const valid=[
    [slot(),binding,ordinary],
    [slot("express"),{...binding,base:base+"/second",model:"fixture-secondary"},secondary],
    [slot("growth"),{...binding,base:base+"/second",model:"fixture-growth"},secondary],
    [slot("daily"),{...binding,model:"fixture-daily"},ordinary],
    [slot("oracle"),{...binding,model:"fixture-oracle"},ordinary],
    [ref("wish",b.id),binding,wish],
  ];
  for(const [pointer,target,key] of valid){
    assert.equal(await reader.resolve(pointer,target),key);
    for(const changed of [{protocol:"responses"},{model:"different-model"},{base:base+"/wrong"}])
      await assert.rejects(reader.resolve(pointer,{...target,...changed}),/本机模型设置/);
  }
  for(const using of ["daily","oracle","plan","growth","missing"])
    await assert.rejects(reader.remember("ordinary",plain(base,ordinary,{growth:{model:"new",using}})),/本机模型设置/);
  for(const [pointer,target] of [
    [slot("growth"),valid[1][1]],[slot("growth"),{...binding,model:"fixture-growth"}],
    [slot("social"),binding],[slot("understand"),binding],[slot("plan"),binding],[slot("story"),binding],
    [ref("wish",a.id),binding],[ref("wish",b.id,"plan"),binding],
    ...["https://127.0.0.1:49152/v1","http://127.0.0.1:49153/v1","http://localhost:49152/v1"].map(base=>[slot(),{...binding,base}])
  ])await assert.rejects(reader.resolve(pointer,target),/本机模型设置/);
  await reader.forget("ordinary");
  await assert.rejects(vault.resolve(slot(),binding),/本机模型设置/);
  assert.equal(await vault.resolve(ref("wish",b.id),binding),wish);
});

test("the seven visible task routes round-trip, effort overrides inherit the root and unbound routes have no model grant",async t=>{
  const {vault,open}=await setup(t);
  const tasks=["express","understand","daily","social","autonomy","growth","oracle"];
  const routes=Object.fromEntries(tasks.map(task=>[task,{model:"unit-"+task}]));
  const first=await vault.remember("ordinary",plain(base,ordinary,routes,""));
  const reader=open(),slot=name=>ref("ordinary",first.id,name);
  assert.deepEqual((await reader.list()).profiles.ordinary.tasks,routes);
  for(const task of tasks){
    const explicit={...binding,model:routes[task].model};
    assert.equal(await reader.resolve(slot(task),explicit),ordinary);
    await assert.rejects(reader.resolve(slot(),explicit));
    await assert.rejects(reader.resolve(slot(task),binding));
  }
  for(const field of ["story","verify","plan","unlisted"])
    await assert.rejects(reader.remember("ordinary",plain(base,ordinary,{[field]:{model:"other"}})));
  await assert.rejects(reader.remember("wish",plain(base,wish,{oracle:{model:"other"}})));
  await assert.rejects(reader.remember("ordinary",plain(base,ordinary,{},"")));
  const second=await reader.remember("ordinary",plain(base,ordinary,{understand:{effort:"low",model:""}}));
  assert.equal(await vault.resolve(ref("ordinary",second.id,"understand"),binding),ordinary);
  await assert.rejects(reader.resolve(slot("express"),{...binding,model:routes.express.model}));
});

test("platform or encryption failure never creates a plaintext fallback",async t=>{
  const {open,safeStorage,entries}=await setup(t);
  for(const platform of ["linux","darwin","win32","denied"]){
    const unsupported=platform==="linux"||platform==="darwin";
    const v=open(unsupported?{platform}:{safeStorage:{...safeStorage,
      async isAsyncEncryptionAvailable(){if(platform==="denied")throw Error("denied");return false;}}});
    assert.deepEqual(await v.list(),{available:false,profiles:{},unreadable:[]});
    await assert.rejects(v.remember("ordinary",configured()),/本机模型设置/);
    await assert.rejects(entries(),{code:"ENOENT"});
  }
});

test("rotation, rejected replacements and corrupt records isolate the affected lane",async t=>{
  const {vault,open,safeStorage,file,entries}=await setup(t);
  const saved=await vault.remember("ordinary",configured());
  const path=file("ordinary.bin"),first=await readFile(path);
  const rotation={...safeStorage,async decryptStringAsync(bytes){
    return {...await safeStorage.decryptStringAsync(bytes),shouldReEncrypt:true};
  }};
  const unavailable=open({safeStorage:{...rotation,encryptStringAsync:async()=>{throw Error("rotation failed");}}});
  assert.deepEqual((await unavailable.list()).unreadable,["ordinary"]);
  assert.deepEqual(await readFile(path),first);
  assert.deepEqual((await open({safeStorage:rotation}).list()).profiles.ordinary,saved);
  const renewed=await readFile(path);
  assert.notDeepEqual(renewed,first);assert.deepEqual(await entries(),["ordinary.bin"]);
  assert.equal(await vault.resolve(ref("ordinary",saved.id),binding),ordinary);
  await vault.remember("wish",plain(base,wish));
  for(const invalid of ["https://user:secret@example.com/v1","https://example.com/v1?key=foo",
    "https://example.com/"+ordinary+"/v1","https://example.com/%70"])
    await assert.rejects(vault.remember("ordinary",plain(invalid,ordinary)),/本机模型设置/);
  const plainCipher=open({safeStorage:{...safeStorage,encryptStringAsync:async raw=>Buffer.from(raw)}});
  await assert.rejects(plainCipher.remember("ordinary",configured()),/本机模型设置/);
  assert.deepEqual(await readFile(path),renewed);
  await writeFile(path,"invalid");
  const damaged=await open().list();
  assert.deepEqual(damaged.unreadable,["ordinary"]);assert.ok(damaged.profiles.wish);
  const locked=open({safeStorage:{...safeStorage,isAsyncEncryptionAvailable:async()=>false}});
  assert.deepEqual(await locked.list(),{available:false,profiles:{},unreadable:["ordinary","wish"]});
  await locked.forget("ordinary");assert.deepEqual(await entries(),["wish.bin"]);
});

test("forget touches only the selected lane and its own partial writes, not unregistered files",async t=>{
  const {vault,file,entries}=await setup(t);
  const unknown=[randomUUID()+".tmp","keep.tmp"],keep=[...unknown];
  for(const name of ["ordinary","wish"]){
    await vault.remember(name,plain(base,ordinary));
    const tmp=randomUUID()+".tmp",partial=name+"."+randomUUID()+".tmp";
    await writeFile(file(tmp),await readFile(file(name+".bin")));
    await writeFile(file(partial),"incomplete");
    unknown.push(tmp);keep.push(tmp);
    if(name==="wish")keep.push(name+".bin",partial);
  }
  for(const name of keep.slice(0,2))await writeFile(file(name),"foreign");
  await vault.forget("ordinary");assert.deepEqual(await entries(),keep.sort());
  await vault.forget("wish");assert.deepEqual(await entries(),unknown.sort());
});

for(const action of ["replace","forget"]){
  test("pending credentials revoked synchronously on "+action+", other lane stays live",async t=>{
    const {open}=await setup(t);
    const starts=new Map(),vault=open({revokeLane:lane=>host.revokeLane(lane)});
    const host=createModelHost({resolveSaved:vault.resolve,fetcher:async(_url,{signal,headers})=>{
      starts.get(headers.Authorization).resolve(signal);
      return new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(Error("stopped")),{once:true}));
    }});
    host.select("connect",[{protocol:"chat",baseURL:base}]);
    async function begin(lane,key){
      const row=await vault.remember(lane,plain(base,key)),pointer=ref(lane,row.id);
      const ready=Promise.withResolvers();starts.set("Bearer "+key,ready);
      const result=host.run(request(base,pointer,"fixture-root",lane));
      return {pointer,signal:await ready.promise,result};
    }
    const a=await begin("ordinary",ordinary),b=await begin("wish",wish);
    const mutation=action==="replace"?vault.remember("ordinary",configured()):vault.forget("ordinary");
    assert.equal(a.signal.aborted,true);assert.equal(b.signal.aborted,false);
    await assert.rejects(a.result,/取消/);await mutation;
    await assert.rejects(vault.resolve(a.pointer,binding));
    host.reset();await assert.rejects(b.result,/取消/);
  });
}

test("a remembered service must be explicitly selected after every launch; wrong route, echo or forgotten reference fails",async t=>{
  const {open,vault}=await setup(t);
  const special='fixture-+/key"quoted',seen=[];
  let output={ok:true};
  const server=createServer((req,res)=>{
    seen.push({path:req.url,auth:req.headers.authorization});req.resume();
    res.setHeader("Content-Type","application/json");res.end(JSON.stringify(output));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const address="http://127.0.0.1:"+server.address().port+"/v1";
  const saved=await vault.remember("ordinary",plain(address,special));
  const pointer=ref("ordinary",saved.id),turn=request(address,pointer);
  let broker;
  for(let n=0;n<2;n++){
    broker?.reset();
    const reopened=open();await reopened.list();
    broker=createModelHost({fetcher:fetch,resolveSaved:reopened.resolve});
    await assert.rejects(broker.run(turn),/先在模型设置/);
    broker.select("connect",[{protocol:"chat",baseURL:address}]);
    for(const other of [address+"/wrong",address.replace("127.0.0.1","localhost"),address.replace("http:","https:"),
      address.replace("127.0.0.1:","127.0.0.1:1"),address.replace("127.0.0.1:","user:bad@127.0.0.1:")])
      await assert.rejects(broker.run({...turn,baseURL:other}));
    await assert.rejects(broker.run({...turn,apiKey:"alternate"}));
    assert.equal(seen.length,n);
    assert.deepEqual(JSON.parse((await broker.run(turn)).text),output);
    assert.deepEqual(seen[n],{path:"/v1/chat/completions",auth:"Bearer "+special});
  }
  const escaped=encodeURIComponent(special),parts=[special.slice(0,8),special.slice(8)];
  const representations=[special,encodeURIComponent(escaped),escaped.replace(/%[0-9A-F]{2}/g,p=>p.toLowerCase()),
    ...["base64","base64url"].map(format=>Buffer.from(special).toString(format)),
    Array.from(special,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0")).join("")];
  const echoes=representations.flatMap(value=>[{message:{content:value}},{[value]:"field"}]);
  echoes.push({content:parts.map(text=>({type:"text",text}))},
    {output:parts.map(text=>({type:"message",role:"assistant",content:[{type:"output_text",text}]}))});
  for(const echo of echoes){
    output=echo;
    await assert.rejects(broker.run(turn),e=>e.message.length>0&&!e.message.includes(special));
  }
  output={result:"manual fixture unchanged"};
  const {savedCredential,...manual}=turn;
  const result=await broker.run({...manual,apiKey:special});
  assert.equal(result.status,200);assert.deepEqual(JSON.parse(result.text),output);
  await vault.forget("ordinary");
  const count=seen.length;
  await assert.rejects(broker.run(turn));assert.equal(seen.length,count);
});

test("short auth values in natural words and field names differ from labelled, literal, refusal and split echoes",async t=>{
  const {vault}=await setup(t),secret="ok";
  const saved=await vault.remember("ordinary",plain(base,secret,{},"mock-model"));
  const turn=request(base,ref("ordinary",saved.id),"mock-model");
  const chat=(content,refusal)=>({choices:[{finish_reason:"stop",message:{...(content===undefined?{}:{content}),...(refusal===undefined?{}:{refusal})}}]});
  const anthropic=(...blocks)=>({stop_reason:"end_turn",content:blocks});
  const responses=(...blocks)=>({status:"completed",output:[{type:"message",role:"assistant",content:blocks}]});
  const text=(value)=>({type:"output_text",text:value});
  const refusal=(value)=>({type:"refusal",refusal:value});
  const allowed=[chat('{"ok":true}'),chat('{"say":"The book looks good, okay.","refs":[]}'),
    chat('{"say":"Nothing to disclose.","refs":[]}'),chat("That sounds okay."),{data:[{id:"mock-model"}],ok:true},
    chat(undefined,"I won't answer that."),responses(refusal("I won't answer that.")),
    responses(text('{"ok":true}'),{type:"reasoning",text:secret,refusal:secret}),
    anthropic({type:"thinking",thinking:secret},{type:"text",text:"That sounds okay."})];
  const blocked=[chat("ok"),chat('{"say":"ok","refs":[]}'),chat("Server echoed Authorization: Bearer ok."),
    {choices:[{message:{content:"greeting"}},{message:{content:secret}}]},
    {data:[{id:secret}]},chat([{type:"text",text:"o"},{type:"text",text:"k"}]),
    {secretDetails:{"x-api-key":"ok"}},chat("api_key: b2s="),
    anthropic({type:"text",text:"o"},{type:"text",text:"k"}),
    anthropic({type:"text",text:secret},{type:"text",text:"Second public part"}),
    responses(text("o"),text("k")),responses(text(secret),text("Second public part")),
    chat(undefined,secret),responses(refusal(secret)),responses(refusal(secret),text("Second public part")),
    responses(refusal("o"),refusal("k"))];
  const outputs=[],headers=[];
  const host=createModelHost({resolveSaved:vault.resolve,fetcher:async(_,init)=>{
    headers.push(init.headers.Authorization);
    return Response.json(outputs.shift());
  }});
  host.select("connect",[{baseURL:base,protocol:"chat"}]);
  for(const [i,echo] of blocked.entries()){
    const normal=allowed[i%allowed.length];
    outputs.push(echo,normal);
    await assert.rejects(host.run(turn),/无法连接模型服务/);
    assert.deepEqual(JSON.parse((await host.run(turn)).text),normal);
  }
  assert.ok(blocked.length>=allowed.length);
  assert.deepEqual(headers,Array(2*blocked.length).fill("Bearer "+secret));
});

test("effort changes reuse only the original encrypted model grants",async t=>{
  const {vault,open}=await setup(t);
  const prior=await vault.remember("ordinary",configured());
  const edit=configured();
  edit.reuse=prior.id;
  edit.root.key=edit.tasks.express.key="";
  edit.root.effort="high";
  edit.tasks.express.effort="medium";
  for(const slot of ["root","daily","express","growth"]){
    const invalid=structuredClone(edit);
    (slot==="root"?invalid.root:invalid.tasks[slot]).model="another";
    await assert.rejects(vault.remember("ordinary",invalid));
  }
  const updated=await vault.remember("ordinary",edit);
  await assert.rejects(vault.remember("ordinary",edit));
  const reader=open();
  assert.equal((await reader.list()).profiles.ordinary.root.effort,"high");
  assert.equal(await reader.resolve(ref("ordinary",updated.id),binding),ordinary);
  assert.equal(await reader.resolve(ref("ordinary",updated.id,"express"),{...binding,base:base+"/second",model:"fixture-secondary"}),secondary);
});
