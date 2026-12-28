import assert from "node:assert/strict";
import test,{type TestContext} from "node:test";
import { tasks,loadPolicy,policyKey,parsePolicy,taskEnabled,classify,type TaskName } from "../src/app/model-policy.ts";
import { meter,totals } from "../src/app/model-meter.ts";
import { connectSession } from "../src/app/mio-connection.ts";
import { bindMioSession } from "../src/app/mio-session.ts";
import { officialTown } from "../src/app/town-session.ts";
import { characterFrame,view } from "../src/adapters/mind-runner.ts";
import { reportedUsage } from "../src/adapters/provider-api.ts";
import { growth } from "../src/interaction/mind/growth.ts";
import { growthSystem } from "../src/content/town/mind-prompts.ts";
import { DAY_MS } from "../src/core/clock.ts";
import { flashSettings,type TaskPort,type TaskRequest } from "../src/model/tasks.ts";
import { chatService,environment,local } from "./fixtures/model-wire.ts";

test("开关只保存权限，不允许指定角色、凭证、费用或跨任务线路",()=>{
  assert.deepEqual(tasks.map(([k])=>k),["express","understand","autonomy","social","daily","growth","oracle"]);
  const decode=(rules:unknown)=>parsePolicy(JSON.stringify({version:2,rules}));
  for(const [id] of tasks){
    const policy=decode({[id]:{enabled:false}});
    for(const [job] of tasks){
      if(job==="oracle"){
        assert.equal(taskEnabled(policy,"plan"),id!==job);
        assert.equal(taskEnabled(policy,"verify"),id!==job);
      }else assert.equal(taskEnabled(policy,job),id!==job);
    }
    assert.equal(taskEnabled(policy,"initiative"),id!=="autonomy");
  }
  for(const field of ["slot","price","cap","credential","model","prompt","actor","times"])
    assert.throws(()=>decode({growth:{enabled:true,[field]:"private"}}));
  for(const bad of [null,[],{"daily:rina":{enabled:false}},{social:{enabled:"yes"}},{all:{enabled:true}}])
    assert.throws(()=>decode(bad));
});

test("加载任务开关只访问专用键；读取失败不当作默认许可",t=>{
  const {storage,disable}=environment(t),keys:string[]=[];
  const read=storage.getItem;
  storage.getItem=name=>{keys.push(name);return read(name);};
  assert.deepEqual(loadPolicy().rules,{});
  disable("express");
  assert.equal(taskEnabled(loadPolicy(),"express"),false);
  assert.deepEqual(keys,[policyKey,policyKey]);
  storage.getItem=()=>{throw Error("读取失败");};
  assert.throws(loadPolicy,/读取失败/);
});

async function session(t:TestContext,...off:TaskName[]){
  const wire=chatService(t);
  wire.disable(...off);
  const town=officialTown(),engine=town.start(undefined,"aoniwa");
  const game=bindMioSession(engine,town),bind=game.ordinary;
  t.after(()=>game.close());
  let port:TaskPort|undefined;
  game.ordinary=(...args)=>{port=args[0];bind(...args);};
  await connectSession(game,"ordinary","base","",assert.fail,local,{
    social:{model:"classmates"},growth:{model:"revision"},express:{model:"voice"},
  });
  const active=()=>{assert.ok(port);return port;};
  const peer=characterFrame(view(engine),town.config.life,{scene:"peer",actor:"rina",peer:"lead",key:"hall",reason:"当面遇见"});
  const since=engine.nowMs,day=Math.floor(since/DAY_MS)+6;
  const review=growth("rina",day,since,[],[])!;
  const request=(mind:string,system:string,data:unknown,at:number):TaskRequest=>({
    task:"express",actor:"rina",at,data:{mind},system,prompt:JSON.stringify(data),settings:flashSettings,
  });
  return {wire,game,port:active(),peer:request("peer",peer.system,peer.data,since),
    growth:request("growth",growthSystem,review.data,(day+1)*DAY_MS)};
}
test("同学当面发言不附带人格修订；周审必须单独取得权限并使用本人的资料",async t=>{
  const {wire,game,port,peer,growth}=await session(t);
  assert.equal(port.local!(peer),true);
  assert.equal(port.local!(growth),true);
  await assert.rejects(port.respond(peer),/关闭/);
  assert.ok(!wire.probes().some(r=>r.model==="classmates"));
  await game.schoolLife.setActive(true);
  assert.equal(wire.probes().filter(r=>r.model==="classmates").length,1);
  assert.equal(port.local!(peer),false);
  await port.respond(peer);
  assert.deepEqual(wire.jobs().map(r=>[r.model,r.system,r.prompt]),[["classmates",peer.system,peer.prompt]]);
  assert.doesNotMatch(peer.prompt,/positive_clues|player_claim|incoming_messages/);
  const beforeEnrollment={...growth,at:peer.at!};
  await assert.rejects(port.respond(beforeEnrollment),/关闭/);
  await port.respond(growth);
  assert.deepEqual(wire.jobs().map(r=>[r.model,r.prompt]),[["classmates",peer.prompt],["revision",growth.prompt]]);
  assert.match(growth.prompt,/positive_clues/);
  assert.doesNotMatch(growth.prompt,/当面遇见/);
  await game.schoolLife.setActive(false);
  for(const job of [peer,growth])await assert.rejects(port.respond(job),/关闭/);
  assert.equal(wire.jobs().length,2);
});

