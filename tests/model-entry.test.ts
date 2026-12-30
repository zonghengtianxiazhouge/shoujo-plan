import assert from "node:assert/strict";
import test,{type TestContext} from "node:test";
import { displayFields } from "../src/adapters/model-profile.ts";
import { prepareTownConnection } from "../src/app/mio-connection.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { totals } from "../src/app/model-meter.ts";
import { tasks,policyKey } from "../src/app/model-policy.ts";
import { officialTown } from "../src/app/town-session.ts";
import { firstEvening,meetingPrompt } from "../src/content/town/first-contact.ts";
import { nextVirtualMidnight } from "../src/core/clock.ts";
import { MINUTE } from "../src/life/types.ts";
import { backupTownProgress,confirmProgress,entryScope,TownResume } from "../src/player/model-entry.ts";
import { playerRuntime } from "../src/player/runtime.ts";
import { readManualRecord,readRuntimeCache,writeManualSave,writeRuntimeCache } from "../src/storage/schemas.ts";
import { chat,chatService,desktop,environment,local } from "./fixtures/model-wire.ts";

const token="private-title-key",town=officialTown();
const empty={fresh:true,source:null};
const origin={id:"life-"+"b".repeat(32),parent:null,forkAt:null};
const sight={target:"chinatsu",seen:[]};
const enroll=(opening=false)=>{
  const e=town.start(19,opening?"aoniwa-opening":"aoniwa"),s=bindMioSession(e,town);
  s.ordinary({async respond(){throw Error("建档不发送");}});
  s.enablePairs();
  s.close();
  return e;
};
function title(t:TestContext){
  const wire=chatService(t,call=>{
    assert.ok(![call.system,call.prompt].join("").includes(token));
    if(call.model==="denied")return new Response(null,{status:401});
    if(call.model==="malformed")return Response.json(chat("{}",{prompt_tokens:6,completion_tokens:1}));
    return {mind:"？",say:"你在哪儿？",next:"unsure"};
  });
  return {...wire,models:()=>wire.calls.map(c=>c.model)};
}

test("探测前检查开关，验证通过才记住凭证，失败也只计已报告的 Token",async t=>{
  const w=title(t),saved:string[]=[];
  const start=(id:string,school=false)=>prepareTownConnection(entryScope(empty),id,token,local,{},async()=>{
    saved.push(id);return undefined;
  },school);
  w.disable(...tasks.map(([id])=>id));
  for(const school of [false,true])await assert.rejects(start("disabled",school),/任务已关闭/);
  w.storage.setItem(policyKey,JSON.stringify({version:2,rules:{"daily:rina":{model:"other"}}}));
  await assert.rejects(start("hidden"),/任务设置无效/);
  assert.equal(w.calls.length,0);
  w.disable();
  await assert.rejects(start("denied"),/401|授权|密钥/);
  await assert.rejects(start("malformed"),/JSON/);
  assert.deepEqual(totals(),{input:6,output:1});
  assert.deepEqual(saved,[]);
  await start("entry");
  assert.deepEqual(saved,["entry"]);
  assert.deepEqual(w.models(),["denied","malformed","entry"]);
  assert.ok(w.calls.every(c=>c.probe&&c.endpoint===local.baseURL+"/chat/completions"));
});

