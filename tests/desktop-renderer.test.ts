import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setImmediate as flush } from "node:timers/promises";
import test,{type TestContext} from "node:test";
import { selectModelServices,type DesktopModelRequest } from "../src/adapters/desktop-client.ts";
import { diagnosticFinish } from "../src/adapters/model-finish-status.ts";
import type { SavedModelCredential } from "../src/adapters/model-profile.ts";
import { discoverProviderModels,providerCompletion,providerPresets,protocols,type ModelProtocol } from "../src/adapters/provider-api.ts";
import { totals } from "../src/app/model-meter.ts";
import { policyKey } from "../src/app/model-policy.ts";
import { officialTown } from "../src/app/town-session.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { interactionView } from "../src/interaction/state.ts";
import { MINUTE } from "../src/life/types.ts";
import { SkyVolume } from "../src/life3d/walk/sky-volume.ts";
import { createModelDiagnostics } from "../src/model/diagnostics.ts";
import type { HistoryMessage } from "../src/model/history-messages.ts";
import { mioPlayer } from "../src/player/mio.ts";
import { downloadFile } from "../src/player/reading-elements.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { readRuntimeCache,readManualRecord,writeManualSave } from "../src/storage/schemas.ts";
import { approved,chat,desktop,local,noNetwork,replaceGlobal,voice } from "./fixtures/model-wire.ts";

const {createModelHost,prepare}=createRequire(import.meta.url)("../desktop/host-model.cjs");
const response=(value:unknown,status=200)=>({status,text:JSON.stringify(value)});
const promptOf=(p:DesktopModelRequest):string=>JSON.parse(p.body!).messages.at(-1).content;
function player(t:TestContext,days=0){
  const town=officialTown(),e=town.start(undefined,"aoniwa");
  if(days)e.advanceVirtual(days*DAY_MS);
  const game=mioPlayer(e,town);
  t.after(()=>game.close());
  return {town,e,game};
}

test("光场请求按位置合并，换楼层立即隐藏，忙碌可重试，离开后的回包作废",async t=>{
  type Light={backend:"CPU"|"CUDA";values:Uint8Array}|{backend:"busy"}|null;
  const pending:Array<(result:Light)=>void>=[],positions:number[][]=[];
  const {storage}=desktop(t,{townLight:(...point)=>{
    positions.push(point);
    return new Promise<Light>(done=>pending.push(done));
  }});
  storage.setItem("shoujo:town-tracing:v1","on");
  const canvas=Object.assign(new EventTarget(),{dataset:{}}) as HTMLCanvasElement;
  const field=new SkyVolume(),tile=field.uniforms.skyTile.value;
  const complete=async(result:Light)=>{pending.shift()!(result);await flush();};
  for(let i=0;i<3;i++)field.sample(canvas,1,0,3);
  assert.deepEqual(positions,[[0,0,4]]);
  assert.equal(canvas.dataset.tracing,"pending");
  await complete({backend:"CPU",values:new Uint8Array(65536).fill(4)});
  field.sample(canvas,3,0,4);
  assert.equal(canvas.dataset.tracing,"CPU");
  assert.equal(tile.w,1);
  field.sample(canvas,3,3.6,4);
  assert.deepEqual(positions,[[0,0,4],[4,4,4]]);
  assert.equal(tile.w,0);
  field.dispose();
  await complete({backend:"CUDA",values:new Uint8Array(65536)});
  assert.equal(tile.w,0);
  const next=new SkyVolume();
  t.after(()=>next.dispose());
  next.sample(canvas,0,0,0);
  await complete({backend:"busy"});
  next.sample(canvas,0,0,0);
  await complete(null);
  next.sample(canvas,0,0,0);
  assert.equal(positions.length,4);
  assert.equal(canvas.dataset.tracing,"unavailable");
});

