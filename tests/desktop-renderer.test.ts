import assert from "node:assert/strict";
import {createRequire} from "node:module";
import test, {type TestContext} from "node:test";
import {officialCompletion} from "../src/adapters/chat-completion.ts";
import {discoverProviderModels,providerCompletion} from "../src/adapters/provider-api.ts";
import type {DesktopBridge,DesktopModelRequest} from "../src/adapters/desktop-client.ts";
import type {HistoryMessage} from "../src/model/history-messages.ts";
import {downloadFile} from "../src/player/reading-elements.ts";
import {playerRuntime} from "../src/player/runtime.ts";
import {readRuntimeCache,readManualRecord} from "../src/storage/schemas.ts";

const {prepare}=createRequire(import.meta.url)("../desktop/host-model.cjs");
const chat={choices:[{finish_reason:"stop",message:{content:"fixture"}}]};
const turn=()=>new Promise<void>(resolve=>setImmediate(resolve));
const unavailable:typeof fetch=()=>{throw new Error("unexpected renderer network");};
function fixture(t:TestContext,bridge:Partial<DesktopBridge>,href="shoujo://game/index.html") {
  for(const [key,value] of [["location",new URL(href)],["window",{shoujoDesktop:{version:1,...bridge}}]] as const) {
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else Reflect.deleteProperty(globalThis,key);});
  }
}
test("正式桌面将三种原始协议与旧版官方请求交给宿主；分页和推理参数原样保留",async t=>{
  const calls:DesktopModelRequest[]=[];
  fixture(t,{modelRequest:async p=>{
    calls.push(p);
    const actual=prepare(p);
    assert.ok(["https://fixture.invalid/custom/v1","https://api.deepseek.com"].includes(p.baseURL));
    assert.ok(actual.url.startsWith(p.baseURL+"/"));
    let result:unknown=chat;
    if(p.operation==="models"){
      assert.equal(actual.init.method,"GET");
      assert.equal(actual.init.headers["x-api-key"],"test-only");
      result=p.afterId?{data:[{id:"b"}]}:{data:[{id:"a"}],has_more:true,last_id:"a"};
    } else {
      const body=JSON.parse(actual.init.body);assert.equal(body.model,"unit");
      assert.doesNotMatch(actual.init.body,/test-only/);
      if(p.protocol==="responses"){
        assert.equal(body.input,"words");assert.equal(body.store,false);assert.equal(body.reasoning.effort,"xhigh");assert.equal(body.max_output_tokens,4096);
        result={status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text:"fixture"}]}]};
      } else if(p.protocol==="anthropic"){
        assert.equal(body.messages[0].content,"words");assert.deepEqual(body.thinking,{type:"adaptive"});
        result={stop_reason:"end_turn",content:[{type:"text",text:"fixture"}]};
      } else if(p.baseURL.includes("deepseek")){
        assert.equal(body.response_format.type,"json_object");assert.equal(body.thinking.type,"disabled");
      } else {assert.equal(body.reasoning_effort,"xhigh");assert.equal(body.messages[1].content,"words");}
    }
    return {status:200,text:JSON.stringify(result)};
  }});
  const baseURL="https://fixture.invalid/custom/v1";
  assert.deepEqual(await discoverProviderModels({protocol:"anthropic",baseURL:baseURL+"/models/"},"test-only",undefined,unavailable),["a","b"]);
  for(const protocol of ["chat","responses","anthropic"] as const)
    assert.equal((await providerCompletion({protocol,baseURL,effort:"xhigh"},"unit","test-only","system","words",128,undefined,unavailable)).text,"fixture");
  assert.equal((await officialCompletion("unit","test-only","system","words",80,undefined,new URL("https://unused.invalid/chat/completions"))).text,"fixture");
  assert.equal(calls.length,6);assert.equal(new Set(calls.map(r=>r.id)).size,6);
});
test("桌面请求取消/超时中止宿主任务；HTTP 错误不展示供应商原文", async t=>{
  let first="",cancelled="";
  fixture(t,{modelRequest:p=>{
    if(!first) {first=p.id;return new Promise(()=>{});}
    return Promise.resolve({status:429,text:"private-provider-diagnostics"});
  },cancelModel:async id=>{cancelled=id;}});
  // Keep Node's event loop alive while the browser-compatible timeout signal fires.
  const hold=setTimeout(()=>{},1000);
  const cfg={protocol:"chat",baseURL:"https://fixture.invalid"} as const;
  try {
    await assert.rejects(discoverProviderModels(cfg,"",AbortSignal.timeout(15),unavailable),/取消或超时/);
    assert.ok(first);assert.equal(cancelled,first);
    await assert.rejects(discoverProviderModels(cfg,"",undefined,unavailable),/^Error: 服务 HTTP 429$/);
  } finally {clearTimeout(hold);}
});
test("三种桌面原生协议使用有顺序的角色历史，凭证仍由已验证的宿主绑定", async t=>{
  const seen:string[]=[];
  const history:HistoryMessage[]=[{role:"user",content:"历史来话𠮷"},{role:"assistant",content:"实送原话"}];
  fixture(t,{ modelRequest:async p=>{
    const actual=prepare(p),body=JSON.parse(actual.init.body);
    const expected=[...history,{role:"user",content:"本轮"}];
    seen.push(p.protocol);
    assert.doesNotMatch(actual.init.body,/test-only/);
    if(p.protocol==="responses"){
      assert.deepEqual(body.input,expected); assert.equal(body.store,false);
      return {status:200,text:JSON.stringify({status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text:"fixture"}]}]})};
    }
    if(p.protocol==="anthropic"){
      assert.deepEqual(body.messages,expected);
      return {status:200,text:JSON.stringify({stop_reason:"end_turn",content:[{type:"text",text:"fixture"}]})};
    }
    assert.deepEqual(body.messages,[{role:"system",content:"system"},...expected]);
    return {status:200,text:JSON.stringify(chat)};
  } });
  for(const protocol of ["chat","responses","anthropic"] as const)
    await providerCompletion({protocol,baseURL:"https://fixture.invalid/v1"},"unit","test-only","system","本轮",128,undefined,unavailable,history);
  assert.deepEqual(seen,["chat","responses","anthropic"]);
});
test("桌面 IPC 缺失时不能回退网页 fetch，其他站点也不获取桌面桥",async t=>{
  let network=0,ipc=0;
  fixture(t,{modelRequest:async()=>{ipc++;return {status:200,text:"{}"};}}, "shoujo://elsewhere/index.html");
  const cfg={protocol:"chat",baseURL:"https://fixture.invalid"} as const;
  const transport=async()=>{network++;return Response.json({data:[{id:"html"}]});};
  await assert.rejects(discoverProviderModels(cfg,"",undefined,transport),/桌面/);
  assert.equal(network,0);assert.equal(ipc,0);
  Object.defineProperty(globalThis,"location",{value:new URL("https://example.invalid/index.html"),configurable:true});
  assert.deepEqual(await discoverProviderModels(cfg,"",undefined,transport),["html"]);assert.equal(ipc,0);
});
test("原生手动导出：取消不报成功，文件写入失败不显示路径和具体系统错误",async t=>{
  let calls=0;
  fixture(t,{exportJson:async file=>{
    assert.equal(file.name,"存档.json");assert.equal(file.text,"{}");
    if(++calls===1)return false;if(calls===2)throw Error("private filesystem path");return true;
  }});
  assert.equal(await downloadFile("存档.json","{}"),false);
  await assert.rejects(downloadFile("存档.json","{}"),/^Error: 文件未能写入，请检查保存位置。$/);
  assert.equal(await downloadFile("存档.json","{}"),true);
});
test("退出等到旧操作、时间线和运行记录落盘，不产生新的正式存档",async()=>{
  let release!:()=>void,shelfCommit!:()=>void,finalCommit!:()=>void;
  const io=new Promise<void>(resolve=>{finalCommit=resolve;});
  const shelf=new Promise<void>(resolve=>{shelfCommit=resolve;});
  const rows:string[]=[];
  const runtime=playerRuntime(new Date(86400000),()=>0,{read:()=>null,write:async data=>{await io;rows.push(data);}},false,true,
    undefined,()=>86400000,{read:()=>null,write:()=>shelf});
  const manual=runtime.save();
  runtime.load(manual); // Existing manual schema; a fork writes the separate timeline shelf.
  const interaction=runtime.interact(async()=>await new Promise<void>(resolve=>{release=resolve;}));
  runtime.suspend();
  let finished=false;
  const closing=runtime.settled().then(()=>{finished=true;});
  await turn();assert.equal(finished,false);
  release();await interaction;finalCommit();await turn();assert.equal(finished,false);
  shelfCommit();await closing;
  assert.ok(rows.length);for(const row of rows)assert.equal(readRuntimeCache(row).snapshot.world.nowMs,readManualRecord(manual).snapshot.world.nowMs);
  assert.throws(()=>readManualRecord(rows.at(-1)!),/格式/);
});
test("缓存失败不能假报退出已保存；取消退出后恢复在线时钟",async()=>{
  let mono=0,wall=86400000;
  const runtime=playerRuntime(new Date(wall),()=>mono,{read:()=>null,write:async()=>{throw Error("disk failure");}},false,true,undefined,()=>wall);
  runtime.suspend();await assert.rejects(runtime.settled(),/尚未全部保留/);
  const stopped=runtime.observe().time;mono+=5000;runtime.tick();assert.equal(runtime.observe().time,stopped);
  await runtime.resume();mono+=2000;wall+=2000;runtime.tick();assert.ok(runtime.observe().time>stopped);
});