test("标题等待不建档，初遇只用一次探测；首句携带玩家原话且存档没有凭证",async t=>{
  const wire=title(t),writes:string[]=[];
  let mono=0;
  const clock=()=>Date.UTC(2026,11,25)+mono;
  const store={read:()=>writes.at(-1)??null,write:(s:string)=>{writes.push(s);}};
  const connection=await prepareTownConnection(entryScope(empty),"entry",token,local,{express:{model:"entry"}});
  const view=displayFields({root:{model:"entry",key:token,provider:{...local,preset:"custom"}},tasks:{express:{model:"entry",key:token}}});
  assert.deepEqual(view.tasks.express,{model:"entry"});
  assert.ok(!JSON.stringify(view).includes(token));
  mono+=120*MINUTE;
  assert.equal(store.read(),null);
  const player=playerRuntime(new Date(clock()),()=>mono,store,false,{opening:true,connection},undefined,clock);
  t.after(()=>player.close());
  assert.ok(player.opening&&player.awaitingFirstLine);
  assert.equal(player.game?.models.ordinary,"entry");
  assert.equal(player.game?.models.wish,"");
  mono+=3*MINUTE;
  player.tick();
  assert.equal(player.observe().time,firstEvening);
  assert.equal(wire.calls.length,1);
  const input="喂，你听见我说话了吗？";
  const result=await player.interact(game=>game.say(input));
  assert.equal(result.accepted,true);
  assert.equal(player.awaitingFirstLine,false);
  assert.deepEqual(wire.models(),["entry","entry"]);
  const [first]=wire.jobs();
  assert.ok(first);
  assert.ok(first.system.endsWith(meetingPrompt));
  assert.deepEqual(JSON.parse(first.prompt).incoming_messages,[input]);
  assert.deepEqual(totals(),{input:14,output:6});
  assert.ok(writes.length>0);
  assert.ok(![...writes,player.save()].some(file=>file.includes(token)));
  const other=bindMioSession(town.start(),town);
  t.after(()=>other.close());
  assert.throws(()=>connection.attach(other,assert.fail),/当前会话/);
});

test("本机备份只导出原时刻、视角与轨迹，不继承离线任务、私钥或标题连接",async t=>{
  const files:string[]=[];
  const env=desktop(t,{exportJson:async job=>{files.push(job.text);return files.length===1;}});
  env.storage.setItem("private",token);
  const snapshot=town.start(undefined,"aoniwa").snapshot(),now=snapshot.world.nowMs;
  const transfer={key:"test",at:now,elapsed:2};
  const expected={snapshot,timeline:origin,sight,transfer};
  const source=writeRuntimeCache({...expected,checkpointWallMs:0,offline:{mode:"model",targetMs:now+60*MINUTE}});
  assert.match(await backupTownProgress(async()=>source),/已备份/);
  assert.ok(!files[0]!.includes(token));
  assert.deepEqual(readManualRecord(files[0]!),expected);
  assert.equal(new TownResume(files[0]!,true).scope.at,now);
  const viewer=playerRuntime(new Date(),()=>0,undefined,false,true);
  t.after(()=>viewer.close());
  viewer.load(files[0]!);
  assert.equal(viewer.observe().time,now);
  assert.equal(viewer.busy,false);
  assert.match(await backupTownProgress(async()=>source),/取消/);
  assert.match(await backupTownProgress(async()=>null),/没有/);
  const unavailable=await backupTownProgress(async()=>{throw Error("broken");});
  assert.match(unavailable,/无法读取.*原件已保留/);
  assert.equal(await backupTownProgress(undefined),unavailable);
  const invalid=writeRuntimeCache({...readRuntimeCache(source),sight:{target:"unknown",seen:[]}});
  for(const bad of ["{",invalid,[source] as unknown as string])
    assert.equal(await backupTownProgress(async()=>bad),unavailable);
  assert.equal(files.length,2);
  assert.deepEqual(totals(),{input:0,output:0});
});

test("继续只消费一次已经核对的进度，不追赶离开时长也不追收费用",async t=>{
  const wire=title(t),e=town.start(undefined,"aoniwa"),wall=()=>Date.UTC(2026,11,10,6);
  e.setRate("offline",1);
  let raw=writeRuntimeCache({snapshot:e.snapshot(),checkpointWallMs:wall()-420*MINUTE,offline:{mode:"program"}});
  const store={read:()=>raw,write:(s:string)=>{raw=s;}};
  const resume=new TownResume(raw,false);
  assert.equal(resume.scope.school,false);
  const connection=await prepareTownConnection(resume.scope,"entry",token,local,{social:{model:"peer"}});
  const player=playerRuntime(new Date(wall()),()=>0,store,false,{opening:false,connection,resume},undefined,wall);
  t.after(()=>player.close());
  assert.throws(()=>resume.take(store),/与标题页不符/);
  assert.equal(player.opening,false);
  assert.equal(player.busy,false);
  assert.equal(player.observe().time,e.nowMs);
  assert.equal(player.game?.models.ordinary,"entry");
  player.checkpoint();
  assert.equal(readRuntimeCache(raw).offline,undefined);
  assert.deepEqual(wire.models(),["entry"]);
});

