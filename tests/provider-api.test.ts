import assert from "node:assert/strict";
import test from "node:test";
import { discoverProviderModels, providerCapacity, providerCompletion, providerEfforts, providerPresets } from "../src/adapters/provider-api.ts";
import type { ProviderConnection } from "../src/adapters/provider-api.ts";

const json=(x:unknown)=>new Response(JSON.stringify(x),{headers:{"Content-Type":"application/json"}});
test("思考档位按协议、端点与目标模型给出，不把 GPT-OSS 限制套到全部本机模型",()=>{
  assert.deepEqual(providerEfforts(providerPresets.ollama,"gpt-oss:20b"),["default","low","medium","high"]);
  assert.ok(providerEfforts(providerPresets.ollama,"different").includes("none"));
  assert.ok(!providerEfforts(providerPresets.gemini,"gemini-3-flash").includes("none"));
  assert.ok(!providerEfforts(providerPresets.deepseek,"deepseek-flash").includes("medium"));
  assert.ok(!providerEfforts(providerPresets.openai,"unit").includes("max"));
  assert.deepEqual(providerEfforts({protocol:"chat",baseURL:""},"unit"),["default"]);
});
test("provider presets use unique service origins and only model discovery runs on GET",async()=>{
 for(const preset of Object.values(providerPresets)){
  const transport:typeof fetch=async(url,init)=>{
   assert.equal(new URL(String(url)).origin,new URL(preset.baseURL).origin);
   assert.match(String(url),/\/models(?:\?|$)/);
   assert.equal(init?.method,"GET");
   assert.equal(init?.credentials,"omit");
   assert.equal(init?.redirect,"error");
   assert.equal(init?.body,undefined);
   return json({data:[{id:"team/model-1"},{id:"team/model-1"},{id:"."},{id:"x:free"}]});
  };
  assert.deepEqual(await discoverProviderModels(preset,"test-token",undefined,transport),["team/model-1","x:free"]);
 }
});

test("上下文声明只认本路由的型号及已知字段，未知地址不发请求",async()=>{
  const ds=providerPresets.deepseek;
  const result=await providerCapacity(ds,"deepseek-flash","fixture-only",undefined,async(url,init)=>{
    assert.equal(String(url),"https://api.deepseek.com/models");
    assert.equal(init?.method,"GET");
    assert.equal(init?.body,undefined);
    return json({data:[{id:"other",context_window:2_000_000},{id:"deepseek-flash",context_window:1_048_576,max_output_tokens:393_216}]});
  });
  assert.deepEqual(result,{source:"deepseek_models",contextTokens:1_048_576,maxOutputTokens:393_216});
  assert.deepEqual(await providerCapacity(providerPresets.openrouter,"team/right","fixture-only",undefined,async(url)=>{
    assert.equal(String(url),"https://openrouter.ai/api/v1/models");
    return json({data:[{id:"team/right",context_length:65536,top_provider:{context_length:16384,max_completion_tokens:1024}}]});
  }),{source:"openrouter_models",contextTokens:16384,maxOutputTokens:1024});
  assert.equal((await providerCapacity(ds,"not-listed","fixture-only",undefined,async()=>json({data:[{id:"other",context_window:1_048_576}]}))).source,"metadata_missing");
  assert.equal((await providerCapacity(ds,"deepseek-flash","fixture-only",undefined,async()=>new Response("",{status:503}))).source,"metadata_unavailable");
  const noProbe=async()=>assert.fail("公开规格和未知地址都不额外探询");
  assert.deepEqual(await providerCapacity(providerPresets.openai,"gpt-6.2-sol","fixture-only",undefined,noProbe),{
    source:"openai_published_gpt-6.2-sol",contextTokens:1_050_000,maxInputTokens:922_000,maxOutputTokens:128_000});
  assert.deepEqual(await providerCapacity(providerPresets.openai,"gpt-6.3-astra","fixture-only",undefined,noProbe),{
    source:"openai_published_gpt-6.3-astra",contextTokens:1_050_000,maxInputTokens:922_000,maxOutputTokens:128_000});
  assert.equal((await providerCapacity({...providerPresets.openai,baseURL:"https://example.test/v1"},"gpt-6.3-astra","fixture-only",undefined,noProbe)).source,"metadata_unsupported");
  assert.equal((await providerCapacity(providerPresets.openai,"gpt-6.3-astra-preview","fixture-only",undefined,noProbe)).source,"metadata_unsupported");
  assert.equal((await providerCapacity({...providerPresets.openai,baseURL:"https://example.test/v1"},"gpt-6.2-sol","fixture-only",undefined,noProbe)).source,"metadata_unsupported");
  assert.equal((await providerCapacity(providerPresets.openai,"whatever","fixture-only",undefined,async()=>assert.fail("未知服务不探询"))).source,"metadata_unsupported");
});

