'use strict';
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {prepare,createModelHost}=require("../host-model.cjs");
const hearing=require("../host-voice-hearing.cjs");
const review=require("../host-voice-review.cjs");

const service={baseURL:"https://provider.example/v1",protocol:"chat"};
const official={baseURL:"https://api.openai.com/v1",protocol:"responses"};
const user=content=>({role:"user",content});
const role={role:"system",content:"角色"},assistant={role:"assistant",content:"原样回复"};
const chat={model:"fixture-1",messages:[role,user("p")],stream:false,max_tokens:128};
const list=(options={})=>({id:"list",operation:"models",...service,apiKey:"",...options});
const send=(body=chat,route={})=>list({operation:"completion",id:"turn",body:JSON.stringify(body),...route});
const roundTrip=(body,target=official)=>{
  const spec=prepare(send(body,target));
  assert.deepEqual(JSON.parse(spec.init.body),body);
  return spec;
};
const reject=(body,target=official)=>assert.throws(()=>prepare(send(body,target)));
const response={model:"m",instructions:"s",input:"p",store:false,max_output_tokens:2048};
const anthropic={model:"m",system:"s",messages:[user("p")],max_tokens:128};
const ok=()=>Response.json({data:[{id:"fixture-1"}]});

for(const [protocol,suffix,body] of [
  ["chat","chat/completions",chat],
  ["responses","responses",{...response,reasoning:{effort:"low"}}],
  ["anthropic","messages",{...anthropic,thinking:{type:"adaptive"},output_config:{effort:"high"}}]
]){
  test(protocol+": host derives the exact endpoint and preserves at most 100 text exchanges",()=>{
    const route={protocol},endpoint=service.baseURL+"/"+suffix;
    const spec=roundTrip(body,{...route,apiKey:"fixture-key",baseURL:protocol==="chat"?endpoint:service.baseURL});
    assert.equal(spec.url,endpoint);
    assert.deepEqual([spec.init.redirect,spec.init.credentials,spec.init.method],["error","omit","POST"]);
    if(protocol==="chat")assert.deepEqual(spec.init.headers,{"Content-Type":"application/json",Authorization:"Bearer fixture-key"});
    const prompt=user("前一轮原话𠮷"),history=Array.from({length:100},()=>[prompt,assistant]).flat();
    const withRows=rows=>protocol==="responses"?{...body,input:rows}:
      {...body,messages:protocol==="chat"?[role,...rows]:rows};
    roundTrip(withRows([...history,user("current")]),route);
    for(const tail of [[assistant],[role,prompt],[{...prompt,tool_calls:[]}],
      [user([{type:"image_url"}])],Array(202).fill(prompt)])reject(withRows([prompt,...tail]),route);
    for(const fields of [{tools:[]},{model:"a".repeat(193)}])reject({...body,...fields},route);
  });
}

test("catalogue pagination is data, never a renderer-selected HTTP method or header",()=>{
  const {init,url}=prepare(list({protocol:"anthropic",baseURL:"http://127.0.0.1:3313",afterId:"fixture-2"}));
  assert.equal(url,"http://127.0.0.1:3313/v1/models?limit=100&after_id=fixture-2");
  assert.deepEqual(init.headers,{"anthropic-version":"2023-06-01"});assert.equal(init.method,"GET");
  for(const override of [{baseURL:"http://provider.example/v1"},{baseURL:service.baseURL+"?x=1"},
    {apiKey:"space not allowed"},{headers:{Accept:"text/plain"}},{body:"{}"},{method:"POST"}])
    assert.throws(()=>prepare(list(override)));
  for(const fields of [{messages:[]},{stream:true},{max_tokens:32769},{max_completion_tokens:1},
    {messages:[{...role,content:"界".repeat(100000)},user("last")]}])
    reject({...chat,...fields},service);
});

const marked=text=>[{type:"input_text",text,prompt_cache_breakpoint:{mode:"explicit"}}];
const developer={role:"developer",content:marked("角色")};
const cached=(model,input)=>({model,input,store:false,max_output_tokens:2048,prompt_cache_options:{mode:"explicit"}});
const hearingInput={original:"你慢慢说。",associations:{memories:[{key:"k1"}],recent:[{input:null,say:"能听我说几句吗？"}]},topics:{s1:"q"}};
const reviewInput={evidence:[{ref:"m-23"}],goalMenu:[{key:"read"}],
  voiceReview:{period:"week",today:[{id:"t-4"}],earlier:[{id:"k1"}],quoteChoices:["t-4","p1","other"],
    previous:{id:"p1"},changes:[{id:"p0"}],activities:{rest:"小憩"}}};

