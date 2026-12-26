import {test,type TestContext} from "node:test";
import assert from "node:assert/strict";
import {parsePolicy,resolve, classify, type Policy} from "../src/app/model-policy.ts";
import {cost,inputSamples,ledger,meter,reconcile,reserve,sampleRoutes,settle,totals,type Entry} from "../src/app/model-meter.ts";
import {reportedUsage,providerPayload,providerPresets} from "../src/adapters/provider-api.ts";
import {portraitGuide} from "../src/interaction/school-portrait.ts";
import {circleGuide} from "../src/interaction/school-hearing.ts";
import {pairReply} from "../src/app/model-pair.ts";
import {mockSettings,type TaskRequest} from "../src/model/tasks.ts";

test("三级逐字段覆盖、旧入口和个人恢复，不给导演套人物",()=>{
  const p:Policy={version:1,rules:{all:{enabled:true,effort:"low",model:"base"},social:{model:"group"},
    "social:chinatsu":{output:160,model:"individual"},"social:rina":{enabled:false}}};
  assert.equal(resolve(p,"social","chinatsu").value.model,"individual");
  assert.equal(resolve(p,"social","chinatsu").sources.effort,"全局");
  delete p.rules["social:chinatsu"]!.model;
  assert.equal(resolve(p,"social","chinatsu").value.model,"group");
  assert.equal(resolve(p,"social","chinatsu").value.output,160);
  assert.equal(resolve(p,"social","rina").value.enabled,false);
  assert.equal(resolve(p,"social","lead").value.enabled,true);
  assert.equal(resolve(p,"daily","shiori",{model:"old"}).value.model,"old");
  assert.equal(resolve(p,"director","rina").value.model,"base");
  assert.deepEqual(parsePolicy(JSON.stringify(p)),p);
  for(const rules of [{"story:lead":{}},{all:{key:"no"}},{all:{model:"bad id"}},{daily:{input:2}},
    {all:{prompt:"不该外发的 fixture-secret"}},{all:{prompt:"aa@example.com"}},{ghost:{}},{daily:{slot:"verify"}},{growth:{end:10,start:12}}]){
    assert.throws(()=>parsePolicy(JSON.stringify({version:1,rules}),["fixture-secret"]));
  }
});
const attempt={day:"2026-12-07",actor:"rina",kind:"social" as const,probe:false,merged:true,bytes:2000,output:600,astra:false,rule:{prices:"8 .4 10 40"}};
const u={input:100,output:10,cacheRead:30,cacheWrite:20};
test("输入试算只读同连接同线路的可比回执，不还原旧账、不混任务或人物",()=>{
  const route=sampleRoutes(),provider={protocol:"chat",baseURL:"https://private.invalid/custom"} as const;
  const group=route(provider,"private-model");
  assert.equal(route(provider,"private-model"),group);
  for(const other of [route(provider,"other"),route({...provider,protocol:"responses"},"private-model"),
    route({...provider,baseURL:"https://other.invalid"},"private-model"),route(provider,"private-model","express"),
    sampleRoutes()(provider,"private-model")])assert.notEqual(group,other);
  const rows:Entry[]=[],p:Policy={version:1,rules:{}};
  const create=()=>reserve(rows,p,{...attempt,sampleGroup:group,rule:{input:8064}});
  settle(reserve(rows,p,attempt),u,null); // v1 without a route
  assert.deepEqual(inputSamples(rows),[]);
  for(const input of [500,20000])settle(create(),{...u,input},null);
  const first=rows[1]!;
  for(const change of [{kind:"daily" as const},{actor:"lead"},{merged:false},{probe:true},{status:"pending" as const},
    {status:"missing" as const},{usage:{input:0,output:2}},{bytes:0}])rows.push({...first,...change});
  const pending=create();
  assert.equal(inputSamples(rows)[0]!.rate,null);
  settle(create(),{...u,input:400},null);
  const estimate=inputSamples(rows)[0]!;
  assert.equal(estimate.n,3);assert.equal(estimate.rate,.25);assert.equal(estimate.last.inputLimit,8064);
  assert.equal(pending.status,"pending");assert.equal(totals(rows).cost,null);
  assert.doesNotMatch(JSON.stringify(rows),/private/);
  for(let i=0;i<21;i++)settle(create(),{...u,input:i<11?400:800},null);
  assert.equal(inputSamples(rows)[0]!.n,20);assert.equal(inputSamples(rows)[0]!.rate,(.2+.4)/2);
  settle(reserve(rows,p,{...attempt,sampleGroup:route(provider,"other")}),u,null);
  assert.equal(inputSamples(rows)[0]!.rate,null);
});
function localLedger(t:TestContext){
  let saved:string|null=null;
  const storage={getItem:()=>saved,setItem:(_key:string,value:string)=>{saved=value;}};
  for(const [name,value] of Object.entries({localStorage:storage,window:{localStorage:storage}})){
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else Reflect.deleteProperty(globalThis,name);});
  }
  return storage;
}
test("未知旧账只按确认的历史单价补算，未决记录可按账单核对且不可重复销账",async t=>{
  const storage=localLedger(t),rows:Entry[]=[];
  const uncapped:Policy={version:1,rules:{}},limited:Policy={version:1,rules:{all:{cap:.06}}};
  const old=reserve(rows,uncapped,{...attempt,rule:{}});
  settle(old,u,null);
  delete old.bytes; // Existing v1 rows have no request size.
  const pending=reserve(rows,uncapped,attempt);
  storage.setItem("shoujo.model.ledger.v1",JSON.stringify({version:1,rows}));
  assert.throws(()=>reserve(ledger(),limited,attempt),/1 笔费用未知/);
  await assert.rejects(reconcile(old.id,{prices:"1e-320 0 0 0",confirmZero:true}),/单价/);
  const fixed=await reconcile(old.id,{prices:"8 .4 10 40"});
  assert.equal(fixed.cost,.001012);
  assert.equal(fixed.reconciled,"rates");
  assert.deepEqual(fixed.usage,u);
  assert.throws(()=>reserve(ledger(),limited,attempt),/预算不足.*预留/);
  await assert.rejects(reconcile(pending.id,{prices:"8 .4 10 40"}),/回执/);
  for(const amount of ["","-1","0x10","0"])await assert.rejects(reconcile(pending.id,{amount}),/金额|确认/);
  for(const amount of ["1e999","1e-999"])await assert.rejects(reconcile(pending.id,{amount,confirmZero:true}),/金额/);
  assert.deepEqual(ledger()[1],pending);
  const result=await Promise.allSettled([0,1].map(()=>reconcile(pending.id,{amount:"0",confirmZero:true})));
  assert.equal(result.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(ledger()[1]!.reserved,pending.reserved);
  assert.equal(ledger()[1]!.reconciled,"bill");
  assert.equal(totals(ledger()).cost,.001012);
  assert.doesNotThrow(()=>reserve(ledger(),limited,attempt));
});
test("预留期间取消不记账，已提交的请求不可提前解锁，断线后保留风险额",{timeout:5000},async t=>{
  const storage=localLedger(t),limited:Policy={version:1,rules:{all:{cap:.06}}};
  const early=new AbortController(),write=storage.setItem;
  storage.setItem=(key,value)=>{write(key,value);early.abort();};
  await assert.rejects(meter(limited,attempt,early.signal,()=>assert.fail("不应发出")),/abort/i);
  assert.deepEqual(ledger(),[]);
  storage.setItem=write;
  let start!:()=>void,interrupt!:()=>void;
  const entered=new Promise<void>(resolve=>{start=resolve;});
  const call=meter(limited,attempt,undefined,async()=>{
    start();await new Promise<void>(resolve=>{interrupt=resolve;});
    throw Error("断线");
  });
  await entered;
  const {id}=ledger()[0]!;
  assert.ok(Number.isSafeInteger(ledger()[0]!.submittedAtMs));
  await assert.rejects(reconcile(id,{amount:"0",confirmZero:true}),/进行/);
  await assert.rejects(meter(limited,attempt,undefined,()=>assert.fail("同一额度不能重复占用")),/预算不足/);
  interrupt();
  await assert.rejects(call,/断线/);
  assert.throws(()=>reserve(ledger(),limited,attempt),/预算不足/);
  await reconcile(id,{amount:"2e-3"});
  await meter(limited,attempt,undefined,async()=>({text:"ok",usage:u}));
  assert.deepEqual(ledger().map(r=>r.cost),[.002,.001012]);
});
test("整批先占额，跨日和重载不清空；重复结算、合并不双收；未知用量不抹为零",()=>{
  let rows:Entry[]=[];
  const p:Policy={version:1,rules:{all:{cap:.06},growth:{times:1}}};
  const row=reserve(rows,p,attempt);
  assert.equal(row.reserved,.05424);
  rows=ledger({getItem:()=>JSON.stringify({version:1,rows})});
  assert.throws(()=>reserve(rows,p,{...attempt,day:"2026-12-08",actor:"lead"}),/预算/);
  settle(rows[0]!,u,[8,.4,10,40]);
  settle(rows[0]!,{input:0,output:0},[8,.4,10,40]);
  assert.deepEqual(totals(rows),{calls:1,days:1,input:100,output:10,tokens:110,read:30,write:20,hit:.3,cost:.001012,pending:0,missing:0});
  assert.throws(()=>reserve(rows,p,attempt),/次数/);
  assert.throws(()=>reserve(rows,p,{...attempt,rule:{}}),/单价/);
  const next=reserve(rows,p,{...attempt,day:"2026-12-08"});
  settle(next,undefined,null);
  assert.equal(totals(rows).cost,null);assert.equal(totals(rows).tokens,null);
  assert.equal(totals(rows).missing,1);
  assert.throws(()=>reserve(rows,p,{...attempt,actor:"shiori"}),/预算/);
  assert.equal(cost({input:20,output:2},[8,.4,10,40]),null);
  assert.equal(cost({input:20,output:2},[8,8,8,40]),.00024);
});
test("三协议缓存归一化，不把写入当命中；上限不被档位抬高",()=>{
  assert.deepEqual(reportedUsage("anthropic",{input_tokens:50,cache_read_input_tokens:30,cache_creation_input_tokens:20,output_tokens:10}),u);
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