test("宿主收到受限操作而不是任意 URL；分页、历史顺序与推理参数经真实 prepare 转换",async t=>{
  const baseURL="https://fixture.invalid/custom/v1";
  const history:HistoryMessage[]=[{role:"user",content:"上一句𠮷"},{role:"assistant",content:"原样送达"}];
  const calls:DesktopModelRequest[]=[];
  desktop(t,{modelRequest:async p=>{
    calls.push(p);
    const {url,init}=prepare(p);
    assert.ok(url.startsWith(p.baseURL+"/"));
    if(p.operation==="models"){
      assert.equal(init.method,"GET");
      assert.equal(init.headers["x-api-key"],"private-only");
      return response(p.afterId?{data:[{id:"b"}]}:{data:[{id:"a"}],has_more:true,last_id:"a"});
    }
    assert.doesNotMatch(init.body,/private-only/);
    const payload=JSON.parse(init.body);
    assert.equal(payload.model,"unit");
    const context=[...history,{role:"user",content:"本轮"}];
    if(p.protocol==="responses"){
      assert.deepEqual(payload.input,context);
      assert.equal(payload.store,false);
      assert.equal(payload.max_output_tokens,4096);
      assert.equal(payload.reasoning.effort,"xhigh");
      return response({status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text:"成功"}]}]});
    }
    if(p.protocol==="anthropic"){
      assert.deepEqual(payload.messages,context);
      assert.deepEqual(payload.thinking,{type:"adaptive"});
      return response({stop_reason:"end_turn",content:[{type:"text",text:"成功"}]});
    }
    assert.deepEqual(payload.messages,[{role:"system",content:"规则"},...context]);
    if(p.baseURL===baseURL)assert.equal(payload.reasoning_effort,"xhigh");
    else{
      assert.equal(p.baseURL,"https://api.deepseek.com");
      assert.equal(payload.max_tokens,128);
      assert.equal(payload.thinking.type,"disabled");
    }
    return response(chat("成功"));
  }});
  const list=await discoverProviderModels({protocol:"anthropic",baseURL:baseURL+"/models/"},"private-only");
  assert.deepEqual(list,["a","b"]);
  assert.equal(calls[1]?.afterId,"a");
  for(const protocol of protocols){
    const out=await providerCompletion({baseURL,protocol,effort:"xhigh"},"unit","private-only","规则","本轮",128,undefined,noNetwork,history);
    assert.equal(out.text,"成功");
  }
  const preset=await providerCompletion({...providerPresets.deepseek,effort:"none"},"unit","private-only","规则","本轮",128,undefined,noNetwork,history);
  assert.equal(preset.text,"成功");
  assert.equal(calls.length,6);
  assert.equal(new Set(calls.map(p=>p.id)).size,6);
});

test("选服务只发送协议和地址，路径归一化后同一线路只验证一次",async t=>{
  const requests:string[]=[];
  const host=createModelHost({fetcher:async(url:string)=>{
    requests.push(url);
    return Response.json(chat('{"ok":true}'));
  }});
  const root={protocol:"chat" as const,baseURL:local.baseURL+"///chat/completions/"};
  desktop(t,{selectModelServices:async routes=>{
    assert.deepEqual(routes,[root]);
    host.select("connect",routes);
  },modelRequest:p=>host.run(p)});
  const selection={...root,key:"禁止提交",model:"unit"};
  await selectModelServices([selection]);
  const {game}=player(t);
  await game.connect("ordinary","unit","",root,{express:{provider:local,key:"",model:"unit"}});
  assert.deepEqual(requests,[local.baseURL+"/chat/completions"]);
});

test("同授权来源去重，但实际发言保留表达槽；记住后补开同学也不重复验证",async t=>{
  const seen:DesktopModelRequest[]=[];
  desktop(t,{modelRequest:async p=>{
    seen.push(p);
    return response(chat(JSON.stringify(promptOf(p).startsWith("返回 {")?{ok:true}:voice)));
  }});
  const {game,e}=player(t);
  e.advanceVirtual(45*MINUTE);
  const row={provider:local,model:"unit",key:approved};
  const shared={...row,using:"understand" as const};
  await game.connect("ordinary","unit",approved,local,{
    understand:row,express:shared,social:shared,daily:row,growth:{...shared,model:"other"},
  });
  const labels=()=>seen.map(r=>[r.savedCredential?.slot,JSON.parse(r.body!).model]);
  assert.deepEqual(labels(),[["understand","unit"],["root","unit"],["growth","other"],["daily","unit"]]);
  await game.schoolLife.setActive(true);
  assert.equal(seen.length,4);
  await game.say("能听见吗？");
  assert.deepEqual(labels()[4],["express","unit"]);
  game.disconnect("ordinary");
  seen.length=0;
  const typed={...shared,key:"classroom-value"};
  await game.connect("ordinary","unit","default-value",local,{
    understand:{...row,key:typed.key},express:typed,social:typed,
  },async()=>approved);
  assert.equal(seen.length,2);
  await game.schoolLife.setActive(true);
  assert.equal(seen.length,2);
  assert.ok(seen.every(p=>"apiKey" in p));
});

