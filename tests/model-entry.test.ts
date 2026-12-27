import {test,type TestContext} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {prepareTownConnection} from "../src/app/mio-connection.ts";
import {totals} from "../src/app/model-meter.ts";
import {policyKey,tasks} from "../src/app/model-policy.ts";
import {displayFields} from "../src/adapters/model-profile.ts";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {firstEvening,meetingPrompt} from "../src/content/town/first-contact.ts";
import {readManualRecord,readRuntimeCache,writeManualSave,writeRuntimeCache} from "../src/storage/schemas.ts";
import {backupTownProgress,confirmProgress,entryScope,TownResume} from "../src/player/model-entry.ts";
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
    return Response.json({choices:[{finish_reason:"stop",message:{content}}],usage:{prompt_tokens:40,completion_tokens:8}});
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
    assert.equal(player.busy,false);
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
  assert.deepEqual(totals(),{input:0,output:0});
});

test("开局先验证，失败不保存；无可调用任务时不发探测，只统计实际回包",{timeout:8_000},async t=>{
  const {sent,token,localStorage}=setup(t);
  let saves=0;
  const connect=(model:string)=>prepareTownConnection(fresh(),model,token,provider,{},async()=>{saves++;return undefined;});
  localStorage.setItem(policyKey,JSON.stringify({version:2,rules:Object.fromEntries(tasks.map(([id])=>[id,{enabled:false}]))}));
  await assert.rejects(connect("test"),/任务已关闭/);
  await assert.rejects(prepareTownConnection(fresh(),"test",token,provider,{},undefined,true),/任务已关闭/);
  localStorage.setItem(policyKey,JSON.stringify({version:1,rules:{"daily:chinatsu":{model:"hidden"}}}));
  await assert.rejects(connect("test"),/任务设置无效/);
  assert.equal(sent.length,0);
  localStorage.setItem(policyKey,JSON.stringify({version:2,rules:{}}));
  await assert.rejects(connect("failed"),/401|密钥|授权/);
  await assert.rejects(connect("wrong-shape"),/JSON/);
  assert.equal(saves,0);
  assert.equal(sent.length,2);
  assert.deepEqual(totals(),{input:40,output:8});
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
    assert.deepEqual(totals(),{input:80,output:16});
    assert.ok(!world.save().includes(token)&&!store.read()!.includes(token));
    const town=officialTown();
    assert.throws(()=>port.attach(bindMioSession(town.start(),town),()=>{}),/当前会话/);
  }finally{world.close();}
});