test("uses separate model protocols, credentials, routes and reasoning controls",async()=>{
 type Row={config:ProviderConnection;url:string;keyHeader:string;validate:(body:any)=>void;reply:unknown};
 const rows:Row[]=[
  {config:{protocol:"chat",baseURL:"https://api.deepseek.com",effort:"max"},url:"https://api.deepseek.com/chat/completions",keyHeader:"authorization",
   validate:b=>{assert.equal(b.reasoning_effort,"max");assert.deepEqual(b.thinking,{type:"enabled"});},reply:{choices:[{finish_reason:"stop",message:{content:'{"ok":true}'}}]}},
  {config:{protocol:"responses",baseURL:"https://api.openai.com/v1/responses",effort:"high"},url:"https://api.openai.com/v1/responses",keyHeader:"authorization",
   validate:b=>{assert.deepEqual(b.reasoning,{effort:"high"});assert.equal(b.store,false);assert.equal(b.input,"evidence");},
   reply:{status:"completed",output:[{type:"reasoning"},{type:"message",role:"assistant",content:[{type:"output_text",text:'{"ok":true}'}]}]}},
  {config:{protocol:"anthropic",baseURL:"https://api.anthropic.com/v1",effort:"low"},url:"https://api.anthropic.com/v1/messages",keyHeader:"x-api-key",
   validate:b=>{assert.equal(b.system,"system");assert.deepEqual(b.output_config,{effort:"low"});assert.deepEqual(b.thinking,{type:"adaptive"});},
   reply:{stop_reason:"end_turn",content:[{type:"thinking",thinking:"not dialogue"},{type:"text",text:'{"ok":true}'}]}}
 ];
 for(const {config,url,keyHeader,validate,reply} of rows){
  const result=await providerCompletion(config,"tool/model:paid","test-token","system","evidence",128,undefined,async(u,init)=>{
   assert.equal(String(u),url);
   const headers=new Headers(init?.headers);
   assert.equal(headers.get(keyHeader),keyHeader==="authorization"?"Bearer test-token":"test-token");
   assert.equal(headers.get(keyHeader==="authorization"?"x-api-key":"authorization"),null);
   assert.equal(init?.redirect,"error");
   assert.doesNotMatch(String(init?.body),/test-token/);
   validate(JSON.parse(String(init?.body)));return json(reply);
  });
  assert.equal(result.text,'{"ok":true}');
 }
});

test("Anthropic model listing paginates without carrying credentials to another origin",async()=>{
 let n=0;
 const out=await discoverProviderModels({protocol:"anthropic",baseURL:"https://api.anthropic.com"},"fixture",undefined,async(u,init)=>{
   const url=new URL(String(u));assert.equal(url.origin,"https://api.anthropic.com");assert.equal(url.pathname,"/v1/models");
   assert.equal(new Headers(init?.headers).get("anthropic-version"),"2023-06-01");
   if(++n===1)return json({data:[{id:"a"}],has_more:true,last_id:"a"});
   assert.equal(url.searchParams.get("after_id"),"a");return json({data:[{id:"b"}],has_more:false});
 });
 assert.deepEqual(out,["a","b"]);
});

