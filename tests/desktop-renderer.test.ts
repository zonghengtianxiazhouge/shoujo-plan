import assert from "node:assert/strict";
import {createRequire} from "node:module";
import test, {type TestContext} from "node:test";
import {officialCompletion} from "../src/adapters/chat-completion.ts";
import {discoverProviderModels,providerCompletion} from "../src/adapters/provider-api.ts";
import type {DesktopBridge,DesktopModelRequest} from "../src/adapters/desktop-client.ts";
import type {HistoryMessage} from "../src/model/history-messages.ts";
import {downloadFile} from "../src/player/reading-elements.ts";
import {playerRuntime} from "../src/player/runtime.ts";
import {readRuntimeCache,readManualRecord,writeManualSave} from "../src/storage/schemas.ts";
import {SkyVolume} from "../src/life3d/walk/sky-volume.ts";
import {officialTown} from "../src/app/town-session.ts";
import {policyKey} from "../src/app/model-policy.ts";
import {totals} from "../src/app/model-meter.ts";
import {mioPlayer} from "../src/player/mio.ts";
import {interactionMock} from "../src/model/interaction-mock.ts";
import {DAY_MS} from "../src/core/clock.ts";
import {interactionView} from "../src/interaction/state.ts";
import type {SavedModelCredential} from "../src/adapters/model-profile.ts";
import {createModelDiagnostics} from "../src/model/diagnostics.ts";
import {diagnosticFinish} from "../src/adapters/model-finish-status.ts";