for(const [model,format,data] of [["gpt-6-luna",hearing,hearingInput],["gpt-6.1-terra",hearing,hearingInput],
  ["gpt-6.2-sol",review,reviewInput],["gpt-6.3-astra",review,reviewInput]]){
  test(model+": only the exact grammar for this speaker, evidence and turn crosses the wire",()=>{
    const input=JSON.stringify(data),text=format(input),body={...response,input,text,model};
    const next=format===hearing?input.replace("k1","k2"):input.replace("m-23","m-24");
    const other=format===hearing?"gpt-6.3-astra":"gpt-6.1-terra";
    roundTrip(body);roundTrip({...body,input:next,text:format(next)});
    reject(body,{protocol:"responses"});
    for(const change of [{model:other},{model:"unknown"},{input:next},{text:format(next)},{text:{...text,extra:1}},
      {text:{format:{type:"json_schema",strict:true}}},{input:[user(input)]},{input:"{}"},{store:true},{tools:[]}])
      reject({...body,...change});
    if(format===hearing){
      const altered=structuredClone(text);
      altered.format.schema.properties.association.properties.signals.items.properties.kind.enum.push("grant");
      reject({...body,text:altered});
      const listening=JSON.stringify({...data,listeningNow:true});
      roundTrip({...body,input:listening,text:hearing(listening)});
      reject({...body,input:listening});reject({...body,text:hearing(listening)});
    }else{
      const fields=text.format.schema.properties,keep=fields.review.properties.keep.items.properties;
      assert.deepEqual(fields.refs.items.enum,["m-23"]);
      assert.deepEqual(keep.from.items.enum,["t-4","k1","p0","p1"]);
      assert.deepEqual(keep.quoteFrom.anyOf[1].enum,["t-4"]);
      reject({...body,input:input.replace("p0","p2")});
    }
    const update={type:"configuration_update",text},current=user(input);
    const request=cached(model,[developer,update,current]);
    if(model==="gpt-6-luna"){reject(request);return;}
    roundTrip(request);reject(request,{protocol:"responses"});
    // Cache authority stops before the day's prompt. No stale format, second
    // format, remote token or configuration field may be smuggled through.
    for(const rows of [[developer,update,user(next)],[developer,update,{...current,role:"assistant"}],
      [developer,current,update,current],[developer,update,update,current],[developer,update,current,current],
      [update,current],[developer,update],[developer,{...update,tools:[]},current],
      [developer,{...update,reasoning:{effort:"high"}},current],[developer,{...update,text:{format:{type:"text"}}},current],
      [developer,update,{...current,unknown:1}]])reject(cached(model,rows));
    for(const fields of [{text},{store:true},{model:other},{model:"gpt-6-luna"},{tools:[]},{previous_response_id:"foo"}])
      reject({...request,...fields});
    if(format===hearing)reject(cached(model,[developer,current]));
  });
}

test("dialogue caching permits two marked user turns but never an assistant mark, image or remote store",()=>{
  const history=user(marked("原话")),current=user("现在");
  const base={...cached("gpt-6.2-sol",[developer,history,assistant,current]),reasoning:{effort:"medium"}};
  roundTrip(base);roundTrip({...base,input:[developer,history,assistant,history,assistant,current]});
  reject(base,{...official,baseURL:"https://relay.example/v1"});
  for(const change of [{store:true},{model:"other"},{instructions:"a"},{tools:[]},{prompt_cache_options:{mode:"explicit",ttl:"12h"}}])
    reject({...base,...change});
  for(const bad of [[developer,current],[history],[history,history,history,current],
    [history,{...assistant,content:marked("a")},current],[user([{...marked("a")[0],type:"input_image"}]),current],
    [user([{...marked("a")[0],extra:"b"}]),current]])reject({...base,input:[developer,...bad]});
});