for(const off of ["growth","social"] as const)test("关闭 "+off+" 不探测、不调用，也不借用另一条授权",async t=>{
  const {wire,game,port,peer,growth}=await session(t,off);
  await game.schoolLife.setActive(true);
  const [blocked,permitted,model]=off==="growth"?[growth,peer,"classmates"] as const:[peer,growth,"revision"] as const;
  assert.equal(port.local!(blocked),true);
  await assert.rejects(port.respond(blocked),/关闭/);
  await port.respond(permitted);
  assert.deepEqual(wire.jobs().map(r=>r.model),[model]);
  assert.ok(!wire.probes().some(r=>r.model===(off==="growth"?"revision":"classmates")));
});

test("未知请求、伪造任务、未知人物与取消中的任务不能落到默认线路",async t=>{
  const {wire,game,port,peer}=await session(t);
  await game.schoolLife.setActive(true);
  for(const [mind,task,job] of [
    ["voice","express","express"],["solo","express","autonomy"],["notice","express","social"],
    ["judge","understand","understand"],["review","daily","daily"],["supplement","daily","daily"],
  ] as const)assert.equal(classify({...peer,actor:"lead",data:{mind},task},true),job);
  for(const patch of [{data:{}},{data:{mind:"unregistered"}},{actor:"outsider"},{data:{mind:"voice"}},
    {task:"daily" as const},{signal:AbortSignal.abort()}])
    await assert.rejects(port.respond({...peer,...patch}));
  assert.equal(wire.jobs().length,0);
});
test("并发、重复回执、验证失败与无回执分别计费，坏账本保留原文并释放锁",{timeout:5000},async t=>{
  const {storage}=environment(t),usage={input:30,output:8,cacheRead:11};
  const delivered=()=>meter(async record=>{record(usage);return {text:"合并回复",usage};});
  await Promise.all([delivered(),delivered(),meter(async()=>({text:"未报告"}))]);
  assert.deepEqual(totals(),{input:60,output:16});
  await assert.rejects(meter(async report=>{report(usage);throw Error("截断");}),/截断/);
  await assert.rejects(meter(async()=>{throw Error("断网");}),/断网/);
  assert.deepEqual(totals(),{input:90,output:24});
  const key="shoujo.model.tokens.v1";
  assert.deepEqual(JSON.parse(storage.getItem(key)!),totals());
  for(const raw of ["damaged",'{"input":-1,"output":5}']){
    storage.setItem(key,raw);
    assert.equal((await delivered()).text,"合并回复");
    assert.throws(()=>totals());
    assert.equal(storage.getItem(key),raw);
  }
  storage.removeItem(key);
  await delivered();
  assert.deepEqual(totals(),{input:30,output:8});
});

test("区分未报告、零命中、写缓存和命中，不能因 null 丢失有效用量",()=>{
  const claude=(read:unknown,write:unknown)=>reportedUsage("anthropic",{input_tokens:50,output_tokens:10,
    cache_read_input_tokens:read,cache_creation_input_tokens:write});
  const all={input:100,output:10,cacheRead:30,cacheWrite:20};
  assert.deepEqual(claude(30,20),all);
  assert.deepEqual(claude(null,20),{input:70,output:10,cacheWrite:20});
  assert.deepEqual(claude(0,null),{input:50,output:10,cacheRead:0});
  assert.deepEqual(claude(null,null),{input:50,output:10});
  for(const bad of [-1,0.1,"1",Number.MAX_SAFE_INTEGER])assert.equal(claude(bad,0),undefined);
  for(const protocol of ["chat","responses"] as const){
    const usage=(read:number)=>{
      const details={cached_tokens:read,cache_write_tokens:20};
      return reportedUsage(protocol,protocol==="chat"?{prompt_tokens:100,completion_tokens:10,prompt_tokens_details:details}:
        {input_tokens:100,output_tokens:10,input_tokens_details:details});
    };
    assert.deepEqual(usage(30),all);
    assert.deepEqual(usage(90),{input:100,output:10});
  }
});
