import {test,type TestContext} from "node:test";
import assert from "node:assert/strict";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {connectOfficial} from "../src/app/mio-connection.ts";
import {ledger} from "../src/app/model-meter.ts";
import {parsePolicy,policyKey,resolve,type Policy} from "../src/app/model-policy.ts";
import {townInteractionMock} from "../src/model/town-mock.ts";
import {interactionView,WORK} from "../src/interaction/state.ts";
import {DIARY} from "../src/interaction/mind/diary.ts";
import {mioPlayer} from "../src/player/mio.ts";
import {enrolled,records} from "../src/interaction/school-days.ts";
import {nextVirtualMidnight} from "../src/core/clock.ts";
import {command} from "../src/interaction/runtime.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {MINUTE} from "../src/life/types.ts";

const town=officialTown(),growth="只在不同日期有独立依据时才提议长期修订。",memory="优先保留改变判断的亲历。";
function fixture(t:TestContext,night?:(prompt:string)=>string){
  const store=new Map<string,string>();
  const localStorage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)};
  const systems:string[]=[];
  const models:string[]=[];
  const fetch:typeof globalThis.fetch=async (url,init)=>{
    assert.equal(String(url),"http://127.0.0.1:18019/v1/chat/completions");
    const body=JSON.parse(String(init?.body)),system=body.messages[0].content,prompt=body.messages.at(-1).content;
    models.push(body.model);
    if(body.model==="missing-chinatsu")return new Response(null,{status:404});
    let content='{"ok":true}';
    if(!prompt.startsWith("返回 {")){
      systems.push(system);
      const d=JSON.parse(prompt);
      if(night&&d.today)content=night(prompt);
      else if(d.incoming_messages)content='{"mind":"嗯。","say":"听见了。","do":null,"mood":null}';
      else if(d.peers){
        content=JSON.stringify(records(active!).length===1?
          {mind:"我想说句话。",choice:"talk",peer:"rina",say:"去散步吗？",floor:"ask"}:{mind:"嗯。",choice:"pass"});
      }else if(d.revisions)content="{}";
      else if(d.director)content='{"candidate":null,"reason":"留白"}';
      else content=(await townInteractionMock.respond({task:"daily",data:d} as Parameters<typeof townInteractionMock.respond>[0])).text;
    }
    return Response.json({choices:[{finish_reason:"stop",message:{content}}]});
  };
  for(const [name,value] of Object.entries({localStorage,window:{localStorage},fetch})){
    const before=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(before)Object.defineProperty(globalThis,name,before);else Reflect.deleteProperty(globalThis,name);});
  }
  let active:ReturnType<typeof town.start>;
  return {systems,models,localStorage,async start(p:Policy,{meetFirst=false}={}){
    systems.length=0;
    localStorage.setItem(policyKey,JSON.stringify(parsePolicy(JSON.stringify(p))));
    const e=active=town.start(undefined,"school"),s=bindMioSession(e,town),start=e.nowMs;
    if(meetFirst){
      // The two fallback policies differ only once there is someone to address.
      await s.advance(3*60*MINUTE);
      for(const line of ["喂？能听见我吗？","叫我晚风就好。"]){
        await s.say(line);
        const turn=Object.values(interactionView(e).turns).at(-1)!;
        assert.equal(turn.input,line);
        assert.equal(turn.receipt?.scope,"personal");
        assert.ok(turn.reply);
      }
    }
    await connectOfficial(s,"ordinary","local","",reason=>assert.fail(reason),{story:"director"},
      {protocol:"chat",baseURL:"http://127.0.0.1:18019/v1"},{},undefined,true);
    s.enablePairs();
    return {e,s,start};
  }};
}
test("青庭不验证旧故事或导演；表达借用仍验证并实际发送，旧学校局保留原路线",async t=>{
  const f=fixture(t),e=town.start(undefined,"aoniwa");
  e.advanceVirtual(45*MINUTE);
  const s=bindMioSession(e,town),legacy=bindMioSession(town.start(undefined,"school"),town);
  t.after(()=>{s.close();legacy.close();});
  const connect=async(session:typeof s,p:Policy)=>{
    f.models.length=0;
    f.localStorage.setItem(policyKey,JSON.stringify(p));
    await connectOfficial(session,"ordinary","ordinary","",reason=>assert.fail(reason),{},
      {protocol:"chat",baseURL:"http://127.0.0.1:18019/v1"},{story:{model:"extra"}},undefined,true);
  };
  await connect(s,{version:1,rules:{}});
  assert.deepEqual(f.models,["ordinary"]);
  s.ordinary();
  await connect(s,{version:1,rules:{express:{slot:"story"}}});
  assert.deepEqual(f.models,["ordinary","extra"]);
  await s.say("能听见吗？");
  assert.equal(f.models[2],"extra");
  assert.ok(Object.values(interactionView(e).turns).at(-1)?.receipt);
  await connect(legacy,{version:1,rules:{}});
  assert.deepEqual(f.models,["ordinary","extra"]);
});
test("合并验证前逐项核对授权；本地拒绝不占预算，中文请求按字节说明限制",async t=>{
  const f=fixture(t),e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  const provider={protocol:"chat" as const,baseURL:"http://127.0.0.1:18019/v1"};
  const route={story:{model:"extra"}};
  const saved={lane:"ordinary",profile:"fixture",slot:"root"} as const;
  const errors:string[]=[];
  const report=(message:string)=>errors.push(message);
  await assert.rejects(connectOfficial(s,"ordinary","ordinary","bad key",report,{},provider),/无效字符/);
  // Same final model as the root, but the borrowed story slot grants only "extra".
  f.localStorage.setItem(policyKey,JSON.stringify({version:1,rules:{express:{slot:"story",model:"ordinary"}}}));
  await assert.rejects(connectOfficial(s,"ordinary","ordinary",saved,report,{},provider,route),/只授权原型号/);
  await assert.rejects(connectOfficial(s,"ordinary","ordinary","",report,{},provider,route,
    async()=>assert.fail("不能记住未经授权的型号")),/记住密钥前/);
  assert.equal(f.models.length,0);assert.equal(ledger().length,0);
  e.advanceVirtual(45*MINUTE);
  f.localStorage.setItem(policyKey,JSON.stringify({version:1,rules:{express:{input:256}}}));
  await connectOfficial(s,"ordinary","ordinary","",report,{},provider);
  await s.say("刚才那句话，你听到了吗？");
  assert.match(errors.at(-1)!,/请求 \d+ 字节，另需 64 字节余量，超过 256 字节上限/);
  assert.deepEqual(f.models,["ordinary"]);
  assert.deepEqual(ledger().map(r=>r.probe),[true]);
});
test("未开启同学生活不探测也不发送同学日记，首次勾选和启用过的档案须验证个人线路",async t=>{
  const f=fixture(t);
  const p:Policy={version:1,rules:{"daily:chinatsu":{model:"missing-chinatsu"},initiative:{enabled:false}}};
  const e=town.start(undefined,"school"),s=bindMioSession(e,town);
  const connect=(session:typeof s,beginSchool=false)=>{
    f.models.length=0;
    f.localStorage.setItem(policyKey,JSON.stringify(p));
    return connectOfficial(session,"ordinary","ordinary","",()=>{},{},
      {protocol:"chat",baseURL:"http://127.0.0.1:18019/v1"},{},undefined,beginSchool);
  };
  const midnight=async(session:typeof s)=>{
    const at=nextVirtualMidnight(session.engine.nowMs);
    session.engine.advanceVirtual(at-session.engine.nowMs);
    await session.settleOfflineDay(at);
    return Object.values(interactionView(session.engine).pages).slice(-4);
  };
  t.after(()=>s.close());
  await connect(s);
  assert.deepEqual(f.models,["ordinary"]);
  const first=await midnight(s);
  assert.deepEqual(f.models,["ordinary","ordinary"]);
  assert.equal(first.length,4);
  for(const page of first){
    assert.ok(page.result?.diary);
    assert.equal(page.result.mode,page.actor==="lead"?"model":"mock");
  }
  s.ordinary();
  await assert.rejects(connect(s,true),/HTTP 404/);
  assert.deepEqual(f.models,["ordinary","missing-chinatsu"]);
  assert.equal(enrolled(e),false);
  p.rules["daily:chinatsu"]!.enabled=false;
  await connect(s,true);
  assert.deepEqual(f.models,["ordinary"]);
  s.enablePairs();
  const saved=writeManualSave(e.snapshot());
  const restored=bindMioSession(town.restore(readManualSave(saved)),town);
  t.after(()=>restored.close());
  p.rules["daily:chinatsu"]!.enabled=true;
  await assert.rejects(connect(restored),/HTTP 404/);
  assert.deepEqual(f.models,["ordinary","missing-chinatsu"]);
  p.rules["daily:chinatsu"]!.model="chinatsu-only";
  await connect(restored);
  assert.deepEqual(f.models,["ordinary","chinatsu-only"]);
  const second=await midnight(restored);
  assert.equal(second.length,4);
  assert.ok(second.every(page=>page.result?.mode==="model"));
  assert.equal(f.models.filter(m=>m==="chinatsu-only").length,2);
  assert.equal(f.models.length,6);
});
test("心智整理失败后只按本人当天证据补正文；不越过开关和计费，不改昨日或重复补写",async t=>{
  const prompts:string[]=[];
  const f=fixture(t,prompt=>{
    prompts.push(prompt);
    if(prompts.length===3)ui.cancelGeneration();
    return JSON.stringify(prompts.length===1?{}:prompts.length===2?{diary:"无效",growth_clues:[]}:{diary:"我把画笔收起来了。"});
  });
  const e=town.start(20261206,"aoniwa"),ui=mioPlayer(e,town);
  t.after(()=>ui.close());
  const connect=async(rules:Policy["rules"])=>{
    f.localStorage.setItem(policyKey,JSON.stringify({version:1,rules}));
    await ui.connect("ordinary","ordinary","",{},{protocol:"chat",baseURL:"http://127.0.0.1:18019/v1"});
  };
  const midnight=async()=>{
    const at=nextVirtualMidnight(e.nowMs);e.advanceVirtual(at-e.nowMs);
    await ui.settleOfflineDay(at);
  };
  await connect({daily:{times:1}});
  e.advanceVirtual(45*MINUTE);
  await ui.say("那支画笔收好了吗？");
  assert.ok(Object.values(interactionView(e).turns).at(-1)?.receipt);
  await midnight();
  const original=ui.journal().diaryEntries[0]!,day=original.supplementDay!;
  assert.ok(Number.isSafeInteger(day)&&original.complete);
  assert.match(await ui.supplementDiary(day),/次数上限/);
  ui.disconnect("ordinary");
  assert.match(await ui.supplementDiary(day),/连接/);
  await connect({daily:{enabled:false}});
  assert.match(await ui.supplementDiary(day),/开启/);
  e.advanceVirtual(19*60*MINUTE);
  await ui.say("第二天才出现的消息。");
  assert.ok(Object.values(interactionView(e).turns).at(-1)?.receipt);
  await midnight();
  assert.equal(ui.journal().diaryEntries[1]?.supplementDay,undefined);
  assert.equal(prompts.length,1);
  ui.disconnect("ordinary");await connect({});
  const before=e.snapshot();
  assert.match(await ui.supplementDiary(day),/保留/);
  assert.match(await ui.supplementDiary(day),/取消/);
  assert.deepEqual(ui.journal().diaryEntries[0],original);
  const writing=ui.supplementDiary(day);
  assert.match(await ui.supplementDiary(day),/上一项/);
  assert.match(await writing,/已补写/);
  assert.equal(prompts.length,4);
  const data=JSON.parse(prompts[3]!);
  assert.equal(data.actor,"lead");assert.equal(data.date,original.date);
  assert.deepEqual(data.today,JSON.parse(prompts[0]!).today);
  assert.match(prompts[3]!,/画笔/);assert.doesNotMatch(prompts[3]!,/第二天才出现|friend_updates|growth_clues/);
  assert.equal(ledger().filter(r=>!r.probe&&r.kind==="daily").length,4);
  const after=e.snapshot();
  assert.deepEqual(after.world,before.world);
  assert.deepEqual(after.journal.slice(before.journal.length).map(h=>h.id),[DIARY]);
  const restored=mioPlayer(town.restore(readManualSave(writeManualSave(after))),town);
  t.after(()=>restored.close());
  assert.equal(restored.journal().diaryEntries[0]?.text,"我把画笔收起来了。");
  assert.equal(restored.journal().diaryEntries[0]?.supplementDay,undefined);
  assert.match(await ui.supplementDiary(day),/无需/);
  assert.equal(prompts.length,4);
  const forged={...after,journal:[...after.journal,after.journal.at(-1)!]};
  assert.throws(()=>town.restore(forged));
});
test("关闭方式逐层继承；固定任务不接受跳过",()=>{
  const p:Policy={version:1,rules:{all:{fallback:"skip"},initiative:{fallback:"local"},"initiative:lead":{fallback:"skip"}}};
  assert.equal(resolve(p,"director").value.fallback,"skip");
  assert.equal(resolve(p,"initiative","lead").value.fallback,"skip");
  delete p.rules["initiative:lead"]!.fallback;
  assert.equal(resolve(p,"initiative","lead").value.fallback,"local");
  assert.equal(resolve(p,"verify").value.fallback,undefined);
  assert.throws(()=>parsePolicy(JSON.stringify({version:1,rules:{understand:{fallback:"skip"}}})));
});
test("相同学校局两种关闭策略均不发该任务；保留日结，读回不补发",async t=>{
  const f=fixture(t);
  for(const fallback of ["local","skip"] as const){
    const {s,e,start}=await f.start({version:1,rules:{all:{fallback},initiative:{enabled:false},
      daily:{enabled:false},director:{enabled:false},story:{enabled:false},autonomy:{enabled:false}}},{meetFirst:true});
    await s.advance(start+25*60*MINUTE-e.nowMs);s.close();
    assert.equal(e.nowMs,start+25*60*MINUTE);
    const state=interactionView(town.restore(readManualSave(writeManualSave(e.snapshot()))));
    assert.equal(f.systems.length,0);
    const pages=Object.values(state.pages);
    assert.equal(pages.length,4);assert.ok(pages.every(p=>p.result?.diary));
    const opened=Object.values(state.turns).filter(x=>x.input===null&&x.reply);
    const summaries=pages.flatMap(p=>p.result!.summaries);
    assert.equal(opened.length>0,fallback==="local");
    assert.equal(summaries.length>0,fallback==="local");
    assert.throws(()=>command(e,WORK,{op:"omit-contact",actor:"lead",timeline:state.timeline}));
  }
});
test("实际出站工作要求按目的分开，恢复后不带自定义要求",async t=>{
  const f=fixture(t);
  for(const custom of [true,false]){
    const {s}=await f.start({version:1,rules:{initiative:{enabled:false},growth:{merge:false,prompt:custom?growth:""},daily:{prompt:custom?memory:""}}});
    await s.advance(7*60*MINUTE);s.close();
    const revisions=f.systems.filter(x=>x.includes("只复核本人"));
    assert.ok(revisions.length>0);
    assert.equal(revisions.some(x=>x.includes(growth)),custom);
    assert.equal(f.systems.some(x=>x.includes(memory)),custom);
    assert.ok(f.systems.every(x=>!x.includes(growth)||x.includes("只复核本人")&&!x.includes(memory)));
    assert.ok(f.systems.every(x=>!x.includes("仅限语气与侧重")));
  }
});