test("缺少正式规则或数据损坏不换局、不联网、不覆盖或备份",async t=>{
  const wire=title(t);
  let writes=0;
  const invalid=(read:()=>string)=>{
    assert.throws(()=>playerRuntime(new Date(),()=>0,{read,write:()=>{writes++;}},false,true));
  };
  invalid(()=>{throw Error("读失败");});
  const pristine=town.start(19,"aoniwa-opening").snapshot();
  const valid=writeRuntimeCache({snapshot:pristine,checkpointWallMs:1});
  for(const source of ["{",JSON.stringify({data:JSON.parse(valid).data}),[valid] as unknown as string]){
    invalid(()=>source);
    assert.throws(()=>entryScope({fresh:false,source}));
    assert.throws(()=>entryScope({fresh:false,manual:true,source}));
    assert.match(await backupTownProgress(async()=>source),/原件已保留/);
  }
  for(const [section,key] of [["town.life","powerEdition"],["town.life","storyEdition"],
    ["town.life","schoolEdition"],["life.environment","circulation"],["life.environment","survey"]] as const){
    const copy=structuredClone(pristine);
    assert.ok(Reflect.deleteProperty(copy.world.attributes[section] as object,key));
    const source=writeRuntimeCache({snapshot:copy,checkpointWallMs:1});
    assert.throws(()=>entryScope({fresh:false,source}));
    assert.throws(()=>entryScope({fresh:false,manual:true,source:writeManualSave(copy)}));
    invalid(()=>source);
    assert.match(await backupTownProgress(async()=>source),/原件已保留/);
  }
  assert.equal(writes,0);
  assert.equal(wire.calls.length,0);
});

test("探测期间换档或丢失读取权限后，不能复用已核对的局",async t=>{
  const w=title(t),snapshot=town.start().snapshot();
  const chosen={fresh:false,source:writeRuntimeCache({snapshot,checkpointWallMs:1})} as const;
  const changed={...chosen,source:chosen.source+" "};
  for(const state of [{fresh:false,source:null},{fresh:false,source:[chosen.source] as unknown as string},
    {...chosen,manual:true as const}])assert.throws(()=>entryScope(state));
  const resume=new TownResume(chosen.source,false);
  for(const s of [changed,chosen])assert.throws(()=>resume.take({read:()=>s.source}),/与标题页不符/);
  await assert.rejects(confirmProgress(chosen,async()=>{throw Error("read");}),/无法读取/);
  await assert.rejects(confirmProgress(chosen,async()=>changed),/已变化/);
  await assert.rejects(confirmProgress(chosen,async()=>empty),/已变化/);
  await assert.rejects(confirmProgress(empty,async()=>chosen),/已变化/);
  await confirmProgress(chosen,async()=>({...chosen}));
  assert.equal(w.calls.length,0);
});

test("手动恢复只从所选档分叉，连接失败保持静止，验证成功才走时，不接触损坏的本机槽",async t=>{
  const wire=title(t),e=enroll();
  const source=writeManualSave(e.snapshot(),origin,undefined,undefined,sight);
  const resume=new TownResume(source,true),{scope}=resume;
  assert.ok(scope.school);
  assert.equal(wire.calls.length,0);
  let mono=2*MINUTE;
  const forbidden=()=>assert.fail("原进度不应被读写");
  const store={read:forbidden,write:forbidden};
  await assert.rejects(prepareTownConnection(scope,"denied",token,local,{}),/401|密钥|授权/);
  assert.equal(scope.at,e.nowMs);
  const connection=await prepareTownConnection(scope,"entry",token,local,{social:{model:"peer"}});
  await confirmProgress({fresh:false,manual:true,source},async()=>forbidden());
  const player=playerRuntime(new Date(),()=>mono,store,false,{opening:false,connection,resume});
  t.after(()=>player.close());
  assert.equal(player.game?.schoolLife.enrolled,true);
  assert.equal(player.game?.schoolLife.active,false);
  assert.equal(player.game?.models.ordinary,"entry");
  assert.equal(player.watch?.sight.target,"chinatsu");
  assert.equal(player.observe().time,e.nowMs);
  const fork=readManualRecord(player.save(),true).timeline!;
  assert.equal(fork.parent,origin.id);
  assert.equal(fork.forkAt,e.nowMs);
  assert.notEqual(fork.id,origin.id);
  mono+=2*MINUTE;
  player.tick(false);
  assert.ok(player.observe().time>scope.at);
  assert.equal(player.canRecoverCache,false);
  player.checkpoint(true);
  player.suspend();
  await assert.rejects(player.settled(),/尚未全部保留/);
  assert.deepEqual(wire.models(),["denied","entry"]);
  assert.ok(wire.calls.every(c=>c.probe));
});

