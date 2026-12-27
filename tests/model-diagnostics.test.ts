import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { providerCompletion } from "../src/adapters/provider-api.ts";
import type { ModelProtocol } from "../src/adapters/provider-api.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { protectModelTrace, redactConnectionKeys } from "../src/adapters/model-trace-boundary.ts";
import { flashSettings } from "../src/model/tasks.ts";
import { createModelDiagnostics } from "../src/model/diagnostics.ts";
import { officialTown } from "../src/app/town-session.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { BEGIN, interactionView, WORK } from "../src/interaction/state.ts";
import { command } from "../src/interaction/runtime.ts";
import { DAY_MS } from "../src/core/clock.ts";

const entry=(turn="turn",attempt=1)=>({actor:"lead",turn,job:"e-"+turn,input:"原话",task:"express" as const,attempt,at:0});
const json=(body:unknown)=>new Response(JSON.stringify(body),{headers:{"content-type":"application/json"}});

test("捕获默认关闭；按轮和尝试分开、限制数量、关掉或清空即阻断旧回调",()=>{
  const d=createModelDiagnostics();
  assert.equal(d.begin(entry()),undefined);
  d.configure(true);
  const first=d.begin(entry())!;
  const next=d.begin(entry("turn",2))!;
  next.wire.response({text:"回复二",finish:"stop"});
  assert.deepEqual(d.entries().map(e=>[e.turn,e.attempt,e.response]),[["turn",2,"回复二"],["turn",1,undefined]]);
  d.clear();
  first.wire.response({text:"过期回复",finish:"stop"});
  assert.deepEqual(d.entries(),[]);
  for(let i=0;i<27;i++)d.begin(entry(String(i)));
  assert.equal(d.entries().length,24);
  assert.equal(d.entries().at(-1)?.turn,"3");
  d.configure(false);d.configure(true);
  next.wire.response({text:"切换后才回来",finish:"stop"});
  assert.deepEqual(d.entries(),[]);
  d.close();
  assert.equal(d.enabled,false);
});

test("遮盖原文和嵌套请求 JSON 中的实际密钥，同时保持未涉及凭证的精确文本",()=>{
  const d=createModelDiagnostics();d.configure(true);
  const key='fixture-/string-with-"quoted"\\part';
  const encoded=JSON.stringify(key).slice(1,-1);
  const t=protectModelTrace(d.begin,{...entry(),input:key},value=>redactConnectionKeys(value,[key]))!;
  t.update({assembly:JSON.stringify({prompt:key}),parsed:encoded,decision:"校验："+key,finalText:key});
  t.wire.request("Chat",JSON.stringify({message:JSON.stringify({key,text:"原样保留"})}),"https://fixture.invalid");
  t.wire.response({finish:"stop",text:"Bearer something-token-like "+encoded});
  const [e]=d.entries();assert(e);
  assert(!JSON.stringify(e).includes(key));
  assert(!e.response?.includes(encoded));
  assert(!e.request?.includes("string-with"));
  assert.match(e.request??"",/原样保留/);
  assert.match(e.input??"",/隐去密钥/);
  assert.match(e.response??"",/Bearer \[已隐去密钥\]/);
  for(const field of [e.assembly,e.parsed,e.decision,e.finalText])assert.match(field??"",/已隐去密钥/);
  assert.equal(Object.hasOwn(d,"rememberSecrets"),false);
});

test("三种协议记录确实交给传输的请求体与规范化前的输出文本，不捕获思考块或头",async()=>{
  const raw="  "+String.fromCharCode(96,96,96)+"json\n{\"say\":\"原话\"}\n"+String.fromCharCode(96,96,96)+"  ";
  const fixtures:Record<ModelProtocol,unknown>={
    chat:{choices:[{finish_reason:"stop",message:{content:raw,reasoning_content:"DO-NOT-LOG"}}]},
    anthropic:{stop_reason:"end_turn",content:[{type:"thinking",thinking:"DO-NOT-LOG"},{type:"text",text:raw}]},
    responses:{status:"completed",output:[{type:"reasoning",summary:[{text:"DO-NOT-LOG"}]},
      {type:"message",role:"assistant",content:[{type:"output_text",text:raw}]}]},
  };
  for(const [protocol,reply] of Object.entries(fixtures)){
    const d=createModelDiagnostics(); d.configure(true);
    const t=d.begin(entry())!;
    const key="fixture-secret-headers";
    let requested:string|undefined,count=0;
    const result=await providerCompletion({protocol:protocol as ModelProtocol,baseURL:"https://fixture.invalid/v1"},
      "test",key,"系统","原话",64,undefined,async(_url,init)=>{
        count++;
        requested=String(init?.body);
        assert.equal(new Headers(init?.headers).get(protocol==="anthropic"?"x-api-key":"authorization"),protocol==="anthropic"?key:"Bearer "+key);
        return json(reply);
      },[],t.wire);
    const [e]=d.entries();assert(e);
    assert.equal(result.text,'{"say":"原话"}');
    assert.equal(count,1);
    assert.equal(e.request,requested);
    assert.equal(e.response,raw);
    assert.equal(e.endpoint,"https://fixture.invalid");
    assert.doesNotMatch(JSON.stringify(e),/DO-NOT-LOG|fixture-secret-headers/);
  }
});

