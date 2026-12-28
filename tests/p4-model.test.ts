import test from "node:test";
import assert from "node:assert/strict";
import { completionPort } from "../src/adapters/chat-completion.ts";
import { diary,meanings,modelJson,voice } from "../src/model/language.ts";
import { flashSettings,mockSettings,readModelConfig,requestFor,settingsFor } from "../src/model/tasks.ts";
import { chat,noNetwork } from "./fixtures/model-wire.ts";

test("只处理本人原句中的语义，拒绝嵌套重复键、控制指令和超过深度的 JSON",()=>{
  const sentence="今晚坐一会儿吗？",hear=(raw:string)=>meanings(modelJson(raw),sentence);
  assert.deepEqual(hear('{"items":[{"kind":"ask","quote":"坐一会儿吗"}]}'),[{kind:"ask",quote:"坐一会儿吗"}]);
  assert.deepEqual(hear('{"items":[]}'),[]);
  for(const raw of ['{"items":[],"op":"tell"}','{"items":[],"__proto__":{}}',
    '{"items":[{"kind":"spend","quote":"今晚"}]}','{"items":[{"kind":"ask","quote":"明天"}]}',
    '{"items":[],"it\\u0065ms":[]}','{"items":[{"kind":"ask","kind":"ask","quote":"今晚"}]}',
    "非 JSON 前缀 {}","[".repeat(25)+"0"+"]".repeat(25)])
    assert.throws(()=>hear(raw));
  assert.deepEqual(modelJson(JSON.stringify({text:'"quoted": { "x":2 }'})),{text:'"quoted": { "x":2 }'});
});
test("对白和摘要只能引用本次提供的证据",()=>{
  const spoken={text:"停在第十页",refs:["r"]};
  const page={diary:"晚自习",refs:["r"],summaries:[spoken]};
  assert.deepEqual(voice(spoken,["r"]),spoken);
  assert.deepEqual(diary(page,["r"]),page);
  assert.throws(()=>voice(spoken,["s"]));
  assert.throws(()=>voice({...spoken,refs:["r","r"]},["r"]));
  for(const refs of [[],["s"]])assert.throws(()=>diary({...page,summaries:[{...spoken,refs}]},["r"]));
});

const compatible={...mockSettings,provider:"compatible" as const,baseURL:"http://localhost:3001/v1//chat/completions/",model:"reader"};
const config=readModelConfig({defaults:flashSettings,tasks:{express:compatible,daily:{maxOutput:128}}});
const express=requestFor(config,{task:"express",data:{input:"还好吗？"}});
test("按任务绑定服务及凭证来源，官方和自建端的 JSON 要求分开",async()=>{
  const origins:string[]=[];
  const adapter=completionPort(origin=>{origins.push(origin);return "fixture-key";},async(url,init)=>{
    const official=String(url).startsWith("https:");
    const body=JSON.parse(String(init?.body));
    assert.equal(init?.redirect,"error");
    assert.equal(new Headers(init!.headers).get("authorization"),"Bearer fixture-key");
    assert.doesNotMatch(String(init!.body),/fixture-key/);
    assert.equal(String(url),official?"https://api.deepseek.com/chat/completions":"http://localhost:3001/v1/chat/completions");
    assert.equal(body.model,official?"deepseek-flash":"reader");
    assert.deepEqual(body.response_format,official?{type:"json_object"}:undefined);
    assert.deepEqual(body.thinking,official?{type:"disabled"}:undefined);
    assert.equal(body.max_tokens,official?128:compatible.maxOutput);
    return Response.json(chat('{"refs":[]}',{prompt_tokens:11,completion_tokens:3}));
  });
  for(const req of [express,requestFor(config,{task:"daily",data:{}})]){
    assert.deepEqual((await adapter.respond(req)).usage,{input:11,output:3});
    assert.doesNotMatch(JSON.stringify(req),/fixture-key/);
  }
  assert.deepEqual(origins,["http://localhost:3001","https://api.deepseek.com"]);
});
test("模型伪装、密钥缺失、预算超限都在联网前拒绝",async()=>{
  for(const baseURL of [flashSettings.baseURL,flashSettings.baseURL+".","https://user:pass@example.test","http://example.test"])
    assert.throws(()=>settingsFor({defaults:{...compatible,baseURL}},"express"));
  assert.throws(()=>settingsFor({defaults:{...flashSettings,model:"deepseek-v4-flash"}},"daily"));
  assert.throws(()=>requestFor(config,{task:"express",data:{input:"中".repeat(4096)}}),/上下文预算/);
  const port=completionPort(()=>undefined,noNetwork);
  await assert.rejects(port.respond(requestFor(config,{task:"daily",data:{}})),/凭证/);
  await assert.rejects(port.respond({...express,settings:mockSettings}),/离线/);
});
test("拒答、超长或半截回答不会部分交付，读流总能释放",async()=>{
  const bad=[chat(" "),chat("半句",undefined,"length"),chat("超".repeat(17000)),
    {choices:[{finish_reason:"stop",message:{content:"有内容",refusal:"拒绝"}}]}];
  for(const res of [...bad.map(x=>Response.json(x)),new Response("a".repeat(160000))]){
    const adapter=completionPort(()=>undefined,async()=>res);
    await assert.rejects(adapter.respond(express),/响应无效/);
    assert.equal(res.body?.locked,false);
  }
  const privateError=completionPort(()=>undefined,async()=>new Response("private",{status:429}));
  await assert.rejects(privateError.respond(express),{message:"模型 HTTP 429"});
});
test("超时只撤销这一笔传输，不能污染会话的取消开关",async()=>{
  const parent=new AbortController(),sent:AbortSignal[]=[];
  const port=completionPort(()=>undefined,async(_url,init)=>new Promise<Response>((resolve,reject)=>{
    const signal=init!.signal!;
    sent.push(signal);
    const watchdog=setTimeout(()=>resolve(Response.json(chat("超时后"))),2000);
    signal.addEventListener("abort",()=>{clearTimeout(watchdog);reject(signal.reason);},{once:true});
  }));
  await assert.rejects(port.respond({...express,signal:parent.signal,settings:{...compatible,timeoutMs:15}}),/超时/);
  assert.equal(sent.length,1);
  assert.equal(sent[0]!.aborted,true);
  assert.equal(parent.signal.aborted,false);
});