test("a list click cannot send a completion; connect upgrades only the selected normalized route until reset",async()=>{
  const traffic=[];
  const host=createModelHost({async fetcher(url,init){traffic.push([url,init.method]);return ok();}});
  const blocked=packet=>assert.rejects(host.run(packet),/先在模型设置/);
  await blocked(list());host.select("list",[service]);await host.run(list());
  await blocked(send());await blocked(list({baseURL:"https://provider.example/v2"}));
  await blocked(list({protocol:"responses"}));
  host.select("connect",[{...service,baseURL:service.baseURL+"/chat/completions"},{...service,protocol:"responses"}]);
  host.select("list",[service]);await host.run(send());await host.run(list({protocol:"responses"}));
  host.reset();await blocked(list());await blocked(send());
  assert.deepEqual(traffic,[["/models","GET"],["/chat/completions","POST"],["/models","GET"]]
    .map(([path,method])=>[service.baseURL+path,method]));
});

test("selection is atomic and bounded before any stored key lookup",async()=>{
  const attempts=[];
  const host=createModelHost({resolveSaved:()=>attempts.push("read"),fetcher:()=>attempts.push("send")});
  const route=id=>({...service,baseURL:service.baseURL+"/"+id});
  for(const bad of [{protocol:"file"},{baseURL:"http://provider.example/"},{apiKey:"extra"}])
    assert.throws(()=>host.select("connect",[service,{...service,...bad}]));
  assert.throws(()=>host.select("list",[service,service]));
  assert.throws(()=>host.select("connect",[service,,service]));
  assert.throws(()=>host.select("connect",Array(9).fill(service)));
  const {apiKey,...packet}=send();
  await assert.rejects(host.run({...packet,savedCredential:{}}),/先在模型设置/);
  host.select("connect",Array.from({length:8},(_,i)=>route(i)));
  for(let i=8;i<32;i++)host.select("list",[route(i)]);
  assert.throws(()=>host.select("connect",[service]));
  assert.deepEqual(attempts,[]);
});

test("cancel during lookup releases the request ID and discards late results; transport also has a deadline",async()=>{
  const wait=Promise.withResolvers(),calls=[];
  const host=createModelHost({resolveSaved:()=>wait.promise,async fetcher(url){calls.push(url);return ok();}});
  host.select("list",[service]);
  const {apiKey,...packet}=list();
  const first=host.run({...packet,savedCredential:{}});
  await assert.rejects(host.run(list()),/编号重复/);
  host.cancel(packet.id);
  await assert.rejects(first,/已取消/);
  wait.resolve("fixture");await new Promise(r=>setImmediate(r));
  assert.equal(calls.length,0);await host.run(list());assert.equal(calls.length,1);
  const deadline=createModelHost({timeout:10,fetcher:(_,init)=>new Promise((_,reject)=>{
    init.signal.addEventListener("abort",()=>reject(Error("stopped")),{once:true});
  })});
  deadline.select("list",[service]);await assert.rejects(deadline.run(list()),/超时/);
});

test("reply bounds and UTF-8 checks apply before forwarding, and bad replies do not poison retries",async()=>{
  const queue=[new Response("private",{status:429}),new Response("not JSON"),
    new Response(Buffer.from([34,255,34])),new Response("a".repeat(256*1024+1)),ok()];
  const host=createModelHost({fetcher:async()=>queue.shift()});
  host.select("connect",[service]);
  assert.deepEqual(await host.run(list()),{status:429,text:""});
  for(const packet of [list(),list(),send()])await assert.rejects(host.run(packet),/数据无效/);
  assert.deepEqual(JSON.parse((await host.run(list())).text),{data:[{id:"fixture-1"}]});
});

test("non-OK exposes only valid integer usage; nullable cache meters do not erase real usage",async()=>{
  const counters={prompt_tokens:2,completion_tokens:1};
  const details={cached_tokens:1,cache_write_tokens:1};
  const other={input_tokens:9,output_tokens:4};
  for(const [raw,expected] of [
    [{...counters,secret:"private"},counters],
    [{...counters,prompt_tokens_details:{...details,other:"private"}},{...counters,prompt_tokens_details:details}],
    [{...counters,prompt_tokens:-1},null],
    [{...other,cache_read_input_tokens:null,cache_creation_input_tokens:null},other],
    [{...other,cache_read_input_tokens:null,cache_creation_input_tokens:2},{...other,cache_creation_input_tokens:2}],
    [{...other,cache_read_input_tokens:"0"},null]
  ]){
    const host=createModelHost({fetcher:async()=>Response.json({error:"private",usage:raw},{status:400})});
    host.select("connect",[service]);
    const result=await host.run(send());
    assert.equal(result.status,400);
    assert.deepEqual(result.text?JSON.parse(result.text):null,expected?{usage:expected}:null);
  }
});