test("继续进度不回填离开的一晚、不追扣模型费，仍接入下一次交流；参加过同学生活不等于这次授权",async t=>{
  const {sent,token}=setup(t);
  const town=officialTown(),e=town.start(undefined,"aoniwa");
  const clock=Date.UTC(2026,11,10,6),wall=()=>clock;
  e.setRate("offline",1);
  const snapshot=e.snapshot();
  let raw=writeRuntimeCache({checkpointWallMs:clock-7*3600000,snapshot,offline:{mode:"program"}});
  const store={read:()=>raw,write:(s:string)=>{raw=s;}};
  const resume=new TownResume(raw,false),scope=resume.scope;
  assert.equal(scope.at,e.nowMs);
  assert.equal(scope.school,false);
  const overrides={social:{model:"peer"}};
  const connection=await prepareTownConnection(scope,"entry",token,provider,overrides);
  const parsed=t.mock.method(JSON,"parse");
  const world=playerRuntime(new Date(wall()),()=>0,store,false,{opening:false,connection,resume},undefined,wall);
  assert.equal(parsed.mock.calls.filter(call=>call.arguments[0]===raw).length,0);
  parsed.mock.restore();
  assert.throws(()=>resume.take(store),/与标题页不符/);
  try{
    assert.equal(world.busy,false);
    assert.equal(world.opening,false);
    assert.equal(world.observe().time,e.nowMs);
    assert.equal(world.game?.models.ordinary,"entry");
    world.checkpoint();
    assert.equal(readRuntimeCache(raw).offline,undefined);
    assert.deepEqual(sent.map(x=>x.model),["entry"]);
  }finally{world.close();}
  const previous=bindMioSession(e,town);
  previous.ordinary({async respond(){throw Error("仅启用，不应发出请求");}});
  previous.enablePairs();
  const paired=entryScope({fresh:false,source:writeRuntimeCache({snapshot:e.snapshot(),checkpointWallMs:clock})});
  assert.ok(paired.school);
  const again=await prepareTownConnection(paired,"entry",token,provider,overrides);
  assert.deepEqual(sent.slice(1).map(x=>x.model),["entry"]);
  const resumed=bindMioSession(town.restore(e.snapshot()),town);
  try{
    again.attach(resumed,()=>{});
    assert.equal(resumed.schoolLife.enrolled,true);
    assert.equal(resumed.schoolLife.active,false);
    await resumed.schoolLife.setActive(true);
    assert.deepEqual(sent.slice(1).map(x=>x.model),["entry","peer"]);
    assert.equal(resumed.schoolLife.active,true);
    await resumed.schoolLife.setActive(false);
    assert.equal(resumed.schoolLife.active,false);
    assert.equal(resumed.schoolLife.enrolled,true);
    await resumed.schoolLife.setActive(true);
    assert.equal(sent.length,3,"同一连接内切换，不再付费验证");
    resumed.ordinary();
    assert.equal(resumed.schoolLife.active,false);
  }finally{resumed.close();previous.close();}
  const selected=await prepareTownConnection(paired,"entry",token,provider,overrides,undefined,true);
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
  const overrides={social:{model:"failed"}};
  const town=officialTown(),e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  try{
    const ready=await prepareTownConnection(fresh(),"entry",token,provider,overrides);
    ready.attach(s,()=>assert.fail("局部验证不应覆盖交流状态"));
    await assert.rejects(s.schoolLife.setActive(true),/401|密钥|授权/);
    assert.equal(s.schoolLife.active,false);
    assert.equal(s.schoolLife.enrolled,false);
    assert.deepEqual(sent.map(r=>r.model),["entry","failed"]);
    s.ordinary();
    localStorage.setItem(policyKey,JSON.stringify({version:2,rules:{social:{enabled:false}}}));
    const next=await prepareTownConnection(fresh(),"entry",token,provider,overrides,undefined,true);
    next.attach(s,()=>{});
    assert.equal(s.schoolLife.active,true);
    assert.equal(s.schoolLife.talk,"off");
    assert.deepEqual(sent.slice(2).map(r=>r.model),["entry"]);
  }finally{s.close();}
});

test("新进度槽误放旧封装，即使内部是当前世界也不探测、不换局、不导出",async t=>{
  const {sent}=setup(t),snapshot=officialTown().start().snapshot();
  const previous=(file:string)=>JSON.stringify({...JSON.parse(file),version:1});
  const source=previous(writeRuntimeCache({snapshot,checkpointWallMs:1}));
  assert.throws(()=>entryScope({fresh:false,source}),/旧版本/);
  assert.throws(()=>entryScope({fresh:false,manual:true,source:previous(writeManualSave(snapshot))}),/测试存档/);
  let writes=0;
  assert.throws(()=>playerRuntime(new Date(),()=>0,{read:()=>source,write(){writes++;}},false,true),/旧版本/);
  assert.match(await backupTownProgress(async()=>source),/原件已保留/);
  assert.equal(writes,0);
  assert.equal(sent.length,0);
});

test("标题拒绝当前封装里的旧世界，备份不重写，探测前截止",async t=>{
  const {sent}=setup(t),town=officialTown();
  let writes=0;
  for(const [section,key] of [["town.life","powerEdition"],["town.life","storyEdition"],
    ["town.life","schoolEdition"],["life.environment","circulation"],["life.environment","survey"]] as const){
    const s=town.start(19,"aoniwa-opening").snapshot();
    Reflect.deleteProperty(s.world.attributes[section] as object,key);
    const source=writeRuntimeCache({snapshot:s,checkpointWallMs:1});
    assert.throws(()=>entryScope({fresh:false,source}));
    assert.throws(()=>entryScope({fresh:false,source:writeManualSave(s),manual:true}));
    assert.throws(()=>playerRuntime(new Date(),()=>0,{read:()=>source,write(){writes++;}},false,true));
    assert.match(await backupTownProgress(async()=>source),/原件已保留/);
  }
  assert.equal(writes,0);
  assert.equal(sent.length,0);
});