test("只接受完整文本；混合工具、拒答、非文字分块不进入对白，仍登记实际用量一次",async()=>{
  const text={type:"output_text",text:"hello"},message={type:"message",role:"assistant",content:[text]};
  const output=(...items:unknown[])=>({status:"completed",output:items});
  const replies:Record<ProviderConnection["protocol"],object[]>={
    responses:[output(message,{type:"function_call"}),output({type:"tool_call"},message),
      output({...message,status:"incomplete"}),output({...message,content:[text,{...text,text:12}]})],
    anthropic:[{stop_reason:"end_turn",content:[{type:"text",text:"hello"},{type:"text",text:42}]},
      {stop_reason:"end_turn",content:[{type:"text",text:"hello"},{type:"tool_use"}]}],
    chat:[{content:"hello",refusal:"declined"},{content:" "},{content:"hello",function_call:{}}]
      .map(message=>({choices:[{finish_reason:"stop",message}]})),
  };
  for(const protocol of ["responses","chat","anthropic"] as const){
    const usage=protocol==="chat"?{prompt_tokens:101,completion_tokens:12,prompt_tokens_details:{cached_tokens:45,cache_write_tokens:3}}:
      {input_tokens:101,output_tokens:12};
    for(const reply of replies[protocol]){
      const seen:unknown[]=[];
      await assert.rejects(providerCompletion({protocol,baseURL:"https://fixture.invalid"},"unit","","s","p",80,
        undefined,async()=>json({...reply,usage}),[],undefined,false,n=>seen.push(n)),/完整文本|文本无效/);
      assert.deepEqual(seen,[{input:101,output:12,...protocol==="chat"?{cacheRead:45,cacheWrite:3}:{}}]);
    }
  }
});

test("没有桌面宿主时先说明本机凭证限制，不误报网络错误或发送请求",async()=>{
  const ref={lane:"ordinary",slot:"root",profile:"local-fixture"} as const;
  await assert.rejects(discoverProviderModels(providerPresets.ollama,ref,undefined,
    async()=>assert.fail("不得发出请求")),/只能在 Windows 桌面版/);
});

test("refuses credential URLs, non-local cleartext and unsupported effort before network",async()=>{
 let calls=0;
 const transport:typeof fetch=async()=>{calls++;return json({});};
 for(const baseURL of ["http://example.test/v1","https://name:secret@example.test/v1","https://example.test/v1?key=secret","file:///tmp/x"])
  await assert.rejects(discoverProviderModels({protocol:"chat",baseURL},"test-token",undefined,transport),/地址须使用 HTTPS/);
 await assert.rejects(providerCompletion({protocol:"chat",baseURL:"https://api.deepseek.com",effort:"medium"},"test","key","s","x",64,undefined,transport),/DeepSeek 支持/);
 assert.equal(calls,0);
 await assert.rejects(discoverProviderModels({protocol:"chat",baseURL:"https://fixture.test/v1"},"",undefined,
  async()=>new Response("secret-provider-body",{status:404})),/^Error: 服务 HTTP 404$/);
});

test("distinguishes service defaults from off and rejects known silent reasoning overrides",async()=>{
 const successful={choices:[{finish_reason:"stop",message:{content:'{"ok":true}'}}]};
 const chat=(p:keyof typeof providerPresets,model:string,effort:NonNullable<ProviderConnection["effort"]>,check:(payload:any)=>void)=>
   providerCompletion({...providerPresets[p],effort},model,"test","s","p",64,undefined,
      async(_url,init)=>{check(JSON.parse(String(init?.body)));return json(successful);});
 await chat("deepseek","deepseek-flash","default",b=>{
   assert.equal(b.thinking,undefined);assert.equal(b.reasoning_effort,undefined);assert.ok(b.max_tokens>64);
 });
 await chat("deepseek","deepseek-flash","none",b=>{
   assert.deepEqual(b.thinking,{type:"disabled"});assert.equal(b.reasoning_effort,undefined);assert.equal(b.max_tokens,64);
 });
 const rejectBeforeFetch=()=>assert.fail("known unsupported setting should be rejected before network");
 for(const id of ["gemini-3-flash-preview","models/gemini-4-hydrogen"])
   await assert.rejects(chat("gemini",id,"none",rejectBeforeFetch),/不能关闭思考/);
 await chat("gemini","gemini-2.5-flash","none",b=>assert.equal(b.reasoning_effort,"none"));
 for(const level of ["none","minimal","xhigh","max"] as const)
   await assert.rejects(chat("ollama","gpt-oss:20b",level,rejectBeforeFetch),/只支持 low、medium、high/);
 await chat("ollama","gpt-oss:20b","high",b=>assert.equal(b.reasoning_effort,"high"));
});