test("独立理解与表达在同一轮体现原始回复、校验和最终送达；拒绝坏引用不会形成对白或写调试数据",async()=>{
  const def=officialTown(), engine=def.start(), d=createModelDiagnostics(), session=bindMioSession(engine,def,undefined,d);
  const quote="我想和你分享一件事。";
  const invalidQuote="我今天有件事想告诉你。";
  let mode="ok";
  d.configure(true);
  session.ordinary({unified:false,respond(r){
    if(r.task==="understand")return interactionMock.respond(r);
    assert.equal(r.task,"express");
    const text=mode==="ok"?'{"say":"你好啊。","refs":[]}':'{"say":"无效引用。","refs":["不存在的引用"]}';
    r.diagnostic?.request("程序测试传输",r.prompt,"https://fixture.invalid");
    r.diagnostic?.response({finish:"stop",text});
    return Promise.resolve({text});
  }});
  try{
    await session.say(quote);
    let turn=Object.values(interactionView(engine).turns).find(t=>t.input===quote)!;
    if(!turn.reply){await session.advance(DAY_MS/24);turn=interactionView(engine).turns[turn.id]!;}
    assert.equal(turn.reply?.text,"你好啊。");
    const good=d.entries().find(e=>e.turn===turn.id&&e.task==="express")!;
    assert.match(good.assembly??"",/系统|system/);
    assert.equal(good.response,'{"say":"你好啊。","refs":[]}');
    assert.equal(JSON.parse(good.parsed??"{}").text,"你好啊。");
    assert.equal(good.finalText,"你好啊。");
    assert.match(good.decision??"",/原样送达/);
    mode="bad";
    await session.say(invalidQuote);
    let bad=Object.values(interactionView(engine).turns).find(t=>t.input===invalidQuote)!;
    if(!d.entries().some(e=>e.turn===bad.id&&e.task==="express")) {
      await session.advance(DAY_MS/24);bad=interactionView(engine).turns[bad.id]!;
    }
    assert.equal(bad.reply,null);
    const rejected=d.entries().find(e=>e.turn===bad.id&&e.task==="express")!;
    assert.equal(rejected.status,"failed");
    assert.equal(rejected.finalText,undefined);
    assert.match(rejected.decision??"",/引用不在本次可见证据中/);
    const snapshot=JSON.stringify(engine.snapshot());
    assert.doesNotMatch(snapshot,/程序测试传输|fixture\.invalid|程序已确认送达|交给服务的原始请求体/);
  }finally{session.close();d.close();}
});

test("启用观测与默认关闭时，同一普通交流的出站文字和模拟状态完全相同",async()=>{
  async function run(enabled:boolean){
    const def=officialTown(), engine=def.start(), trace=createModelDiagnostics(), session=bindMioSession(engine,def,undefined,trace);
    trace.configure(enabled);
    const requests:string[]=[];
    session.ordinary({unified:false,respond(r){
      requests.push(JSON.stringify([r.system,r.history,r.prompt]));
      if(r.task==="express"){
        const text='{"say":"我在听。","refs":[]}';
        r.diagnostic?.request("测试",r.prompt);
        r.diagnostic?.response({text,finish:"stop"});
        return Promise.resolve({text});
      }
      return interactionMock.respond(r);
    }});
    try{
      await session.say("我想与你分享一件事。");
      if(requests.length<2)await session.advance(DAY_MS/24);
      assert.equal(trace.entries().length,enabled?2:0);
      return {requests,world:engine.snapshot()};
    }finally{session.close();trace.close();}
  }
  assert.deepEqual(await run(true),await run(false));
});

test("发版构建强制禁用捕获，即使直接尝试配置开启",async()=>{
  const {build}=await import("esbuild");
  const release=await build({entryPoints:[fileURLToPath(new URL("../src/model/diagnostics.ts",import.meta.url))],
    bundle:true,platform:"node",write:false,format:"esm",define:{__SHOUJO_MODEL_DEBUG__:"false"}});
  const code=Buffer.from(release.outputFiles[0]!.contents).toString("base64");
  const module=await import("data:text/javascript;base64,"+code) as typeof import("../src/model/diagnostics.ts");
  assert.equal(module.modelDiagnosticsAvailable,false);
  const d=module.createModelDiagnostics();
  d.configure(true);
  assert.equal(d.enabled,false);
  assert.equal(d.begin(entry()),undefined);
  assert.deepEqual(d.entries(),[]);
});

