import {test} from "node:test";
import assert from "node:assert/strict";
import {parsePolicy,resolve, classify, type Policy} from "../src/app/model-policy.ts";
import {cost,ledger,reserve,settle,totals,type Entry} from "../src/app/model-meter.ts";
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