const {prepare,createModelHost}=createRequire(import.meta.url)("../desktop/host-model.cjs");
const chat={choices:[{finish_reason:"stop",message:{content:"fixture"}}]};
const turn=()=>new Promise<void>(resolve=>setImmediate(resolve));
const unavailable:typeof fetch=()=>{throw new Error("unexpected renderer network");};
function fixture(t:TestContext,bridge:Partial<DesktopBridge>,href="shoujo://game/index.html") {
  const data=new Map<string,string>();
  const localStorage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)};
  for(const [key,value] of [["localStorage",localStorage],["location",new URL(href)],["window",{localStorage,shoujoDesktop:{version:1,...bridge}}]] as const) {
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else Reflect.deleteProperty(globalThis,key);});
  }
}
test("光追按位置缓存，换层隐藏旧光场，离开的场景忽略迟到结果",async t=>{
  const calls:number[][]=[];
  type Tile={backend:"CPU"|"CUDA";values:Uint8Array};
  let answer!:(v:Tile|null)=>void;
  fixture(t,{townLight:(x,y,z)=>{
    calls.push([x,y,z]);
    return new Promise<Tile|null>(resolve=>{answer=resolve;});
  }});
  localStorage.setItem("shoujo:town-tracing:v1","on");
  const canvas=Object.assign(new EventTarget(),{dataset:{}}) as HTMLCanvasElement;
  const sky=new SkyVolume(),tile=sky.uniforms.skyTile.value;
  sky.sample(canvas,1,0,3);sky.sample(canvas,1,0,3);
  assert.equal(canvas.dataset.tracing,"pending");
  assert.deepEqual(calls,[[0,0,4]]);
  answer({backend:"CPU",values:new Uint8Array(65536).fill(7)});await turn();
  sky.sample(canvas,3,0,4);
  assert.equal(canvas.dataset.tracing,"CPU");
  assert.equal(tile.w,1);assert.equal(calls.length,1);
  sky.sample(canvas,3,3.6,4);
  assert.equal(tile.w,0);assert.deepEqual(calls[1],[4,4,4]);
  sky.dispose();
  answer({backend:"CUDA",values:new Uint8Array(65536).fill(8)});await turn();
  assert.equal(tile.w,0);
  const other=new SkyVolume();
  other.sample(canvas,0,0,0);
  answer(null);await turn();
  other.sample(canvas,0,0,0);
  assert.equal(canvas.dataset.tracing,"unavailable");
  assert.equal(calls.length,3);
  other.dispose();
});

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
test("同一路线的完整地址和基础地址在选择、请求、验证去重时识别为同一服务",async t=>{
  const requests:string[]=[];
  const host=createModelHost({fetcher:async(url:string)=>{
    requests.push(url);
    return Response.json({choices:[{finish_reason:"stop",message:{content:'{"ok":true}'}}]});
  }});
  const base="https://fixture.invalid/custom/v1",root={baseURL:base+"///chat/completions/",protocol:"chat" as const};
  host.select("connect",[root]);
  fixture(t,{modelRequest:p=>host.run(p)});
  const town=officialTown(),game=mioPlayer(town.start(undefined,"aoniwa"),town);
  t.after(()=>game.close());
  await game.connect("ordinary","unit","",undefined,root,{express:{provider:{...root,baseURL:base},model:"unit",key:""}});
  assert.deepEqual(requests,[base+"/chat/completions"]);
});
test("共用已存服务按凭证来源验证，重连和补开同学不重验，实际发包保留任务授权",async t=>{
  const saved={lane:"ordinary",profile:"00000000-0000-4000-8000-000000000006",slot:"root"} as const;
  const provider={protocol:"chat",baseURL:"http://127.0.0.1:18000/v1"} as const;
  const seen:DesktopModelRequest[]=[];
  fixture(t,{modelRequest:async p=>{
    seen.push(p);
    const prompt=JSON.parse(p.body!).messages.at(-1).content;
    const answer=prompt.startsWith("返回 {")?{ok:true}:{mind:"嗯。",say:"听见了。",do:null,mood:null};
    return {status:200,text:JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify(answer)}}]})};
  }});
  const town=officialTown(),e=town.start(undefined,"aoniwa"),game=mioPlayer(e,town);
  t.after(()=>game.close());
  e.advanceVirtual(45*60000);
  const row={provider,model:"unit",key:saved};
  // understand is probed first, but express does not borrow its model grant.
  const shared={...row,using:"understand" as const};
  await game.connect("ordinary","unit",saved,{},provider,{
    understand:row,express:shared,daily:row,social:shared,growth:{...shared,model:"second"},
  });
  const routes=()=>seen.map(p=>[p.savedCredential?.slot,JSON.parse(p.body!).model]);
  assert.deepEqual(routes(),[["understand","unit"],["root","unit"],["growth","second"],["daily","unit"]]);
  await game.schoolLife.setActive(true);
  assert.equal(seen.length,4);
  await game.say("能听见吗？");
  assert.deepEqual(routes()[4],["express","unit"]);
  game.disconnect("ordinary");
  seen.length=0;
  const typed={...shared,key:"shared-fixture"};
  await game.connect("ordinary","unit","main-fixture",{},provider,{
    understand:{...row,key:typed.key},express:typed,social:typed,
  },async()=>saved);
  assert.equal(seen.length,2);
  await game.schoolLife.setActive(true);
  assert.equal(seen.length,2,"记住配置后，后补开启的同学仍共用已验证的服务");
});
test("神谕只在明确选择后沿用正式默认授权，逐次统计实际 Token，断开、换档和独立服务互不串线",async t=>{
  const seen:DesktopModelRequest[]=[];
  const root={protocol:"chat",baseURL:"http://127.0.0.1:18000/v1"} as const;
  const voice={...root,baseURL:root.baseURL+"/voice"};
  const saved={lane:"ordinary",profile:"00000000-0000-4000-8000-000000000005",slot:"root"} as const;
  const plan={operations:[{op:"gift",actor:"lead",key:"cny",quantity:3}]};
  let fail=false;
  fixture(t,{modelRequest:async p=>{
    seen.push(p);
    const prompt=JSON.parse(p.body!).messages.at(-1).content;
    if(fail)throw Error("fixture");
    const answer=prompt.startsWith("返回 {")?{ok:true}:JSON.parse(prompt).candidate?{kind:"match"}:{kind:"plan",plan};
    return {status:200,text:JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify(answer)}}],
      usage:{prompt_tokens:20,completion_tokens:12}})};
  }});
  const town=officialTown(),engine=town.start(undefined,"aoniwa");
  engine.advanceVirtual(6*DAY_MS);
  const game=mioPlayer(engine,town),request="请给澪三块钱作零用。";
  t.after(()=>game.close());
  assert.ok(game.powers().oracle);
  const split={express:{provider:voice,model:"speech",key:saved}};
  async function connect(rules={},overrides:Parameters<typeof game.connect>[5]=split){
    localStorage.setItem(policyKey,JSON.stringify({version:2,rules}));
    await game.connect("ordinary","main",saved,undefined,root,overrides);
  }
  await connect();
  const before=seen.length,initial=game.powers().coins!;
  assert.match(await game.wish(request),/未能生效/);
  game.shareWish();assert.throws(()=>game.shareWish(),/已有连接/);
  assert.equal(await game.wish("给澪 60 元"),"神谕已生效");
  assert.equal(await game.wish("让澪的公寓下雨"),"神谕已生效");
  assert.equal(seen.length,before);
  assert.equal(await game.wish(request),"神谕已生效");
  assert.equal(game.powers().coins,initial+63);
  assert.equal(seen.length,before+2);
  assert.deepEqual(totals(),{input:20*seen.length,output:12*seen.length});
  for(const p of seen.slice(before)){
    assert.deepEqual(p.savedCredential,{...saved,slot:"root"});
    assert.equal("apiKey" in p,false);
    assert.equal(p.baseURL,root.baseURL);assert.equal(JSON.parse(p.body!).model,"main");
  }
  const restored=mioPlayer(town.restore(engine.snapshot()),town);
  try{assert.equal(restored.models.wish,"");assert.throws(()=>restored.shareWish(),/先连接/);}finally{restored.close();}
  fail=true;assert.match(await game.wish(request),/请求失败/);fail=false;
  assert.match(game.status.ordinary,/已连接/);assert.equal(game.powers().coins,initial+63);
  game.disconnect("ordinary");assert.equal(game.models.wish,"");
  await assert.rejects(connect({plan:{model:"other"}}),/任务设置无效/);
  // A task in the old connection form is a real binding too; matching
  // the model or even the URL is insufficient for a different credential.
  for(const overrides of [{...split,plan:{provider:root,model:"speech",key:saved}},
    {...split,verify:{provider:voice,model:"speech",key:saved}}]){
    await connect({},overrides);const count=seen.length;
    assert.throws(()=>game.shareWish(),/单独连接/);
    assert.match(await game.wish(request),/未能生效/);
    assert.equal(seen.length,count);game.disconnect("ordinary");
  }
  // In the new form a voice override must never capture the default oracle.
  for(const oracle of [undefined,{model:"oracle",effort:"medium" as const}]){
    localStorage.setItem(policyKey,JSON.stringify({version:2,rules:{}}));
    await game.connect("ordinary","main",saved,undefined,root,{...split,...oracle?{oracle}:{}});
    const count=seen.length;
    game.shareWish();
    assert.equal(seen.length,count);
    assert.equal(await game.wish(request),"神谕已生效");
    assert.equal(seen.length,count+2);
    for(const p of seen.slice(count)){
      assert.equal(p.baseURL,root.baseURL);
      assert.equal(JSON.parse(p.body!).model,oracle?.model??"main");
      assert.equal(p.savedCredential?.slot,oracle?"oracle":"root");
      if(oracle)assert.equal(JSON.parse(p.body!).reasoning_effort,"medium");
    }
    game.disconnect("ordinary");
  }
  localStorage.setItem(policyKey,JSON.stringify({version:2,rules:{oracle:{enabled:false}}}));
  await game.connect("ordinary","main",saved,undefined,root,split);
  const count=seen.length;
  assert.throws(()=>game.shareWish(),/关闭/);
  assert.match(await game.wish(request),/未能生效/);assert.equal(seen.length,count);
  game.disconnect("ordinary");
  await connect();await game.connect("wish","independent","",undefined,root);
  assert.throws(()=>game.shareWish(),/已有连接/);
  game.disconnect("ordinary");assert.equal(game.models.wish,"independent");
});
test("已记住的请求只把对应任务引用发给宿主；离开正式桌面不能回退网络",async t=>{
  const seen:DesktopModelRequest[]=[];
  fixture(t,{modelRequest:async p=>{
    seen.push(p);
    return {status:200,text:JSON.stringify(p.operation==="models"?{data:[{id:"unit"}]}:chat)};
  }});
  const saved={lane:"ordinary",profile:"00000000-0000-4000-8000-000000000001",slot:"express"} as const;
  const target={protocol:"chat",baseURL:"http://127.0.0.1:18000/v1"} as const;
  assert.equal((await providerCompletion(target,"unit",saved,"system","words",64,undefined,unavailable)).text,"fixture");
  assert.deepEqual(await discoverProviderModels(target,saved,undefined,unavailable),["unit"]);
  assert.equal(seen.length,2);
  for(const p of seen){
    assert.equal("apiKey" in p,false);
    assert.deepEqual(p.savedCredential,saved);
    assert.equal(p.baseURL,target.baseURL);
  }
  Object.defineProperty(globalThis,"location",{value:new URL("https://fixture.invalid/index.html"),configurable:true});
  let network=0;
  await assert.rejects(discoverProviderModels(target,saved,undefined,async()=>{network++;return Response.json({});}));
  assert.equal(network,0);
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


test("保存的 Responses 短密钥不能借拒答流入调试、交流记录或存档；正常拒答仍可调试",async t=>{
  const secret="qXz7", refusal="这件事我不想谈。";
  const base="http://127.0.0.1:18000/v1", protocol="responses" as const;
  const provider={baseURL:base,protocol};
  const understood="refusal-test-understand", express="refusal-test-express";
  const saved:SavedModelCredential={lane:"ordinary",profile:"00000000-0000-4000-8000-000000000001",slot:"root"};
  let written=false,probes=0,expressRequests=0,clean=false,echoStatus=false;
  const recorded:DesktopModelRequest[]=[];
  function host(){
    return createModelHost({
      resolveSaved:(ref:SavedModelCredential,binding:{base:string;protocol:string;model:string})=>{
        assert.ok(written);
        assert.equal(ref.profile,saved.profile);
        assert.equal(ref.lane,"ordinary");
        assert.equal(binding.base,base);
        assert.equal(binding.protocol,protocol);
        return secret;
      },
      fetcher:async(url:string,init:RequestInit)=>{
        assert.equal(url,base+"/responses");
        assert.equal((init.headers as Record<string,string>).Authorization,"Bearer "+secret);
        const body=JSON.parse(String(init.body)), input=Array.isArray(body.input)?body.input.at(-1).content:body.input;
        let publicParts:{type:string;text?:string;refusal?:string}[];
        if(input.startsWith("返回 {")){
          probes++;
          publicParts=[{type:"output_text",text:'{"ok":true}'}];
        }else if(body.model===express){
          expressRequests++;
          publicParts=[{type:"refusal",refusal:clean?refusal:secret}];
        }else{
          const result=await interactionMock.respond({task:"understand",data:JSON.parse(input)} as Parameters<typeof interactionMock.respond>[0]);
          publicParts=[{type:"output_text",text:result.text}];
        }
        return Response.json({status:echoStatus&&body.model===express?secret:"completed",output:[
          {type:"reasoning",summary:[{type:"summary_text",text:"不应该送入诊断的内部说明"}]},
          {type:"message",role:"assistant",content:publicParts},
        ]});
      },
    });
  }
  let broker=host();
  fixture(t,{modelRequest:async p=>{recorded.push(p);return broker.run(p);}});
  const definition=officialTown();
  let engine=definition.start(), game=mioPlayer(engine,definition);
  t.after(()=>game.close());
  const taskConnections={express:{model:express}};
  const connect=async(auth:string|SavedModelCredential,reconnect=false)=>{
    game.diagnostics.configure(true);
    broker.select('connect',[provider]);
    const before=probes;
    await game.connect("ordinary",understood,auth,undefined,provider,taskConnections,reconnect?undefined:async()=>{
      assert.equal(probes,before+2);
      written=true;
      return saved;
    });
    assert.equal(probes,before+2,"remembered credentials did not add extra model probes");
  };
  const attempt=async(text:string,exposed:string|undefined,finish?:string)=>{
    const requestCount=recorded.length, before=expressRequests;
    const feedback=await game.say(text);
    if(expressRequests===before)await game.advance(DAY_MS/24);
    assert.equal(expressRequests,before+1);
    assert.ok(recorded.slice(requestCount).every(p=>!("apiKey" in p) && p.savedCredential?.profile===saved.profile));
    const state=interactionView(engine), turn=Object.values(state.turns).find(turn=>turn.input===text)!;
    assert.ok(turn);assert.equal(turn.reply,null);
    const diagnostic=game.diagnostics.entries().find(item=>item.task==="express"&&item.turn===turn.id)!;
    assert.equal(diagnostic.status,"failed");
    assert.equal(diagnostic.response,exposed);
    assert.equal(diagnostic.finish,finish);
    assert.ok(diagnostic.transportFailure);
    const surfaces=JSON.stringify([feedback,game.journal(),game.diagnostics.entries(),writeManualSave(engine.snapshot()),localStorage.getItem("shoujo.model.tokens.v1")]);
    assert.ok(!surfaces.includes(secret));
    assert.ok(!surfaces.includes("不应该送入诊断的内部说明"));
  };
  await connect(secret);
  await attempt("我想和你分享一件事。",undefined);
  game.close();broker.reset();broker=host();
  engine=definition.start();game=mioPlayer(engine,definition);
  await connect(saved,true);
  await attempt("我今天还有件事想告诉你。",undefined);
  clean=true;
  await attempt("我今天看到一件挺新鲜的事。",refusal,"completed");
  echoStatus=true;
  await attempt("又有一件事情想和你说。",refusal,"unknown");
  assert.equal(probes,4);
});


test("三种已记住的协议与旧版手填路线只记录已知状态，不记录上游私有值",async t=>{
  const short="nQz7", base="http://127.0.0.1:18000/v1", responseText="fixture public text";
  const internal="fixture hidden reasoning", http="fixture upstream HTTP response";
  const saved:SavedModelCredential={lane:"ordinary",profile:"00000000-0000-4000-8000-000000000004",slot:"express"};
  const trace=createModelDiagnostics();
  trace.configure(true);
  t.after(()=>trace.close());
  let envelope:unknown, statusCode=200, index=0;
  const submitted:DesktopModelRequest[]=[];
  const host=createModelHost({
    resolveSaved:()=>short,
    fetcher:async()=>Response.json(envelope,{status:statusCode,statusText:http,headers:{"Retry-After":short}}),
  });
  host.select("connect",["chat","responses","anthropic"].map(protocol=>({protocol,baseURL:base})).concat({protocol:"chat",baseURL:"https://api.deepseek.com"}));
  fixture(t,{modelRequest:async p=>{submitted.push(p);return host.run(p);}});
  const output=(type:"chat"|"responses"|"anthropic",finish:string)=>{
    if(type==="chat")return {
      choices:[{finish_reason:finish,message:{role:"assistant",content:responseText,reasoning_content:internal}}],native_finish_reason:short,
    };
    if(type==="responses")return {status:finish,output:[
      {type:"reasoning",summary:[{type:"summary_text",text:internal}]},
      {type:"message",role:"assistant",content:[{type:"output_text",text:responseText}]},
    ]};
    return {stop_reason:finish,content:[{type:"thinking",thinking:internal},{type:"text",text:responseText}]};
  };
  async function observe(protocol:"chat"|"responses"|"anthropic",raw:string,expected:string|undefined,
    successful:boolean,legacy=false){
    envelope=statusCode===200?output(protocol,raw):{error:{message:short+http}};
    const job="privacy-"+index++;
    const diagnostic=trace.begin({job,turn:job,actor:"lead",task:"express",at:0,input:"fixture words",attempt:1})!.wire;
    const result=legacy?officialCompletion("fixture",short,"system","fixture words",80,undefined,undefined,[],diagnostic):
      providerCompletion({baseURL:base,protocol},"fixture",saved,"system","fixture words",80,undefined,unavailable,[],diagnostic);
    if(successful)assert.equal((await result).text,responseText);
    else if(statusCode===200)await assert.rejects(result,legacy?/模型响应无效或被截断/:/模型未返回完整文本/);
    else await assert.rejects(result,/HTTP 429/);
    const observed=trace.entries().find(e=>e.job===job)!;
    assert.equal(observed.finish,expected);
    if(statusCode===200)assert.equal(observed.response,responseText);
    else assert.equal(observed.response,undefined);
    const allowedWithoutKeys=JSON.stringify(observed);
    assert.ok(!allowedWithoutKeys.includes(short) && !allowedWithoutKeys.includes(internal) && !allowedWithoutKeys.includes(http));
    const actual=submitted.at(-1)!;
    assert.equal("apiKey" in actual,legacy);
    assert.equal("savedCredential" in actual,!legacy);
  }
  for(const [protocol,complete,other] of [
    ["chat","stop","length"],["responses","completed","incomplete"],["anthropic","end_turn","max_tokens"],
  ] as const){
    await observe(protocol,short,"unknown",false);
    await observe(protocol,complete,complete,true);
    await observe(protocol,other,other,false);
  }
  await observe("chat",short,"unknown",false,true);
  await observe("chat","stop","stop",true,true);
  await observe("chat","aborted","aborted",false,true);
  await observe("chat","insufficient_system_resource","insufficient_system_resource",false,true);
  await observe("chat","error","error",false);
  await observe("anthropic","model_context_window_exceeded","model_context_window_exceeded",false);
  statusCode=429;
  await observe("responses",short,undefined,false);
  await observe("chat",short,undefined,false,true);
  for(const protocol of ["chat","responses","anthropic"] as const){
    assert.equal(diagnosticFinish(protocol,null),"unknown");
    assert.equal(diagnosticFinish(protocol,{toString:()=>short}),"unknown");
  }
});

test("两种交流入口：截断、HTTP 错误及正常回复中的服务用量逐次记一次",async t=>{
  const samples=[{status:200,text:JSON.stringify({usage:{prompt_tokens:11,completion_tokens:4},choices:[{finish_reason:"length"}]})},
    {status:400,text:JSON.stringify({usage:{prompt_tokens:2,completion_tokens:1}})},
    {status:200,text:JSON.stringify({usage:{prompt_tokens:6,completion_tokens:1},choices:[{finish_reason:"stop",message:{content:'{"ok":true}'}}]})}];
  let i=0;
  fixture(t,{modelRequest:async()=>samples[i++%3]!});
  const town=officialTown(),game=mioPlayer(town.start(undefined,"aoniwa"),town);
  t.after(()=>game.close());
  for(const provider of [undefined,{protocol:"chat" as const,baseURL:"https://api.deepseek.com"}]){
    const send=()=>game.connect("ordinary","official",crypto.randomUUID(),undefined,provider);
    await assert.rejects(send(),/截断|完整文本/);
    await assert.rejects(send(),/HTTP 400/);
    await send();
    game.disconnect("ordinary");
    assert.deepEqual(totals(),{input:19*i/3,output:6*i/3});
  }
});
