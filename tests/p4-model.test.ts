import test from "node:test";
import assert from "node:assert/strict";
import { diary,modelJson,voice } from "../src/model/language.ts";
import { flashSettings,mockSettings,readModelConfig,requestFor,settingsFor } from "../src/model/tasks.ts";

test("模型输出拒绝嵌套重复键、非 JSON 前缀和超过深度的 JSON",()=>{
  for(const raw of ['{"items":[],"it\\u0065ms":[]}','{"items":[{"kind":"ask","kind":"ask","quote":"今晚"}]}',
    "非 JSON 前缀 {}","[".repeat(25)+"0"+"]".repeat(25)])
    assert.throws(()=>modelJson(raw));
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
test("拒绝伪装的模型来源和超出输入预算的请求",()=>{
  for(const baseURL of [flashSettings.baseURL,flashSettings.baseURL+".","https://user:pass@example.test","http://example.test"])
    assert.throws(()=>settingsFor({defaults:{...compatible,baseURL}},"express"));
  assert.throws(()=>settingsFor({defaults:{...flashSettings,model:"deepseek-v4-flash"}},"daily"));
  assert.throws(()=>requestFor(config,{task:"express",data:{input:"中".repeat(4096)}}),/上下文预算/);
});
