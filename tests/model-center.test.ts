import {test} from "node:test";
import assert from "node:assert/strict";
import {parsePolicy,resolve, classify, type Policy} from "../src/app/model-policy.ts";
import {meter,totals} from "../src/app/model-meter.ts";
import {reportedUsage,providerPayload,providerPresets} from "../src/adapters/provider-api.ts";
import {portraitGuide} from "../src/interaction/school-portrait.ts";
import {circleGuide} from "../src/interaction/school-hearing.ts";
import {pairReply} from "../src/app/model-pair.ts";
import {mockSettings,type TaskRequest} from "../src/model/tasks.ts";

const u={input:100,output:10,cacheRead:30,cacheWrite:20};
test("正式设置只有七项开关，人物不另有路由；任意开关不覆盖已经指定的型号",()=>{
  const p:Policy={version:2,rules:{social:{enabled:false},oracle:{enabled:false}}};
  for(const actor of ["lead","chinatsu","rina","shiori"]){
    assert.equal(resolve(p,"social",actor).value.enabled,false);
    assert.equal(resolve(p,"growth",actor).value.enabled,true);
    assert.equal(resolve(p,"growth",actor,{model:"slow"}).value.model,"slow");
  }
  for(const op of ["plan","verify"] as const)assert.equal(resolve(p,op).value.enabled,false);
  assert.deepEqual(parsePolicy(JSON.stringify(p)),p);
  for(const rules of [{"social:lead":{}},{all:{enabled:false}},{growth:{model:"override"}},{express:{input:1}},
    {daily:{prices:"1 2 3 4"}},{daily:{times:1}},{daily:{cap:6}},{daily:{slot:"verify"}},{daily:{key:"not-here"}}])
    assert.throws(()=>parsePolicy(JSON.stringify({version:2,rules})));
  for(const prompt of ["不该外发的 fixture-secret","aa@example.com"])
    assert.throws(()=>parsePolicy(JSON.stringify({version:1,rules:{all:{prompt}}}),["fixture-secret"]));
});

test("每个实际回包只加一次输入与输出，缺报不猜；旧预留、损坏计数和并发均不阻止请求",async t=>{
  const saved=new Map([["shoujo.model.ledger.v1",'{"version":1,"rows":[{"status":"pending"}]}']]);
  const storage={getItem:(k:string)=>saved.get(k)??null,setItem:(k:string,v:string)=>saved.set(k,v)};
  for(const [name,value] of Object.entries({localStorage:storage,window:{localStorage:storage}})){
    const before=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(before)Object.defineProperty(globalThis,name,before);else Reflect.deleteProperty(globalThis,name);});
  }
  const once=()=>meter(async record=>{record(u);return {text:"merged",usage:u};});
  await Promise.all([once(),once(),meter(async()=>({text:"missing"}))]);
  assert.deepEqual(totals(),{input:200,output:20});
  await assert.rejects(meter(async record=>{record(u);throw Error("invalid reply");}),/invalid reply/);
  await assert.rejects(meter(async()=>{throw Error("no usage");}),/no usage/);
  assert.deepEqual(totals(),{input:300,output:30});
  assert.equal(saved.size,2);
  assert.deepEqual(JSON.parse(saved.get("shoujo.model.tokens.v1")!),totals());
  saved.set("shoujo.model.tokens.v1","damaged");
  assert.equal((await once()).text,"merged");
  assert.throws(()=>totals());
  assert.equal(saved.get("shoujo.model.tokens.v1"),"damaged");
});
test("三协议缓存归一化，不把写入当命中；上限不被档位抬高",()=>{
  assert.deepEqual(reportedUsage("anthropic",{input_tokens:50,cache_read_input_tokens:30,cache_creation_input_tokens:20,output_tokens:10}),u);
  assert.deepEqual(reportedUsage("anthropic",{input_tokens:50,cache_read_input_tokens:null,cache_creation_input_tokens:20,output_tokens:10}),
    {input:70,output:10,cacheWrite:20});
  assert.deepEqual(reportedUsage("anthropic",{input_tokens:50,cache_read_input_tokens:0,cache_creation_input_tokens:null,output_tokens:10}),
    {input:50,output:10,cacheRead:0});
  assert.deepEqual(reportedUsage("chat",{prompt_tokens:100,completion_tokens:10,prompt_tokens_details:{cached_tokens:30}}),
    {input:100,output:10,cacheRead:30});
  assert.deepEqual(reportedUsage("responses",{input_tokens:100,output_tokens:10,input_tokens_details:{cached_tokens:30,cache_write_tokens:20}}),u);
  assert.deepEqual(reportedUsage("responses",{input_tokens:100,output_tokens:10,input_tokens_details:{cached_tokens:90,cache_write_tokens:20}}),
    {input:100,output:10});
  const wire=providerPayload({...providerPresets.openai,effort:"high",outputLimit:500,explicitCache:false},"gpt-6.3-astra","test","{}",2048,[],true);
  assert.equal(wire.outputTokens,500);
  assert.ok(!("prompt_cache_options" in wire.body));
});
test("同人合并、异配置拆开；关修订和听后判断剔除输入指令，也拒收越权输出",async()=>{
  const r:TaskRequest={task:"express",actor:"rina",pairSelf:"本人",social:true,data:{pair:{}},settings:mockSettings,
    system:portraitGuide+"\n"+circleGuide+"\n\n本人",prompt:JSON.stringify({practice:[],revisions:[{slot:"habit"}],classmates:[]})};
  assert.equal(classify(r),"social");
  const calls:{kind:string;system:string;prompt:string;merged:boolean}[]=[];
  async function send(kind:"main"|"growth",system:string,prompt:string,merged:boolean){
    calls.push({kind,system,prompt,merged});
    return {text:JSON.stringify(kind==="main"?{mind:"独白",edit:"main",take:{idea:"判断"},relay:{},say:"转告"}:{edit:"split"})};
  }
  const base={enabled:true,model:"same",merge:true};
  await pairReply(r,base,base,send);
  assert.equal(calls.length,1);assert.equal(calls[0]?.merged,true);
  const split=await pairReply(r,base,{...base,model:"other"},send);
  assert.equal(calls[1]?.merged,false);assert.equal(calls[2]?.kind,"growth");
  assert.doesNotMatch(calls[2]!.prompt,/独白/);
  assert.equal(JSON.parse(split.text).edit,"split");
  const off=await pairReply(r,{...base,relay:false,observe:false},{...base,enabled:false},send);
  assert.equal(calls.length,4);
  assert.doesNotMatch(calls[3]!.system+calls[3]!.prompt,/edit|revisions|practice|relay:|take:/);
  const v=JSON.parse(off.text);
  assert.ok(!v.take&&!v.edit&&!v.say&&!v.relay);
});
