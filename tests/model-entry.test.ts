import {test,type TestContext} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {prepareTownConnection} from "../src/app/mio-connection.ts";
import {ledger} from "../src/app/model-meter.ts";
import {policyKey} from "../src/app/model-policy.ts";
import {displayFields} from "../src/adapters/model-profile.ts";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {firstEvening,meetingPrompt} from "../src/content/town/first-contact.ts";
import {readManualRecord,readRuntimeCache,writeRuntimeCache} from "../src/storage/schemas.ts";
import {backupTownProgress,entryScope} from "../src/player/model-entry.ts";
import {playerRuntime} from "../src/player/runtime.ts";

const provider={protocol:"chat" as const,baseURL:"http://127.0.0.1:17055/v1"};
const fresh=()=>entryScope({fresh:true,source:null});
function setup(t:TestContext){
  const sent:{model:string;system:string;prompt:string}[]=[],storage=new Map<string,string>();
  const localStorage={getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v)};
  const token=randomUUID();
  const fetch:typeof globalThis.fetch=async(url,opts)=>{
    assert.equal(String(url),provider.baseURL+"/chat/completions");
    const body=JSON.parse(String(opts?.body)),system=body.messages[0].content,prompt=body.messages.at(-1).content;
    sent.push({model:body.model,system,prompt});
    assert.ok(!JSON.stringify(body).includes(token));
    if(body.model==="failed")return new Response(null,{status:401});
    const content=body.model==="wrong-shape"?"{}":prompt.startsWith("返回 {")?'{"ok":true}':
      JSON.stringify({mind:"？",say:"你在哪儿？",next:"unsure"});
    return Response.json({choices:[{finish_reason:"stop",message:{content}}]});
  };
  for(const [name,value] of Object.entries({localStorage,window:{localStorage},fetch})){
    const before=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(before)Object.defineProperty(globalThis,name,before);else Reflect.deleteProperty(globalThis,name);});
  }
  return {sent,token,localStorage};
}

test("标题备份只读当前进度，手动读档还原同一时刻；取消、无档、损坏和读取失败不生成替身档",async t=>{
  const {sent,token,localStorage}=setup(t);
  const town=officialTown(),snapshot=town.start(undefined,"aoniwa").snapshot();
  const timeline={id:"life-"+"a".repeat(32),parent:null,forkAt:null};
  const sight={target:"chinatsu",seen:[]},transfer={key:"test",at:snapshot.world.nowMs,elapsed:2};
  const source=writeRuntimeCache({snapshot,timeline,sight,transfer,checkpointWallMs:0,offline:{mode:"model",targetMs:snapshot.world.nowMs+3600000}});
  const writes:string[]=[];
  const old=Object.getOwnPropertyDescriptor(globalThis,"location");
  Object.defineProperty(globalThis,"location",{configurable:true,value:new URL("shoujo://game/index.html")});
  t.after(()=>{if(old)Object.defineProperty(globalThis,"location",old);else Reflect.deleteProperty(globalThis,"location");});
  Object.assign(window,{shoujoDesktop:{version:1,exportJson:async({text}:{text:string})=>writes.push(text)===1}});
  localStorage.setItem("private",token);
  assert.match(await backupTownProgress(async()=>source),/已备份/);
  const record=readManualRecord(writes[0]!);
  assert.deepEqual(record,{snapshot,timeline,sight,transfer});
  const player=playerRuntime(new Date(),()=>0,undefined,false,true);
  try{
    player.load(writes[0]!);
    assert.equal(player.observe().time,snapshot.world.nowMs);
    assert.equal(player.catchingUp,false);
  }finally{player.close();}
  assert.ok(!writes[0]!.includes(token));
  assert.match(await backupTownProgress(async()=>source),/取消/);
  assert.match(await backupTownProgress(async()=>null),/没有/);
  assert.match(await backupTownProgress(async()=>"{"),/原件已保留/);
  const broken=writeRuntimeCache({...readRuntimeCache(source),sight:{target:"unknown",seen:[]}});
  assert.match(await backupTownProgress(async()=>broken),/原件已保留/);
  assert.match(await backupTownProgress(async()=>{throw Error("read failed");}),/读取.*失败/);
  assert.equal(writes.length,2);
  assert.equal(sent.length,0);
  assert.equal(ledger().length,0);
});