function oracle(t:TestContext){
  const sent:DesktopModelRequest[]=[];
  let broken=false;
  const env=desktop(t,{modelRequest:async p=>{
    if(broken)throw Error("offline");
    sent.push(p);
    const input=promptOf(p);
    const plan={operations:[{op:"gift",actor:"lead",key:"cny",quantity:3}]};
    const reply=input.startsWith("返回 {")?{ok:true}:JSON.parse(input).candidate?{kind:"match"}:{kind:"plan",plan};
    return response(chat(JSON.stringify(reply),{prompt_tokens:20,completion_tokens:12}));
  }});
  const {game,e,town}=player(t,6);
  const request="请给澪三块钱作零用。";
  const speech={provider:{...local,baseURL:local.baseURL+"/voice"},model:"speech",key:approved};
  const connect=(overrides:Parameters<typeof game.connect>[4]={})=>game.connect("ordinary","main",approved,local,{express:speech,...overrides});
  return {...env,game,e,town,request,speech,sent,connect,fail:()=>{broken=true;}};
}
test("程序神谕无需联网；显式共用模型后只对非字面愿望规划、复核各一次",async t=>{
  const {game,e,town,request,connect,sent,fail}=oracle(t);
  await connect();
  const count=sent.length,initial=game.powers().coins!;
  assert.ok(game.powers().oracle);
  assert.match(await game.wish(request),/未能生效/);
  game.shareWish();
  assert.throws(()=>game.shareWish(),/已有连接/);
  for(const literal of ["给澪 60 元","让澪的公寓下雨"])assert.equal(await game.wish(literal),"神谕已生效");
  assert.equal(sent.length,count);
  assert.equal(await game.wish(request),"神谕已生效");
  assert.equal(game.powers().coins,initial+63);
  assert.equal(sent.length,count+2);
  for(const call of sent.slice(count)){
    assert.deepEqual(call.savedCredential,approved);
    assert.equal("apiKey" in call,false);
    assert.equal(call.baseURL,local.baseURL);
    assert.equal(JSON.parse(call.body!).model,"main");
  }
  assert.deepEqual(totals(),{input:20*sent.length,output:12*sent.length});
  const restored=mioPlayer(town.restore(e.snapshot()),town);
  t.after(()=>restored.close());
  assert.equal(restored.models.wish,"");
  assert.throws(()=>restored.shareWish(),/先连接/);
  fail();
  assert.match(await game.wish(request),/请求失败/);
  assert.match(game.status.ordinary,/已连接/);
  assert.equal(game.powers().coins,initial+63);
  game.disconnect("ordinary");
  assert.equal(game.models.wish,"");
});

test("神谕不能借表达槽或越过关闭开关，单独连接不跟随交流断开",async t=>{
  const {game,request,speech,connect,sent,storage,disable}=oracle(t);
  storage.setItem(policyKey,JSON.stringify({version:2,rules:{plan:{model:"fee"}}}));
  await assert.rejects(connect(),/任务设置无效/);
  disable();
  for(const name of ["plan","verify"])
    await assert.rejects(connect({[name]:speech}),/任务线路无效/);
  assert.equal(sent.length,0);
  disable("oracle");
  await connect({oracle:{model:"unused"}});
  const n=sent.length;
  assert.ok(sent.every(call=>JSON.parse(call.body!).model!=="unused"));
  assert.throws(()=>game.shareWish(),/关闭/);
  assert.match(await game.wish(request),/未能生效/);
  assert.equal(sent.length,n);
  game.disconnect("ordinary");
  disable();
  await connect({oracle:{model:"reason",effort:"medium"}});
  const before=sent.length;
  game.shareWish();
  assert.equal(sent.length,before);
  assert.equal(await game.wish(request),"神谕已生效");
  assert.equal(sent.length,before+2);
  for(const call of sent.slice(before)){
    assert.equal(call.savedCredential?.slot,"oracle");
    assert.equal(call.baseURL,local.baseURL);
    const body=JSON.parse(call.body!);
    assert.deepEqual([body.model,body.reasoning_effort],["reason","medium"]);
  }
  game.disconnect("ordinary");
  await connect();
  await game.connect("wish","independent","",local);
  assert.throws(()=>game.shareWish(),/已有连接/);
  game.disconnect("ordinary");
  assert.equal(game.models.wish,"independent");
});

