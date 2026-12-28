import assert from "node:assert/strict";
import test from "node:test";
import { providerPayload,providerPresets } from "../../src/adapters/provider-api.ts";
import { replay } from "../../tools/mind-replay.ts";

const model="gpt-6.2-sol", name="关门-lead-voice";
const incoming={system:"按本人经历作答。",prompt:"谁跟你去的？",settings:{maxOutput:3072}};
const body=providerPayload({...providerPresets.openai,effort:"medium"},model,
  incoming.system,incoming.prompt,incoming.settings.maxOutput,[],true).body;
const record={request:JSON.parse(JSON.stringify(body)),name,model,http:200,sent:true,
  status:"completed",effort:"medium",raw:'{"say":"千夏。"}'};

test("挂念分支：复用完整原请求；场合同名时也不能借用别的输入", t=>{
  const fetch=t.mock.method(globalThis,"fetch",()=>{throw Error("不应联网");});
  assert.equal(replay(record,name,incoming),record.raw);
  for(const changed of [{prompt:incoming.prompt+" "},{system:"代同学回答。"},{settings:{maxOutput:4096}}])
    assert.throws(()=>replay(record,name,{...incoming,...changed}),/停止回放/);
  assert.throws(()=>replay(record,"正常-lead-voice",incoming),/停止回放/);
  assert.equal(fetch.mock.callCount(),0);
});

test("只允许本模型、本档位成功发送且收到正文的回执",()=>{
  for(const patch of [{sent:false},{sent:1},{http:503},{status:"incomplete"},{name:"正常-lead-judge"},
    {effort:"high"},{model:"other"},{raw:" "},{raw:{}},{request:undefined},
    {request:{...record.request,store:true}},{request:{...record.request,input:"改写"}}]){
    assert.throws(()=>replay({...record,...patch},name,incoming),/停止回放/);
  }
});
