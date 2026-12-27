'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {prepare,createModelHost}=require('../host-model.cjs');
const list=(x={})=>({id:'fixture-list',protocol:'chat',baseURL:'https://provider.example/v1',operation:'models',apiKey:'',...x});
const chat={model:'fixture-1',messages:[{role:'system',content:'s'},{role:'user',content:'p'}],stream:false,max_tokens:128};
const completion=(b,over={})=>list({id:'fixture-complete',operation:'completion',body:JSON.stringify(b),...over});
const answer=()=>Promise.resolve(new Response('{"data":[{"id":"fixture-1"}]}',{status:200}));
test('derive endpoints and auth for all three shipped protocols',()=>{
  const a=prepare(completion(chat,{apiKey:'fixture-key',baseURL:'https://provider.example/v1/chat/completions'}));
  assert.equal(a.url,'https://provider.example/v1/chat/completions');
  assert.deepEqual(a.init.headers,{'Content-Type':'application/json',Authorization:'Bearer fixture-key'});
  assert.equal(a.init.redirect,'error');assert.equal(a.init.credentials,'omit');assert.equal(a.init.method,'POST');
  const b=prepare(list({protocol:'anthropic',baseURL:'http://127.0.0.1:3313',afterId:'fixture-2'}));
  assert.equal(b.url,'http://127.0.0.1:3313/v1/models?limit=100&after_id=fixture-2');
  assert.deepEqual(b.init.headers,{'anthropic-version':'2023-06-01'});assert.equal(b.init.method,'GET');
  const c=prepare(completion({model:'m',system:'s',messages:[{role:'user',content:'p'}],max_tokens:128,
    thinking:{type:'adaptive'},output_config:{effort:'high'}},{protocol:'anthropic'}));
  assert.ok(c.url.endsWith('/messages'));
  const d=prepare(completion({model:'m',input:'p',instructions:'s',store:false,max_output_tokens:2048,reasoning:{effort:'low'}},{protocol:'responses'}));
  assert.ok(d.url.endsWith('/responses'));
});
test('Luna and Terra listening accept only the shipped text schema on OpenAI Responses',()=>{
  const input=JSON.stringify({original:'早',associations:{memories:[{key:'k1'}]},topics:{s1:'q'}});
  const text=require('../host-voice-hearing.cjs')(input);
  const route={protocol:'responses',baseURL:'https://api.openai.com/v1'};
  const body={model:'gpt-6-luna',input,instructions:'s',store:false,max_output_tokens:2048,text};
  for(const model of ['gpt-6-luna','gpt-6.1-terra']){
    const request=prepare(completion({...body,model},route));
    assert.deepEqual(JSON.parse(request.init.body).text,text);
    const spoof=structuredClone(text);
    spoof.format.schema.properties.association.properties.signals.items.properties.kind.enum.push('grant');
    assert.throws(()=>prepare(completion({...body,model,text:spoof},route)));
  }
  for(const invalid of [{model:'other'},{text:{format:{type:'json_schema',strict:true}}},
    {text:{...text,other:1}},{input:[{role:'user',content:'p'}]},{input:input.replace('k1','k2')},{store:true},{tools:[]}])
    assert.throws(()=>prepare(completion({...body,...invalid},route)));
  assert.throws(()=>prepare(completion(body,{protocol:'responses'})));
});
test('the listening quote is available only on the matching hearing packet',()=>{
  const hearing=require('../host-voice-hearing.cjs');
  const data={original:'你慢慢说。',associations:{memories:[],recent:[{input:null,say:'能听我说几句吗？'}]}};
  const input=JSON.stringify({...data,listeningNow:true}),other=JSON.stringify(data);
  const route={protocol:'responses',baseURL:'https://api.openai.com/v1'};
  const body={model:'gpt-6.1-terra',input,instructions:'s',store:false,max_output_tokens:2048,text:hearing(input)};
  assert.ok(prepare(completion(body,route)));
  assert.throws(()=>prepare(completion({...body,input:other},route)));
  assert.throws(()=>prepare(completion({...body,text:hearing(other)},route)));
});
test('a lead review scopes diary references separately from its private sources',()=>{
  const input=JSON.stringify({evidence:[{ref:'m-23'}],goalMenu:[{key:'read'}],
    voiceReview:{period:'week',today:[{id:'t-4'}],earlier:[{id:'k1'}],quoteChoices:['t-4','p1','other'],
      previous:{id:'p1'},changes:[{id:'p0'}],activities:{rest:'小憩'}}});
  const text=require('../host-voice-review.cjs')(input);
  const fields=text.format.schema.properties;
  assert.deepEqual(fields.refs.items.enum,['m-23']);
  assert.deepEqual(fields.review.properties.keep.items.properties.from.items.enum,['t-4','k1','p0','p1']);
  assert.deepEqual(fields.review.properties.keep.items.properties.quoteFrom.anyOf[1].enum,['t-4']);
  const route={protocol:'responses',baseURL:'https://api.openai.com/v1'};
  const body={model:'gpt-6.3-astra',input,instructions:'s',store:false,max_output_tokens:2048,text};
  for(const model of ['gpt-6.2-sol','gpt-6.3-astra'])
    assert.deepEqual(JSON.parse(prepare(completion({...body,model},route)).init.body).text,text);
  for(const invalid of [{model:'gpt-6-luna'},{text:{...text,extra:1}},
    {input:input.replace('m-23','m-24')},{input:input.replace('p0','p2')},{input:'{}'},{store:true}])
    assert.throws(()=>prepare(completion({...body,...invalid},route)));
  assert.throws(()=>prepare(completion(body,{protocol:'responses'})));
});
test('invalid provider, message, capability and request size stop before transport',()=>{
  for (const p of [list({baseURL:'http://provider.example/v1'}),list({baseURL:'https://provider.example/v1?x=1'}),
    list({apiKey:'space not allowed'}),list({headers:{Accept:'text/plain'}}),list({body:'{}'}),
    completion({...chat,messages:[]}),completion({...chat,stream:true}),completion({...chat,max_tokens:32769}),
    completion({...chat,tools:[]}),completion({...chat,model:'a'.repeat(193)}),
    completion({...chat,messages:[{role:'system',content:'界'.repeat(100000)},{role:'user',content:'test'}]})]) assert.throws(()=>prepare(p));
});
test('authorized history stays bounded text, with a final current user entry',()=>{
  const user={role:'user',content:'前一轮原话𠮷'};
  const actor={role:'assistant',content:'原样回复'};
  const messages=Array.from({length:100},()=>[user,actor]).flat().concat({role:'user',content:'current'});
  const byProtocol={
    chat:{...chat,messages:[chat.messages[0],...messages]},
    responses:{model:'m',input:messages,instructions:'s',store:false,max_output_tokens:2048},
    anthropic:{model:'m',system:'s',messages,max_tokens:128},
  };
  for (const [protocol,body] of Object.entries(byProtocol)) {
    assert.deepEqual(JSON.parse(prepare(completion(body,{protocol})).init.body),body);
  }
  for (const tail of [[actor],[{role:'system',content:'out of role'},user],[{...user,tool_calls:[]}],
    [{...user,content:[{type:'image_url'}]}],Array(202).fill(user)]) {
    assert.throws(()=>prepare(completion({...byProtocol.responses,input:[user,...tail]},{protocol:'responses'})));
  }
});
test('official voice cache boundaries are bounded text, never tools, remote stores or an alternate host',()=>{
  const marked=text=>[{type:'input_text',text,prompt_cache_breakpoint:{mode:'explicit'}}];
  const dev={role:'developer',content:marked('角色')}, old={role:'user',content:marked('原话')};
  const answer={role:'assistant',content:'回答'}, current={role:'user',content:'现在'};
  const target={protocol:'responses',baseURL:'https://api.openai.com/v1'};
  const payload={model:'gpt-6.2-sol',input:[dev,old,answer,current],store:false,max_output_tokens:2048,
    prompt_cache_options:{mode:'explicit'},reasoning:{effort:'medium'}};
  assert.deepEqual(JSON.parse(prepare(completion(payload,target)).init.body),payload);
  assert.throws(()=>prepare(completion(payload,{...target,baseURL:'https://relay.example/v1'})));
  for(const override of [{store:true},{model:'other'},{instructions:'a'},{tools:[]},
    {prompt_cache_options:{mode:'explicit',ttl:'12h'}},{input:[dev,dev,current]},{input:[dev,old]},
    {input:[dev,old,old,old,current]},{input:[dev,old,{...answer,content:marked('a')},current]},
    {input:[dev,{...old,content:[{...marked('a')[0],type:'input_image'}]},current]},
    {input:[dev,{...old,content:[{...marked('a')[0],extra:'b'}]},current]}])
    assert.throws(()=>prepare(completion({...payload,...override},target)));
});
test('a cache prefix may carry exactly one freshly derived game format before the final text',()=>{
  const lead=JSON.stringify({evidence:[{ref:'m-2'}],
    voiceReview:{period:'day',today:[{id:'t-1'}],earlier:[],quoteChoices:['t-1'],activities:{}}});
  const heard=JSON.stringify({associations:{memories:[{key:'k1'}]}});
  const dev={role:'developer',content:[{type:'input_text',text:'角色',prompt_cache_breakpoint:{mode:'explicit'}}]};
  const route={protocol:'responses',baseURL:'https://api.openai.com/v1'};
  for(const model of ['gpt-6.2-sol','gpt-6.3-astra','gpt-6.1-terra']){
    const hearing=model==='gpt-6.1-terra';
    const prompt=hearing?heard:lead;
    const format=hearing?require('../host-voice-hearing.cjs'):require('../host-voice-review.cjs');
    const update={type:'configuration_update',text:format(prompt)};
    const user={role:'user',content:prompt};
    const body={model,input:[dev,update,user],store:false,max_output_tokens:2048,prompt_cache_options:{mode:'explicit'}};
    assert.deepEqual(JSON.parse(prepare(completion(body,route)).init.body),body);
    assert.throws(()=>prepare(completion(body,{protocol:'responses'})));
    const changed=prompt.replace(hearing?'k1':'m-2','other');
    for(const input of [[dev,update,{...user,content:changed}],[dev,update,{...user,role:'assistant'}],
      [dev,user,update,user],[dev,update,update,user],[dev,update,user,user],[update,user],[dev,update],
      [dev,{...update,tools:[]},user],[dev,{...update,reasoning:{effort:'high'}},user],
      [dev,{...update,text:{format:{type:'text'}}},user],[dev,update,{...user,unknown:1}]])
      assert.throws(()=>prepare(completion({...body,input},route)));
    for(const fields of [{text:update.text},{store:true},{model:'gpt-6-luna'},
      {model:hearing?'gpt-6.3-astra':'gpt-6.1-terra'},{tools:[]},{previous_response_id:'foo'}])
      assert.throws(()=>prepare(completion({...body,...fields},route)));
    if(hearing)assert.throws(()=>prepare(completion({...body,input:[dev,user]},route)));
  }
});
const route={baseURL:list().baseURL,protocol:'chat'};
test('a catalogue click cannot send a completion; only exact selected services work until reset',async()=>{
  const requests=[];
  const host=createModelHost({fetcher:async(url,init)=>{requests.push([url,init.method]);return answer();}});
  await assert.rejects(host.run(list()),/先在模型设置/);
  host.select('list',[route]);
  await host.run(list());
  await assert.rejects(host.run(completion(chat)),/先在模型设置/);
  for(const other of [{baseURL:'https://provider.example/v2'},{protocol:'responses'}])
    await assert.rejects(host.run(list(other)),/先在模型设置/);
  assert.equal(requests.length,1);
  host.select('connect',[{...route,baseURL:route.baseURL+'/chat/completions'}, {...route,protocol:'responses'}]);
  host.select('list',[route]);
  await host.run(completion(chat));
  await host.run(list({protocol:'responses'}));
  assert.equal(requests.length,3);
  host.reset();await assert.rejects(host.run(list()),/先在模型设置/);
});
test('selection is atomic, bounded and validated before opening the vault',async()=>{
  let unsealed=false;
  const host=createModelHost({resolveSaved(){unsealed=true;},fetcher:()=>assert.fail()});
  for (const bad of [{protocol:'file'},{baseURL:'http://provider.example/'},{apiKey:'extra'}])
    assert.throws(()=>host.select('connect',[route,{...route,...bad}]));
  assert.throws(()=>host.select('list',[route,route]));
  assert.throws(()=>host.select('connect',[route,,route]));
  assert.throws(()=>host.select('connect',Array(9).fill(route)));
  const ordinary=createModelHost({fetcher:()=>assert.fail()});
  ordinary.select('connect',Array.from({length:8},(_,i)=>({...route,baseURL:route.baseURL+'/'+i})));
  const saved=completion(chat);delete saved.apiKey;
  await assert.rejects(host.run({...saved,savedCredential:{}}),/先在模型设置/);
  assert.equal(unsealed,false);
  for(let i=0;i<32;i++)host.select('list',[{...route,baseURL:route.baseURL+'/'+i}]);
  assert.throws(()=>host.select('connect',[route]));
});
test('cancel during key lookup and timed-out transport never return content',async()=>{
  let calls=0,finish;
  const hold=createModelHost({resolveSaved:()=>new Promise(r=>finish=r),fetcher:async()=>{calls++;return answer();}});
  hold.select('list',[route]);
  const saved=list();delete saved.apiKey;
  const p=hold.run({...saved,savedCredential:{}});hold.cancel('fixture-list');
  await assert.rejects(p,/已取消/);finish('fixture');await new Promise(r=>setImmediate(r));assert.equal(calls,0);
  const deadline=createModelHost({timeout:10,fetcher:(_url,init)=>new Promise((_,reject)=>{
    init.signal.addEventListener('abort',()=>reject(Error('fixture stopped')),{once:true});
  })});
  deadline.select('list',[route]);
  await assert.rejects(deadline.run(list()),/超时/);
});
test('bound and parse successful replies, strip non-OK bodies',async()=>{
  let mode=0;
  const host=createModelHost({fetcher:async()=>{
    if(mode===0)return new Response('private error body',{status:429});
    if(mode===1)return new Response('not JSON');
    if(mode===2)return new Response('a'.repeat(256*1024+1)); return answer();
  }});
  host.select('connect',[route]);
  assert.deepEqual(await host.run(list()),{status:429,text:''});
  mode=1;await assert.rejects(host.run(list()),/数据无效/);
  mode=2;await assert.rejects(host.run(completion(chat)),/数据无效/);
  mode=3;assert.equal(JSON.parse((await host.run(list())).text).data[0].id,'fixture-1');
});

test('error replies only expose validated integer usage fields',async()=>{
  const usage={prompt_tokens:2,completion_tokens:1,secret:'private'};
  const host=createModelHost({fetcher:async()=>Response.json({error:'private',usage},{status:400})});
  host.select('connect',[route]);
  assert.deepEqual(await host.run(completion(chat)),{status:400,text:'{"usage":{"prompt_tokens":2,"completion_tokens":1}}'});
  usage.prompt_tokens_details={cached_tokens:1,cache_write_tokens:1,other:'private'};
  assert.deepEqual(JSON.parse((await host.run(completion(chat))).text),
    {usage:{prompt_tokens:2,completion_tokens:1,prompt_tokens_details:{cached_tokens:1,cache_write_tokens:1}}});
  usage.prompt_tokens=-1;
  assert.deepEqual(await host.run(completion(chat)),{status:400,text:''});
});
