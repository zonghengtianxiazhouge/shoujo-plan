import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { DAY_MS } from "../src/core/clock.ts";
import { InteractionRunner } from "../src/adapters/interaction-runner.ts";
import { protectModelTrace,redactConnectionKeys } from "../src/adapters/model-trace-boundary.ts";
import { providerCompletion,type ModelProtocol } from "../src/adapters/provider-api.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { command } from "../src/interaction/runtime.ts";
import { BEGIN,WORK,interactionView } from "../src/interaction/state.ts";
import { createModelDiagnostics } from "../src/model/diagnostics.ts";
import { interactionMock } from "../src/model/interaction-mock.ts";
import { flashSettings } from "../src/model/tasks.ts";
import { mechanismTown } from "./fixtures/mechanism-town.ts";
import { chat } from "./fixtures/model-wire.ts";

const ticket=(attempt=1,turn="voice")=>({
  turn,attempt,actor:"lead",task:"express" as const,at:0,job:"say-"+turn,input:"今天还好吗？",
});
function observe(enabled=true){
  const d=createModelDiagnostics();
  assert.equal(d.begin(ticket()),undefined);
  d.configure(enabled);
  return d;
}
test("尝试独立；读侧不能改记录，淘汰、清空和重新启用不会收到旧回调",()=>{
  const d=observe();
  const previous=d.begin(ticket())!,second=d.begin(ticket(2))!;
  second.wire.response({finish:"stop",text:"第二次"});
  const rows=d.entries();
  assert.deepEqual(rows.map(r=>[r.attempt,r.response]),[[2,"第二次"],[1,undefined]]);
  rows[0]!.response="改写";
  assert.equal(d.entries()[0]!.response,"第二次");
  for(let i=0;i<28;i++)d.begin(ticket(1,String(i)));
  const before=d.entries();
  assert.equal(before.length,24);
  assert.equal(before.at(-1)?.turn,"4");
  previous.wire.failure("已淘汰");
  assert.deepEqual(d.entries(),before);
  for(const clear of [d.clear,()=>{d.configure(false);d.configure(true);}]){
    const prior=d.begin(ticket())!;
    clear();
    const current=d.begin(ticket())!;
    current.update({status:"新尝试"});
    prior.update({status:"迟到"});
    prior.wire.response({finish:"stop",text:"不应出现"});
    assert.equal(d.entries()[0]?.status,"新尝试");
    assert.equal(d.entries()[0]?.response,undefined);
  }
  d.close();
  assert.equal(d.enabled,false);
  assert.deepEqual(d.entries(),[]);
});

test("来话、原始请求、嵌套转义、决定、失败详情和最终对白使用同一脱敏边界",()=>{
  const d=observe(),secret='private-"token"/\\value';
  const trace=protectModelTrace(d.begin,{...ticket(),input:secret},s=>redactConnectionKeys(s,[secret]))!;
  const inner=JSON.stringify({text:"保留原句",secret});
  trace.wire.request("chat",JSON.stringify({prompt:inner}),"https://service.invalid");
  trace.wire.response({text:"Bearer sensitive-token "+inner,finish:"stop"});
  trace.wire.failure(encodeURIComponent(secret));
  trace.update({assembly:inner,decision:secret,parsed:inner,finalText:"收到："+secret});
  const [row]=d.entries();
  assert.ok(row);
  for(const field of [row.input,row.request,row.response,row.transportFailure,row.assembly,row.decision,row.parsed,row.finalText]){
    assert.match(field??"",/已隐去密钥/);
    assert.doesNotMatch(field??"",/private-|sensitive-token/);
  }
  assert.match(row.request!,/保留原句/);
  assert.equal(row.endpoint,"https://service.invalid");
  assert.ok(!Object.hasOwn(d,"rememberSecrets"));
});