test("旧服务迟到时，调试记录不会借用新尝试的最终送达",async()=>{
  const def=officialTown(), engine=def.start(), d=createModelDiagnostics();
  d.configure(true);
  const first=bindMioSession(engine,def,undefined,d), second=bindMioSession(engine,def,undefined,d);
  let open!:()=>void, release!:()=>void;
  const opened=new Promise<void>(done=>{open=done;});
  const gate=new Promise<void>(done=>{release=done;});
  const input="我还有一件事想告诉你。";
  first.ordinary({unified:false,async respond(r){
    if(r.task==="understand")return interactionMock.respond(r);
    open();
    await gate;
    const text='{"say":"迟到的旧回复。","refs":[]}';
    r.diagnostic?.response({text,finish:"stop"});
    return {text};
  }});
  second.ordinary({unified:false,respond(r){
    const text='{"say":"新尝试已经回答了。","refs":[]}';
    r.diagnostic?.response({text,finish:"stop"});
    return Promise.resolve({text});
  }});
  try {
    const firstRun=first.say(input);
    await new Promise(setImmediate);
    engine.advanceVirtual(DAY_MS/24);
    await opened;
    const state=interactionView(engine);
    const turn=Object.values(state.turns).find(t=>t.input===input)!;
    const job=Object.values(state.jobs).find(j=>j.owner===turn.id&&j.task==="express")!;
    assert.equal(job.status,"running");
    command(engine,WORK,{op:"fail",id:job.id,timeline:state.timeline,attempt:job.attempt,task:job.task,error:"interrupted"});
    await second.retry({kind:"conversation",owner:turn.id});
    assert.equal(interactionView(engine).turns[turn.id]!.reply?.text,"新尝试已经回答了。");
    release();
    await firstRun;
    await new Promise(setImmediate);
    const attempts=d.entries().filter(t=>t.job===job.id);
    assert.deepEqual(attempts.map(t=>[t.attempt,t.status,t.finalText]),[
      [2,"done","新尝试已经回答了。"],[1,"superseded",undefined],
    ]);
    assert.equal(attempts[1]!.response,undefined);
    assert.match(attempts[1]!.decision??"",/已被新的尝试取代/);
  }finally{release();first.close();second.close();d.close();}
});

for(const end of ["timeout","close"] as const)test(`请求${end==="timeout"?"实际超时":"连接关闭"}后，忽略擅自回来的传输文本，不结算也不覆盖尝试记录`,async()=>{
  const def=officialTown(), engine=def.start(), trace=createModelDiagnostics();
  trace.configure(true);
  let opened!:()=>void, release!:()=>void, received!:()=>void;
  let signal:AbortSignal|undefined;
  const entered=new Promise<void>(resolve=>{opened=resolve;});
  const allowedToRespond=new Promise<void>(resolve=>{release=resolve;});
  const transportReturned=new Promise<void>(resolve=>{received=resolve;});
  const runner=new InteractionRunner(engine,def.options,{defaults:{...flashSettings,timeoutMs:end==="timeout"?65:3000}},
    {deepseek:{async respond(r){
      if(r.task==="understand")return interactionMock.respond(r);
      return providerCompletion({protocol:"chat",baseURL:"https://fixture.invalid/v1"},"fixture",
        "only-a-fixture",r.system,r.prompt,r.settings.maxOutput,r.signal,async(_url,init)=>{
          signal=init?.signal??undefined;
          opened();
          // Intentionally ignore fetch cancellation; the adapter can still parse and
          // call the observer when a proxy/remote service finishes much later.
          await allowedToRespond;
          return json({choices:[{finish_reason:"stop",message:{content:'{"say":"迟到，无权结算。","refs":[]}'}}]});
        },r.history,r.diagnostic).finally(received);
    }}},1,{contact:true,accepts:j=>j.task==="understand"||j.task==="express",beginDiagnostic:trace.begin});
  try {
    const id="real-timeout";
    command(engine,BEGIN,{id,actor:"lead",input:"我今天想和你说一件事。",choice:null});
    await runner.run();
    engine.advanceVirtual(DAY_MS/24);
    const completion=runner.run();
    await entered;
    assert.equal(signal?.aborted,false);
    if(end==="close")runner.close();
    await completion;
    if(end==="close")await new Promise(setImmediate);
    assert.equal(signal?.aborted,true);
    const state=interactionView(engine);
    const job=Object.values(state.jobs).find(j=>j.owner===id&&j.task==="express")!;
    if(end==="timeout")assert.equal(job.error,"timeout");
    else assert.equal(job.status,"running","closing leaves the existing canonical recovery logic unchanged");
    assert.equal(state.turns[id]!.reply,null);
    const before=trace.entries().find(e=>e.job===job.id)!;
    assert(before.request,"the serialized request actually went to the transport");
    assert.equal(before.status,end==="timeout"?"timeout":"cancelled");
    assert.equal(before.result,"未送达");
    assert.match(before.decision??"",end==="timeout"?/超时；之后的迟到回复不记录、不结算/:/已关闭；不记录或结算迟到回复/);
    const snapshot=engine.snapshot();
    release();
    await transportReturned;
    assert.deepEqual(trace.entries().find(e=>e.job===job.id),before);
    assert.equal(before.response,undefined);
    assert.equal(before.finish,undefined);
    assert.deepEqual(engine.snapshot(),snapshot);
  } finally {release();runner.close();trace.close();}
});