test("保存授权仅传任务引用；网站不能调用宿主，桌面错误来源不能回退网页",async t=>{
  const sent:DesktopModelRequest[]=[];
  desktop(t,{modelRequest:async p=>{
    sent.push(p);
    return response(p.operation==="models"?{data:[{id:"unit"}]}:chat("收到"));
  }});
  const key={...approved,slot:"express" as const};
  assert.deepEqual(await discoverProviderModels(local,key),["unit"]);
  assert.equal((await providerCompletion(local,"unit",key,"s","p",64)).text,"收到");
  assert.equal(sent.length,2);
  for(const message of sent){
    assert.equal("apiKey" in message,false);
    assert.deepEqual(message.savedCredential,key);
    assert.equal(message.baseURL,local.baseURL);
  }
  let web=0;
  const browser=async()=>{web++;return Response.json({data:[{id:"browser"}]});};
  const discover=(key:string|SavedModelCredential)=>discoverProviderModels(local,key,undefined,browser);
  const where=(href:string)=>Object.defineProperty(globalThis,"location",{value:new URL(href),configurable:true});
  where("shoujo://elsewhere/index.html");
  await assert.rejects(discover(""),/桌面/);
  where("https://game/index.html");
  await assert.rejects(discover(key),/Windows 桌面版/);
  assert.equal(web,0);
  assert.deepEqual(await discover(""),["browser"]);
  assert.equal(web,1);
  where("shoujo://game/index.html");
  replaceGlobal(t,"window",{});
  await assert.rejects(discover(""),/桌面/);
  assert.equal(sent.length,2);
  assert.equal(web,1);
});
test("取消只中止对应 IPC，另一笔超时单独撤销，后续 429 不泄漏正文",async t=>{
  const started:string[]=[],cancelled:string[]=[];
  desktop(t,{modelRequest:p=>{
    started.push(p.id);
    if(started.length<=2)return new Promise(()=>{});
    return Promise.resolve({status:429,text:"private upstream"});
  },cancelModel:async id=>{cancelled.push(id);}});
  const user=new AbortController();
  const guard=setTimeout(()=>{},2000);
  t.after(()=>{clearTimeout(guard);});
  const first=assert.rejects(discoverProviderModels(local,"",user.signal),/取消或超时/);
  const second=assert.rejects(discoverProviderModels(local,"",AbortSignal.timeout(25)),/取消或超时/);
  assert.equal(started.length,2);
  user.abort();
  await first;
  assert.deepEqual(cancelled,[started[0]]);
  await second;
  assert.deepEqual(cancelled,started);
  await assert.rejects(discoverProviderModels(local,""),{message:"服务 HTTP 429"});
  assert.equal(cancelled.length,2);
});

test("原生导出分别返回取消、写入异常和成功，不显示系统路径",async t=>{
  const files:unknown[]=[];
  desktop(t,{exportJson:async payload=>{
    files.push(payload);
    if(files.length===2)throw Error("private path");
    return files.length===3;
  }});
  const request=()=>downloadFile("进度.json","{}");
  assert.equal(await request(),false);
  await assert.rejects(request(),{message:"文件未能写入，请检查保存位置。"});
  assert.equal(await request(),true);
  assert.deepEqual(files,Array(3).fill({name:"进度.json",text:"{}"}));
});

function latch(){
  let release!:()=>void;
  const done=new Promise<void>(resolve=>{release=resolve;});
  return {done,release};
}
test("准备退出须等到进行中的操作、检查点和时间线全部落盘，不写成手动存档",async t=>{
  const action=latch(),checkpoint=latch(),timeline=latch(),records:string[]=[];
  const runtime=playerRuntime(new Date(DAY_MS),()=>0,{read:()=>null,write:async text=>{
    await checkpoint.done;
    records.push(text);
  }},false,true,undefined,()=>DAY_MS,{read:()=>null,write:()=>timeline.done});
  t.after(()=>{action.release();checkpoint.release();timeline.release();runtime.close();});
  const saved=runtime.save(),time=readManualRecord(saved).snapshot.world.nowMs;
  runtime.load(saved);
  const work=runtime.interact(async()=>action.done);
  runtime.suspend();
  let settled=false;
  const closing=runtime.settled().then(()=>{settled=true;});
  await flush();
  assert.equal(settled,false);
  action.release();
  await work;
  checkpoint.release();
  await flush();
  assert.equal(settled,false);
  timeline.release();
  await closing;
  assert.ok(settled&&records.length);
  for(const source of records){
    assert.equal(readRuntimeCache(source).snapshot.world.nowMs,time);
    assert.throws(()=>readManualRecord(source),/格式/);
  }
});
test("退出写失败保持冻结，取消退出后在线时钟继续",async t=>{
  let ms=0;
  const wall=()=>DAY_MS+ms;
  const runtime=playerRuntime(new Date(wall()),()=>ms,{read:()=>null,write:async()=>{throw Error("disk");}},false,true,undefined,wall);
  t.after(()=>runtime.close());
  runtime.suspend();
  await assert.rejects(runtime.settled(),/尚未全部保留/);
  const frozen=runtime.observe().time;
  ms+=5000;
  runtime.tick();
  assert.equal(runtime.observe().time,frozen);
  await runtime.resume();
  ms+=2000;
  runtime.tick();
  assert.ok(runtime.observe().time>frozen);
});