const raw='  ' + String.fromCharCode(96).repeat(3)+'json\n{"say":"给你看看。"}\n'+String.fromCharCode(96).repeat(3)+'  ';
const privateText="hidden-internal-thought";
const fixture:Record<ModelProtocol,unknown>={
  chat:{choices:[{finish_reason:"stop",message:{content:raw,reasoning_content:privateText}}]},
  responses:{status:"completed",output:[{type:"reasoning",summary:[{text:privateText}]},
    {type:"message",role:"assistant",content:[{type:"output_text",text:raw}]}]},
  anthropic:{stop_reason:"end_turn",content:[{type:"thinking",thinking:privateText},{type:"text",text:raw}]},
};
for(const protocol of ["responses","chat","anthropic"] as const)test(protocol+" 记录实际载荷和整理前的正文，不记认证头或思考内容",async()=>{
  const d=observe(),wire=d.begin(ticket())!.wire,requests:string[]=[];
  const response=await providerCompletion({protocol,baseURL:"https://fixture.invalid/v1"},"unit","private-key",
    "规则","原话",64,undefined,async(_url,init)=>{
      requests.push(String(init?.body));
      const headers=new Headers(init?.headers);
      assert.match(headers.get(protocol==="anthropic"?"x-api-key":"authorization")!,/private-key/);
      return Response.json(fixture[protocol]);
    },[],wire);
  const [record]=d.entries();
  assert.equal(response.text,'{"say":"给你看看。"}');
  assert.deepEqual(requests,[record?.request]);
  assert.equal(record?.response,raw);
  assert.equal(record?.endpoint,"https://fixture.invalid");
  assert.doesNotMatch(JSON.stringify(record),/private-key|hidden-internal-thought/);
});

test("发布配置禁用诊断，主动打开无效",async()=>{
  const {build}=await import("esbuild");
  const source=fileURLToPath(new URL("../src/model/diagnostics.ts",import.meta.url));
  const compiled=await build({entryPoints:[source],bundle:true,platform:"node",format:"esm",write:false,
    define:{__SHOUJO_MODEL_DEBUG__:"false"}});
  const url="data:text/javascript;base64,"+Buffer.from(compiled.outputFiles[0]!.contents).toString("base64");
  const release=await import(url) as typeof import("../src/model/diagnostics.ts");
  assert.equal(release.modelDiagnosticsAvailable,false);
  const d=release.createModelDiagnostics();
  d.configure(true);
  assert.equal(d.enabled,false);
  assert.equal(d.begin(ticket()),undefined);
  assert.deepEqual(d.entries(),[]);
});

test("诊断不改变请求或世界；校验通过的可见对白与坏引用分开记录",async()=>{
  async function play(capture:boolean){
    const town=mechanismTown(),e=town.start(),d=observe(capture),s=bindMioSession(e,town,undefined,d);
    const sent:string[]=[],valid='{"say":"我在听。","refs":[]}',invalid='{"say":"答非所问","refs":["unavailable"]}';
    let response=valid;
    s.ordinary({async respond(r){
      sent.push(JSON.stringify([r.system,r.history,r.prompt]));
      if(r.task==="understand")return interactionMock.respond(r);
      r.diagnostic?.request("chat",r.prompt,"https://trace.invalid");
      r.diagnostic?.response({finish:"stop",text:response});
      return {text:response};
    }});
    try{
      for(const [input,answer] of [["我想和你分享一件事。",valid],["我今天有件事想告诉你。",invalid]] as const){
        response=answer;
        const before=sent.length;
        await s.say(input);
        if(sent.length-before<2)await s.advance(DAY_MS/24);
        const turn=Object.values(interactionView(e).turns).find(item=>item.input===input)!;
        assert.equal(turn.reply?.text,answer===valid?"我在听。":undefined);
        if(!capture)continue;
        const rows=d.entries().filter(entry=>entry.turn===turn.id);
        assert.deepEqual(rows.map(x=>x.task),["express","understand"]);
        const voice=rows[0]!;
        assert.ok(voice.assembly?.includes("system"));
        assert.equal(voice.response,answer);
        assert.equal(voice.finalText,turn.reply?.text);
        if(answer===valid){
          assert.equal(JSON.parse(voice.parsed!).text,"我在听。");
          assert.match(voice.decision!,/原样送达/);
        }else{
          assert.equal(voice.status,"failed");
          assert.match(voice.decision!,/引用不在本次可见证据中/);
        }
      }
      if(!capture)assert.deepEqual(d.entries(),[]);
      const state=e.snapshot();
      assert.doesNotMatch(JSON.stringify(state),/trace\.invalid|答非所问|程序已确认送达/);
      return {sent,state};
    }finally{s.close();d.close();}
  }
  assert.deepEqual(await play(true),await play(false));
});

