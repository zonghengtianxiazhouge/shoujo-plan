import {test,type TestContext} from "node:test";
import assert from "node:assert/strict";
import {officialTown} from "../src/app/town-session.ts";
import {bindMioSession} from "../src/app/mio-session.ts";
import {connectOfficial} from "../src/app/mio-connection.ts";
import {totals} from "../src/app/model-meter.ts";
import {parsePolicy,policyKey,type Policy} from "../src/app/model-policy.ts";
import {townInteractionMock} from "../src/model/town-mock.ts";
import {interactionView} from "../src/interaction/state.ts";
import {DIARY} from "../src/interaction/mind/diary.ts";
import {mioPlayer} from "../src/player/mio.ts";
import {nextVirtualMidnight} from "../src/core/clock.ts";
import {readManualSave,writeManualSave} from "../src/storage/schemas.ts";
import {MINUTE} from "../src/life/types.ts";

const town=officialTown();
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
      else if(d.revisions)content="{}";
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
  return {systems,models,localStorage,async start(p:Policy,{meetFirst=false}={}){
    systems.length=0;
    localStorage.setItem(policyKey,JSON.stringify(parsePolicy(JSON.stringify(p))));
    const e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town),start=e.nowMs;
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
test("青庭不验证旧故事线路，表达只使用表单中选定的型号",async t=>{
  const f=fixture(t),e=town.start(undefined,"aoniwa"),s=bindMioSession(e,town);
  t.after(()=>s.close());
  e.advanceVirtual(45*MINUTE);
  await connectOfficial(s,"ordinary","ordinary","",reason=>assert.fail(reason),{},
    {protocol:"chat",baseURL:"http://127.0.0.1:18019/v1"},{story:{model:"extra"},express:{model:"voice"}});
  assert.deepEqual([...f.models].sort(),["ordinary","voice"]);
  await s.say("能听见吗？");
  assert.equal(f.models.at(-1),"voice");
  assert.ok(Object.values(interactionView(e).turns).at(-1)?.receipt);
});
test("合并验证前逐项核对授权；没有按字节拦截或预估中文请求",async t=>{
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
  await assert.rejects(connectOfficial(s,"ordinary","ordinary",saved,report,{},provider,route),/任务设置无效/);
  await assert.rejects(connectOfficial(s,"ordinary","ordinary","",report,{},provider,route,
    async()=>assert.fail("不能记住未经授权的型号")),/任务设置无效/);
  assert.equal(f.models.length,0);assert.deepEqual(totals(),{input:0,output:0});
  e.advanceVirtual(45*MINUTE);
  f.localStorage.setItem(policyKey,JSON.stringify({version:2,rules:{}}));
  await connectOfficial(s,"ordinary","ordinary","",report,{},provider);
  await s.say("刚才那句话，你听到了吗？");
  assert.deepEqual(errors,[]);
  assert.deepEqual(f.models,["ordinary","ordinary"]);
  assert.deepEqual(totals(),{input:0,output:0},"缺少回报不估算");
});
test("心智整理失败后只按本人当天证据补正文；不越过开关，不改昨日或重复补写",async t=>{
  const prompts:string[]=[];
  const f=fixture(t,prompt=>{
    prompts.push(prompt);
    if(prompts.length===3)ui.cancelGeneration();
    return JSON.stringify(prompts.length===1?{}:prompts.length===2?{diary:"无效",growth_clues:[]}:{diary:"我把画笔收起来了。"});
  });
  const e=town.start(20261206,"aoniwa"),ui=mioPlayer(e,town);
  t.after(()=>ui.close());
  const connect=async(rules:Policy["rules"])=>{
    f.localStorage.setItem(policyKey,JSON.stringify({version:2,rules}));
    await ui.connect("ordinary","ordinary","",{},{protocol:"chat",baseURL:"http://127.0.0.1:18019/v1"});
  };
  const midnight=async()=>{
    const at=nextVirtualMidnight(e.nowMs);e.advanceVirtual(at-e.nowMs);
    await ui.drain();
  };
  await connect({});
  e.advanceVirtual(45*MINUTE);
  await ui.say("那支画笔收好了吗？");
  assert.ok(Object.values(interactionView(e).turns).at(-1)?.receipt);
  await midnight();
  const original=ui.journal().diaryEntries[0]!,day=original.supplementDay!;
  assert.ok(Number.isSafeInteger(day)&&original.complete);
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
  assert.deepEqual(totals(),{input:0,output:0},"服务没有返回 usage，补写和重试都不估算用量");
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
test("日记关闭保留本机日结，读回不补发",async t=>{
  const f=fixture(t);
  const {s,e,start}=await f.start({version:2,rules:{daily:{enabled:false},autonomy:{enabled:false},social:{enabled:false}}},{meetFirst:true});
  await s.advance(start+25*60*MINUTE-e.nowMs);s.close();
  assert.equal(e.nowMs,start+25*60*MINUTE);
  const state=interactionView(town.restore(readManualSave(writeManualSave(e.snapshot()))));
  const pages=Object.values(state.pages);
  assert.equal(pages.length,4);
  assert.ok(pages.every(p=>p.result?.diary&&p.result.mode==="mock"));
  const requests=f.systems.length;
  const copy=town.restore(readManualSave(writeManualSave(e.snapshot()))),back=bindMioSession(copy,town);
  try{
    back.ordinary({async respond(){assert.fail("不能补发已结算的日记");}});
    await back.drain();
    assert.equal(f.systems.length,requests);
    assert.deepEqual(interactionView(copy).pages,state.pages);
  }finally{back.close();}
});