const privateThought="内部推理不可见";
function envelope(protocol:ModelProtocol,finish:string,text:string,refusal=false){
  if(protocol==="chat")return {choices:[{finish_reason:finish,message:{content:text,reasoning_content:privateThought}}]};
  if(protocol==="anthropic")return {stop_reason:finish,content:[{type:"thinking",thinking:privateThought},{type:"text",text}]};
  const part=refusal?{type:"refusal",refusal:text}:{type:"output_text",text};
  return {status:finish,output:[{type:"reasoning",summary:[{type:"summary_text",text:privateThought}]},
    {type:"message",role:"assistant",content:[part]}]};
}
test("保存后及再次启动，短密钥经拒答返回仍不可见；普通拒答可以诊断",async t=>{
  const secret="qXz7",refusal="这个暂时不想说。",provider={...local,protocol:"responses" as const};
  const packets:DesktopModelRequest[]=[];
  let send!:(r:DesktopModelRequest)=>Promise<{status:number;text:string}>;
  desktop(t,{modelRequest:req=>{packets.push(req);return send(req);}});
  for(const reopening of [false,true]){
    const {game,e}=player(t);
    e.advanceVirtual(45*MINUTE);
    const requests:string[]=[];
    let ready=reopening,answer=secret,finish="completed";
    const host=createModelHost({
      resolveSaved:(key:SavedModelCredential,binding:{base:string;protocol:string})=>{
        assert.ok(ready);
        assert.equal(key.profile,approved.profile);
        assert.equal(key.lane,"ordinary");
        assert.equal(binding.base,local.baseURL);
        assert.equal(binding.protocol,provider.protocol);
        return secret;
      },
      fetcher:async(url:string,init:RequestInit)=>{
        assert.equal(url,local.baseURL+"/responses");
        assert.equal(new Headers(init.headers).get("authorization"),"Bearer "+secret);
        const body=JSON.parse(String(init.body));
        const input=Array.isArray(body.input)?body.input.at(-1).content:body.input;
        requests.push(body.model);
        return Response.json(input.startsWith("返回 {")?envelope("responses","completed",'{"ok":true}'):
          envelope("responses",finish,answer,true));
      },
    });
    host.select("connect",[provider]);
    send=p=>host.run(p);
    game.diagnostics.configure(true);
    await game.connect("ordinary","base",reopening?approved:secret,provider,{express:{model:"reply"}},reopening?undefined:async()=>{
      assert.equal(requests.length,2);
      ready=true;
      return approved;
    });
    assert.equal(requests.length,2);
    for(const [line,text,status,visible] of [
      ["你听见了吗？",secret,"completed",undefined],
      ["有件事想说。",refusal,"completed","completed"],
      ["还在吗？",refusal,secret,"unknown"],
    ] as const){
      answer=text;
      finish=status;
      const before=packets.length;
      const feedback=await game.say(line);
      const calls=packets.slice(before);
      assert.equal(calls.length,1);
      assert.equal(calls[0]!.savedCredential?.slot,"express");
      assert.ok(!("apiKey" in calls[0]!));
      assert.equal(requests.at(-1),"reply");
      const turn=Object.values(interactionView(e).turns).find(r=>r.input===line)!;
      assert.equal(turn.reply,null);
      const trace=game.diagnostics.entries().find(item=>item.turn===turn.id&&item.task==="express")!;
      assert.equal(trace.status,"failed");
      assert.equal(trace.response,visible?refusal:undefined);
      assert.equal(trace.finish,visible);
      assert.ok(trace.transportFailure);
      const all=JSON.stringify([feedback,game.journal(),game.diagnostics.entries(),writeManualSave(e.snapshot()),
        localStorage.getItem("shoujo.model.tokens.v1")]);
      assert.ok(!all.includes(secret)&&!all.includes(privateThought));
    }
    host.reset();
  }
});