test("开局先验证，失败不保存；无可调用任务时不发探测，验证照常受预算约束",{timeout:8_000},async t=>{
  const {sent,token,localStorage}=setup(t);
  let saves=0;
  const connect=(model:string)=>prepareTownConnection(fresh(),model,token,provider,{},async()=>{saves++;return undefined;});
  localStorage.setItem(policyKey,JSON.stringify({version:1,rules:{all:{enabled:false}}}));
  await assert.rejects(connect("test"),/任务已关闭/);
  localStorage.setItem(policyKey,JSON.stringify({version:1,rules:{all:{enabled:false},autonomy:{enabled:true}}}));
  await assert.rejects(prepareTownConnection(fresh(),"test",token,provider,{},undefined,true),/任务已关闭/);
  // An older school's in-game autonomy-only setting must not turn the new
  // title checkbox into an unverified way to start a saved life.
  const source=writeRuntimeCache({checkpointWallMs:firstEvening,snapshot:officialTown().start(undefined,"school").snapshot()});
  const legacy=entryScope({fresh:false,source});
  assert.ok(legacy.canEnablePairs&&!legacy.aoniwa);
  await assert.rejects(prepareTownConnection(legacy,"test",token,provider,{},undefined,true),/任务已关闭/);
  localStorage.setItem(policyKey,JSON.stringify({version:1,rules:{all:{cap:0}}}));
  await assert.rejects(connect("test"),/上限|预算|单价/);
  assert.equal(sent.length,0);
  localStorage.setItem(policyKey,JSON.stringify({version:1,rules:{}}));
  await assert.rejects(connect("failed"),/401|密钥|授权/);
  await assert.rejects(connect("wrong-shape"),/JSON/);
  assert.equal(saves,0);
  assert.ok(ledger().every(row=>row.probe&&row.day==="2026-12-06"&&row.hour===18));
  assert.equal(ledger().length,2);
});

test("一次探测交给真实初遇：五屏前不创建运行档，18:45 待机不重复计费，首句走已验证线路",async t=>{
  const {sent,token}=setup(t);
  let mono=0,raw:string|null=null;
  const wall=()=>Date.UTC(2026,11,25)+mono;
  const store={read:()=>raw,write:(s:string)=>{raw=s;}};
  const port=await prepareTownConnection(fresh(),"entry",token,provider,{express:{model:"entry"}});
  const fields=displayFields({root:{model:"entry",provider:{...provider,preset:"custom"},key:token},
    tasks:{express:{model:"entry",key:token}}});
  assert.equal(JSON.stringify(fields).includes(token),false);
  assert.deepEqual(fields.tasks.express,{model:"entry"});
  mono+=7200000;
  assert.equal(store.read(),null);
  assert.equal(sent.length,1);
  assert.equal(sent[0]!.prompt,'返回 {"ok":true}');
  const world=playerRuntime(new Date(wall()),()=>mono,store,false,{opening:true,connection:port},undefined,wall);
  try{
    assert.ok(world.opening&&world.awaitingFirstLine);
    assert.equal(world.game?.models.ordinary,"entry");
    assert.equal(world.game?.models.wish,"");
    mono+=130000;world.tick();
    assert.equal(world.observe().time,firstEvening);
    assert.equal(sent.length,1);
    const result=await world.interact(game=>game.say("喂，能听见吗？"));
    assert.equal(result.accepted,true);
    assert.equal(sent.length,2);
    assert.ok(sent[1]!.system.endsWith(meetingPrompt));
    assert.deepEqual(JSON.parse(sent[1]!.prompt).incoming_messages,["喂，能听见吗？"]);
    assert.equal(world.awaitingFirstLine,false);
    assert.deepEqual(ledger().map(row=>row.probe),[true,false]);
    assert.ok(!world.save().includes(token)&&!store.read()!.includes(token));
    const town=officialTown();
    assert.throws(()=>port.attach(bindMioSession(town.start(),town),()=>{}),/当前会话/);
  }finally{world.close();}
});