test("同学开关需要本次授权；重复选择无需再探测，断开后不保留权限",async t=>{
  const w=title(t),e=enroll();
  const scope=entryScope({fresh:false,source:writeRuntimeCache({snapshot:e.snapshot(),checkpointWallMs:1})});
  assert.ok(scope.school);
  for(const atTitle of [false,true]){
    const start=w.calls.length;
    const link=await prepareTownConnection(scope,"entry",token,local,{social:{model:"peer"}},undefined,atTitle);
    const s=bindMioSession(town.restore(e.snapshot()),town);
    t.after(()=>s.close());
    link.attach(s,assert.fail);
    assert.equal(s.schoolLife.enrolled,true);
    assert.equal(s.schoolLife.active,atTitle);
    assert.equal(w.calls.length-start,atTitle?2:1);
    for(const on of [true,false,true]){
      await s.schoolLife.setActive(on);
      assert.equal(s.schoolLife.active,on);
      assert.equal(s.schoolLife.enrolled,true);
    }
    assert.deepEqual(w.models().slice(start).sort(),["entry","peer"]);
    s.ordinary();
    assert.equal(s.schoolLife.active,false);
  }
  assert.ok(w.calls.every(c=>c.probe));
});
test("同学专线验证失败不登记、不挤掉交流；禁用社交后仍可启用其余同学任务",async t=>{
  const w=title(t),s=bindMioSession(town.start(undefined,"aoniwa"),town);
  t.after(()=>s.close());
  const connect=(on:boolean)=>prepareTownConnection(entryScope(empty),"entry",token,local,{social:{model:"denied"}},undefined,on);
  (await connect(false)).attach(s,assert.fail);
  await assert.rejects(s.schoolLife.setActive(true),/401|密钥|授权/);
  assert.equal(s.schoolLife.enrolled,false);
  assert.equal(s.schoolLife.active,false);
  assert.equal(s.living,true);
  s.ordinary();
  w.disable("social");
  (await connect(true)).attach(s,assert.fail);
  assert.equal(s.schoolLife.active,true);
  assert.equal(s.schoolLife.talk,"off");
  assert.deepEqual(w.models(),["entry","denied","entry"]);
});
test("有过同学记录但本次未授权时，午夜只整理澪本人",async t=>{
  const wire=title(t),e=enroll(true);
  e.advanceVirtual(nextVirtualMidnight(e.nowMs)-e.nowMs-MINUTE);
  const snapshot=e.snapshot();
  const scope=entryScope({fresh:false,source:writeRuntimeCache({snapshot,checkpointWallMs:1})});
  const s=bindMioSession(town.restore(snapshot),town);
  t.after(()=>s.close());
  (await prepareTownConnection(scope,"entry",token,local,{})).attach(s,assert.fail);
  await s.advance(MINUTE);
  assert.ok(s.schoolLife.enrolled&&!s.schoolLife.active);
  assert.equal(wire.jobs().length,1);
  assert.match(wire.jobs()[0]!.system,/澪/);
});

test("拒绝指定思考等级时只验证一次，不改档、不保存、不回显私有响应",async t=>{
  const sent:string[]=[];
  let saved=false;
  environment(t,async(_,init)=>{
    sent.push(JSON.parse(String(init?.body)).reasoning_effort);
    return new Response("private-error",{status:422});
  });
  await assert.rejects(prepareTownConnection(entryScope(empty),"entry",token,
    {protocol:"chat",baseURL:"https://api.deepseek.com",effort:"xhigh"},{},async()=>{
      saved=true;return undefined;
    }),error=>error instanceof Error&&/422.*xhigh.*未自动降档/.test(error.message)&&!error.message.includes("private-error"));
  assert.deepEqual(sent,["xhigh"]);
  assert.equal(saved,false);
});