for(const [protocol,complete,other,direct] of [
  ["chat","stop",["length","error"],false],
  ["chat","stop",["aborted","insufficient_system_resource"],true],
  ["responses","completed",["incomplete"],false],
  ["anthropic","end_turn",["max_tokens","model_context_window_exceeded"],false],
] as const)test((direct?"官方手填":protocol)+" 只暴露可公开的状态码，不泄漏上游私有值",async t=>{
  const secret="nQz7",published="公开文字",trace=createModelDiagnostics();
  trace.configure(true);
  t.after(()=>trace.close());
  const failed="upstream private";
  let reply:Response;
  const host=createModelHost({resolveSaved:()=>secret,fetcher:async()=>reply});
  host.select("connect",[{protocol,baseURL:direct?"https://api.deepseek.com":local.baseURL}]);
  const submitted:DesktopModelRequest[]=[];
  desktop(t,{modelRequest:p=>{submitted.push(p);return host.run(p);}});
  for(const raw of [secret,complete,...other,null]){
    const name="status-"+submitted.length;
    const diagnostic=trace.begin({job:name,turn:name,actor:"lead",task:"express",at:0,input:"来话",attempt:1})!;
    const status=raw===null?429:200;
    reply=Response.json(raw===null?{error:{message:secret+failed}}:envelope(protocol,raw,published),
      {status,statusText:failed,headers:{"Retry-After":secret}});
    const provider=direct?providerPresets.deepseek:{protocol,baseURL:local.baseURL};
    const r=providerCompletion(provider,"unit",direct?secret:{...approved,slot:"express"},"s","来话",80,undefined,noNetwork,[],diagnostic.wire);
    if(raw===complete)assert.equal((await r).text,published);
    else await assert.rejects(r,raw===null?/429/:/完整文本/);
    const row=trace.entries()[0]!;
    assert.equal(row.job,name);
    assert.equal(row.finish,raw===null?undefined:raw===secret?"unknown":raw);
    assert.equal(row.response,raw===null?undefined:published);
    const logged=JSON.stringify(row);
    for(const term of [secret,privateThought,failed])assert.ok(!logged.includes(term));
    assert.equal("apiKey" in submitted.at(-1)!,direct);
    assert.equal("savedCredential" in submitted.at(-1)!,!direct);
  }
  for(const value of [null,{toString:()=>secret}])assert.equal(diagnosticFinish(protocol,value),"unknown");
});

test("预设与手填完整地址使用同一协议；截断、HTTP 错误和正常回执各计一次",async t=>{
  const samples=[
    response(chat("不完整",{prompt_tokens:11,completion_tokens:4},"length")),
    response({usage:{prompt_tokens:2,completion_tokens:1}},400),
    response(chat('{"ok":true}',{prompt_tokens:6,completion_tokens:1})),
  ];
  let count=0;
  const payloads:string[]=[];
  desktop(t,{modelRequest:async p=>{
    assert.equal(p.baseURL,providerPresets.deepseek.baseURL);
    payloads.push(p.body!);
    return samples[count++%samples.length]!;
  }});
  const {game}=player(t);
  for(const route of [providerPresets.deepseek,{protocol:"chat" as const,baseURL:"https://api.deepseek.com/chat/completions"}]){
    const connect=()=>game.connect("ordinary","official","fixture-private",route);
    const previous=totals();
    await assert.rejects(connect(),/完整文本/);
    assert.deepEqual(totals(),{input:previous.input+11,output:previous.output+4});
    await assert.rejects(connect(),/HTTP 400/);
    assert.deepEqual(totals(),{input:previous.input+13,output:previous.output+5});
    await connect();
    assert.deepEqual(totals(),{input:previous.input+19,output:previous.output+6});
    game.disconnect("ordinary");
  }
  assert.equal(count,6);
  assert.equal(new Set(payloads).size,1);
  const probe=JSON.parse(payloads[0]!);
  assert.equal(probe.max_tokens,4096);
  assert.ok(!("thinking" in probe),"服务默认不能被客户端强制关闭");
});