for(const stop of ["timeout","close","supersede"] as const)test("不可取消的供应商迟到后不能污染决策和调试结果："+stop,async t=>{
  const town=mechanismTown(),e=town.start(),d=observe();
  let release!:()=>void,enter!:()=>void,finish!:()=>void;
  const waiting=new Promise<void>(r=>{release=r;}),started=new Promise<void>(r=>{enter=r;}),late=new Promise<void>(r=>{finish=r;});
  const signals:AbortSignal[]=[];
  const work={contact:true,accepts:(job:{task:string})=>["understand","express"].includes(job.task),beginDiagnostic:d.begin};
  const first=new InteractionRunner(e,town.options,{defaults:{...flashSettings,timeoutMs:stop==="timeout"?100:4000}},
    {deepseek:{async respond(req){
      if(req.task==="understand")return interactionMock.respond(req);
      return providerCompletion({protocol:"chat",baseURL:"https://absent.invalid"},"unit","dummy",req.system,req.prompt,128,
        req.signal,async(_url,init)=>{
          signals.push(init!.signal!);
          enter();
          await waiting;
          return Response.json(chat('{"say":"迟到的回复","refs":[]}'));
        },req.history,req.diagnostic).finally(finish);
    }}},1,work);
  t.after(()=>{release();first.close();d.close();});
  const id="inflight";
  command(e,BEGIN,{id,actor:"lead",input:"我今天想和你说一件事。",choice:null});
  await first.run();
  e.advanceVirtual(DAY_MS/24);
  const idle=first.run();
  await started;
  assert.equal(signals[0]?.aborted,false);
  const state=interactionView(e),job=Object.values(state.jobs).find(j=>j.owner===id&&j.task==="express")!;
  assert.equal(job.status,"running");
  if(stop==="supersede"){
    command(e,WORK,{op:"fail",id:job.id,timeline:state.timeline,attempt:job.attempt,task:job.task,error:"interrupted"});
    const replacement=bindMioSession(e,town,undefined,d);
    t.after(()=>replacement.close());
    replacement.ordinary({async respond(){
      return {text:'{"say":"第二次送达。","refs":[]}'};
    }});
    await replacement.retry({kind:"conversation",owner:id});
    assert.equal(interactionView(e).turns[id]?.reply?.text,"第二次送达。");
    release();
  }
  if(stop==="close")first.close();
  await idle;
  await flush();
  const completed=interactionView(e);
  if(stop!=="supersede"){
    assert.equal(signals[0]!.aborted,true);
    assert.equal(completed.turns[id]!.reply,null);
    if(stop==="timeout")assert.equal(completed.jobs[job.id]!.error,"timeout");
    else assert.equal(completed.jobs[job.id]!.status,"running");
  }
  const rows=d.entries().filter(r=>r.job===job.id);
  const old=rows.find(r=>r.attempt===1)!;
  assert.ok(old.request);
  assert.equal(old.status,stop==="timeout"?"timeout":stop==="close"?"cancelled":"superseded");
  assert.equal(old.finalText,undefined);
  assert.equal(old.response,undefined);
  assert.equal(old.finish,undefined);
  if(stop==="supersede")assert.equal(rows.find(r=>r.attempt===2)?.finalText,"第二次送达。");
  else assert.equal(old.result,"未送达");
  const snapshot=e.snapshot();
  release();
  await late;
  assert.deepEqual(e.snapshot(),snapshot);
  assert.deepEqual(d.entries().filter(r=>r.job===job.id),rows);
});