test("读不到、格式不对、验证期间换档，都不能当成新局或继续原来选中的局",async t=>{
  const {sent}=setup(t);
  const state={fresh:false,source:writeRuntimeCache({snapshot:officialTown().start().snapshot(),checkpointWallMs:1})} as const;
  const missing={fresh:true,source:null};
  const resume=new TownResume(state.source,false);
  assert.throws(()=>resume.take({read:()=>state.source+" "}),/与标题页不符/);
  assert.throws(()=>resume.take({read:()=>state.source}),/与标题页不符/);
  assert.throws(()=>entryScope({fresh:false,source:null}));
  assert.throws(()=>entryScope({fresh:false,source:[state.source] as unknown as string}));
  assert.throws(()=>entryScope({...state,manual:true}));
  assert.throws(()=>playerRuntime(new Date(),()=>0,{read:()=>{throw Error("无法读取");},write:()=>assert.fail()},false,true),/无法读取/);
  await assert.rejects(confirmProgress(state,async()=>{throw Error("无法读取");}),/无法读取/);
  await assert.rejects(confirmProgress(state,async()=>missing),/已变化/);
  await assert.rejects(confirmProgress(missing,async()=>state),/已变化/);
  await assert.rejects(confirmProgress(state,async()=>({...state,source:state.source+" "})),/已变化/);
  await confirmProgress(state,async()=>({...state}));
  assert.equal(sent.length,0);
});

test("离线选择当前档不走时；验证成功后从手动档分支，原进度不读不写，同学不自动续权",async t=>{
  const {sent,token}=setup(t),town=officialTown(),e=town.start(19,"aoniwa");
  const previous=bindMioSession(e,town);
  previous.ordinary({async respond(){throw Error("不应调用");}});
  previous.enablePairs();previous.close();
  const origin={id:"life-"+"b".repeat(32),parent:null,forkAt:null};
  const recovery=writeManualSave(e.snapshot(),origin,undefined,undefined,{target:"chinatsu",seen:[]});
  const state={fresh:false,manual:true,source:recovery} as const;
  const resume=new TownResume(recovery,true),scope=resume.scope;
  assert.equal(scope.at,e.nowMs);
  assert.equal(scope.school,true);
  assert.equal(sent.length,0);
  let mono=120000,reads=0,writes=0;
  const broken={read:()=>{reads++;throw Error("损坏");},write:()=>{writes++;}};
  await assert.rejects(prepareTownConnection(scope,"failed",token,provider,{}),/401|密钥|授权/);
  const connection=await prepareTownConnection(scope,"entry",token,provider,{social:{model:"peer"}});
  await confirmProgress(state,async()=>{broken.read();return state;});
  const player=playerRuntime(new Date(),()=>mono,broken,false,{opening:false,connection,resume});
  try{
    assert.equal(player.game?.models.ordinary,"entry");
    assert.equal(player.game?.schoolLife.enrolled,true);
    assert.equal(player.game?.schoolLife.active,false);
    assert.equal(player.observe().time,scope.at);
    assert.equal(player.watch?.sight.target,"chinatsu");
    const fork=readManualRecord(player.save(),true).timeline!;
    assert.equal(fork.parent,origin.id);
    assert.equal(fork.forkAt,scope.at);
    assert.notEqual(fork.id,origin.id);
    mono+=120000;player.tick(false);
    assert.ok(player.observe().time>scope.at);
    assert.equal(player.canRecoverCache,false);
    player.checkpoint(true);
    player.suspend();
    await assert.rejects(player.settled(),/尚未全部保留/);
  }finally{player.close();}
  assert.equal(reads,0);
  assert.equal(writes,0);
  assert.deepEqual(sent.map(r=>r.model),["failed","entry"]);
  assert.ok(sent.every(x=>x.prompt==='返回 {"ok":true}'));
});

test("曾开启的青庭局重连后本次关闭，午夜只发澪的请求",async t=>{
  const {sent,token}=setup(t),town=officialTown(),e=town.start(19,"aoniwa-opening");
  const previous=bindMioSession(e,town);
  previous.ordinary({async respond(){throw Error("不应调用");}});
  previous.enablePairs();previous.close();
  e.advanceVirtual(86400000-e.nowMs%86400000-60000);
  const source=writeRuntimeCache({snapshot:e.snapshot(),checkpointWallMs:1});
  const scope=entryScope({fresh:false,source});
  assert.ok(scope.school);
  const link=await prepareTownConnection(scope,"entry",token,provider,{},undefined,false);
  const resumed=bindMioSession(town.restore(e.snapshot()),town);
  try{
    link.attach(resumed,()=>{});
    assert.equal(resumed.schoolLife.active,false);
    sent.length=0;
    await resumed.advance(60000);
    assert.equal(resumed.schoolLife.active,false);
    assert.equal(resumed.schoolLife.enrolled,true);
    assert.equal(sent.length,1);
    assert.match(sent[0]!.system,/澪/);
  }finally{resumed.close();}
});
