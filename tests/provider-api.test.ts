import assert from "node:assert/strict";
import test from "node:test";
import {
  discoverProviderModels,efforts,providerCapacity,providerCompletion,providerEfforts,providerPayload,
  providerPresets as presets,type ProviderConnection,type ModelProtocol,
} from "../src/adapters/provider-api.ts";
import { approved,chat,noNetwork } from "./fixtures/model-wire.ts";

const key="fixture-value", model="team/school:small";
const responseText={type:"output_text",text:"公开"};
const assistant={type:"message",role:"assistant",content:[responseText]};
const output=(...items:unknown[])=>({status:"completed",output:items});
const textBlock={type:"text",text:"公开"};
const messages=(...content:unknown[])=>({stop_reason:"end_turn",content});

test("服务列表不发送任务，过滤非法与重复型号，凭证不能随重定向离站",async()=>{
  for(const config of Object.values(presets)){
    const requests:string[]=[];
    const result=await discoverProviderModels(config,key,undefined,async(input,init)=>{
      const url=new URL(String(input));
      requests.push(url.origin);
      assert.ok(url.pathname.endsWith("/models"));
      assert.equal(init?.method,"GET");
      assert.equal(init!.body,undefined);
      assert.equal(init!.redirect,"error");
      assert.equal(init!.credentials,"omit");
      assert.ok(!url.href.includes(key));
      return Response.json({data:[{id:model},{id:model},{id:42},{id:"../file"},{id:"x:free"}]});
    });
    assert.deepEqual(result,[model,"x:free"]);
    assert.deepEqual(requests,[new URL(config.baseURL).origin]);
  }
});

test("分页游标是查询参数，不能改变目的地址；相同游标不重试",async()=>{
  const after="https://elsewhere.invalid/secret?id=1",pages:URL[]=[];
  const list=(repeat:boolean)=>discoverProviderModels(presets.anthropic,key,undefined,async(url,init)=>{
    const page=new URL(String(url));pages.push(page);
    assert.equal(page.origin+page.pathname,"https://api.anthropic.com/v1/models");
    assert.equal(new Headers(init?.headers).get("anthropic-version"),"2023-06-01");
    const cursor=page.searchParams.get("after_id");
    if(cursor)assert.equal(cursor,after);
    return Response.json({data:[{id:cursor?"second":"first"}],last_id:after,has_more:repeat||!cursor});
  });
  assert.deepEqual(await list(false),["first","second"]);
  assert.equal(pages.length,2);
  await assert.rejects(list(true),/分页/);
  assert.equal(pages.length,4);
});

test("只有相符的公开规格或本型号的元数据可用于上下文预算",async()=>{
  const ds=presets.deepseek;
  const metadata=(data:unknown[])=>providerCapacity(ds,ds.model,key,undefined,async(url,init)=>{
    assert.equal(String(url),ds.baseURL+"/models");
    assert.equal(init?.method,"GET");
    assert.equal(init!.body,undefined);
    return Response.json({data});
  });
  const other={id:"unrelated",context_window:2_000_000};
  assert.equal((await metadata([other])).source,"metadata_missing");
  assert.deepEqual(await metadata([other,{id:ds.model,context_window:65536,max_output_tokens:4096}]),
    {source:"deepseek_models",contextTokens:65536,maxOutputTokens:4096});
  assert.equal((await providerCapacity(ds,ds.model,key,undefined,async()=>new Response(null,{status:503}))).source,"metadata_unavailable");
  assert.deepEqual(await providerCapacity(presets.openrouter,model,key,undefined,async url=>{
    assert.equal(String(url),"https://openrouter.ai/api/v1/models");
    return Response.json({data:[{id:model,context_length:65536,top_provider:{context_length:16384,max_completion_tokens:1024}}]});
  }),{source:"openrouter_models",contextTokens:16384,maxOutputTokens:1024});
  for(const id of ["gpt-6.2-sol","gpt-6.3-astra"]){
    assert.deepEqual(await providerCapacity(presets.openai,id,key,undefined,noNetwork),{
      source:"openai_published_"+id,contextTokens:1_050_000,maxInputTokens:922_000,maxOutputTokens:128_000,
    });
    const custom={...presets.openai,baseURL:"https://private.invalid/v1"};
    assert.equal((await providerCapacity(custom,id,key,undefined,noNetwork)).source,"metadata_unsupported");
    assert.equal((await providerCapacity(presets.openai,id+"-preview",key,undefined,noNetwork)).source,"metadata_unsupported");
  }
});

test("界面可选等级与实际请求构造一致；默认、关闭、强制上限不是同一个选项",()=>{
  for(const [provider,id,rejected] of [
    [presets.deepseek,"deepseek-flash",["minimal","medium","xhigh"]],
    [presets.gemini,"models/gemini-4-hydrogen",["none"]],
    [presets.gemini,"gemini-3-flash-preview",["none"]],
    [presets.ollama,"gpt-oss:20b",["none","minimal","xhigh","max"]],
    [presets.openai,"unit",["max"]],
    [presets.anthropic,"unit",["minimal"]],
  ] as const){
    const unavailable=new Set<string>(rejected);
    assert.deepEqual(providerEfforts(provider,id),efforts.filter(level=>!unavailable.has(level)));
    for(const effort of efforts){
      const build=()=>providerPayload({...provider,effort},id,"s","u",64);
      if(unavailable.has(effort))assert.throws(build);
      else assert.doesNotThrow(build);
    }
  }
  assert.deepEqual(providerEfforts({protocol:"chat",baseURL:""},"unit"),["default"]);
  assert.ok(providerEfforts(presets.ollama,"different").includes("none"));
  assert.ok(providerEfforts(presets.gemini,"gemini-2.5-flash").includes("none"));
  const auto=providerPayload(presets.deepseek,model,"s","u",64);
  const off=providerPayload({...presets.deepseek,effort:"none"},model,"s","u",64);
  assert.ok(!("thinking" in auto.body)&&!("reasoning_effort" in auto.body));
  assert.ok(auto.outputTokens>off.outputTokens);
  assert.equal(off.outputTokens,64);
  assert.deepEqual(Reflect.get(off.body,"thinking"),{type:"disabled"});
  const limited=providerPayload({...presets.openai,effort:"high",outputLimit:500,explicitCache:false},"gpt-6.3-astra","s","u",2048,[],true);
  assert.equal(limited.outputTokens,500);
  assert.ok(!("prompt_cache_options" in limited.body));
});