test("从旧程序档继续：补算旧的一晚不追扣模型费，仍接入下一次交流；参加过同学生活不等于这次授权",async t=>{
  const {sent,token,localStorage}=setup(t);
  const town=officialTown(),e=town.start(undefined,"aoniwa");
  const clock=Date.UTC(2026,11,10,6),wall=()=>clock;
  e.setRate("offline",1);
  const snapshot=e.snapshot();
  let raw=writeRuntimeCache({checkpointWallMs:clock-7*3600000,snapshot,offline:{mode:"program"}});
  const store={read:()=>raw,write:(s:string)=>{raw=s;}};
  const scope=entryScope({fresh:false,source:raw});
  assert.equal(scope.at,e.nowMs);
  assert.equal(scope.school,false);
  localStorage.setItem(policyKey,JSON.stringify({version:1,rules:{"daily:chinatsu":{model:"peer"}}}));
  const connection=await prepareTownConnection(scope,"entry",token,provider,{});
  const world=playerRuntime(new Date(wall()),()=>0,store,false,{opening:false,connection},undefined,wall);
  try{
    await world.continueOffline();
    assert.equal(world.catchingUp,false);
    assert.equal(world.opening,false);
    assert.equal(world.observe().time,e.nowMs+7*3600000);
    assert.equal(world.game?.models.ordinary,"entry");
    world.checkpoint();
    assert.equal(readRuntimeCache(raw).offline?.mode,"model");
    assert.deepEqual(sent.map(x=>x.model),["entry"]);
  }finally{world.close();}
  const previous=bindMioSession(e,town);
  previous.ordinary({async respond(){throw Error("仅启用，不应发出请求");}});
  previous.enablePairs();
  const paired=entryScope({fresh:false,source:writeRuntimeCache({snapshot:e.snapshot(),checkpointWallMs:clock})});
  assert.ok(paired.school);
  const again=await prepareTownConnection(paired,"entry",token,provider,{});
  assert.deepEqual(sent.slice(1).map(x=>x.model),["entry"]);
  const resumed=bindMioSession(town.restore(e.snapshot()),town);
  try{
    again.attach(resumed,()=>{});
    assert.equal(resumed.schoolLife.enrolled,true);
    assert.equal(resumed.schoolLife.active,false);
    assert.equal(resumed.backgroundSocial,undefined);
    await resumed.schoolLife.setActive(true);
    assert.deepEqual(sent.slice(1).map(x=>x.model),["entry","peer"]);
    assert.equal(resumed.schoolLife.active,true);
    assert.ok(resumed.backgroundSocial);
    await resumed.schoolLife.setActive(false);
    assert.equal(resumed.schoolLife.active,false);
    assert.equal(resumed.schoolLife.enrolled,true);
    assert.equal(resumed.backgroundSocial,undefined);
    await resumed.schoolLife.setActive(true);
    assert.equal(sent.length,3,"同一连接内切换，不再付费验证");
    resumed.ordinary();
    assert.equal(resumed.schoolLife.active,false);
  }finally{resumed.close();previous.close();}
  const selected=await prepareTownConnection(paired,"entry",token,provider,{},undefined,true);
  assert.deepEqual(sent.slice(3).map(x=>x.model).sort(),["entry","peer"]);
  const selectedSession=bindMioSession(town.restore(e.snapshot()),town);
  try{
    selected.attach(selectedSession,()=>{});
    assert.equal(selectedSession.schoolLife.active,true);
  }finally{selectedSession.close();}
  assert.ok(sent.every(x=>x.prompt==='返回 {"ok":true}'));
});

test("同学独立线路验证失败时不登记、不丢澪的连接；已关闭的任务不会被代开",async t=>{
  const {sent,token,localStorage}=setup(t);
  localStorage.setItem(policyKey,JSON.stringify({version:1,rules:{"daily:chinatsu":{model:"failed"}}}));
  const town=officialTown(),e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  try{
    const ready=await prepareTownConnection(fresh(),"entry",token,provider,{});
    ready.attach(s,()=>assert.fail("局部验证不应覆盖交流状态"));
    await assert.rejects(s.schoolLife.setActive(true),/401|密钥|授权/);
    assert.equal(s.schoolLife.active,false);
    assert.equal(s.schoolLife.enrolled,false);
    assert.deepEqual(sent.map(r=>r.model),["entry","failed"]);
    s.ordinary();
    localStorage.setItem(policyKey,JSON.stringify({version:1,rules:{
      "daily:chinatsu":{model:"failed",enabled:false},social:{enabled:false}
    }}));
    const next=await prepareTownConnection(fresh(),"entry",token,provider,{},undefined,true);
    next.attach(s,()=>{});
    assert.equal(s.schoolLife.active,true);
    assert.equal(s.schoolLife.talk,"off");
    assert.deepEqual(sent.slice(2).map(r=>r.model),["entry"]);
  }finally{s.close();}
});