const cases:Record<ModelProtocol,{route:ProviderConnection;endpoint:string;reply:object;invalid:object[]}>={
  chat:{route:{...presets.deepseek,effort:"max"},endpoint:"https://api.deepseek.com/chat/completions",
    reply:chat("公开"),invalid:[chat(" "),chat("公开",undefined,"length"),
      ...[{refusal:"私密"},{function_call:{}},{tool_calls:[{}]}].map(extra=>({choices:[{finish_reason:"stop",message:{content:"公开",...extra}}]}))]},
  responses:{route:{...presets.openai,baseURL:presets.openai.baseURL+"/responses",effort:"high"},
    endpoint:"https://api.openai.com/v1/responses",reply:output({type:"reasoning"},assistant),
    invalid:[output(assistant,{type:"function_call"}),output({type:"tool_call"},assistant),
      output({...assistant,status:"incomplete"}),output({...assistant,content:[responseText,{...responseText,text:77}]})]},
  anthropic:{route:{...presets.anthropic,effort:"low"},endpoint:"https://api.anthropic.com/v1/messages",
    reply:messages({type:"thinking",thinking:"私密"},textBlock),
    invalid:[messages(textBlock,{type:"tool_use"}),messages(textBlock,{type:"text",text:77})]},
};
for(const protocol of ["chat","responses","anthropic"] as const){
  const {route,endpoint,reply,invalid}=cases[protocol];
  test(protocol+" 的私有字段不进请求正文，思考不进对白",async()=>{
    const out=await providerCompletion(route,model,key,"规则","证据",128,undefined,async(url,init)=>{
      assert.equal(String(url),endpoint);
      assert.equal(init?.redirect,"error");
      const headers=new Headers(init!.headers);
      assert.equal(headers.get("authorization"),protocol==="anthropic"?null:"Bearer "+key);
      assert.equal(headers.get("x-api-key"),protocol==="anthropic"?key:null);
      assert.doesNotMatch(String(init!.body),/fixture-value/);
      const wire=JSON.parse(String(init!.body));
      assert.equal(wire.model,model);
      if(protocol==="chat"){
        assert.deepEqual(wire.thinking,{type:"enabled"});
        assert.equal(wire.reasoning_effort,"max");
        assert.deepEqual(wire.messages,[{role:"system",content:"规则"},{role:"user",content:"证据"}]);
      }else if(protocol==="responses"){
        assert.deepEqual(wire.reasoning,{effort:"high"});
        assert.equal(wire.store,false);
        assert.equal(wire.input,"证据");
        assert.equal(wire.instructions,"规则");
      }else{
        assert.deepEqual(wire.thinking,{type:"adaptive"});
        assert.deepEqual(wire.output_config,{effort:"low"});
        assert.equal(wire.system,"规则");
        assert.deepEqual(wire.messages,[{role:"user",content:"证据"}]);
      }
      return Response.json(reply);
    });
    assert.equal(out.text,"公开");
  });
  test(protocol+" 拒收混合或残缺输出，但每次真实回执只计一次",async()=>{
    const usage=protocol==="chat"?{prompt_tokens:33,completion_tokens:6,prompt_tokens_details:{cached_tokens:11,cache_write_tokens:3}}:
      {input_tokens:33,output_tokens:6};
    for(const partial of invalid){
      const records:unknown[]=[];
      await assert.rejects(providerCompletion(route,model,key,"规则","证据",128,undefined,
        async()=>Response.json({...partial,usage}),[],undefined,false,x=>records.push(x)),/完整文本|文本无效/);
      assert.deepEqual(records,[{input:33,output:6,...protocol==="chat"?{cacheRead:11,cacheWrite:3}:{}}]);
    }
  });
}
test("不合格的地址、配置和非桌面凭证不联网；HTTP 错误不回显私有响应",async()=>{
  let calls=0;
  const denied=async()=>{calls++;return new Response("internal-only",{status:404});};
  for(const baseURL of ["http://service.test/v1","https://alice:pass@service.test","https://service.test/v1?key=q","file:///tmp/local"])
    await assert.rejects(discoverProviderModels({protocol:"chat",baseURL},key,undefined,denied),/地址须使用 HTTPS/);
  await assert.rejects(discoverProviderModels(presets.ollama,approved,undefined,denied),/Windows 桌面版/);
  await assert.rejects(providerCompletion({...presets.deepseek,effort:"medium"},model,key,"s","u",64,undefined,denied),/DeepSeek 支持/);
  assert.equal(calls,0);
  await assert.rejects(discoverProviderModels(presets.deepseek,key,undefined,denied),{message:"服务 HTTP 404"});
  assert.equal(calls,1);
});
